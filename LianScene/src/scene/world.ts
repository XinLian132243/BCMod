import {
    AmbientLight,
    BoxGeometry,
    BufferGeometry,
    CanvasTexture,
    Clock,
    Color,
    ConeGeometry,
    DirectionalLight,
    DoubleSide,
    FrontSide,
    EdgesGeometry,
    Float32BufferAttribute,
    Group,
    Line,
    LineLoop,
    LineSegments,
    LineBasicMaterial,
    LineDashedMaterial,
    LinearFilter,
    Material,
    Mesh,
    EquirectangularReflectionMapping,
    MeshBasicMaterial,
    MeshStandardMaterial,
    MultiplyBlending,
    Object3D,
    PerspectiveCamera,
    PlaneGeometry,
    PointLight,
    Raycaster,
    Scene,
    CircleGeometry,
    SphereGeometry,
    SpotLight,
    SRGBColorSpace,
    Texture,
    TextureLoader,
    Vector2,
    Vector3,
    WebGLRenderer,
} from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { onlineAsset } from "../assetUrl";
import { FLOOR_D, buildRoomBox, pointOnFloor } from "./roomBox";
import { DEFAULT_FIXED_PITCH, defaultImageMaterial, defaultMaterial, PITCH_MAX, PITCH_MIN, type NodeRole, type SceneData, type SceneMode, type SceneNode, type ScenePose, type SceneSpawn } from "../types";

const PORTRAIT_H = 1.3;
/** 人物脚底高度，单位米。负数是往地面里压，鞋子才会踩实。数值越小，人越往下。 */
const BODY_Y = -0.03;
/** 阴影和移动落点贴在地面上，不跟着人物下压。 */
const GROUND_Y = 0.02;
/** 画布是 1:2，按原样贴会又高又瘦。再放大宽度，接近聊天室里看到的身形。 */
const PORTRAIT_WIDEN = 2;
const ALPHA = 24;
const CANVAS_UPPER = 700;
/** 固定视角：从房间开口一侧看向远处墙面，并跟着主角。机位距离固定，滚轮只改视野。 */
const FIXED_YAW = 0;
const FOV_MIN = 18;
const FOV_MAX = 64;

function groundRing(): LineLoop {
    const points: Vector3[] = [];
    const steps = 40;
    const radius = 0.28;
    for (let i = 0; i < steps; i++) {
        const angle = (i / steps) * Math.PI * 2;
        points.push(new Vector3(Math.cos(angle) * radius, 0, Math.sin(angle) * radius));
    }
    const ring = new LineLoop(new BufferGeometry().setFromPoints(points), new LineDashedMaterial({
        color: "#ffe08a",
        dashSize: 0.08,
        gapSize: 0.06,
        depthTest: false,
        transparent: true,
    }));
    ring.computeLineDistances();
    ring.frustumCulled = false;
    ring.renderOrder = 4;
    ring.visible = false;
    return ring;
}

function dashedLine(points: number, color: string, dash: number, gap: number): Line {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute(points * 3, 3));
    const line = new Line(geometry, new LineDashedMaterial({
        color,
        dashSize: dash,
        gapSize: gap,
        depthTest: false,
        transparent: true,
    }));
    line.frustumCulled = false;
    line.renderOrder = 4;
    line.visible = false;
    return line;
}

function useUnlit(root: Object3D): void {
    root.traverse((obj) => {
        const mesh = obj as Mesh;
        if (!mesh.isMesh) return;
        const sources = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        const next = sources.map((source) => unlitMaterial(source));
        mesh.material = Array.isArray(mesh.material) ? next : next[0];
    });
}

function unlitMaterial(source: Material): MeshBasicMaterial {
    const basic = new MeshBasicMaterial({ toneMapped: false });
    if ("map" in source && source.map instanceof Texture) basic.map = source.map;
    if ("color" in source && source.color instanceof Color) basic.color.copy(source.color);
    if ("transparent" in source && typeof source.transparent === "boolean") basic.transparent = source.transparent;
    if ("opacity" in source && typeof source.opacity === "number") basic.opacity = source.opacity;
    if ("alphaMap" in source && source.alphaMap instanceof Texture) basic.alphaMap = source.alphaMap;
    if ("side" in source && typeof source.side === "number") basic.side = source.side;
    if ("alphaTest" in source && typeof source.alphaTest === "number") basic.alphaTest = source.alphaTest;
    if ("vertexColors" in source && source.vertexColors === true) basic.vertexColors = true;
    source.dispose();
    return basic;
}

function shadowTexture(): CanvasTexture {
    const canvas = document.createElement("canvas");
    canvas.width = 128;
    canvas.height = 128;
    const ctx = canvas.getContext("2d");
    if (!ctx) return new CanvasTexture(canvas);
    const fade = ctx.createRadialGradient(64, 64, 6, 64, 64, 64);
    fade.addColorStop(0, "#b4b4b4");
    fade.addColorStop(0.45, "#c6c6c6");
    fade.addColorStop(1, "#ffffff");
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 128, 128);
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    return texture;
}

/** 立绘加宽之前的身体宽度，单位米。阴影按这个体型缩放。 */
function bodyWidth(heightRatio: number): number {
    const ratio = Number.isFinite(heightRatio) && heightRatio > 0 ? heightRatio : 1;
    return PORTRAIT_H * (500 * ratio) / 1000;
}

function paintPortrait(scratch: HTMLCanvasElement, source: HTMLCanvasElement, heightRatio: number, yOffset: number): void {
    const ratio = Number.isFinite(heightRatio) && heightRatio > 0 ? heightRatio : 1;
    const srcH = Math.min(source.height, Math.max(1, 1000 / ratio));
    const shift = Number.isFinite(yOffset) ? yOffset / ratio : 0;
    let srcY = CANVAS_UPPER - shift;
    if (srcY < 0) srcY = 0;
    if (srcY + srcH > source.height) srcY = Math.max(0, source.height - srcH);
    const srcW = source.width;
    const th = 640;
    const tw = Math.max(1, Math.round(th * srcW / srcH));
    if (scratch.width !== tw || scratch.height !== th) {
        scratch.width = tw;
        scratch.height = th;
    }
    const ctx = scratch.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    ctx.clearRect(0, 0, tw, th);
    ctx.drawImage(source, 0, srcY, srcW, srcH, 0, 0, tw, th);
}

export interface PortraitRect {
    x: number;
    y: number;
    zoom: number;
}

export interface WalkHit {
    kind: "ground" | "wall" | "person";
    point?: Vector3;
    member?: number;
}

type TransformHandler = (id: string, position: Vector3, rotation: { x: number; y: number; z: number }, scale: Vector3) => void;

export class SceneWorld {
    readonly renderer: WebGLRenderer;
    readonly scene = new Scene();
    readonly camera = new PerspectiveCamera(50, 1, 0.1, 80);
    readonly raycaster = new Raycaster();

    private readonly clock = new Clock();
    private readonly content = new Group();
    private readonly people = new Group();
    private readonly shadows = new Group();
    private readonly loader = new TextureLoader();
    private readonly gltf = new GLTFLoader();
    private readonly portraits = new Map<number, { mesh: Mesh; shadow: Mesh; texture: CanvasTexture; scratch: HTMLCanvasElement; updated: number; crop: number }>();
    private readonly nodes = new Map<string, Object3D>();
    private readonly surfaces: Object3D[] = [];
    private fallback: Mesh;
    private readonly spawnFill: MeshBasicMaterial;
    private readonly spawnEdge: LineBasicMaterial;
    private marker: Group;
    private spawnArea: SceneSpawn | null = null;
    private readonly moveLine: Line;
    private readonly goalRing: LineLoop;
    private readonly focusBox: Line;
    private transform: TransformControls;
    private transformDragging = false;
    private gizmoDragged = false;
    private builtKey = "";
    private hierarchyKey = "";
    private loadGeneration = 0;
    private sky: Texture | null = null;
    private readonly skyColor = new Color("#9bb0c4");
    private readonly ambient: AmbientLight;
    private readonly sun: DirectionalLight;
    private readonly shadowMaterial: MeshBasicMaterial;
    private readonly shadowGeometry: CircleGeometry;
    private onTransform: TransformHandler | null = null;
    private status: (text: string) => void = () => {};

    yaw = 0;
    pitch = 0.42;
    radius = 4.5;
    private mode: SceneMode = "free";
    readonly target = new Vector3(0, 1.1, 0);
    private readonly focus = new Vector3();
    private readonly facePoint = new Vector3();
    private readonly desired = new Vector3();
    private readonly camDir = new Vector3();
    dragged = false;

    local: ScenePose = { x: 0, y: 0, z: FLOOR_D / 2 - 0.6, yaw: Math.PI };
    localGoal: ScenePose | null = null;

    constructor() {
        this.loader.setCrossOrigin("anonymous");
        this.gltf.setCrossOrigin("anonymous");
        this.scene.background = this.skyColor;
        this.ambient = new AmbientLight(0xffffff, 1);
        this.sun = new DirectionalLight(0xffffff, 0.6);
        this.sun.position.set(4, 8, 6);
        this.scene.add(this.ambient, this.sun);
        const shadowDisc = new CircleGeometry(0.5, 40);
        shadowDisc.rotateX(-Math.PI / 2);
        this.shadowGeometry = shadowDisc;
        this.shadowMaterial = new MeshBasicMaterial({
            map: shadowTexture(),
            blending: MultiplyBlending,
            transparent: true,
            depthWrite: false,
            depthTest: true,
            toneMapped: false,
        });
        this.scene.add(this.content, this.people, this.shadows);

        const ground = new PlaneGeometry(10, 10);
        ground.rotateX(-Math.PI / 2);
        this.fallback = new Mesh(ground, new MeshBasicMaterial({ color: "#c4b49a" }));
        this.fallback.userData.role = "ground";
        this.fallback.userData.fallback = true;
        this.scene.add(this.fallback);

        const area = new BoxGeometry(1, 1, 1);
        area.translate(0, 0.5, 0);
        const fill = new Mesh(area, new MeshBasicMaterial({
            color: "#2f9e62",
            transparent: true,
            opacity: 0.28,
            depthWrite: false,
            side: DoubleSide,
        }));
        const edge = new LineSegments(new EdgesGeometry(area), new LineBasicMaterial({ color: "#d8ffe4" }));
        this.spawnFill = fill.material;
        this.spawnEdge = edge.material as LineBasicMaterial;
        this.marker = new Group();
        this.marker.add(fill, edge);
        this.marker.userData.nodeId = "__spawn";
        this.marker.visible = false;
        this.scene.add(this.marker);

        this.moveLine = dashedLine(2, "#ffe08a", 0.22, 0.14);
        this.goalRing = groundRing();
        this.focusBox = dashedLine(5, "#9ad7ff", 0.1, 0.07);
        this.scene.add(this.moveLine, this.goalRing, this.focusBox);

        this.renderer = new WebGLRenderer({ antialias: true, alpha: false });
        this.renderer.outputColorSpace = SRGBColorSpace;
        this.renderer.setSize(1000, 1000, false);
        const el = this.renderer.domElement;
        el.style.position = "fixed";
        el.style.zIndex = "20";
        el.style.pointerEvents = "none";
        el.style.visibility = "hidden";
        document.body.appendChild(el);

        this.transform = new TransformControls(this.camera, el);
        this.transform.setMode("translate");
        this.scene.add(this.transform.getHelper());
        this.transform.addEventListener("dragging-changed", (event) => {
            const dragging = Boolean((event as { value?: boolean }).value);
            this.transformDragging = dragging;
            if (dragging) this.gizmoDragged = true;
        });
        this.transform.addEventListener("objectChange", () => {
            const obj = this.transform.object;
            const id = obj?.userData.nodeId as string | undefined;
            if (!obj || !id || !this.onTransform) return;
            this.onTransform(id, obj.position, obj.rotation, obj.scale);
        });
        this.applyCamera();
    }

    setStatus(fn: (text: string) => void): void {
        this.status = fn;
    }

    setTransformHandler(fn: TransformHandler): void {
        this.onTransform = fn;
    }

    setMode(mode: "translate" | "rotate" | "scale"): void {
        this.transform.setMode(mode);
    }

    setSceneMode(mode: SceneMode): void {
        if (this.mode === mode) return;
        this.mode = mode;
        if (mode === "fixed") {
            this.yaw = FIXED_YAW;
            this.pitch = DEFAULT_FIXED_PITCH;
        } else {
            this.pitch = 0.42;
        }
        this.applyCamera();
    }

    setPitch(pitch: number): void {
        if (!Number.isFinite(pitch)) return;
        this.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, pitch));
        this.applyCamera();
    }

    allowsOrbit(): boolean {
        return this.mode !== "fixed";
    }

    /** 把画布放进预览窗口。播放时仍从这块画布拷到游戏画面。 */
    attachPreview(body: HTMLElement): void {
        const el = this.renderer.domElement;
        el.style.position = "absolute";
        el.style.inset = "0";
        el.style.width = "100%";
        el.style.height = "100%";
        el.style.borderRadius = "0";
        el.style.boxShadow = "none";
        el.style.outline = "none";
        body.appendChild(el);
    }

    showEditorCanvas(editing: boolean, stage: HTMLElement): DOMRect | null {
        const el = this.renderer.domElement;
        const main = document.getElementById("MainCanvas");
        if (!editing || !main) {
            stage.style.display = "none";
            el.style.visibility = "hidden";
            el.style.pointerEvents = "none";
            return null;
        }
        const rect = main.getBoundingClientRect();
        stage.style.display = "flex";
        if (stage.dataset.moved !== "1") {
            stage.style.left = `${rect.left}px`;
            stage.style.top = `${rect.top}px`;
        }
        stage.style.width = `${rect.width / 2}px`;
        stage.style.height = `${rect.height}px`;
        el.style.visibility = "visible";
        el.style.pointerEvents = "auto";
        return rect;
    }

    orbit(dx: number, dy: number): void {
        if (!this.allowsOrbit() || this.transformDragging) return;
        this.yaw -= dx * 0.005;
        this.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, this.pitch + dy * 0.005));
        this.applyCamera();
    }

    dolly(deltaY: number): void {
        this.camera.fov = Math.min(FOV_MAX, Math.max(FOV_MIN, this.camera.fov + deltaY * 0.05));
        this.camera.updateProjectionMatrix();
    }

    private applyCamera(): void {
        this.pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, this.pitch));
        if (this.mode === "fixed") this.yaw = FIXED_YAW;
        const cp = Math.cos(this.pitch);
        this.focus.set(this.local.x, 1.05, this.local.z);
        this.target.copy(this.focus);
        this.desired.set(
            this.focus.x + this.radius * Math.sin(this.yaw) * cp,
            this.focus.y + this.radius * Math.sin(this.pitch),
            this.focus.z + this.radius * Math.cos(this.yaw) * cp,
        );
        this.pullCameraInFrontOfWalls();
        this.camera.position.copy(this.desired);
        this.camera.lookAt(this.focus);
    }

    /** 从主角胸口射向理想机位。先碰到墙、天花板时，把相机停在墙前面。 */
    private pullCameraInFrontOfWalls(): void {
        this.camDir.copy(this.desired).sub(this.focus);
        const dist = this.camDir.length();
        if (dist < 0.05) return;
        this.camDir.multiplyScalar(1 / dist);
        this.content.updateMatrixWorld(true);
        const previousFar = this.raycaster.far;
        this.raycaster.set(this.focus, this.camDir);
        this.raycaster.far = dist;
        const hits = this.raycaster.intersectObjects(this.surfaces, true);
        this.raycaster.far = previousFar;
        const hit = hits.find((item) => item.distance > 0.02 && this.blocksCamera(item.object, item.face?.normal));
        if (!hit) return;
        const clearance = 0.2;
        const distance = hit.distance <= clearance ? Math.max(0.05, hit.distance * 0.5) : hit.distance - clearance;
        this.desired.copy(this.focus).addScaledVector(this.camDir, Math.min(dist, distance));
    }

    private blocksCamera(obj: Object3D, faceNormal: Vector3 | undefined): boolean {
        const role = this.roleOf(obj);
        if (role === "wall") return true;
        if (role !== "byNormal" || !faceNormal) return false;
        const normal = faceNormal.clone().transformDirection(obj.matrixWorld);
        return normal.y <= 0.7;
    }

    /** 相机水平朝向，用来给入口标记定朝向。 */
    cameraYaw(): number {
        return Math.atan2(
            this.target.x - this.camera.position.x,
            this.target.z - this.camera.position.z,
        );
    }

    sync(data: SceneData, editing: boolean): void {
        const fixed = data.mode === "fixed";
        this.setSceneMode(fixed ? "fixed" : "free");
        if (fixed) this.setPitch(data.pitch ?? DEFAULT_FIXED_PITCH);
        const key = JSON.stringify(data.nodes.map((node) => ({
            id: node.id,
            kind: node.kind,
            url: node.url,
            role: node.role,
            billboard: node.billboard,
            corners: node.corners,
            frontClosed: node.frontClosed,
            frontColor: node.frontColor,
            shape: node.shape,
            light: node.light,
        })));
        if (key !== this.builtKey) {
            this.builtKey = key;
            const generation = ++this.loadGeneration;
            this.transform.detach();
            this.clearSky();
            this.clear(this.content);
            this.nodes.clear();
            this.surfaces.length = 0;
            this.hierarchyKey = "";
            const lit = data.nodes.some((node) => node.kind === "light");
            for (const node of data.nodes) this.addNode(node, generation, lit);
        }
        const hasFloor = data.nodes.some((node) => node.kind === "roomBox" || node.role === "ground" || node.role === "byNormal");
        this.fallback.visible = !hasFloor;
        const hasLights = data.nodes.some((node) => node.kind === "light");
        this.sun.visible = false;
        this.ambient.intensity = hasLights ? 0.35 : 0;
        for (const node of data.nodes) {
            if (node.kind === "skybox") this.scene.backgroundRotation.set(0, node.rotation.y, 0);
            const obj = this.nodes.get(node.id);
            if (!obj) continue;
            this.applyLook(node, obj);
            const marker = obj.userData.marker as Object3D | undefined;
            if (marker) marker.visible = editing;
            if (obj !== this.transform.object) {
                obj.position.set(node.position.x, node.position.y, node.position.z);
                obj.rotation.set(node.rotation.x, node.rotation.y, node.rotation.z);
                obj.scale.set(node.scale.x, node.scale.y, node.scale.z);
            }
            this.faceImage(node, obj);
        }
        this.place(data);
        if (data.spawn) {
            this.marker.visible = editing;
            this.applySpawn(data.spawn);
        } else {
            this.spawnArea = null;
            this.marker.visible = false;
            if (this.transform.object === this.marker) this.transform.detach();
        }
    }

    select(id: string | null): void {
        if (id === "__spawn") {
            this.transform.attach(this.marker);
            return;
        }
        if (!id) {
            this.transform.detach();
            return;
        }
        const obj = this.nodes.get(id);
        if (!obj) {
            this.transform.detach();
            return;
        }
        this.transform.attach(obj);
    }

    applySpawn(spawn: SceneSpawn): void {
        this.spawnArea = {
            x: spawn.x,
            y: spawn.y,
            z: spawn.z,
            yaw: spawn.rotation.y,
            rotation: { x: spawn.rotation.x, y: spawn.rotation.y, z: spawn.rotation.z },
            scale: { x: spawn.scale.x, y: spawn.scale.y, z: spawn.scale.z },
        };
        this.marker.position.set(spawn.x, spawn.y, spawn.z);
        this.marker.rotation.set(spawn.rotation.x, spawn.rotation.y, spawn.rotation.z);
        this.marker.scale.set(spawn.scale.x, spawn.scale.y, spawn.scale.z);
        const onFloor = this.spawnOnFloor();
        this.spawnFill.color.set(onFloor ? "#2f9e62" : "#d24b45");
        this.spawnEdge.color.set(onFloor ? "#d8ffe4" : "#ffd0cc");
    }

    /** 刚用控件拖完时，这次松手不要再去点选别的物体。 */
    takeGizmoClick(): boolean {
        if (!this.gizmoDragged) return false;
        this.gizmoDragged = false;
        return true;
    }

    /** 先在入口中间横排。这一排按间距排不下时，才换到下一排。 */
    lineupPoint(spawn: SceneSpawn, index: number, count: number): { x: number; z: number } {
        const stepX = 0.72;
        const total = Math.max(1, count);
        const safeIndex = Math.min(Math.max(0, index), total - 1);
        const yaw = spawn.rotation?.y ?? spawn.yaw;
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        const halfX = Math.max(0.35, Math.abs(spawn.scale?.x ?? 1) / 2) * 0.9;
        const halfZ = Math.max(0.35, Math.abs(spawn.scale?.z ?? 1) / 2) * 0.75;
        const perRow = Math.max(1, Math.floor((halfX * 2) / stepX) + 1);
        const row = Math.floor(safeIndex / perRow);
        const col = safeIndex % perRow;
        const rows = Math.ceil(total / perRow);
        const cols = Math.min(perRow, total);
        const lx = cols <= 1 ? 0 : ((cols - 1) * stepX) / 2 - col * stepX;
        const stepZ = rows <= 1 ? 0 : Math.min(0.9, (halfZ * 2) / (rows - 1));
        const lz = rows <= 1 ? 0 : -((rows - 1) * stepZ) / 2 + row * stepZ;
        const at = (localX: number, localZ: number) => ({
            x: spawn.x + localX * cos + localZ * sin,
            z: spawn.z - localX * sin + localZ * cos,
        });
        const ideal = at(lx, lz);
        if (this.floorY(ideal.x, ideal.z) != null) return ideal;
        const center = at(0, 0);
        for (let step = 1; step <= 5; step += 1) {
            const t = step / 5;
            const x = ideal.x + (center.x - ideal.x) * t;
            const z = ideal.z + (center.z - ideal.z) * t;
            if (this.floorY(x, z) != null) return { x, z };
        }
        return this.floorY(center.x, center.z) != null ? center : ideal;
    }

    invalidate(): void {
        this.builtKey = "";
    }

    /** 把节点上的位置、旋转、缩放写到场景里。旋转用弧度。 */
    applyStoredTransform(node: SceneNode): void {
        const obj = this.nodes.get(node.id);
        if (obj && obj !== this.transform.object) {
            obj.position.set(node.position.x, node.position.y, node.position.z);
            obj.rotation.set(node.rotation.x, node.rotation.y, node.rotation.z);
            obj.scale.set(node.scale.x, node.scale.y, node.scale.z);
        }
        if (node.kind === "skybox") this.scene.backgroundRotation.set(0, node.rotation.y, 0);
    }

    /** 改父节点时保持世界坐标，再把新的本地变换写回节点。 */
    keepWorld(node: SceneNode): void {
        const obj = this.nodes.get(node.id);
        if (!obj) return;
        const parent = node.parent ? this.nodes.get(node.parent) ?? this.content : this.content;
        const selected = this.transform.object === obj;
        if (selected) this.transform.detach();
        if (obj.parent !== parent) parent.attach(obj);
        node.position = { x: obj.position.x, y: obj.position.y, z: obj.position.z };
        node.rotation = { x: obj.rotation.x, y: obj.rotation.y, z: obj.rotation.z };
        node.scale = { x: obj.scale.x, y: obj.scale.y, z: obj.scale.z };
        if (node.kind === "skybox") this.scene.backgroundRotation.set(0, node.rotation.y, 0);
        if (selected) this.transform.attach(obj);
    }

    private place(data: SceneData): void {
        const key = data.nodes.map((node) => `${node.id}:${node.parent ?? ""}`).join("|");
        if (key === this.hierarchyKey) return;
        this.hierarchyKey = key;
        for (const node of data.nodes) {
            const obj = this.nodes.get(node.id);
            if (!obj) continue;
            const parent = node.parent ? this.nodes.get(node.parent) ?? this.content : this.content;
            parent.add(obj);
        }
    }

    updatePeople(entries: { member: number; pose: ScenePose; canvas: HTMLCanvasElement; mine: boolean; heightRatio: number; yOffset: number; dirty: boolean }[]): void {
        const dt = Math.min(0.05, this.clock.getDelta());
        if (this.localGoal) {
            const end = this.reachable(this.local.x, this.local.z, this.localGoal.x, this.localGoal.z);
            const dx = end.x - this.local.x;
            const dz = end.z - this.local.z;
            const dist = Math.hypot(dx, dz);
            if (dist < 0.03) {
                this.local.x = end.x;
                this.local.z = end.z;
                this.localGoal = null;
            } else {
                const step = Math.min(dist, 2.2 * dt);
                this.local.x += (dx / dist) * step;
                this.local.z += (dz / dist) * step;
                this.local.yaw = Math.atan2(dx, dz);
            }
        }
        const now = performance.now();
        const seen = new Set<number>();
        this.applyCamera();
        for (const entry of entries) {
            seen.add(entry.member);
            const pose = entry.mine ? this.local : this.approach(entry.member, entry.pose, dt);
            const ratio = Number.isFinite(entry.heightRatio) && entry.heightRatio > 0 ? entry.heightRatio : 1;
            const worldH = PORTRAIT_H;
            const worldW = worldH * (500 * ratio) / 1000 * PORTRAIT_WIDEN;
            let slot = this.portraits.get(entry.member);
            if (!slot) {
                const scratch = document.createElement("canvas");
                scratch.width = 250;
                scratch.height = 500;
                const texture = new CanvasTexture(scratch);
                texture.colorSpace = SRGBColorSpace;
                texture.generateMipmaps = false;
                texture.minFilter = LinearFilter;
                texture.magFilter = LinearFilter;
                const geo = new PlaneGeometry(1, 2);
                geo.translate(0, 1, 0);
                const mesh = new Mesh(geo, new MeshBasicMaterial({
                    map: texture,
                    transparent: true,
                    depthWrite: false,
                    depthTest: true,
                    side: DoubleSide,
                }));
                mesh.userData.member = entry.member;
                mesh.userData.canvas = scratch;
                this.people.add(mesh);
                const shadow = new Mesh(this.shadowGeometry, this.shadowMaterial);
                shadow.renderOrder = -1;
                shadow.frustumCulled = false;
                this.shadows.add(shadow);
                slot = { mesh, shadow, texture, scratch, updated: 0, crop: Number.NaN };
                this.portraits.set(entry.member, slot);
            }
            if (slot.updated === 0 || entry.dirty || slot.crop !== entry.yOffset || slot.scratch.width === 0) {
                paintPortrait(slot.scratch, entry.canvas, ratio, entry.yOffset);
                slot.crop = entry.yOffset;
                slot.texture.needsUpdate = true;
                slot.updated = now;
            }
            slot.mesh.position.set(pose.x, BODY_Y, pose.z);
            const centerY = slot.mesh.position.y + worldH / 2;
            if (this.mode === "fixed" && !entry.mine) {
                const ahead = Math.hypot(this.camera.position.x - this.local.x, this.camera.position.z - this.local.z);
                const dist = Math.max(ahead, 0.5);
                slot.mesh.lookAt(pose.x + Math.sin(FIXED_YAW) * dist, centerY, pose.z + Math.cos(FIXED_YAW) * dist);
            } else {
                slot.mesh.lookAt(this.camera.position.x, centerY, this.camera.position.z);
            }
            const lean = this.mode === "fixed" ? this.pitch : 0;
            if (lean !== 0) slot.mesh.rotateX(-lean);
            slot.mesh.scale.set(worldW, worldH / 2, 1);
            slot.mesh.userData.halfW = worldW / 2;
            slot.mesh.userData.height = worldH;
            const diameter = Math.max(0.28, bodyWidth(ratio) * 0.85);
            slot.shadow.position.set(pose.x, GROUND_Y, pose.z);
            slot.shadow.scale.set(diameter, 1, diameter);
        }
        for (const [member, slot] of this.portraits) {
            if (seen.has(member)) continue;
            slot.mesh.geometry.dispose();
            (slot.mesh.material as MeshBasicMaterial).dispose();
            slot.texture.dispose();
            slot.mesh.removeFromParent();
            slot.shadow.removeFromParent();
            this.portraits.delete(member);
        }
    }

    private readonly remote = new Map<number, ScenePose>();

    /** 把没存过位置的人直接放到新的排队点，不再慢慢走过去。 */
    snapPerson(member: number, pose: ScenePose): void {
        this.remote.set(member, { x: pose.x, y: 0, z: pose.z, yaw: pose.yaw });
    }

    private approach(member: number, pose: ScenePose, dt: number): ScenePose {
        const current = this.remote.get(member) ?? { ...pose };
        const dx = pose.x - current.x;
        const dz = pose.z - current.z;
        const dist = Math.hypot(dx, dz);
        if (dist > 4 || dist < 0.02) {
            current.x = pose.x;
            current.z = pose.z;
        } else {
            const step = Math.min(dist, 2.2 * dt);
            current.x += (dx / dist) * step;
            current.z += (dz / dist) * step;
        }
        current.yaw = pose.yaw;
        this.remote.set(member, current);
        return current;
    }

    /** 播放时的悬浮提示：地上是前往的虚线，角色是热区虚线框。 */
    showHover(hit: WalkHit | null): void {
        this.moveLine.visible = false;
        this.goalRing.visible = false;
        this.focusBox.visible = false;
        const goal = this.localGoal;
        const aimed = !goal && hit?.kind === "ground" && hit.point
            ? this.reachable(this.local.x, this.local.z, hit.point.x, hit.point.z)
            : null;
        const target = goal ?? aimed;
        if (target) {
            const positions = this.moveLine.geometry.getAttribute("position") as Float32BufferAttribute;
            positions.setXYZ(0, this.local.x, GROUND_Y, this.local.z);
            positions.setXYZ(1, target.x, GROUND_Y, target.z);
            positions.needsUpdate = true;
            this.moveLine.computeLineDistances();
            this.moveLine.visible = true;
            this.goalRing.position.set(target.x, GROUND_Y, target.z);
            this.goalRing.visible = true;
        }
        if (goal || hit?.kind !== "person" || hit.member == null) return;
        const slot = this.portraits.get(hit.member);
        if (!slot) return;
        const local = [
            new Vector3(-0.5, 0, 0),
            new Vector3(0.5, 0, 0),
            new Vector3(0.5, 2, 0),
            new Vector3(-0.5, 2, 0),
        ];
        const positions = this.focusBox.geometry.getAttribute("position") as Float32BufferAttribute;
        local.forEach((point, index) => {
            slot.mesh.localToWorld(point);
            positions.setXYZ(index, point.x, point.y, point.z);
        });
        positions.setXYZ(4, local[0].x, local[0].y, local[0].z);
        positions.needsUpdate = true;
        this.focusBox.computeLineDistances();
        this.focusBox.visible = true;
    }

    render(blit: boolean): void {
        this.applyCamera();
        this.renderer.render(this.scene, this.camera);
        if (!blit || !MainCanvas) return;
        MainCanvas.drawImage(this.renderer.domElement, 0, 0, 1000, 1000);
    }

    portraitRect(member: number): PortraitRect | null {
        const slot = this.portraits.get(member);
        if (!slot) return null;
        const height = slot.mesh.userData.height as number;
        const top = new Vector3(0, height, 0).applyQuaternion(slot.mesh.quaternion).add(slot.mesh.position);
        const a = top.project(this.camera);
        const b = slot.mesh.position.clone().project(this.camera);
        if (a.z > 1 || b.z > 1) return null;
        const centerX = (a.x * 0.5 + 0.5) * 1000;
        const y = (-a.y * 0.5 + 0.5) * 1000;
        const y2 = (-b.y * 0.5 + 0.5) * 1000;
        const zoom = (y2 - y) / 1000;
        if (!Number.isFinite(zoom) || zoom <= 0.02) return null;
        return { x: centerX - 250 * zoom, y, zoom };
    }

    pick(ndcX: number, ndcY: number): WalkHit | null {
        this.raycaster.setFromCamera(new Vector2(ndcX, ndcY), this.camera);
        const people = this.raycaster.intersectObjects(this.people.children, false);
        for (const hit of people) {
            if (this.opaque(hit.object, hit.uv)) {
                return { kind: "person", member: hit.object.userData.member as number, point: hit.point };
            }
        }
        const list = this.fallback.visible ? [this.fallback, ...this.surfaces] : this.surfaces;
        const hits = this.raycaster.intersectObjects(list, true);
        for (const hit of hits) {
            const role = this.roleOf(hit.object);
            if (role === "prop") continue;
            if (role === "byNormal") {
                const normal = hit.face?.normal.clone();
                if (!normal) continue;
                normal.transformDirection(hit.object.matrixWorld);
                return normal.y > 0.7 ? { kind: "ground", point: hit.point } : { kind: "wall" };
            }
            if (role === "ground") return { kind: "ground", point: hit.point };
            if (role === "wall") return { kind: "wall" };
        }
        return null;
    }

    pickNode(ndcX: number, ndcY: number): string | null {
        this.raycaster.setFromCamera(new Vector2(ndcX, ndcY), this.camera);
        const hits = this.raycaster.intersectObjects(this.content.children, true);
        for (const hit of hits) {
            let obj: Object3D | null = hit.object;
            while (obj) {
                if (typeof obj.userData.nodeId === "string") return obj.userData.nodeId;
                obj = obj.parent;
            }
        }
        return null;
    }

    /** 从脚下水平射向目标。墙和陡面挡住时，停在障碍前面。 */
    reachable(x0: number, z0: number, x1: number, z1: number): { x: number; z: number } {
        const dx = x1 - x0;
        const dz = z1 - z0;
        const dist = Math.hypot(dx, dz);
        if (dist < 0.001) return { x: x1, z: z1 };
        const previousFar = this.raycaster.far;
        this.raycaster.set(new Vector3(x0, 0.4, z0), new Vector3(dx / dist, 0, dz / dist));
        this.raycaster.far = dist;
        const hits = this.raycaster.intersectObjects(this.surfaces, true);
        this.raycaster.far = previousFar;
        const hit = hits.find((item) => item.distance > 0.02 && this.blocksWalk(item.object, item.face?.normal));
        if (!hit) return { x: x1, z: z1 };
        const travel = Math.max(0, hit.distance - 0.28);
        return { x: x0 + (dx / dist) * travel, z: z0 + (dz / dist) * travel };
    }

    private blocksWalk(obj: Object3D, faceNormal: Vector3 | undefined): boolean {
        const role = this.roleOf(obj);
        if (role === "wall") return true;
        if (role !== "byNormal" || !faceNormal) return false;
        const normal = faceNormal.clone().transformDirection(obj.matrixWorld);
        return normal.y <= 0.7;
    }

    private floorY(x: number, z: number): number | null {
        const previousFar = this.raycaster.far;
        this.raycaster.set(new Vector3(x, 30, z), new Vector3(0, -1, 0));
        this.raycaster.far = 60;
        const list = this.fallback.visible ? [this.fallback, ...this.surfaces] : this.surfaces;
        const hits = this.raycaster.intersectObjects(list, true);
        this.raycaster.far = previousFar;
        for (const hit of hits) {
            const role = this.roleOf(hit.object);
            if (role === "ground") return hit.point.y;
            if (role !== "byNormal" || !hit.face) continue;
            const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
            if (normal.y > 0.7) return hit.point.y;
        }
        return null;
    }

    private spawnOnFloor(): boolean {
        const area = this.spawnArea;
        if (!area) return true;
        this.marker.updateMatrixWorld(true);
        const center = new Vector3();
        let minY = Number.POSITIVE_INFINITY;
        let maxY = Number.NEGATIVE_INFINITY;
        for (const x of [-0.5, 0.5]) {
            for (const y of [0, 1]) {
                for (const z of [-0.5, 0.5]) {
                    const corner = new Vector3(x, y, z).applyMatrix4(this.marker.matrixWorld);
                    center.add(corner);
                    minY = Math.min(minY, corner.y);
                    maxY = Math.max(maxY, corner.y);
                }
            }
        }
        center.multiplyScalar(1 / 8);
        const floor = this.floorY(center.x, center.z);
        return floor != null && floor >= minY - 0.2 && floor <= maxY + 0.2;
    }

    walkableAt(x: number, z: number): boolean {
        if (this.fallback.visible) return Math.abs(x) <= 5 && Math.abs(z) <= 5;
        if (this.roomBoxAtOrigin() && pointOnFloor(x, z)) return true;
        const origin = new Vector3(x, 6, z);
        this.raycaster.set(origin, new Vector3(0, -1, 0));
        const hits = this.raycaster.intersectObjects(this.surfaces, true);
        return hits.some((hit) => {
            const role = this.roleOf(hit.object);
            if (role === "ground") return true;
            if (role !== "byNormal" || !hit.face) return false;
            const normal = hit.face.normal.clone().transformDirection(hit.object.matrixWorld);
            return normal.y > 0.7;
        });
    }

    private roomBoxAtOrigin(): boolean {
        const box = [...this.nodes.values()].find((obj) => obj.userData.kind === "roomBox");
        if (!box || box.parent !== this.content) return false;
        const near = (value: number, expected: number) => Math.abs(value - expected) < 1e-3;
        return near(box.position.x, 0) && near(box.position.y, 0) && near(box.position.z, 0)
            && near(box.rotation.x, 0) && near(box.rotation.y, 0) && near(box.rotation.z, 0)
            && near(box.scale.x, 1) && near(box.scale.y, 1) && near(box.scale.z, 1);
    }

    private roleOf(obj: Object3D): NodeRole | null {
        let current: Object3D | null = obj;
        while (current) {
            const role = current.userData.role as NodeRole | undefined;
            if (role) return role;
            current = current.parent;
        }
        return null;
    }

    private opaque(obj: Object3D, uv: Vector2 | undefined): boolean {
        const canvas = obj.userData.canvas as HTMLCanvasElement | undefined;
        if (!canvas || !uv) return true;
        try {
            const ctx = canvas.getContext("2d", { willReadFrequently: true });
            if (!ctx) return true;
            const px = Math.min(canvas.width - 1, Math.max(0, Math.floor(uv.x * canvas.width)));
            const py = Math.min(canvas.height - 1, Math.max(0, Math.floor((1 - uv.y) * canvas.height)));
            return ctx.getImageData(px, py, 1, 1).data[3] > ALPHA;
        } catch {
            return true;
        }
    }

    private addNode(node: SceneNode, generation: number, lit: boolean): void {
        if (node.kind === "skybox") {
            if (!node.url) return;
            const group = new Group();
            group.userData.nodeId = node.id;
            group.userData.kind = "skybox";
            this.content.add(group);
            this.nodes.set(node.id, group);
            this.loader.load(onlineAsset(node.url), (texture) => {
                if (generation !== this.loadGeneration) {
                    texture.dispose();
                    return;
                }
                texture.colorSpace = SRGBColorSpace;
                texture.mapping = EquirectangularReflectionMapping;
                if (this.sky && this.sky !== texture) this.sky.dispose();
                this.sky = texture;
                this.scene.background = texture;
                this.scene.backgroundRotation.set(0, node.rotation.y, 0);
            }, undefined, () => this.status("天空盒加载失败，需要全景图允许跨域"));
            return;
        }
        if (node.kind === "roomBox") {
            if (!node.url) return;
            const group = new Group();
            group.userData.nodeId = node.id;
            group.userData.kind = "roomBox";
            this.content.add(group);
            this.nodes.set(node.id, group);
            this.loader.load(onlineAsset(node.url), (texture) => {
                if (generation !== this.loadGeneration) {
                    texture.dispose();
                    return;
                }
                for (const mesh of buildRoomBox(node, texture)) {
                    mesh.userData.nodeId = node.id;
                    group.add(mesh);
                    this.surfaces.push(mesh);
                }
            }, undefined, () => this.status("背景图加载失败，需要图片允许跨域"));
            return;
        }
        if (node.kind === "mesh") {
            this.addMesh(node, generation, lit);
            return;
        }
        if (node.kind === "light") {
            this.addLamp(node);
            return;
        }
        const group = new Group();
        group.userData.nodeId = node.id;
        group.userData.kind = node.kind;
        group.userData.role = node.role;
        group.position.set(node.position.x, node.position.y, node.position.z);
        group.rotation.set(node.rotation.x, node.rotation.y, node.rotation.z);
        group.scale.set(node.scale.x, node.scale.y, node.scale.z);
        this.content.add(group);
        this.nodes.set(node.id, group);
        if (node.role === "ground" || node.role === "wall" || node.role === "byNormal") this.surfaces.push(group);
        if (node.kind === "image") {
            if (!node.url) return;
            this.loader.load(onlineAsset(node.url), (texture) => {
                if (generation !== this.loadGeneration) {
                    texture.dispose();
                    return;
                }
                texture.colorSpace = SRGBColorSpace;
                const geo = new PlaneGeometry(1.2, 1.6);
                if (node.role === "ground") geo.rotateX(-Math.PI / 2);
                else geo.translate(0, 0.8, 0);
                const mesh = new Mesh(geo, this.surfaceMaterial(node, lit, texture));
                mesh.userData.role = node.role;
                mesh.userData.nodeId = node.id;
                group.userData.body = mesh;
                group.add(mesh);
            }, undefined, () => this.status("图片加载失败，需要图片允许跨域"));
            return;
        }
        this.gltf.load(onlineAsset(node.url), (gltf) => {
            if (generation !== this.loadGeneration) return;
            gltf.scene.traverse((obj) => {
                obj.userData.role = node.role;
                obj.userData.nodeId = node.id;
            });
            if (!lit) useUnlit(gltf.scene);
            group.add(gltf.scene);
        }, undefined, () => this.status("模型加载失败，只接受允许跨域的 glTF / GLB"));
    }

    private addMesh(node: SceneNode, generation: number, lit: boolean): void {
        const group = new Group();
        group.userData.nodeId = node.id;
        group.userData.kind = "mesh";
        group.userData.role = node.role;
        const shape = node.shape ?? "box";
        const geometry = shape === "sphere" ? new SphereGeometry(0.5, 24, 16)
            : shape === "plane" ? new PlaneGeometry(1, 1)
            : new BoxGeometry(1, 1, 1);
        const surface = this.surfaceMaterial(node, lit, null);
        const mesh = new Mesh(geometry, surface);
        mesh.userData.role = node.role;
        mesh.userData.nodeId = node.id;
        group.userData.body = mesh;
        group.add(mesh);
        this.content.add(group);
        this.nodes.set(node.id, group);
        if (node.role === "ground" || node.role === "wall" || node.role === "byNormal") this.surfaces.push(mesh);
        if (!node.url) return;
        this.loader.load(onlineAsset(node.url), (texture) => {
            if (generation !== this.loadGeneration) {
                texture.dispose();
                return;
            }
            texture.colorSpace = SRGBColorSpace;
            surface.map = texture;
            surface.needsUpdate = true;
        }, undefined, () => this.status("贴图加载失败，需要图片允许跨域"));
    }

    private surfaceMaterial(node: SceneNode, lit: boolean, map: Texture | null): MeshBasicMaterial | MeshStandardMaterial {
        const material = node.material ?? (node.kind === "image" ? defaultImageMaterial() : defaultMaterial());
        const side = node.kind === "image" || node.shape === "plane" ? DoubleSide : FrontSide;
        const transparent = node.kind === "image";
        if (!lit) {
            return new MeshBasicMaterial({
                map,
                color: material.color,
                side,
                transparent,
                depthTest: true,
                depthWrite: !transparent,
                toneMapped: false,
            });
        }
        return new MeshStandardMaterial({
            map,
            color: material.color,
            roughness: material.roughness,
            metalness: material.metalness,
            emissive: material.emissive,
            side,
            transparent,
            depthTest: true,
            depthWrite: !transparent,
        });
    }

    private addLamp(node: SceneNode): void {
        const group = new Group();
        group.userData.nodeId = node.id;
        group.userData.kind = "light";
        group.userData.role = "prop";
        const color = node.color ?? "#ffffff";
        const type = node.light ?? "point";
        const lamp = type === "directional" ? new DirectionalLight(color, node.intensity ?? 2)
            : type === "spot" ? new SpotLight(color, node.intensity ?? 12)
            : new PointLight(color, node.intensity ?? 8);
        if (lamp instanceof DirectionalLight || lamp instanceof SpotLight) {
            lamp.target.position.set(0, -1, 0);
            group.add(lamp.target);
        }
        if (lamp instanceof SpotLight) {
            lamp.angle = node.angle ?? Math.PI / 6;
            lamp.penumbra = 0.25;
            lamp.distance = node.distance ?? 8;
        }
        if (lamp instanceof PointLight) lamp.distance = node.distance ?? 0;
        group.add(lamp);
        group.userData.lamp = lamp;
        const marker = new Mesh(
            type === "point" ? new SphereGeometry(0.08, 12, 8) : new ConeGeometry(0.07, 0.2, 8),
            new MeshBasicMaterial({ color, depthTest: false, transparent: true, opacity: 0.95 }),
        );
        if (type !== "point") marker.geometry.rotateX(Math.PI);
        marker.userData.nodeId = node.id;
        group.userData.marker = marker;
        group.add(marker);
        this.content.add(group);
        this.nodes.set(node.id, group);
    }

    private faceImage(node: SceneNode, obj: Object3D): void {
        if (node.kind !== "image" || node.role === "ground") return;
        const facing = node.facing === "camera" || node.facing === "upright" || node.facing === "plane"
            ? node.facing
            : node.billboard ? "camera" : "plane";
        if (facing === "plane") return;
        this.facePoint.set(
            this.camera.position.x,
            facing === "upright" ? obj.position.y : this.camera.position.y,
            this.camera.position.z,
        );
        if (this.facePoint.distanceToSquared(obj.position) < 0.0025) return;
        obj.lookAt(this.facePoint);
    }

    private applyLook(node: SceneNode, obj: Object3D): void {
        const body = obj.userData.body as Mesh | undefined;
        const surface = body?.material;
        if ((node.kind === "mesh" || node.kind === "image") && node.material) {
            if (surface instanceof MeshStandardMaterial) {
                surface.color.set(node.material.color);
                surface.emissive.set(node.material.emissive);
                surface.roughness = node.material.roughness;
                surface.metalness = node.material.metalness;
            } else if (surface instanceof MeshBasicMaterial) {
                surface.color.set(node.material.color);
            }
        }
        const lamp = obj.userData.lamp as DirectionalLight | PointLight | SpotLight | undefined;
        if (node.kind === "light" && lamp) {
            lamp.color.set(node.color ?? "#ffffff");
            lamp.intensity = node.intensity ?? lamp.intensity;
            if (lamp instanceof PointLight || lamp instanceof SpotLight) lamp.distance = node.distance ?? 0;
            if (lamp instanceof SpotLight) lamp.angle = node.angle ?? lamp.angle;
        }
        const marker = obj.userData.marker as Mesh | undefined;
        const markerMaterial = marker?.material;
        if (markerMaterial instanceof MeshBasicMaterial && node.color) markerMaterial.color.set(node.color);
    }

    private clear(group: Group): void {
        const textures = new Set<Texture>();
        for (const child of [...group.children]) {
            child.traverse((obj) => {
                const mesh = obj as Mesh;
                if (mesh.geometry) mesh.geometry.dispose();
                const mats = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
                for (const mat of mats) {
                    if ("map" in mat && mat.map instanceof Texture) textures.add(mat.map);
                    mat.dispose();
                }
            });
            group.remove(child);
        }
        for (const texture of textures) texture.dispose();
    }

    private clearSky(): void {
        if (this.sky) {
            this.sky.dispose();
            this.sky = null;
        }
        this.scene.background = this.skyColor;
        this.scene.backgroundRotation.set(0, 0, 0);
    }
}
