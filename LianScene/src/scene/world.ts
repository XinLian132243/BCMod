import {
    AmbientLight,
    Box3,
    Matrix4,
    Quaternion,
    BoxGeometry,
    BufferGeometry,
    CanvasTexture,
    Clock,
    Color,
    ConeGeometry,
    DirectionalLight,
    DoubleSide,
    FrontSide,
    BackSide,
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
    OrthographicCamera,
    PerspectiveCamera,
    PlaneGeometry,
    PointLight,
    Raycaster,
    Scene,
    CircleGeometry,
    ShaderMaterial,
    SphereGeometry,
    SpotLight,
    SRGBColorSpace,
    Texture,
    Vector2,
    Vector3,
    WebGLRenderer,
    WebGLRenderTarget,
} from "three";
import { TransformControls } from "three/addons/controls/TransformControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { onlineAsset, sameAsset } from "../assetUrl";
import { addTrustedHost, mayDownload, trustDomain } from "../sync/hostTrust";
import { ImageLibrary, sceneImages, type ImageAssetItem } from "./imageAssets";
import { ImageHotspot } from "./hotspot";
import { FlatLayer, type FlatCrop, type FlatViewPort } from "./flatLayer";
import { PostPass } from "./postPass";
import { kindLabel, t } from "../locale";
import { scriptPointer } from "../document/scripts";
import { decomposeMatrix } from "../document/transform";
import { modeOf } from "./modes";
import { defaultTextLook, drawTextPlate, plateAspect, textKey } from "./textPlate";
import { sceneModeOf } from "./modes";
import { applyShaderParams, BACKDROP_RESERVED, bindingKey, ENV_RESERVED, ENV_VERTEX, ensureUv, OBJECT_RESERVED, OBJECT_VERTEX, shaderDecls, writeTime } from "./shaderPlate";
import { BACKDROP_FRAGMENT, BASE_CAMERA_FAR, BODY_Y, FLOOR_D, pointInPoly, PORTRAIT_H, ROOM_FOCUS_Y, ROOM_RADIUS, buildRoomBox, cameraFarFor, cameraNearFor, cameraScaleOf, farBackdrop, filmBounds, filmFocus, filmFrame, filmWindow, floorGridWorld, gridEntrance, gridFootprint, gridShift, referenceCamera, referencePose, syncBackdrop, type BackdropLock, type FilmFrame, type RoomMark } from "./roomBox";
import { PORTRAIT_CANVAS_H, PORTRAIT_CANVAS_W, portraitWorldSize } from "./portraitDraw";
import { LEASH_RANGE, clampToLeash } from "../sync/leash";
import { clampFarDistance, DEFAULT_FIXED_PITCH, DEFAULT_FOV, defaultImageMaterial, defaultMaterial, FIXED_PITCH_MAX, FIXED_PITCH_MIN, FOV_MAX, FOV_MIN, isEntityKind, isLockedBackdrop, isRoomKind, PITCH_MAX, PITCH_MIN, type NodeRole, type SceneData, type SceneMode, type SceneNode, type ScenePose, type SceneSpawn, type ShaderParam, type Vec3 } from "../types";
/** 阴影和移动落点贴在地面上，不跟着人物下压。 */
const GROUND_Y = 0.02;
/** 基础步行速度，米/秒。 */
export const WALK_SPEED = 2;
/** 拘束缓慢时的步行速度，米/秒。 */
export const SLOW_WALK_SPEED = 0.5;

/** 自己走路受拘束倍率影响。移动TA 等外来指令按最高步行速度。 */
export function localWalkSpeed(walkScale: number, maxSpeed: boolean): number {
    return maxSpeed ? WALK_SPEED : WALK_SPEED * walkScale;
}
/** 固定视角从开口一侧看向远处墙面。朝向锁住，只在左右轻轻跟着人。 */
const FIXED_YAW = 0;

function groundRing(): LineLoop {
    const points: Vector3[] = [];
    const steps = 40;
    const radius = 0.22;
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

/** 圈中间的叉。走不动时画它，连线不画。 */
function groundCross(): LineSegments {
    const arm = 0.16;
    const geometry = new BufferGeometry().setFromPoints([
        new Vector3(-arm, 0, -arm), new Vector3(arm, 0, arm),
        new Vector3(-arm, 0, arm), new Vector3(arm, 0, -arm),
    ]);
    const cross = new LineSegments(geometry, new LineBasicMaterial({
        color: "#ff8a8a",
        depthTest: false,
        transparent: true,
    }));
    cross.frustumCulled = false;
    cross.renderOrder = 5;
    cross.visible = false;
    return cross;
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

/** 身子按 BC 标准 500 像素宽落在 1000 像素立绘窗口里。第三方加宽画布只扩两侧，阴影不跟着变宽。 */
function bodyWidth(unitH: number): number {
    return unitH * (PORTRAIT_CANVAS_W / PORTRAIT_CANVAS_H);
}

/** 立绘落脚点离画布底边的像素。按逻辑中心 500px 身体中部扫描，避免第三方加宽画布后扫到两侧衣摆。 */
function footInset(canvas: HTMLCanvasElement): number {
    const ctx = canvas.getContext("2d");
    if (!ctx || canvas.width < 1 || canvas.height < 1) return 0;
    const bodySpan = Math.min(canvas.width, Math.max(1, Math.round(canvas.height * (PORTRAIT_CANVAS_W / PORTRAIT_CANVAS_H) * 0.3)));
    const center = Math.floor(canvas.width / 2);
    const x0 = Math.max(0, center - Math.floor(bodySpan / 2));
    const x1 = Math.min(canvas.width, x0 + bodySpan);
    if (x1 <= x0) return 0;
    try {
        const data = ctx.getImageData(x0, 0, x1 - x0, canvas.height).data;
        const row = x1 - x0;
        for (let y = canvas.height - 1; y >= 0; y--) {
            for (let x = 0; x < row; x++) {
                if (data[(y * row + x) * 4 + 3] > 16) return canvas.height - 1 - y;
            }
        }
    } catch {
        return 0;
    }
    return 0;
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

interface ModelLoad {
    url: string;
    label: string;
    state: ImageAssetItem["state"];
    generation: number;
    group: Group;
    role: NodeRole;
    nodeId: string;
    unlit: boolean;
    token: number;
}

interface ModelState {
    url: string;
    label: string;
    state: ImageAssetItem["state"] | "idle";
    token: number;
    needed: boolean;
}

export class SceneWorld {
    readonly renderer: WebGLRenderer;
    private readonly flat = new FlatLayer();
    private readonly post = new PostPass();
    private frame: SceneData | null = null;
    readonly scene = new Scene();
    readonly camera = new PerspectiveCamera(50, 1, 0.1, 80);
    readonly raycaster = new Raycaster();

    private readonly clock = new Clock();
    private readonly content = new Group();
    private readonly people = new Group();
    private readonly shadows = new Group();
    private readonly images = new ImageLibrary();
    private imageWatchKey = "";
    get assetRevision(): number {
        return this.images.revision;
    }
    private readonly gltf = new GLTFLoader();
    private readonly modelLoads: ModelLoad[] = [];

    /** 脚本界面用的图。走同一条图片下载，不另开地址。 */
    uiPicture(url: string): { state: "loading" | "ready" | "failed" | "blocked"; image: CanvasImageSource | null } {
        return this.images.picture(url, "界面");
    }

    rememberUiImages(urls: string[]): void {
        this.images.remember(urls.filter((url) => url.trim()).map((url) => ({ url, label: "界面" })));
    }
    private readonly modelStates: ModelState[] = [];
    private readonly portraits = new Map<number, { mesh: Mesh; shadow: Mesh; texture: CanvasTexture; canvas: HTMLCanvasElement; updated: number; texSize: string; hotspot: ImageHotspot; footInset: number }>();
    private readonly nodes = new Map<string, Object3D>();
    private readonly surfaces: Object3D[] = [];
    private fallback: Mesh;
    private readonly spawnFill: MeshBasicMaterial;
    private readonly spawnMesh: Mesh;
    private readonly spawnLines: LineSegments;
    private readonly spawnUnit: BufferGeometry;
    private readonly spawnUnitEdge: BufferGeometry;
    private readonly spawnEdge: LineBasicMaterial;
    private marker: Group;
    private spawnArea: SceneSpawn | null = null;
    private readonly moveLine: Line;
    private readonly goalRing: LineLoop;
    private readonly goalCross: LineSegments;
    /** 自己现在走不动。落点只画圈加叉，不画连线。 */
    walkBlocked = false;
    private readonly focusOutline: Mesh;
    private readonly focusTexture: CanvasTexture;
    private readonly entityOutline: Mesh;
    private readonly entityTexture: CanvasTexture;
    private readonly entityHotspot = new ImageHotspot();
    private readonly entityMask = document.createElement("canvas");
    private readonly maskTarget = new WebGLRenderTarget(512, 512);
    private readonly overlayScene = new Scene();
    private readonly overlayCamera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    private overlayMesh: Mesh;
    private focusSolid: string | null = null;
    private solidStamp = 0;
    private transform: TransformControls;
    private transformDragging = false;
    private gizmoDragged = false;
    private selectedId: string | null = null;
    private readonly floorGrid: LineSegments;
    private floorGridStamp = "";
    private builtKey = "";
    private hierarchyKey = "";
    private loadGeneration = 0;
    private sky: Texture | null = null;
    private readonly skyColor = new Color("#9bb0c4");
    private readonly envBlank = new MeshBasicMaterial();
    private readonly envMesh: Mesh;
    private envMaterial: ShaderMaterial | null = null;
    private envSource = "";
    private envMapKey = "";
    private envWatch = false;
    private envFailed = false;
    private readonly flatCanvas = document.createElement("canvas");
    private readonly flatCtx = this.flatCanvas.getContext("2d");
    private readonly objectShaders = new Set<ShaderMaterial>();
    private readonly shaderLabels = new Map<string, string>();
    private readonly ambient: AmbientLight;
    private readonly sun: DirectionalLight;
    private readonly shadowMaterial: MeshBasicMaterial;
    private readonly shadowGeometry: CircleGeometry;
    private onTransform: TransformHandler | null = null;
    private onDrag: ((dragging: boolean) => void) | null = null;
    private status: (text: string) => void = () => {};

    yaw = 0;
    pitch = 0.42;
    radius = ROOM_RADIUS;
    private mode: SceneMode = "free";
    private roomPitch = DEFAULT_FIXED_PITCH;
    private roomFov = DEFAULT_FOV;
    /** 固定视角滚轮。1 是整幅画面，更小是放大。 */
    private viewZoom = 1;
    private focusMember: number | null = null;
    private hoverPerson: number | null = null;
    private focusNodeId: string | null = null;
    private listFocus: { member: number; x: number; z: number; height: number } | null = null;
    private editing = false;
    private locked = false;
    /** 编辑时中键拖动的取景中心，不跟着角色。 */
    private editX = 0;
    private editY = 0;
    /** 当前从配置画面上取的那一块。 */
    private film: FilmFrame = { zoom: 1, x: 0, y: 0 };
    private roomLimit = 0.4;
    private floorPoly: { x: number; z: number }[] = [];
    /** 固定视角地面的四个角。出生点矩形按这张透视格来铺。 */
    private groundMark: RoomMark | null = null;
    private groundAspect = 1;
    private spawnStamp = "";
    readonly target = new Vector3(0, 1.1, 0);
    private readonly focus = new Vector3();
    private readonly facePoint = new Vector3();
    private readonly faceTurn = new Quaternion();
    private readonly desired = new Vector3();
    private readonly camDir = new Vector3();
    dragged = false;

    local: ScenePose = { x: 0, y: 0, z: FLOOR_D / 2 - 0.6, yaw: Math.PI };
    localGoal: ScenePose | null = null;
    /** 走路速度倍率。房间按拘束限制时，缓慢状态下降到 0.5 m/s。 */
    walkScale = 1;
    /** 移动TA 等外来走路指令不受拘束减速，按最高速度走。 */
    walkMaxSpeed = false;
    /** 牵着自己的人的落脚点。有值时自己走不出牵引距离。 */
    leashAnchor: { x: number; z: number } | null = null;
    /** 正在给自己牵着的人挑落点时，圈心是自己。 */
    placeAnchor: { x: number; z: number } | null = null;
    leashRange = LEASH_RANGE;

    constructor() {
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
        this.spawnUnit = area;
        this.spawnUnitEdge = edge.geometry;
        this.spawnMesh = fill;
        this.spawnLines = edge;
        this.spawnFill = fill.material;
        this.spawnEdge = edge.material as LineBasicMaterial;
        this.marker = new Group();
        this.marker.add(fill, edge);
        this.marker.userData.nodeId = "__spawn";
        this.marker.visible = false;
        this.scene.add(this.marker);

        this.moveLine = dashedLine(2, "#ffe08a", 0.22, 0.14);
        this.goalRing = groundRing();
        this.goalCross = groundCross();
        const outlineCanvas = document.createElement("canvas");
        outlineCanvas.width = 1;
        outlineCanvas.height = 1;
        this.focusTexture = new CanvasTexture(outlineCanvas);
        this.focusTexture.colorSpace = SRGBColorSpace;
        this.focusTexture.generateMipmaps = false;
        this.focusTexture.minFilter = LinearFilter;
        this.focusTexture.magFilter = LinearFilter;
        const outlineGeo = new PlaneGeometry(1, 2);
        outlineGeo.translate(0, 1, 0);
        this.focusOutline = new Mesh(outlineGeo, new MeshBasicMaterial({
            map: this.focusTexture,
            transparent: true,
            depthWrite: false,
            depthTest: false,
            side: DoubleSide,
        }));
        this.focusOutline.visible = false;
        this.focusOutline.raycast = () => {};
        this.focusOutline.renderOrder = 2;
        const entityCanvas = document.createElement("canvas");
        entityCanvas.width = 1;
        entityCanvas.height = 1;
        this.entityTexture = new CanvasTexture(entityCanvas);
        this.entityTexture.colorSpace = SRGBColorSpace;
        this.entityTexture.generateMipmaps = false;
        this.entityTexture.minFilter = LinearFilter;
        this.entityTexture.magFilter = LinearFilter;
        this.entityOutline = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({
            map: this.entityTexture,
            transparent: true,
            depthWrite: false,
            depthTest: false,
            side: DoubleSide,
        }));
        this.entityOutline.visible = false;
        this.entityOutline.raycast = () => {};
        this.entityOutline.renderOrder = 2;
        this.entityOutline.matrixAutoUpdate = false;
        this.overlayMesh = new Mesh(new PlaneGeometry(2, 2), new MeshBasicMaterial({
            map: this.entityTexture,
            transparent: true,
            depthWrite: false,
            depthTest: false,
        }));
        this.overlayMesh.frustumCulled = false;
        this.overlayScene.add(this.overlayMesh);
        this.floorGrid = new LineSegments(new BufferGeometry(), new LineBasicMaterial({
            color: "#78dc8c",
            transparent: true,
            opacity: 0.88,
            depthTest: true,
            depthWrite: false,
        }));
        this.floorGrid.frustumCulled = false;
        this.floorGrid.raycast = () => {};
        this.floorGrid.visible = false;
        this.scene.add(this.moveLine, this.goalRing, this.goalCross, this.focusOutline, this.entityOutline, this.floorGrid);

        const skyShell = new SphereGeometry(1, 64, 48);
        this.envMesh = new Mesh(skyShell, this.envBlank);
        this.envMesh.scale.setScalar(50);
        this.envMesh.frustumCulled = false;
        this.envMesh.renderOrder = -1000;
        this.envMesh.visible = false;
        this.envMesh.raycast = () => {};
        this.scene.add(this.envMesh);

        this.renderer = new WebGLRenderer({ antialias: true, alpha: false, preserveDrawingBuffer: true });
        this.renderer.outputColorSpace = SRGBColorSpace;
        this.renderer.setSize(1000, 1000, false);
        const el = this.renderer.domElement;
        el.style.position = "fixed";
        el.style.zIndex = "20";
        el.style.pointerEvents = "none";
        el.style.visibility = "hidden";
        document.body.appendChild(el);
        this.renderer.debug.onShaderError = (gl, program, vertex, fragment) => {
            const source = gl.getShaderSource(fragment) ?? "";
            const log = [gl.getShaderInfoLog(fragment), gl.getShaderInfoLog(vertex), gl.getProgramInfoLog(program as unknown as WebGLProgram)]
                .filter((item) => item && item.trim())
                .join("\n")
                .trim();
            const line = log.split("\n").map((item) => item.trim()).find(Boolean) ?? t("msg.compileFail");
            if (this.envSource && source.includes(this.envSource)) {
                this.envMesh.visible = false;
                this.envFailed = true;
                this.showBackground();
                this.status(t("msg.envCompile", { line: line.slice(0, 180) }));
                return;
            }
            let label = "";
            let matched = 0;
            for (const [src, name] of this.shaderLabels) {
                if (src.length > matched && source.includes(src)) {
                    matched = src.length;
                    label = name;
                }
            }
            if (label) {
                this.status(t("msg.nodeCompile", { label, line: line.slice(0, 180) }));
                return;
            }
            console.error(log);
        };

        this.transform = new TransformControls(this.camera, el);
        this.transform.setMode("translate");
        this.scene.add(this.transform.getHelper());
        this.transform.addEventListener("dragging-changed", (event) => {
            const dragging = Boolean((event as { value?: boolean }).value);
            this.transformDragging = dragging;
            if (dragging) this.gizmoDragged = true;
            this.onDrag?.(dragging);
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

    setDragHandler(fn: (dragging: boolean) => void): void {
        this.onDrag = fn;
    }

    setLocked(locked: boolean): void {
        this.locked = locked;
        if (locked) this.transform.detach();
    }

    setMode(mode: "translate" | "rotate" | "scale"): void {
        this.transform.setMode(mode);
    }

    setSceneMode(mode: SceneMode): void {
        if (this.mode === mode) return;
        this.mode = mode;
        if (!modeOf(mode).ownsView) return;
        if (!modeOf(mode).orbit) {
            this.yaw = FIXED_YAW;
            this.pitch = DEFAULT_FIXED_PITCH;
        } else {
            this.pitch = 0.42;
            this.camera.fov = this.roomFov;
            this.camera.updateProjectionMatrix();
        }
        this.applyCamera();
    }

    /** 2D 横排不建三维场景，只让图片管线继续下载。 */
    watchScene(data: SceneData): void {
        this.watchSceneImages(data);
        this.modelLoads.length = 0;
        this.applyEnv(data.env, data.envMaps);
    }

    private envReady(): boolean {
        return Boolean(this.envMaterial && !this.envFailed && this.envMesh.visible);
    }

    /** 只画环境天空。背景模式和固定视角共用这一份着色器。 */
    private renderEnvOnly(data: SceneData, width: number, height: number, view?: FlatViewPort): void {
        if (!this.envMaterial) return;
        const hidden: Object3D[] = [];
        for (const child of this.scene.children) {
            if (child === this.envMesh || !child.visible) continue;
            child.visible = false;
            hidden.push(child);
        }
        const envOn = this.envMesh.visible;
        const modeWas = this.mode;
        this.envMesh.visible = true;
        this.mode = "fixed";
        this.pitch = data.pitch ?? DEFAULT_FIXED_PITCH;
        this.roomFov = data.fov ?? DEFAULT_FOV;
        this.camera.fov = this.roomFov;
        this.camera.aspect = width / Math.max(1, height);
        this.applyCamera();
        const elapsed = this.clock.getElapsedTime();
        writeTime(this.envMaterial.uniforms, elapsed);
        const resolution = this.envMaterial.uniforms.uResolution.value as Vector2;
        resolution.set(width, height);
        this.envMaterial.uniforms.uZoom.value = 1;
        (this.envMaterial.uniforms.uCenter.value as Vector2).set(0, 0);
        (this.envMaterial.uniforms.uFocus.value as Vector3).copy(this.focus);
        this.envMesh.position.copy(this.camera.position);
        if (view) {
            this.renderer.setViewport(view.x, view.canvasH - view.y - view.h, view.w, view.h);
            this.renderer.setScissor(view.x, view.canvasH - view.y - view.h, view.w, view.h);
            this.renderer.setScissorTest(true);
        }
        this.renderer.initTexture(this.images.white);
        this.renderer.render(this.scene, this.camera);
        if (view) {
            this.renderer.setScissorTest(false);
            this.renderer.setViewport(0, 0, this.renderer.domElement.width, this.renderer.domElement.height);
            this.renderer.setScissor(0, 0, this.renderer.domElement.width, this.renderer.domElement.height);
        }
        for (const child of hidden) child.visible = true;
        this.envMesh.visible = envOn;
        this.mode = modeWas;
        this.camera.aspect = 1;
    }

    private noteFlatShader(source: string, label: string): void {
        if (source) this.shaderLabels.set(source, label);
    }

    private restoreViewSize(): void {
        if (this.renderer.domElement.width !== 1000 || this.renderer.domElement.height !== 1000) {
            this.renderer.setSize(1000, 1000, false);
        }
    }

    private copyFlat(width: number, height: number): HTMLCanvasElement | null {
        if (!this.flatCtx) return null;
        if (this.flatCanvas.width !== width || this.flatCanvas.height !== height) {
            this.flatCanvas.width = width;
            this.flatCanvas.height = height;
        }
        this.flatCtx.drawImage(this.renderer.domElement, 0, 0, width, height);
        return this.flatCanvas;
    }

    private watchSceneImages(data: SceneData): void {
        const images = sceneImages(data);
        const key = `${(data.textures ?? []).map((item) => `${item.wrap}:${item.url}`).join(",")}|${images.map((item) => item.url).join(",")}`;
        if (key === this.imageWatchKey) return;
        this.imageWatchKey = key;
        this.images.setWraps(data.textures);
        this.images.watch(images);
    }

    /** 保存前把整本房间引用到的图和模型都纳入下载。失败的不自动重下。 */
    watchAssets(scenes: SceneData[] | null): void {
        for (const job of this.modelStates) job.needed = false;
        if (!scenes) return;
        const images: { url: string; label: string }[] = [];
        for (const scene of scenes) {
            for (const item of sceneImages(scene)) {
                if (images.some((found) => sameAsset(found.url, item.url))) continue;
                images.push(item);
            }
            for (const node of scene.nodes) {
                if (node.kind !== "model") continue;
                const url = node.url.trim();
                if (!url) continue;
                this.ensureModel(url, node.name?.trim() || t("kind.model"));
            }
        }
        this.images.remember(images);
    }

    /** 下载管线里还有没成功的图或模型。 */
    assetsPending(): boolean {
        if (this.images.pending()) return true;
        if (this.modelLoads.some((job) => job.generation === this.loadGeneration && job.state !== "ready")) return true;
        return this.modelStates.some((job) => job.needed && job.state !== "ready");
    }

    /** 背景图的宽高比。背景模式新建物品时用它把默认大小换成画面上的正方形。图还没到时当 1。 */
    flatAspect(data: SceneData | null): number {
        const sheet = data?.nodes.find((node) => node.kind === "sheet" && node.url.trim());
        if (!sheet) return 1;
        const image = this.images.current(sheet.url, sheet.name?.trim() || "背景图")?.image as { width?: number; height?: number } | undefined;
        const w = image?.width ?? 0;
        const h = image?.height ?? 0;
        return w > 1 && h > 1 ? w / h : 1;
    }

    /** 背景模式新建物品用：背景宽高比，加上这张图自己的宽高比（已下到时）。 */
    flatShape(data: SceneData | null, url = ""): { aspect: number; image?: number } {
        const shape: { aspect: number; image?: number } = { aspect: this.flatAspect(data) };
        const clean = url.trim();
        if (!clean) return shape;
        const image = this.images.current(clean, clean)?.image as { width?: number; height?: number } | undefined;
        if (image?.width && image.height && image.width > 1 && image.height > 1) shape.image = image.width / image.height;
        return shape;
    }

    /** 背景图还没下到时返回 null。编辑框用这张整图。 */
    flatFrame(data: SceneData): { w: number; h: number } | null {
        return this.prepareFlat(data)?.size ?? null;
    }

    /** 编辑框里的整图。天空、背景和后处理都在同一块 GL 上做完。 */
    paintFlat(data: SceneData): HTMLCanvasElement | null {
        this.shaderLabels.clear();
        const prepared = this.prepareFlat(data);
        if (!prepared) return null;
        const { w, h } = prepared.size;
        if (this.renderer.domElement.width !== w || this.renderer.domElement.height !== h) {
            this.renderer.setSize(w, h, false);
        }
        const canvasHidden = this.renderer.domElement.style.visibility;
        this.renderer.domElement.style.visibility = "hidden";
        if (this.envReady()) this.renderEnvOnly(data, w, h);
        else this.renderer.clear();
        this.flat.draw(this.renderer, !this.envReady());
        this.post.gradeFramebuffer(this.renderer, data, this.images, (text, label) => {
            this.shaderLabels.set(text, label);
        }, this.clock.getElapsedTime());
        const picture = this.copyFlat(w, h);
        this.renderer.domElement.style.visibility = canvasHidden || "hidden";
        this.restoreViewSize();
        return picture;
    }

    /** 播放时把天空和裁好的背景图画进左侧 1000 画布。 */
    paintFlatPlay(
        data: SceneData,
        bounds: { x: number; y: number; w: number; h: number },
        source: [number, number, number, number],
        dest: [number, number, number, number],
        inverted = false,
    ): HTMLCanvasElement | null {
        this.shaderLabels.clear();
        if (!this.prepareFlat(data)) return null;
        this.restoreViewSize();
        const canvasHidden = this.renderer.domElement.style.visibility;
        this.renderer.domElement.style.visibility = "hidden";
        this.renderer.setScissorTest(false);
        this.renderer.clear();
        const row: FlatViewPort = { x: bounds.x, y: bounds.y, w: bounds.w, h: bounds.h, canvasH: 1000 };
        if (this.envReady()) this.renderEnvOnly(data, bounds.w, bounds.h, row);
        const crop: FlatCrop = inverted
            ? { left: source[0], right: source[0] + source[2], top: source[1] + source[3], bottom: source[1] }
            : { left: source[0], right: source[0] + source[2], top: source[1], bottom: source[1] + source[3] };
        const sheet: FlatViewPort = { x: dest[0], y: dest[1], w: dest[2], h: dest[3], canvasH: 1000 };
        this.flat.draw(this.renderer, false, crop, sheet);
        this.renderer.domElement.style.visibility = canvasHidden || "hidden";
        return this.renderer.domElement;
    }

    private prepareFlat(data: SceneData): { size: { w: number; h: number } } | null {
        this.applyEnv(data.env, data.envMaps);
        return this.flat.prepare(data, this.images, (source, label) => this.noteFlatShader(source, label));
    }

    setPitch(pitch: number): void {
        if (!Number.isFinite(pitch)) return;
        const min = this.mode === "fixed" ? FIXED_PITCH_MIN : PITCH_MIN;
        const max = this.mode === "fixed" ? FIXED_PITCH_MAX : PITCH_MAX;
        this.pitch = Math.min(max, Math.max(min, pitch));
        this.applyCamera();
    }

    setFov(fov: number): void {
        if (!Number.isFinite(fov)) return;
        this.roomFov = Math.min(FOV_MAX, Math.max(FOV_MIN, fov));
        if (this.mode !== "fixed" || this.camera.fov === this.roomFov) return;
        this.camera.fov = this.roomFov;
        this.camera.updateProjectionMatrix();
    }

    allowsOrbit(): boolean {
        return modeOf(this.mode).orbit;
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
        stage.style.left = `${rect.left}px`;
        stage.style.top = `${rect.top}px`;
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
        this.focusNodeId = null;
        this.applyCamera();
    }

    /** 名单悬浮时记下要满屏对准的人。传 null 就回到原来的跟随。 */
    setFocusMember(member: number | null): void {
        this.focusMember = member;
        if (member != null) this.focusNodeId = null;
    }

    /** 物品列表对准这个节点。节点还没建好时返回假，下一帧再试。 */
    focusNode(id: string | null): boolean {
        if (!id) {
            this.focusNodeId = null;
            return true;
        }
        if (!this.nodes.has(id)) return false;
        this.focusNodeId = id;
        this.focusMember = null;
        return true;
    }

    clearNodeFocus(): void {
        this.focusNodeId = null;
    }

    dolly(deltaY: number): void {
        this.focusNodeId = null;
        if (this.mode === "fixed") {
            this.viewZoom = Math.min(1, Math.max(0.28, this.viewZoom + deltaY * 0.0012));
            return;
        }
        this.camera.fov = Math.min(FOV_MAX, Math.max(FOV_MIN, this.camera.fov + deltaY * 0.05));
        this.camera.updateProjectionMatrix();
    }

    private applyCamera(): void {
        if (this.mode === "fixed") this.yaw = FIXED_YAW;
        const cp = Math.cos(this.pitch);
        const sp = Math.sin(this.pitch);
        if (this.mode === "fixed") {
            this.frameFixedCamera();
        } else {
            if (this.camera.near !== 0.1 || this.camera.far !== BASE_CAMERA_FAR) {
                this.camera.near = 0.1;
                this.camera.far = BASE_CAMERA_FAR;
            }
            this.focus.set(this.local.x, ROOM_FOCUS_Y, this.local.z);
            this.desired.set(
                this.focus.x + this.radius * Math.sin(this.yaw) * cp,
                this.focus.y + this.radius * sp,
                this.focus.z + this.radius * Math.cos(this.yaw) * cp,
            );
            this.pullCameraInFrontOfWalls();
            this.camera.userData.filmLocked = false;
        }
        this.target.copy(this.focus);
        this.camera.position.copy(this.desired);
        this.camera.lookAt(this.focus);
        this.camera.updateMatrixWorld();
        if (this.camera.view) this.camera.clearViewOffset();
        this.camera.updateProjectionMatrix();
        if (this.mode === "fixed") this.applyFilmFrame();
        else if (!this.applyNodeZoom()) this.applyPortraitZoom();
    }

    private nodeBox(): Box3 | null {
        if (!this.focusNodeId) return null;
        const obj = this.nodes.get(this.focusNodeId);
        if (!obj) return null;
        obj.updateWorldMatrix(true, true);
        const box = new Box3().setFromObject(obj);
        return box.isEmpty() ? null : box;
    }

    /** 固定视角：把物体投到配置画面上，再取一块把它框住。 */
    private nodeFilm(lock: BackdropLock): FilmFrame | null {
        const box = this.nodeBox();
        if (!box) return null;
        const camera = referenceCamera(lock.pitch, lock.fov, lock.scale);
        let minX = 1;
        let maxX = -1;
        let minY = 1;
        let maxY = -1;
        let seen = 0;
        for (const x of [box.min.x, box.max.x]) {
            for (const y of [box.min.y, box.max.y]) {
                for (const z of [box.min.z, box.max.z]) {
                    const point = new Vector3(x, y, z).project(camera);
                    if (!Number.isFinite(point.x) || point.z > 1) continue;
                    minX = Math.min(minX, point.x);
                    maxX = Math.max(maxX, point.x);
                    minY = Math.min(minY, point.y);
                    maxY = Math.max(maxY, point.y);
                    seen += 1;
                }
            }
        }
        if (!seen) return null;
        const span = Math.max(0.08, maxX - minX, maxY - minY);
        const zoom = Math.min(1, Math.max(0.08, span / 1.7));
        const bounds = filmBounds(lock.fit);
        return {
            zoom,
            x: Math.min(bounds.maxX - zoom, Math.max(bounds.minX + zoom, (minX + maxX) / 2)),
            y: Math.min(bounds.maxY - zoom, Math.max(bounds.minY + zoom, (minY + maxY) / 2)),
        };
    }

    /** 自由视角：机位不动，只把画面裁到这个物体上。 */
    private applyNodeZoom(): boolean {
        const box = this.nodeBox();
        if (!box) return false;
        let minX = 1;
        let maxX = -1;
        let minY = 1;
        let maxY = -1;
        let seen = 0;
        for (const x of [box.min.x, box.max.x]) {
            for (const y of [box.min.y, box.max.y]) {
                for (const z of [box.min.z, box.max.z]) {
                    const point = new Vector3(x, y, z).project(this.camera);
                    if (!Number.isFinite(point.x) || point.z > 1) continue;
                    minX = Math.min(minX, point.x);
                    maxX = Math.max(maxX, point.x);
                    minY = Math.min(minY, point.y);
                    maxY = Math.max(maxY, point.y);
                    seen += 1;
                }
            }
        }
        if (!seen) return false;
        const span = Math.max(0.04, maxX - minX, maxY - minY);
        const zoom = Math.min(8, Math.max(1, 1.35 / span));
        const full = 1000;
        const view = full / zoom;
        const px = ((minX + maxX) * 0.25 + 0.5) * full;
        const py = (-(minY + maxY) * 0.25 + 0.5) * full;
        const left = Math.min(full - view, Math.max(0, px - view / 2));
        const top = Math.min(full - view, Math.max(0, py - view / 2));
        this.camera.setViewOffset(full, full, left, top, view, view);
        return true;
    }

    /** 标准 1000px BC 立绘窗口在三维世界中的固定高度（1.75m，对应人均 1.5m~1.7m）。 */
    private bodyHeight(): number {
        return PORTRAIT_H;
    }

    /** 立体机位停在配置时的位置，并按反推的 worldScale 调整相机位置与裁剪面。跟随和放大从配置画面取块。 */
    private frameFixedCamera(): void {
        const board = this.findBackdrop();
        const lock = board?.userData.lock as BackdropLock | undefined;
        const pitch = lock?.pitch ?? this.pitch;
        const fov = lock?.fov ?? this.roomFov;
        const scale = lock?.scale ?? cameraScaleOf(this.groundMark ?? undefined);
        const near = cameraNearFor(scale);
        const far = cameraFarFor(scale);
        if (Math.abs(this.camera.fov - fov) > 0.01) this.camera.fov = fov;
        if (Math.abs(this.camera.near - near) > 1e-4) this.camera.near = near;
        if (Math.abs(this.camera.far - far) > 0.1) this.camera.far = far;
        const height = this.bodyHeight();
        const nodeFilm = lock ? this.nodeFilm(lock) : null;
        if (nodeFilm) {
            this.film = nodeFilm;
            if (this.editing) {
                this.editX = nodeFilm.x;
                this.editY = nodeFilm.y;
                this.viewZoom = nodeFilm.zoom;
            }
        } else if (this.editing && lock) {
            this.film = filmWindow(lock, this.editX, this.editY, this.viewZoom);
            this.editX = this.film.x;
            this.editY = this.film.y;
        } else if (!this.editing && this.listFocus && lock) {
            this.film = filmFocus(lock, this.listFocus.x, this.listFocus.z, this.listFocus.height);
        } else {
            this.film = lock ? filmFrame(lock, this.local.x, this.local.z, height, this.viewZoom) : { zoom: 1, x: 0, y: 0 };
        }
        const pose = referencePose(pitch, scale);
        this.focus.copy(pose.focus);
        this.desired.copy(pose.position);
        this.camera.userData.focusPoint = this.focus;
    }

    /** 编辑固定视角时中键拖动画面，不把镜头锁在角色身上。 */
    panEdit(dx: number, dy: number): void {
        if (!this.editing || this.mode !== "fixed") return;
        const zoom = this.film.zoom || 1;
        this.editX -= (dx / 1000) * 2 * zoom;
        this.editY += (dy / 1000) * 2 * zoom;
        this.focusNodeId = null;
    }

    /** 自由视角不挪机位，只把画面裁到这个人身上，让立绘接近满屏。 */
    private applyPortraitZoom(): void {
        const spot = this.listFocus;
        if (!spot) return;
        const slot = this.portraits.get(spot.member);
        if (!slot) return;
        const height = slot.mesh.userData.height as number;
        const lift = typeof slot.mesh.userData.lift === "number" ? slot.mesh.userData.lift : 0;
        const up = new Vector3(0, 1, 0).applyQuaternion(slot.mesh.quaternion);
        const head = up.clone().multiplyScalar(height).add(slot.mesh.position);
        const feet = up.clone().multiplyScalar(lift).add(slot.mesh.position);
        const a = head.project(this.camera);
        const b = feet.project(this.camera);
        if (a.z > 1 || b.z > 1) return;
        const ndcH = Math.abs(a.y - b.y);
        if (ndcH < 0.04) return;
        const zoom = Math.min(8, Math.max(1, 1.65 / ndcH));
        const full = 1000;
        const view = full / zoom;
        const px = ((a.x + b.x) * 0.25 + 0.5) * full;
        const py = (-(a.y + b.y) * 0.25 + 0.5) * full;
        const x = Math.min(full - view, Math.max(0, px - view / 2));
        const y = Math.min(full - view, Math.max(0, py - view / 2));
        this.camera.setViewOffset(full, full, x, y, view, view);
    }

    /** 用同一套视野角把配置画面的一块画满窗口。角色和背景都按最终分辨率重画。 */
    private applyFilmFrame(): void {
        const zoom = this.film.zoom;
        const e = this.camera.projectionMatrix.elements;
        e[0] /= zoom;
        e[5] /= zoom;
        e[8] = this.film.x / zoom;
        e[9] = this.film.y / zoom;
        this.camera.userData.film = this.film;
        this.camera.userData.filmLocked = true;
        this.camera.projectionMatrixInverse.copy(this.camera.projectionMatrix).invert();
    }

    private findBackdrop(): Mesh | null {
        let found: Mesh | null = null;
        this.content.traverse((obj) => {
            const mesh = obj as Mesh;
            if (mesh.isMesh && mesh.userData.backdrop && !mesh.userData.farPlate) found = mesh;
        });
        return found;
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
        if (editing && !this.editing) {
            this.editX = 0;
            this.editY = 0;
            this.viewZoom = 1;
        }
        this.editing = editing;
        this.frame = data;
        this.watchSceneImages(data);
        if (!modeOf(data.mode).ownsView) {
            this.mode = sceneModeOf(data.mode);
            this.groundMark = null;
            this.modelLoads.length = 0;
            this.floorGrid.visible = false;
            this.applyEnv(data.env, data.envMaps);
            return;
        }
        const fixed = data.mode === "fixed";
        this.roomPitch = Math.min(FIXED_PITCH_MAX, Math.max(FIXED_PITCH_MIN, data.pitch ?? DEFAULT_FIXED_PITCH));
        this.roomFov = Math.min(FOV_MAX, Math.max(FOV_MIN, data.fov ?? DEFAULT_FOV));
        if (!fixed) this.groundMark = null;
        this.setSceneMode(fixed ? "fixed" : "free");
        if (fixed) this.setPitch(this.roomPitch);
        const key = JSON.stringify({
            pitch: data.pitch ?? null,
            fov: data.fov ?? null,
            nodes: data.nodes.map((node) => ({
                id: node.id,
                kind: node.kind,
                url: node.url,
                role: node.role,
                corners: node.corners,
                roomScale: node.roomScale,
                nearHeight: node.nearHeight,
                farHeight: node.farHeight,
                blocks: node.blocks,
                frontClosed: node.frontClosed,
                frontColor: node.frontColor,
                shape: node.shape,
                light: node.light,
                materialType: node.materialType,
                farUrl: node.farUrl ?? "",
                parent: node.parent ?? "",
                position: node.position,
                rotation: node.rotation,
                scale: node.scale,
            })),
        });
        const dragging = this.transformDragging || this.transform.dragging;
        const draggingId = dragging
            ? (this.transform.object?.userData.nodeId as string | undefined)
            : undefined;
        if (!draggingId && key !== this.builtKey) {
            this.builtKey = key;
            this.images.resetWaiters();
            // 环境材质不会跟着房间重建拆掉。回调清掉后要重新挂上，否则图下完了窗户仍是白的。
            this.envMapKey = "";
            const generation = ++this.loadGeneration;
            this.transform.detach();
            this.clearSky();
            this.clear(this.content);
            this.nodes.clear();
            this.surfaces.length = 0;
            this.floorPoly = [];
            this.groundMark = null;
            this.spawnStamp = "";
            this.roomLimit = 0.4;
            this.hierarchyKey = "";
            this.modelLoads.length = 0;
            for (const node of data.nodes) this.addNode(node, generation);
        }
        this.applyEnv(data.env, data.envMaps);
        const hasFloor = data.nodes.some((node) => isRoomKind(node.kind) || node.role === "ground" || node.role === "byNormal");
        this.fallback.visible = !hasFloor;
        const hasLights = data.nodes.some((node) => node.kind === "light");
        this.sun.visible = false;
        this.ambient.intensity = hasLights ? 0.35 : 0;
        this.shaderLabels.clear();
        // 先挂好父子，朝向相机这类按世界坐标算的步骤才拿得到父物体。
        this.place(data);
        for (const node of data.nodes) {
            if (node.kind === "skybox") this.scene.backgroundRotation.set(0, node.rotation.y, 0);
            const obj = this.nodes.get(node.id);
            if (!obj || node.id === draggingId) continue;
            this.applyLook(node, obj);
            this.syncShader(node, obj);
            const marker = obj.userData.marker as Object3D | undefined;
            if (marker) marker.visible = editing;
            obj.position.set(node.position.x, node.position.y, node.position.z);
            obj.rotation.set(node.rotation.x, node.rotation.y, node.rotation.z);
            obj.scale.set(node.scale.x, node.scale.y, node.scale.z);
            this.faceImage(node, obj);
            this.syncText(node, obj);
            if (node.kind === "fixedRoom") {
                const distance = clampFarDistance(node.farDistance);
                obj.traverse((child) => {
                    const mesh = child as Mesh;
                    if (mesh.isMesh && mesh.userData.farPlate) mesh.userData.distance = distance;
                });
            }
        }
        const spawn = data.spawn ?? (editing ? this.groundEntrance() : null);
        if (spawn) {
            this.applySpawn(spawn);
            this.marker.visible = editing && this.transform.object === this.marker;
        } else {
            this.spawnArea = null;
            this.marker.visible = false;
            if (this.transform.object === this.marker) this.transform.detach();
        }
        if (editing && !draggingId) this.select(this.selectedId);
        this.syncFloorGrid();
        this.applyEditOcclusion();
    }

    /** 没单独保存入口时，用整块可走地面。固定视角优先包住房间背景的地面网格。 */
    groundEntrance(): SceneSpawn | null {
        if (this.mode === "fixed" && this.groundMark && this.roomBoxAtOrigin()) {
            const grid = gridEntrance(this.groundMark, this.groundAspect);
            if (grid) return grid;
        }
        const bounds = this.groundBounds();
        if (bounds) return bounds;
        if (!this.fallback.visible) return null;
        return {
            x: 0, y: 0, z: 0,
            rotation: { x: 0, y: 0, z: 0 },
            scale: { x: 10, y: 1, z: 10 },
        };
    }

    private groundBounds(): SceneSpawn | null {
        const box = new Box3();
        let hit = false;
        const take = (obj: Object3D) => {
            const mesh = obj as Mesh;
            if (!mesh.isMesh || !mesh.geometry || mesh.userData.block || mesh.userData.backdrop) return;
            if (this.roleOf(mesh) !== "ground") return;
            mesh.updateWorldMatrix(true, false);
            if (!mesh.geometry.boundingBox) mesh.geometry.computeBoundingBox();
            const local = mesh.geometry.boundingBox;
            if (!local) return;
            const world = local.clone().applyMatrix4(mesh.matrixWorld);
            if (!hit) box.copy(world);
            else box.union(world);
            hit = true;
        };
        for (const obj of this.surfaces) obj.traverse(take);
        if (!hit || box.isEmpty()) return null;
        const size = new Vector3();
        const center = new Vector3();
        box.getSize(size);
        box.getCenter(center);
        if (size.x < 0.05 || size.z < 0.05) return null;
        const room = [...this.nodes.values()].some((obj) => isRoomKind(obj.userData.kind));
        return {
            x: center.x,
            y: box.min.y,
            z: center.z,
            rotation: { x: 0, y: room ? Math.PI : 0, z: 0 },
            scale: { x: size.x, y: Math.max(1, size.y), z: size.z },
        };
    }

    select(id: string | null): void {
        this.selectedId = id;
        if (this.locked) {
            this.marker.visible = id === "__spawn";
            this.transform.detach();
            return;
        }
        if (id === "__spawn") {
            this.marker.visible = true;
            if (this.transform.object !== this.marker) this.transform.attach(this.marker);
            return;
        }
        this.marker.visible = false;
        if (!id) {
            this.transform.detach();
            return;
        }
        const obj = this.nodes.get(id);
        if (!obj) {
            this.transform.detach();
            return;
        }
        if (this.transform.object !== obj) this.transform.attach(obj);
    }

    /** 固定视角编辑时画出地面网格。线在地面上，对象挡住后面的线。 */
    private syncFloorGrid(): void {
        const show = this.editing && this.mode === "fixed" && this.groundMark != null;
        if (!show || !this.groundMark) {
            this.floorGrid.visible = false;
            return;
        }
        const mark = this.groundMark;
        const stamp = `${this.groundAspect}|${mark.pitch}|${mark.fov}|${mark.corners.map((point) => `${point.u},${point.v}`).join(";")}`;
        if (stamp !== this.floorGridStamp) {
            this.floorGridStamp = stamp;
            const points = floorGridWorld(mark, this.groundAspect);
            const position = new Float32Array(points.length * 3);
            points.forEach((point, index) => {
                position[index * 3] = point.x;
                position[index * 3 + 1] = GROUND_Y;
                position[index * 3 + 2] = point.z;
            });
            this.floorGrid.geometry.dispose();
            const geometry = new BufferGeometry();
            geometry.setAttribute("position", new Float32BufferAttribute(position, 3));
            this.floorGrid.geometry = geometry;
        }
        const attr = this.floorGrid.geometry.getAttribute("position");
        this.floorGrid.visible = Boolean(attr && attr.count >= 2);
    }

    /** 编辑时让半透明对象也写入深度，网格才能被身体和图片挡住。 */
    private applyEditOcclusion(): void {
        this.content.traverse((obj) => {
            const mesh = obj as Mesh;
            if (mesh.isMesh) this.occludeMesh(mesh);
        });
        this.people.traverse((obj) => {
            const mesh = obj as Mesh;
            if (mesh.isMesh) this.occludeMesh(mesh);
        });
    }

    private occludeMesh(mesh: Mesh): void {
        if (mesh.userData.backdrop || mesh.userData.block || mesh.userData.farPlate) return;
        if (mesh.name === "floor") return;
        const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
        for (const material of list) {
            if (!material) continue;
            if (material.userData.baseDepthWrite == null) material.userData.baseDepthWrite = material.depthWrite;
            if (material.userData.baseAlphaTest == null) material.userData.baseAlphaTest = material.alphaTest;
            const cutout = this.editing && material.transparent;
            material.depthWrite = cutout ? true : Boolean(material.userData.baseDepthWrite);
            material.alphaTest = cutout ? Math.max(0.02, Number(material.userData.baseAlphaTest) || 0) : Number(material.userData.baseAlphaTest) || 0;
        }
    }

    applySpawn(spawn: SceneSpawn): void {
        this.spawnArea = {
            x: spawn.x,
            y: spawn.y,
            z: spawn.z,
            rotation: { x: spawn.rotation.x, y: spawn.rotation.y, z: spawn.rotation.z },
            scale: { x: spawn.scale.x, y: spawn.scale.y, z: spawn.scale.z },
        };
        this.marker.position.set(spawn.x, spawn.y, spawn.z);
        this.marker.rotation.set(spawn.rotation.x, spawn.rotation.y, spawn.rotation.z);
        this.marker.scale.set(spawn.scale.x, spawn.scale.y, spawn.scale.z);
        this.fitSpawn(spawn);
        const onFloor = this.spawnOnFloor();
        this.spawnFill.color.set(onFloor ? "#2f9e62" : "#d24b45");
        this.spawnEdge.color.set(onFloor ? "#d8ffe4" : "#ffd0cc");
    }

    /** 固定视角里，出生点底面按地面网格的透视落下去。自由视角仍是方盒子。 */
    private fitSpawn(spawn: SceneSpawn): void {
        const mark = this.mode === "fixed" ? this.groundMark : null;
        const stamp = mark
            ? `${spawn.x}|${spawn.z}|${spawn.rotation.x}|${spawn.rotation.y}|${spawn.rotation.z}|${spawn.scale.x}|${spawn.scale.z}|${this.groundAspect}|${mark.pitch}|${mark.fov}|${mark.corners.map((point) => `${point.u},${point.v}`).join(";")}`
            : "box";
        if (stamp === this.spawnStamp) return;
        this.spawnStamp = stamp;
        if (!mark) {
            this.useSpawnBox();
            return;
        }
        const quad = gridFootprint(mark, this.groundAspect, spawn.x, spawn.z, spawn.rotation.y, Math.abs(spawn.scale.x) / 2, Math.abs(spawn.scale.z) / 2);
        if (!quad) {
            this.useSpawnBox();
            return;
        }
        this.marker.updateMatrix();
        const inv = this.marker.matrix.clone().invert();
        const positions = new Float32Array(24);
        quad.forEach((point, index) => {
            const local = point.clone().applyMatrix4(inv);
            positions[index * 3] = local.x;
            positions[index * 3 + 1] = 0;
            positions[index * 3 + 2] = local.z;
            positions[12 + index * 3] = local.x;
            positions[13 + index * 3] = 1;
            positions[14 + index * 3] = local.z;
        });
        const geo = new BufferGeometry();
        geo.setAttribute("position", new Float32BufferAttribute(positions, 3));
        geo.setIndex([
            0, 2, 1, 0, 3, 2,
            4, 5, 6, 4, 6, 7,
            0, 1, 5, 0, 5, 4,
            1, 2, 6, 1, 6, 5,
            2, 3, 7, 2, 7, 6,
            3, 0, 4, 3, 4, 7,
        ]);
        geo.computeBoundingSphere();
        const oldFill = this.spawnMesh.geometry;
        const oldEdge = this.spawnLines.geometry;
        this.spawnMesh.geometry = geo;
        this.spawnLines.geometry = new EdgesGeometry(geo);
        if (oldFill !== this.spawnUnit) oldFill.dispose();
        if (oldEdge !== this.spawnUnitEdge) oldEdge.dispose();
    }

    private useSpawnBox(): void {
        if (this.spawnMesh.geometry === this.spawnUnit) return;
        this.spawnMesh.geometry.dispose();
        this.spawnLines.geometry.dispose();
        this.spawnMesh.geometry = this.spawnUnit;
        this.spawnLines.geometry = this.spawnUnitEdge;
    }

    /** 按下时如果已经点在句柄上，先记下，避免固定视角松手后又去点选。 */
    noteGizmoPointer(): void {
        if (this.transform.dragging || this.transform.axis) this.gizmoDragged = true;
    }

    /** 刚用控件拖完时，这次松手不要再去点选别的物体。 */
    takeGizmoClick(): boolean {
        if (!this.gizmoDragged && !this.transform.dragging) return false;
        this.gizmoDragged = false;
        return true;
    }

    /**
     * 入口里第 slot 个位置。位置只由 slot 决定，和房间人数无关：
     * 人数一变就整排重算的话，原版调整顺序或有人进出，没装插件的人都会跟着挪。
     */
    lineupPoint(spawn: SceneSpawn, slot: number): { x: number; z: number } {
        const stepX = 0.72;
        const safeSlot = Math.max(0, Math.floor(slot));
        const yaw = spawn.rotation.y;
        const cos = Math.cos(yaw);
        const sin = Math.sin(yaw);
        const halfX = Math.max(0.35, Math.abs(spawn.scale?.x ?? 1) / 2) * 0.9;
        const halfZ = Math.max(0.35, Math.abs(spawn.scale?.z ?? 1) / 2) * 0.75;
        const perRow = Math.max(1, Math.floor((halfX * 2) / stepX) + 1);
        const row = Math.floor(safeSlot / perRow);
        const col = safeSlot % perRow;
        // 整排按入口宽度铺满，第一个人站最左。人来人走都不影响已经定下的位置。
        const lx = perRow <= 1 ? 0 : ((perRow - 1) * stepX) / 2 - col * stepX;
        const stepZ = Math.min(0.9, halfZ);
        const lz = -halfZ + row * stepZ;
        const at = (localX: number, localZ: number) => ({
            x: spawn.x + localX * cos + localZ * sin,
            z: spawn.z - localX * sin + localZ * cos,
        });
        const shifted = this.mode === "fixed" && this.groundMark
            ? gridShift(this.groundMark, this.groundAspect, spawn.x, spawn.z, yaw, lx, lz)
            : null;
        const ideal = shifted ? { x: shifted.x, z: shifted.z } : at(lx, lz);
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
        this.imageWatchKey = "";
    }

    /** 把节点上的位置、旋转、缩放写到场景里。旋转用弧度。 */
    applyStoredTransform(node: SceneNode): void {
        const obj = this.nodes.get(node.id);
        if (obj) {
            obj.position.set(node.position.x, node.position.y, node.position.z);
            obj.rotation.set(node.rotation.x, node.rotation.y, node.rotation.z);
            obj.scale.set(node.scale.x, node.scale.y, node.scale.z);
        }
        if (node.kind === "skybox") this.scene.backgroundRotation.set(0, node.rotation.y, 0);
    }

    /**
     * 按 parent 把三维物体挂到父物体下面。物体上的位置、旋转、缩放就是节点上存的本地值，
     * three.js 渲染时一路乘上父物体，所以父节点动了子节点跟着动。
     * 锁定的背景不当父节点，挂在它下面的节点挂到场景根上。
     */
    private place(data: SceneData): void {
        const key = data.nodes.map((node) => `${node.id}:${node.parent ?? ""}`).join("|");
        if (key === this.hierarchyKey) return;
        this.hierarchyKey = key;
        const kinds = new Map(data.nodes.map((node) => [node.id, node.kind]));
        for (const node of data.nodes) {
            const obj = this.nodes.get(node.id);
            if (!obj) continue;
            const parentKind = node.parent ? kinds.get(node.parent) : undefined;
            const usable = node.parent && parentKind && !isLockedBackdrop(parentKind) && !isLockedBackdrop(node.kind);
            const parent = usable ? this.nodes.get(node.parent!) ?? this.content : this.content;
            if (obj.parent !== parent) parent.add(obj);
        }
    }

    /** 节点在三维画面里的世界矩阵。物体还没建好时按父子关系从数据算。 */
    nodeWorldMatrix(id: string): Matrix4 | null {
        const obj = this.nodes.get(id);
        if (!obj) return null;
        obj.updateWorldMatrix(true, false);
        return obj.matrixWorld.clone();
    }

    /** 节点在三维画面里的世界旋转（XYZ 欧拉角，弧度）和缩放。 */
    nodeWorldPose(id: string): { position: Vec3; rotation: Vec3; scale: Vec3 } | null {
        const matrix = this.nodeWorldMatrix(id);
        return matrix ? decomposeMatrix(matrix) : null;
    }

    /** 镜头看向场景的水平方向。固定视角沿 Z，身后站位用它，X 才会对齐。 */
    behindDir(): { x: number; z: number } {
        const dx = this.focus.x - this.camera.position.x;
        const dz = this.focus.z - this.camera.position.z;
        const len = Math.hypot(dx, dz);
        if (len < 1e-6) return { x: 0, z: -1 };
        return { x: dx / len, z: dz / len };
    }

    updatePeople(entries: { member: number; pose: ScenePose; canvas: HTMLCanvasElement; mine: boolean; dirty: boolean }[]): void {
        const dt = Math.min(0.05, this.clock.getDelta());
        this.holdLeash();
        if (this.localGoal) {
            const end = this.reachable(this.local.x, this.local.z, this.localGoal.x, this.localGoal.z);
            const dx = end.x - this.local.x;
            const dz = end.z - this.local.z;
            const dist = Math.hypot(dx, dz);
            if (dist < 0.03) {
                this.local.x = end.x;
                this.local.z = end.z;
                this.stopWalk();
            } else {
                const step = Math.min(dist, localWalkSpeed(this.walkScale, this.walkMaxSpeed) * dt);
                this.local.x += (dx / dist) * step;
                this.local.z += (dz / dist) * step;
                this.local.yaw = Math.atan2(dx, dz);
            }
        }
        const now = performance.now();
        const seen = new Set<number>();
        this.listFocus = null;
        if (this.focusMember != null) {
            const entry = entries.find((item) => item.member === this.focusMember);
            if (entry) {
                const pose = entry.mine ? this.local : this.remote.get(entry.member) ?? entry.pose;
                this.listFocus = {
                    member: entry.member,
                    x: pose.x,
                    z: pose.z,
                    height: this.bodyHeight(),
                };
            }
        }
        this.applyCamera();
        for (const entry of entries) {
            seen.add(entry.member);
            const pose = entry.mine ? this.local : this.approach(entry.member, entry.pose, dt);
            const unitH = this.bodyHeight();
            const size = portraitWorldSize(entry.canvas.width, entry.canvas.height, unitH);
            const worldW = size.width;
            const worldH = size.height;
            let slot = this.portraits.get(entry.member);
            if (!slot) {
                const texture = new CanvasTexture(entry.canvas);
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
                this.people.add(mesh);
                const shadow = new Mesh(this.shadowGeometry, this.shadowMaterial);
                shadow.renderOrder = -1;
                shadow.frustumCulled = false;
                this.shadows.add(shadow);
                slot = { mesh, shadow, texture, canvas: entry.canvas, updated: 0, texSize: `${entry.canvas.width}x${entry.canvas.height}`, hotspot: new ImageHotspot(), footInset: 0 };
                this.portraits.set(entry.member, slot);
            }
            const texSize = `${entry.canvas.width}x${entry.canvas.height}`;
            if (slot.updated === 0 || entry.dirty || slot.canvas !== entry.canvas || slot.texSize !== texSize) {
                if (slot.texSize !== texSize) slot.texture.dispose();
                slot.texture.image = entry.canvas;
                slot.canvas = entry.canvas;
                slot.texSize = texSize;
                slot.texture.needsUpdate = true;
                slot.updated = now;
                slot.hotspot.bind(entry.canvas, slot.updated);
                slot.footInset = footInset(entry.canvas);
            }
            slot.mesh.position.set(pose.x, BODY_Y, pose.z);
            if (this.mode === "fixed") {
                slot.mesh.quaternion.copy(this.camera.quaternion);
            } else {
                const centerY = slot.mesh.position.y + worldH / 2;
                slot.mesh.lookAt(this.camera.position.x, centerY, this.camera.position.z);
            }
            // 画布底边不一定是脚。落脚点沿立绘向上，镜头俯视时这个偏移会带到深度上。
            const lift = worldH * slot.footInset / Math.max(1, entry.canvas.height);
            const up = this.facePoint.set(0, 1, 0).applyQuaternion(slot.mesh.quaternion);
            slot.mesh.position.set(pose.x - up.x * lift, BODY_Y - up.y * lift, pose.z - up.z * lift);
            slot.mesh.userData.footX = pose.x;
            slot.mesh.userData.footZ = pose.z;
            slot.mesh.userData.lift = lift;
            slot.mesh.scale.set(worldW, worldH / 2, 1);
            slot.mesh.userData.halfW = worldW / 2;
            slot.mesh.userData.height = worldH;
            const diameter = Math.max(0.22, bodyWidth(unitH) * 0.68);
            slot.shadow.position.set(pose.x, GROUND_Y, pose.z);
            slot.shadow.scale.set(diameter, 1, diameter);
            const material = slot.mesh.material as MeshBasicMaterial;
            material.opacity = this.listFocus && this.listFocus.member !== entry.member ? 0.28 : 1;
            this.occludeMesh(slot.mesh);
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
        this.syncFloorGrid();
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
            const step = Math.min(dist, WALK_SPEED * dt);
            current.x += (dx / dist) * step;
            current.z += (dz / dist) * step;
        }
        current.yaw = pose.yaw;
        this.remote.set(member, current);
        return current;
    }

    /** 别人在画面上的落脚点。还没收到位置时返回 null。 */
    remoteFeet(member: number): { x: number; z: number } | null {
        const pose = this.remote.get(member);
        return pose ? { x: pose.x, z: pose.z } : null;
    }

    /** 播放时的悬浮提示：地上是前往的虚线，角色描出非透明轮廓。指到走不到的地方时，停在最近的可走点。lead 是正在给别人选落点。 */
    showHover(ndc: { x: number; y: number } | null, lead: { x: number; z: number } | null = null, scene: SceneData | null = null): void {
        this.moveLine.visible = false;
        this.goalRing.visible = false;
        this.goalCross.visible = false;
        this.focusOutline.visible = false;
        this.entityOutline.visible = false;
        this.focusSolid = null;
        this.hoverPerson = null;
        if (lead && ndc) {
            const aimed = this.moveSpot(ndc.x, ndc.y, lead.x, lead.z, true);
            const held = aimed ? this.keepLeash(lead.x, lead.z, aimed, this.placeAnchor) : null;
            if (held) this.showTrail(lead.x, lead.z, held.x, held.z);
            return;
        }
        const goal = this.localGoal;
        const hit = !goal && ndc ? this.pick(ndc.x, ndc.y) : null;
        if (hit?.kind === "person" && hit.member != null) {
            this.holdPersonFocus(hit.member);
            return;
        }
        if (!goal && ndc && scene) {
            const id = this.pickEntity(ndc.x, ndc.y, scene);
            const node = id ? scene.nodes.find((item) => item.id === id) : undefined;
            if (node && scriptPointer(node.scriptSource ?? "")) {
                this.showEntityFocus(node);
                return;
            }
        }
        const aimed = !goal && ndc ? this.moveSpot(ndc.x, ndc.y) : null;
        const held = aimed ? this.keepLeash(this.local.x, this.local.z, aimed) : null;
        const target = goal ?? held;
        if (target) this.showTrail(this.local.x, this.local.z, target.x, target.z);
    }

    private showTrail(x0: number, z0: number, x1: number, z1: number): void {
        this.goalRing.position.set(x1, GROUND_Y, z1);
        this.goalRing.visible = true;
        // 走不动时只留圈和中间的叉，连线不画。
        if (this.walkBlocked) {
            this.goalCross.position.set(x1, GROUND_Y, z1);
            this.goalCross.visible = true;
            return;
        }
        const positions = this.moveLine.geometry.getAttribute("position") as Float32BufferAttribute;
        positions.setXYZ(0, x0, GROUND_Y, z0);
        positions.setXYZ(1, x1, GROUND_Y, z1);
        positions.needsUpdate = true;
        this.moveLine.computeLineDistances();
        this.moveLine.visible = true;
    }

    /** 描边画布是复用的同一个对象。换了画布，或者同一画布重画过，都要重新上传，不然显示的是旧姿势的轮廓。 */
    private syncOutlineTexture(texture: CanvasTexture, outline: HTMLCanvasElement, hotspot: ImageHotspot): void {
        const version = hotspot.outlineVersion;
        const known = texture.userData.outlineVersion as number | undefined;
        const sizeKey = `${outline.width}x${outline.height}`;
        if (texture.image === outline && known === version && texture.userData.outlineSize === sizeKey) return;
        // 尺寸变了时 three 不会重新分配显存，只能丢掉旧的 GPU 贴图。
        if (texture.userData.outlineSize && texture.userData.outlineSize !== sizeKey) texture.dispose();
        texture.image = outline;
        texture.userData.outlineVersion = version;
        texture.userData.outlineSize = sizeKey;
        texture.needsUpdate = true;
    }

    /** 当前光标悬浮高亮的角色。 */
    hoveredPerson(): number | null {
        return this.hoverPerson;
    }

    /** 光标落在兴奋条上时，继续高亮这个角色。 */
    holdPersonFocus(member: number): void {
        this.hoverPerson = member;
        this.moveLine.visible = false;
        this.goalRing.visible = false;
        this.goalCross.visible = false;
        this.showFocus(member);
    }

    private showFocus(member: number): void {
        const slot = this.portraits.get(member);
        if (!slot) return;
        slot.hotspot.bind(slot.canvas, slot.updated);
        const outline = slot.hotspot.outline();
        if (!outline) return;
        this.syncOutlineTexture(this.focusTexture, outline, slot.hotspot);
        this.focusOutline.position.copy(slot.mesh.position);
        this.focusOutline.quaternion.copy(slot.mesh.quaternion);
        this.focusOutline.scale.copy(slot.mesh.scale);
        this.focusOutline.visible = true;
    }

    private showEntityFocus(node: SceneNode): void {
        const obj = this.nodes.get(node.id);
        if (!obj) return;
        if (node.kind === "image" || node.kind === "text" || (node.kind === "mesh" && node.shape === "plane")) {
            const body = (obj.userData.body as Mesh | undefined) ?? (obj as Mesh);
            if (!body.isMesh) return;
            const mask = this.entityMaskFor(node, obj);
            if (!mask) return;
            this.entityHotspot.bind(mask, this.entityStamp(node, mask));
            const outline = this.entityHotspot.outline();
            if (!outline) return;
            this.syncOutlineTexture(this.entityTexture, outline, this.entityHotspot);
            if (this.entityOutline.geometry !== body.geometry) this.entityOutline.geometry = body.geometry;
            body.updateWorldMatrix(true, false);
            this.entityOutline.matrix.copy(body.matrixWorld);
            this.entityOutline.visible = true;
            return;
        }
        this.focusSolid = node.id;
    }

    private entityMaskFor(node: SceneNode, obj: Object3D): HTMLCanvasElement | null {
        if (node.kind === "text") {
            const canvas = obj.userData.textCanvas as HTMLCanvasElement | undefined;
            return canvas && canvas.width > 0 ? canvas : null;
        }
        const url = node.url?.trim();
        if (!url) return null;
        const texture = this.images.current(url, url);
        const image = texture?.image as CanvasImageSource | undefined;
        if (!image) return null;
        const width = "naturalWidth" in image && typeof image.naturalWidth === "number" ? image.naturalWidth || 1 : (image as HTMLCanvasElement).width || 1;
        const height = "naturalHeight" in image && typeof image.naturalHeight === "number" ? image.naturalHeight || 1 : (image as HTMLCanvasElement).height || 1;
        const canvas = this.entityMask;
        canvas.width = Math.min(256, width);
        canvas.height = Math.min(256, height);
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        try {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            return canvas;
        } catch {
            return null;
        }
    }

    private entityStamp(node: SceneNode, mask: HTMLCanvasElement): number {
        return mask.width * 10000 + mask.height + (node.kind === "text" ? (node.textStyle?.text.length ?? 0) : this.images.revision);
    }

    /** flatAspect 是背景图宽高比。背景模式下节点大小按背景图归一，文字要乘上它才是真实比例。 */
    entityOutlineCanvas(node: SceneNode, flatAspect?: number): HTMLCanvasElement | null {
        const mask = node.kind === "text"
            ? this.textMask(node, flatAspect)
            : this.imageMask(node.url);
        if (!mask) return null;
        this.entityHotspot.bind(mask, this.entityStamp(node, mask));
        return this.entityHotspot.outline();
    }

    private textMask(node: SceneNode, flatAspect?: number): HTMLCanvasElement | null {
        if (flatAspect == null) {
            const obj = this.nodes.get(node.id);
            const live = obj?.userData.textCanvas as HTMLCanvasElement | undefined;
            if (live && live.width > 0) return live;
        }
        const canvas = this.entityMask;
        drawTextPlate(canvas, node.textStyle ?? defaultTextLook(), plateAspect(node.scale.x * (flatAspect ?? 1), node.scale.y));
        return canvas.width > 0 ? canvas : null;
    }

    private imageMask(url: string | undefined): HTMLCanvasElement | null {
        const clean = url?.trim();
        if (!clean) return null;
        const texture = this.images.current(clean, clean);
        const image = texture?.image as CanvasImageSource | undefined;
        if (!image) return null;
        const width = "naturalWidth" in image && typeof image.naturalWidth === "number" ? image.naturalWidth || 1 : (image as HTMLCanvasElement).width || 1;
        const height = "naturalHeight" in image && typeof image.naturalHeight === "number" ? image.naturalHeight || 1 : (image as HTMLCanvasElement).height || 1;
        const canvas = this.entityMask;
        canvas.width = Math.min(256, width);
        canvas.height = Math.min(256, height);
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        try {
            ctx.clearRect(0, 0, canvas.width, canvas.height);
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            return canvas;
        } catch {
            return null;
        }
    }

    private paintSolidOutline(): void {
        const id = this.focusSolid;
        if (!id) return;
        const obj = this.nodes.get(id);
        if (!obj) return;
        const hidden: Object3D[] = [];
        for (const child of this.scene.children) {
            if (child === this.content || !child.visible) continue;
            child.visible = false;
            hidden.push(child);
        }
        const others: Object3D[] = [];
        for (const child of this.content.children) {
            if (child === obj || !child.visible) continue;
            child.visible = false;
            others.push(child);
        }
        const restored: { mesh: Mesh; material: Material | Material[] }[] = [];
        const white = new MeshBasicMaterial({ color: "#ffffff", side: DoubleSide });
        obj.traverse((item) => {
            const mesh = item as Mesh;
            if (!mesh.isMesh) return;
            restored.push({ mesh, material: mesh.material });
            mesh.material = white;
        });
        const clear = this.renderer.getClearColor(new Color()).clone();
        const alpha = this.renderer.getClearAlpha();
        this.renderer.setRenderTarget(this.maskTarget);
        this.renderer.setClearColor(0x000000, 0);
        this.renderer.clear();
        this.renderer.render(this.scene, this.camera);
        const pixels = new Uint8Array(512 * 512 * 4);
        this.renderer.readRenderTargetPixels(this.maskTarget, 0, 0, 512, 512, pixels);
        this.renderer.setRenderTarget(null);
        this.renderer.setClearColor(clear, alpha);
        for (const item of restored) item.mesh.material = item.material;
        white.dispose();
        for (const child of others) child.visible = true;
        for (const child of hidden) child.visible = true;
        const canvas = this.entityMask;
        canvas.width = 512;
        canvas.height = 512;
        const ctx = canvas.getContext("2d");
        if (!ctx) return;
        const image = ctx.createImageData(512, 512);
        for (let y = 0; y < 512; y++) {
            const src = (511 - y) * 512 * 4;
            const dst = y * 512 * 4;
            image.data.set(pixels.subarray(src, src + 512 * 4), dst);
        }
        ctx.putImageData(image, 0, 0);
        this.solidStamp += 1;
        this.entityHotspot.bind(canvas, this.solidStamp);
        const outline = this.entityHotspot.outline();
        if (!outline) return;
        this.syncOutlineTexture(this.entityTexture, outline, this.entityHotspot);
        const autoClear = this.renderer.autoClear;
        this.renderer.autoClear = false;
        this.renderer.render(this.overlayScene, this.overlayCamera);
        this.renderer.autoClear = autoClear;
    }

    render(blit: boolean): void {
        this.applyCamera();
        this.camera.userData.viewSize = { width: this.renderer.domElement.width, height: this.renderer.domElement.height };
        const elapsed = this.clock.getElapsedTime();
        this.content.traverse((obj) => {
            const mesh = obj as Mesh;
            if (!mesh.isMesh || !mesh.userData.backdrop) return;
            syncBackdrop(mesh, this.camera);
            const material = mesh.material;
            if (material instanceof ShaderMaterial) writeTime(material.uniforms, elapsed);
        });
        const viewWidth = this.renderer.domElement.width;
        const viewHeight = this.renderer.domElement.height;
        if (this.envMesh.visible && this.envMaterial) {
            writeTime(this.envMaterial.uniforms, elapsed);
            const resolution = this.envMaterial.uniforms.uResolution.value as Vector2;
            resolution.set(viewWidth, viewHeight);
            const film = this.camera.userData.film as FilmFrame | undefined;
            const locked = Boolean(this.camera.userData.filmLocked);
            this.envMaterial.uniforms.uZoom.value = locked ? film?.zoom ?? 1 : 1;
            const center = this.envMaterial.uniforms.uCenter.value as Vector2;
            center.set(locked ? film?.x ?? 0 : 0, locked ? film?.y ?? 0 : 0);
            (this.envMaterial.uniforms.uFocus.value as Vector3).copy(this.focus);
            this.envMesh.position.copy(this.camera.position);
        }
        for (const material of this.objectShaders) {
            writeTime(material.uniforms, elapsed);
            const resolution = material.uniforms.uResolution.value as Vector2;
            resolution.set(viewWidth, viewHeight);
        }
        this.renderer.initTexture(this.images.white);
        this.renderer.render(this.scene, this.camera);
        const note = (text: string, label: string) => {
            this.shaderLabels.set(text, label);
        };
        // 播放时角色还没画上去，只染背景。编辑时整幅都在这块画布上。
        if (blit) this.post.gradeBackground(this.renderer, this.frame, this.images, note, elapsed);
        else this.post.gradeFramebuffer(this.renderer, this.frame, this.images, note, elapsed);
        this.paintSolidOutline();
        if (!blit || !MainCanvas) return;
        MainCanvas.drawImage(this.renderer.domElement, 0, 0, 1000, 1000);
    }

    /** 播放时角色和名字已经画上，再染整幅左侧画面。 */
    gradeGame(scene: SceneData): void {
        if (!MainCanvas) return;
        this.post.gradeContext(this.renderer, MainCanvas, 0, 0, 1000, 1000, scene, this.images, (source, label) => {
            this.shaderLabels.set(source, label);
        }, this.clock.getElapsedTime());
    }

    portraitRect(member: number): PortraitRect | null {
        const slot = this.portraits.get(member);
        if (!slot) return null;
        const height = slot.mesh.userData.height as number;
        const up = new Vector3(0, 1, 0).applyQuaternion(slot.mesh.quaternion);
        const top = up.clone().multiplyScalar(height).add(slot.mesh.position);
        const a = top.project(this.camera);
        const b = slot.mesh.position.clone().project(this.camera);
        if (a.z > 1 || b.z > 1) return null;
        const centerX = (a.x * 0.5 + 0.5) * 1000;
        const y = (-a.y * 0.5 + 0.5) * 1000;
        const y2 = (-b.y * 0.5 + 0.5) * 1000;
        const zoom = (y2 - y) / Math.max(1, slot.canvas.height);
        if (!Number.isFinite(zoom) || zoom <= 0.02) return null;
        return { x: centerX - (PORTRAIT_CANVAS_W / 2) * zoom, y, zoom };
    }

    /** 射线上所有点到的人，近的在前。透明的地方算没点到，所以叠在一起的人都会留下来。 */
    pickPeople(ndcX: number, ndcY: number): number[] {
        this.raycaster.setFromCamera(new Vector2(ndcX, ndcY), this.camera);
        const members: number[] = [];
        for (const hit of this.raycaster.intersectObjects(this.people.children, false)) {
            if (!this.hotspotHit(hit.object, hit.uv)) continue;
            const member = hit.object.userData.member as number;
            if (!members.includes(member)) members.push(member);
        }
        return members;
    }

    pick(ndcX: number, ndcY: number, skipPeople = false): WalkHit | null {
        this.raycaster.setFromCamera(new Vector2(ndcX, ndcY), this.camera);
        if (!skipPeople) {
            const people = this.raycaster.intersectObjects(this.people.children, false);
            for (const hit of people) {
                if (this.hotspotHit(hit.object, hit.uv)) {
                    return { kind: "person", member: hit.object.userData.member as number, point: hit.point };
                }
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

    nodeSpot(id: string): { x: number; y: number; z: number } | null {
        const obj = this.nodes.get(id);
        if (!obj) return null;
        const point = new Vector3();
        obj.getWorldPosition(point);
        return { x: point.x, y: point.y, z: point.z };
    }

    pickEntity(ndcX: number, ndcY: number, scene: { nodes: { id: string; kind: string; url: string }[] }): string | null {
        this.raycaster.setFromCamera(new Vector2(ndcX, ndcY), this.camera);
        const hits = this.raycaster.intersectObjects(this.content.children, true);
        for (const hit of hits) {
            let obj: Object3D | null = hit.object;
            let id = "";
            while (obj) {
                if (typeof obj.userData.nodeId === "string") {
                    id = obj.userData.nodeId;
                    break;
                }
                obj = obj.parent;
            }
            if (!id) continue;
            const node = scene.nodes.find((item) => item.id === id);
            if (!node || !isEntityKind(node.kind as "image")) continue;
            if (node.kind === "image" && hit.uv && node.url && !this.imageHit(node.url, hit.uv)) continue;
            return id;
        }
        return null;
    }

    pickFlatEntity(u: number, v: number, nodes: { id: string; kind: string; position: { x: number; y: number }; scale: { x: number; y: number }; rotation?: { z: number } }[], aspect = 1): string | null {
        const ratio = Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
        for (let index = nodes.length - 1; index >= 0; index--) {
            const node = nodes[index]!;
            if (node.kind !== "image" && node.kind !== "text") continue;
            const rot = node.rotation?.z ?? 0;
            const dx = (u - node.position.x) * ratio;
            const dy = v - node.position.y;
            const c = Math.cos(-rot);
            const s = Math.sin(-rot);
            const lx = dx * c - dy * s;
            const ly = dx * s + dy * c;
            const hw = Math.abs(node.scale.x) * ratio / 2;
            const hh = Math.abs(node.scale.y) / 2;
            if (Math.abs(lx) <= hw && Math.abs(ly) <= hh) return node.id;
        }
        return null;
    }

    /** accept 拒绝的节点当作不存在，点击穿过它找后面的节点。 */
    pickNode(ndcX: number, ndcY: number, accept?: (id: string) => boolean): string | null {
        this.raycaster.setFromCamera(new Vector2(ndcX, ndcY), this.camera);
        const hits = this.raycaster.intersectObjects(this.content.children, true);
        for (const hit of hits) {
            let obj: Object3D | null = hit.object;
            while (obj) {
                const id = obj.userData.nodeId;
                if (typeof id === "string") {
                    if (!accept || accept(id)) return id;
                    break;
                }
                obj = obj.parent;
            }
        }
        return null;
    }

    /** 光标落到最近的可走点，再沿直线停在墙前面。from 是出发的脚，给别人选落点时用对方的位置。 */
    moveSpot(ndcX: number, ndcY: number, fromX?: number, fromZ?: number, skipPeople = false): { x: number; z: number } | null {
        const originX = fromX ?? this.local.x;
        const originZ = fromZ ?? this.local.z;
        const hit = this.pick(ndcX, ndcY, skipPeople);
        if (!skipPeople && hit?.kind === "person") return null;
        const aim = hit?.kind === "ground" && hit.point
            ? { x: hit.point.x, z: hit.point.z }
            : this.floorAim(ndcX, ndcY);
        if (!aim) return null;
        const near = this.nearestWalkable(aim.x, aim.z);
        if (!near) return null;
        const spot = this.reachable(originX, originZ, near.x, near.z);
        if (this.walkableAt(spot.x, spot.z)) return spot;
        return this.walkableAt(near.x, near.z) ? near : null;
    }

    /** 有牵引圈时，把落点收进圈里，再沿直线停在能走到的地方。 */
    keepLeash(
        fromX: number,
        fromZ: number,
        spot: { x: number; z: number },
        anchor: { x: number; z: number } | null = this.leashAnchor,
    ): { x: number; z: number } {
        if (!anchor) return spot;
        const clamped = clampToLeash(spot, anchor, this.leashRange);
        if (Math.hypot(clamped.x - spot.x, clamped.z - spot.z) < 1e-6) return spot;
        return this.reachable(fromX, fromZ, clamped.x, clamped.z);
    }

    private floorAim(ndcX: number, ndcY: number): { x: number; z: number } | null {
        this.raycaster.setFromCamera(new Vector2(ndcX, ndcY), this.camera);
        const origin = this.raycaster.ray.origin;
        const dir = this.raycaster.ray.direction;
        if (Math.abs(dir.y) < 1e-5) return null;
        const t = -origin.y / dir.y;
        if (!(t >= 0)) return null;
        const x = origin.x + dir.x * t;
        const z = origin.z + dir.z * t;
        if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
        return { x, z };
    }

    private nearestWalkable(x: number, z: number): { x: number; z: number } | null {
        if (this.walkableAt(x, z)) return { x, z };
        if (this.fallback.visible) {
            const clamped = { x: Math.min(5, Math.max(-5, x)), z: Math.min(5, Math.max(-5, z)) };
            return this.walkableAt(clamped.x, clamped.z) ? clamped : null;
        }
        this.content.updateWorldMatrix(true, true);
        let best: { x: number; z: number } | null = null;
        let bestD = Infinity;
        const take = (px: number, pz: number) => {
            if (!this.walkableAt(px, pz)) return;
            const dist = (px - x) ** 2 + (pz - z) ** 2;
            if (dist < bestD) {
                bestD = dist;
                best = { x: px, z: pz };
            }
        };
        if (this.roomBoxAtOrigin() && this.floorPoly.length >= 3) {
            const on = closestPointInPoly(x, z, this.floorPoly);
            take(on.x, on.z);
            const inside = nudgeToward(this.floorPoly, on, 0.05, true);
            take(inside.x, inside.z);
        } else {
            this.closestOnGrounds(x, z, take);
        }
        for (const loop of this.blockOutlines()) {
            for (let i = 0; i < loop.length; i++) {
                const a = loop[i];
                const b = loop[(i + 1) % loop.length];
                const edge = closestOnSegment(x, z, a.x, a.z, b.x, b.z);
                const out = nudgeToward(loop, edge, 0.08, false);
                take(out.x, out.z);
            }
        }
        if (best) return best;
        return this.alongWalk(x, z);
    }

    private closestOnGrounds(x: number, z: number, take: (px: number, pz: number) => void): void {
        const corner = new Vector3();
        for (const obj of this.surfaces) {
            obj.traverse((child) => {
                const mesh = child as Mesh;
                if (!mesh.isMesh || mesh.userData.block || this.roleOf(mesh) !== "ground") return;
                const pos = mesh.geometry.getAttribute("position");
                const index = mesh.geometry.getIndex();
                if (!pos) return;
                mesh.updateWorldMatrix(true, false);
                const at = (i: number) => {
                    corner.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
                    return { x: corner.x, z: corner.z };
                };
                const tri = (ia: number, ib: number, ic: number) => {
                    const a = at(ia);
                    const b = at(ib);
                    const c = at(ic);
                    const point = closestOnTri(x, z, a, b, c);
                    take(point.x, point.z);
                    const into = nudgeToward([a, b, c], point, 0.05, true);
                    take(into.x, into.z);
                };
                if (index) {
                    for (let i = 0; i < index.count; i += 3) tri(index.getX(i), index.getX(i + 1), index.getX(i + 2));
                } else {
                    for (let i = 0; i + 2 < pos.count; i += 3) tri(i, i + 1, i + 2);
                }
            });
        }
    }

    private blockOutlines(): { x: number; z: number }[][] {
        const outlines: { x: number; z: number }[][] = [];
        const corner = new Vector3();
        for (const obj of this.surfaces) {
            obj.traverse((child) => {
                const mesh = child as Mesh;
                if (!mesh.isMesh || !mesh.userData.block) return;
                const pos = mesh.geometry.getAttribute("position");
                if (!pos || pos.count < 4) return;
                mesh.updateWorldMatrix(true, false);
                const loop: { x: number; z: number }[] = [];
                for (let i = 0; i < 4; i++) {
                    corner.fromBufferAttribute(pos, i).applyMatrix4(mesh.matrixWorld);
                    loop.push({ x: corner.x, z: corner.z });
                }
                outlines.push(loop);
            });
        }
        return outlines;
    }

    /** 从脚下朝目标找最后一个还能站住的点。几何没夹到时用这个。 */
    private alongWalk(x: number, z: number): { x: number; z: number } | null {
        if (!this.walkableAt(this.local.x, this.local.z)) return null;
        let near = 0;
        let far = 1;
        for (let i = 0; i < 8; i++) {
            const mid = (near + far) / 2;
            const px = this.local.x + (x - this.local.x) * mid;
            const pz = this.local.z + (z - this.local.z) * mid;
            if (this.walkableAt(px, pz)) near = mid;
            else far = mid;
        }
        return {
            x: this.local.x + (x - this.local.x) * near,
            z: this.local.z + (z - this.local.z) * near,
        };
    }

    /** 让自己走向落点。maxSpeed 为真时按最高步行速度，不受拘束减速。 */
    walkToward(x: number, z: number, maxSpeed = false): void {
        this.localGoal = { x, y: 0, z, yaw: this.local.yaw };
        this.walkMaxSpeed = maxSpeed;
    }

    stopWalk(): void {
        this.localGoal = null;
        this.walkMaxSpeed = false;
    }

    /** 被牵引时，落点和当前位置都收进牵引圈。超出时自己走回圈边。 */
    private holdLeash(): void {
        this.leashRange = LEASH_RANGE;
        const hold = this.leashAnchor;
        if (!hold) return;
        if (this.localGoal) {
            const spot = clampToLeash(this.localGoal, hold, this.leashRange);
            this.localGoal.x = spot.x;
            this.localGoal.z = spot.z;
        }
        const away = Math.hypot(this.local.x - hold.x, this.local.z - hold.z);
        if (away > this.leashRange + 0.02) {
            const keepMax = this.walkMaxSpeed && this.localGoal != null;
            const spot = clampToLeash(this.local, hold, this.leashRange);
            this.walkToward(spot.x, spot.z, keepMax);
        }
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
        if (this.blockedAt(x, z)) return false;
        if (this.roomBoxAtOrigin() && this.floorPoly.length >= 3 && pointInPoly(x, z, this.floorPoly)) return true;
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

    private blockedAt(x: number, z: number): boolean {
        this.raycaster.set(new Vector3(x, 6, z), new Vector3(0, -1, 0));
        const hits = this.raycaster.intersectObjects(this.surfaces, true);
        for (const hit of hits) {
            if (hit.object.userData.block) return true;
            const role = this.roleOf(hit.object);
            if (role === "ground") return false;
        }
        return false;
    }

    private roomBoxAtOrigin(): boolean {
        const box = [...this.nodes.values()].find((obj) => obj.userData.kind === "roomBox" || obj.userData.kind === "fixedRoom");
        if (!box || box.parent !== this.content) return false;
        const near = (value: number, expected: number) => Math.abs(value - expected) < 1e-3;
        return near(box.position.x, 0) && near(box.position.y, 0) && near(box.position.z, 0)
            && near(box.rotation.x, 0) && near(box.rotation.y, 0) && near(box.rotation.z, 0)
            && near(box.scale.x, 1) && near(box.scale.y, 1) && near(box.scale.z, 1);
    }
    /** 背景图和房间背景始终停在原点，地面才跟画面上的图对齐。 */
    private holdBackdrop(obj: Object3D): void {
        obj.position.set(0, 0, 0);
        obj.rotation.set(0, 0, 0);
        obj.scale.set(1, 1, 1);
    }

    private applyNodePose(node: SceneNode, obj: Object3D): void {
        if (isLockedBackdrop(node.kind)) {
            this.holdBackdrop(obj);
            return;
        }
        obj.position.set(node.position.x, node.position.y, node.position.z);
        obj.rotation.set(node.rotation.x, node.rotation.y, node.rotation.z);
        obj.scale.set(node.scale.x, node.scale.y, node.scale.z);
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

    private imageHit(url: string, uv: Vector2): boolean {
        const texture = this.images.current(url, url);
        const image = texture?.image as CanvasImageSource | undefined;
        if (!image) return true;
        const canvas = document.createElement("canvas");
        const width = "naturalWidth" in image && typeof image.naturalWidth === "number" ? image.naturalWidth || 1 : (image as HTMLCanvasElement).width || 1;
        const height = "naturalHeight" in image && typeof image.naturalHeight === "number" ? image.naturalHeight || 1 : (image as HTMLCanvasElement).height || 1;
        canvas.width = Math.min(256, width);
        canvas.height = Math.min(256, height);
        const ctx = canvas.getContext("2d");
        if (!ctx) return true;
        try {
            ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
            const x = Math.min(canvas.width - 1, Math.max(0, Math.floor(uv.x * canvas.width)));
            const y = Math.min(canvas.height - 1, Math.max(0, Math.floor((1 - uv.y) * canvas.height)));
            return ctx.getImageData(x, y, 1, 1).data[3]! > 0;
        } catch {
            return true;
        }
    }

    private hotspotHit(obj: Object3D, uv: Vector2 | undefined): boolean {
        if (!uv) return false;
        const member = obj.userData.member as number | undefined;
        const slot = member == null ? undefined : this.portraits.get(member);
        if (!slot) return false;
        slot.hotspot.bind(slot.canvas, slot.updated);
        return slot.hotspot.hit(uv.x, uv.y);
    }

    /** 背景图还没到时，固定房间先用空白图把地面和取景建好，到了再换成真图。 */
    private installRoom(group: Group, node: SceneNode, texture: Texture): void {
        const stale: Mesh[] = [];
        group.traverse((child) => {
            const mesh = child as Mesh;
            if (mesh.isMesh && !mesh.userData.farPlate) stale.push(mesh);
        });
        for (const mesh of stale) {
            group.remove(mesh);
            const at = this.surfaces.indexOf(mesh);
            if (at >= 0) this.surfaces.splice(at, 1);
            mesh.geometry.dispose();
            const saved = mesh.userData.standardMaterial as Material | Material[] | undefined;
            const mats = [
                ...(Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []),
                ...(saved ? (Array.isArray(saved) ? saved : [saved]) : []),
            ];
            for (const mat of mats) mat.dispose();
        }
        for (const mesh of buildRoomBox(node, texture, this.roomPitch, this.roomFov)) {
            const loop = mesh.userData.floorLoop as { x: number; z: number }[] | undefined;
            if (loop) {
                this.floorPoly = loop;
                const limit = mesh.userData.roomLimit;
                if (typeof limit === "number" && Number.isFinite(limit)) this.roomLimit = limit;
                const mark = mesh.userData.groundMark as RoomMark | undefined;
                if (mark && node.kind === "fixedRoom") {
                    this.groundMark = mark;
                    const aspect = mesh.userData.imageAspect;
                    this.groundAspect = typeof aspect === "number" && aspect > 0 ? aspect : 1;
                    this.spawnStamp = "";
                    if (this.spawnArea) this.applySpawn(this.spawnArea);
                    const scale = cameraScaleOf(mark);
                    group.traverse((child) => {
                        const farMesh = child as Mesh;
                        const farLock = farMesh.isMesh && farMesh.userData.farPlate
                            ? farMesh.userData.lock as BackdropLock | undefined
                            : undefined;
                        if (farLock) {
                            farLock.pitch = mark.pitch;
                            farLock.fov = mark.fov;
                            farLock.scale = scale;
                        }
                    });
                }
            }
            mesh.userData.nodeId = node.id;
            group.add(mesh);
            if (mesh.userData.backdrop) continue;
            if (!mesh.userData.block && this.usesPbr(node)) this.usePbr(mesh);
            this.surfaces.push(mesh);
        }
    }

    private ownedTexture(map: unknown): map is Texture {
        return map instanceof Texture && !this.images.keeps(map);
    }

    assetReport(): ImageAssetItem[] {
        const items = this.images.report();
        for (const job of this.modelLoads) {
            if (job.generation !== this.loadGeneration) continue;
            if (items.some((item) => sameAsset(item.url, job.url))) continue;
            items.push({ url: job.url, label: job.label, state: job.state });
        }
        for (const job of this.modelStates) {
            if (!job.needed || job.state === "idle") continue;
            if (items.some((item) => sameAsset(item.url, job.url))) continue;
            items.push({ url: job.url, label: job.label, state: job.state });
        }
        return items;
    }

    retryAsset(url: string): void {
        this.images.retry(url);
        for (const job of this.modelLoads) {
            if (!sameAsset(job.url, url) || job.state === "ready") continue;
            this.startModel(job);
        }
        for (const job of this.modelStates) {
            if (!sameAsset(job.url, url) || job.state === "ready") continue;
            this.startModelState(job);
        }
    }

    trustAsset(url: string): void {
        const domain = trustDomain(url);
        if (domain) addTrustedHost(domain);
        this.releaseTrusted();
    }

    /** 白名单更新后，已经允许的图片和模型开始下载。 */
    releaseTrusted(): void {
        this.images.releaseTrusted();
        for (const job of this.modelLoads) {
            if (job.state === "blocked") this.startModel(job);
        }
        for (const job of this.modelStates) {
            if (job.needed && job.state === "blocked") this.startModelState(job);
        }
    }

    private addNode(node: SceneNode, generation: number): void {
        if (node.kind === "post") return;
        if (node.kind === "skybox") {
            if (!node.url) return;
            const group = new Group();
            group.userData.nodeId = node.id;
            group.userData.kind = "skybox";
            this.content.add(group);
            this.nodes.set(node.id, group);
            this.images.request(node.url, t("label.sky"), (texture) => {
                if (generation !== this.loadGeneration) return;
                texture.mapping = EquirectangularReflectionMapping;
                this.sky = texture;
                this.scene.backgroundRotation.set(0, node.rotation.y, 0);
                this.showBackground();
            });
            return;
        }
        if (isRoomKind(node.kind)) {
            if (!node.url) return;
            const group = new Group();
            group.userData.nodeId = node.id;
            group.userData.kind = node.kind;
            this.content.add(group);
            this.nodes.set(node.id, group);
            this.installRoom(group, node, this.images.blank);
            if (node.kind === "fixedRoom" && node.farUrl) {
                const distance = clampFarDistance(node.farDistance);
                let plate: Mesh | null = null;
                const mountFar = (texture: Texture) => {
                    if (generation !== this.loadGeneration) return;
                    if (plate) {
                        group.remove(plate);
                        plate.geometry.dispose();
                        const material = plate.material;
                        if (!Array.isArray(material)) material.dispose();
                    }
                    const mark = this.groundMark;
                    plate = farBackdrop(
                        texture,
                        distance,
                        mark?.pitch ?? this.roomPitch,
                        mark?.fov ?? this.roomFov,
                        cameraScaleOf(mark ?? undefined),
                    );
                    plate.userData.nodeId = node.id;
                    group.add(plate);
                };
                mountFar(this.images.blank);
                this.images.request(node.farUrl, t("label.far"), mountFar);
            }
            const roomLabel = kindLabel(node.kind);
            this.images.request(node.url, roomLabel, (texture) => {
                if (generation !== this.loadGeneration) return;
                this.installRoom(group, node, texture);
            });
            return;
        }
        if (node.kind === "mesh") {
            this.addMesh(node, generation);
            return;
        }
        if (node.kind === "light") {
            this.addLamp(node);
            return;
        }
        if (node.kind === "text") {
            this.addTextNode(node);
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
            const geo = new PlaneGeometry(1.2, 1.6);
            if (node.role === "ground") geo.rotateX(-Math.PI / 2);
            else geo.translate(0, 0.8, 0);
            const mesh = new Mesh(geo, this.surfaceMaterial(node, node.url ? this.images.blank : null));
            mesh.userData.role = node.role;
            mesh.userData.nodeId = node.id;
            group.userData.body = mesh;
            group.add(mesh);
            if (!node.url) return;
            this.images.request(node.url, node.name?.trim() || t("kind.image"), (texture) => {
                if (generation !== this.loadGeneration) return;
                this.useMap(mesh, texture);
            });
            return;
        }
        this.loadModel(node, group, generation);
    }

    private loadModel(node: SceneNode, group: Group, generation: number): void {
        const url = node.url?.trim();
        if (!url) return;
        const job: ModelLoad = {
            url,
            label: node.name?.trim() || t("kind.model"),
            state: "blocked",
            generation,
            group,
            role: node.role,
            nodeId: node.id,
            unlit: !this.usesPbr(node),
            token: 0,
        };
        this.modelLoads.push(job);
        this.startModel(job);
    }

    private startModel(job: ModelLoad): void {
        if (job.generation !== this.loadGeneration) return;
        if (!mayDownload(job.url)) {
            job.state = "blocked";
            return;
        }
        const token = ++job.token;
        job.state = "loading";
        this.gltf.load(onlineAsset(job.url), (gltf) => {
            if (token !== job.token || job.generation !== this.loadGeneration) return;
            gltf.scene.traverse((obj) => {
                obj.userData.role = job.role;
                obj.userData.nodeId = job.nodeId;
            });
            if (job.unlit) useUnlit(gltf.scene);
            job.group.add(gltf.scene);
            job.state = "ready";
            this.markModel(job.url, job.label, "ready");
        }, undefined, () => {
            if (token !== job.token || job.generation !== this.loadGeneration) return;
            job.state = "failed";
            this.markModel(job.url, job.label, "failed");
            this.status(t("msg.modelFail"));
        });
    }

    private modelReady(url: string): boolean {
        const cached = this.modelStates.find((job) => sameAsset(job.url, url));
        if (cached?.state === "ready") return true;
        return this.modelLoads.some((job) => job.generation === this.loadGeneration && sameAsset(job.url, url) && job.state === "ready");
    }

    private ensureModel(url: string, label: string): void {
        const found = this.modelStates.find((job) => sameAsset(job.url, url));
        const job = found ?? { url, label, state: "idle" as const, token: 0, needed: false };
        if (!found) this.modelStates.push(job);
        job.label = label;
        job.url = url;
        job.needed = true;
        if (this.modelReady(url)) {
            job.state = "ready";
            return;
        }
        if (job.state === "idle" || job.state === "blocked") this.startModelState(job);
    }

    private markModel(url: string, label: string, state: ImageAssetItem["state"]): void {
        const found = this.modelStates.find((job) => sameAsset(job.url, url));
        if (found) {
            found.state = state;
            return;
        }
        this.modelStates.push({ url, label, state, token: 0, needed: false });
    }

    private startModelState(job: ModelState): void {
        if (!mayDownload(job.url)) {
            job.state = "blocked";
            return;
        }
        const token = ++job.token;
        job.state = "loading";
        this.gltf.load(onlineAsset(job.url), () => {
            if (token !== job.token) return;
            job.state = "ready";
        }, undefined, () => {
            if (token !== job.token) return;
            job.state = "failed";
        });
    }

    private addMesh(node: SceneNode, generation: number): void {
        const group = new Group();
        group.userData.nodeId = node.id;
        group.userData.kind = "mesh";
        group.userData.role = node.role;
        const shape = node.shape ?? "box";
        const geometry = shape === "sphere" ? new SphereGeometry(0.5, 24, 16)
            : shape === "plane" ? new PlaneGeometry(1, 1)
            : new BoxGeometry(1, 1, 1);
        const surface = this.surfaceMaterial(node, node.url ? this.images.blank : null);
        const mesh = new Mesh(geometry, surface);
        mesh.userData.role = node.role;
        mesh.userData.nodeId = node.id;
        group.userData.body = mesh;
        group.add(mesh);
        this.content.add(group);
        this.nodes.set(node.id, group);
        if (node.role === "ground" || node.role === "wall" || node.role === "byNormal") this.surfaces.push(mesh);
        if (!node.url) return;
        this.images.request(node.url, node.name?.trim() || t("label.texture"), (texture) => {
            if (generation !== this.loadGeneration) return;
            this.useMap(mesh, texture);
        });
    }

    private usesPbr(node: SceneNode): boolean {
        return node.materialType === "pbr";
    }

    private usePbr(mesh: Mesh): void {
        const current = mesh.material;
        if (Array.isArray(current) || current instanceof MeshStandardMaterial) return;
        const mapped = current as Material & { map?: Texture | null; color?: Color };
        mesh.material = new MeshStandardMaterial({
            map: mapped.map instanceof Texture ? mapped.map : null,
            color: mapped.color instanceof Color ? mapped.color.clone() : new Color("#ffffff"),
            roughness: 1,
            metalness: 0,
            side: current.side,
            transparent: current.transparent,
            alphaTest: current.alphaTest,
            depthWrite: current.depthWrite,
        });
        current.dispose();
    }

    private surfaceMaterial(node: SceneNode, map: Texture | null): MeshBasicMaterial | MeshStandardMaterial {
        const material = node.material ?? (node.kind === "image" ? defaultImageMaterial() : defaultMaterial());
        const side = node.kind === "image" || node.shape === "plane" ? DoubleSide : FrontSide;
        const transparent = node.kind === "image";
        if (!this.usesPbr(node)) {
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

    private addTextNode(node: SceneNode): void {
        const canvas = document.createElement("canvas");
        const texture = new CanvasTexture(canvas);
        texture.colorSpace = SRGBColorSpace;
        texture.generateMipmaps = false;
        texture.minFilter = LinearFilter;
        texture.magFilter = LinearFilter;
        const group = new Group();
        group.userData.nodeId = node.id;
        group.userData.kind = "text";
        group.userData.role = "prop";
        group.userData.textCanvas = canvas;
        group.userData.textMap = texture;
        const mesh = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({
            map: texture,
            transparent: true,
            depthWrite: false,
            depthTest: true,
            side: DoubleSide,
            toneMapped: false,
        }));
        mesh.userData.nodeId = node.id;
        group.userData.body = mesh;
        group.add(mesh);
        this.content.add(group);
        this.nodes.set(node.id, group);
        this.syncText(node, group);
    }

    private syncText(node: SceneNode, obj: Object3D): void {
        if (node.kind !== "text") return;
        const look = node.textStyle ?? defaultTextLook();
        // 排字按画面上的实际宽高比，父节点不等比缩放时也不会把字压扁。
        obj.updateWorldMatrix(true, false);
        const shown = obj.getWorldScale(this.facePoint.clone());
        const aspect = plateAspect(Math.abs(shown.x) || node.scale.x, Math.abs(shown.y) || node.scale.y);
        const key = textKey(look, aspect);
        if (obj.userData.textKey === key) return;
        const canvas = obj.userData.textCanvas as HTMLCanvasElement | undefined;
        const map = obj.userData.textMap as CanvasTexture | undefined;
        if (!canvas || !map) return;
        drawTextPlate(canvas, look, aspect);
        map.needsUpdate = true;
        obj.userData.textKey = key;
    }

    private faceImage(node: SceneNode, obj: Object3D): void {
        if ((node.kind !== "image" && node.kind !== "text") || node.role === "ground") return;
        if (node.facing === "plane") return;
        // 子节点的朝向按场景里的实际位置和父节点的旋转算，父节点转了，图仍然对着相机。
        obj.parent?.updateWorldMatrix(true, false);
        if (modeOf(this.mode).imageFacing === "billboard") {
            const parentTurn = obj.parent ? obj.parent.getWorldQuaternion(this.faceTurn).invert() : this.faceTurn.identity();
            obj.quaternion.copy(parentTurn.multiply(this.camera.quaternion));
            return;
        }
        const at = obj.position.clone();
        if (obj.parent) at.applyMatrix4(obj.parent.matrixWorld);
        this.facePoint.set(
            this.camera.position.x,
            node.facing === "upright" ? at.y : this.camera.position.y,
            this.camera.position.z,
        );
        if (this.facePoint.distanceToSquared(at) < 0.0025) return;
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

    private syncShader(node: SceneNode, root: Object3D): void {
        if (node.kind === "fixedRoom") {
            this.syncRoomShader(node, root);
            return;
        }
        if (node.kind !== "mesh" && node.kind !== "image" && node.kind !== "model" && !isRoomKind(node.kind)) return;
        const source = node.materialType === "shader" && node.shader?.trim() ? node.shader : "";
        const mapKey = source ? bindingKey(source, node.maps, OBJECT_RESERVED) : "";
        if (source) this.shaderLabels.set(source, node.name?.trim() || kindLabel(node.kind));
        root.traverse((obj) => {
            const mesh = obj as Mesh;
            if (!mesh.isMesh || mesh.userData.block || mesh.userData.backdrop) return;
            if (mesh.userData.shaderSource !== source) {
                this.applyObjectShader(mesh, source);
                mesh.userData.shaderSource = source;
                mesh.userData.shaderMapKey = "";
            }
            if (!source || mesh.userData.shaderMapKey === mapKey) return;
            mesh.userData.shaderMapKey = mapKey;
            const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
            for (const material of list) {
                if (material instanceof ShaderMaterial) this.attachParams(material, node.maps, OBJECT_RESERVED, source);
            }
        });
    }

    /** 房间背景的全屏板改片段着色器。没写自定义代码时用默认取样。 */
    private syncRoomShader(node: SceneNode, root: Object3D): void {
        const custom = node.materialType === "shader" && Boolean(node.shader?.trim());
        const source = custom ? node.shader ?? "" : BACKDROP_FRAGMENT;
        if (custom) this.shaderLabels.set(source, node.name?.trim() || t("kind.fixedRoom"));
        const mapKey = bindingKey(source, custom ? node.maps : undefined, BACKDROP_RESERVED);
        root.traverse((obj) => {
            const mesh = obj as Mesh;
            if (!mesh.isMesh || !mesh.userData.backdrop) return;
            const material = mesh.material;
            if (!(material instanceof ShaderMaterial)) return;
            const fragment = ensureUv(source);
            if (material.fragmentShader !== fragment) {
                material.fragmentShader = fragment;
                material.needsUpdate = true;
                mesh.userData.shaderMapKey = "";
            }
            if (mesh.userData.shaderMapKey === mapKey) return;
            mesh.userData.shaderMapKey = mapKey;
            this.attachParams(material, custom ? node.maps : undefined, BACKDROP_RESERVED, source);
        });
    }

    private applyObjectShader(mesh: Mesh, source: string): void {
        const saved = mesh.userData.standardMaterial as Material | Material[] | undefined;
        if (!source) {
            if (!saved) return;
            this.disposeShaders(mesh.material, saved);
            mesh.material = saved;
            delete mesh.userData.standardMaterial;
            return;
        }
        if (!saved) mesh.userData.standardMaterial = mesh.material;
        const basis = mesh.userData.standardMaterial as Material | Material[];
        const list = Array.isArray(basis) ? basis : [basis];
        this.disposeShaders(mesh.material, basis);
        const shaders = list.map((item) => this.objectShader(source, item));
        mesh.material = Array.isArray(basis) ? shaders : shaders[0];
        for (const item of shaders) this.objectShaders.add(item);
    }

    private objectShader(source: string, basis: Material): ShaderMaterial {
        const mapped = basis as Material & { map?: Texture | null };
        const map = mapped.map instanceof Texture ? mapped.map : this.images.white;
        return new ShaderMaterial({
            uniforms: {
                uTime: { value: 0 },
                uClock: { value: 0 },
                uDate: { value: new Vector3() },
                uResolution: { value: new Vector2(this.renderer.domElement.width, this.renderer.domElement.height) },
                uMap: { value: map },
            },
            vertexShader: OBJECT_VERTEX,
            fragmentShader: source,
            side: basis.side,
            transparent: basis.transparent,
            depthWrite: basis.depthWrite,
            depthTest: true,
            toneMapped: false,
        });
    }

    private disposeShaders(current: Material | Material[], keep: Material | Material[]): void {
        const kept = new Set(Array.isArray(keep) ? keep : [keep]);
        const list = Array.isArray(current) ? current : [current];
        for (const item of list) {
            if (kept.has(item) || !(item instanceof ShaderMaterial)) continue;
            this.releaseMaps(item);
            this.objectShaders.delete(item);
            item.dispose();
        }
    }

    /** 贴图晚到时，已经换上的着色器也要能读到这张图。 */
    private useMap(mesh: Mesh, texture: Texture): void {
        const saved = mesh.userData.standardMaterial as Material | Material[] | undefined;
        const list = [
            ...(Array.isArray(mesh.material) ? mesh.material : [mesh.material]),
            ...(saved ? (Array.isArray(saved) ? saved : [saved]) : []),
        ];
        for (const live of list) {
            if (live instanceof ShaderMaterial && live.uniforms.uMap) live.uniforms.uMap.value = texture;
            else if (live instanceof MeshBasicMaterial || live instanceof MeshStandardMaterial) {
                live.map = texture;
                live.needsUpdate = true;
            }
        }
    }

    private clear(group: Group): void {
        this.objectShaders.clear();
        this.shaderLabels.clear();
        const textures = new Set<Texture>();
        const take = (mat: Material): void => {
            const mapped = mat as Material & { map?: unknown };
            if (this.ownedTexture(mapped.map)) textures.add(mapped.map);
            if (mat instanceof ShaderMaterial) {
                const map = mat.uniforms.uMap?.value;
                if (this.ownedTexture(map)) textures.add(map);
            }
        };
        for (const child of [...group.children]) {
            child.traverse((obj) => {
                const mesh = obj as Mesh;
                if (mesh.geometry) mesh.geometry.dispose();
                const saved = mesh.userData.standardMaterial as Material | Material[] | undefined;
                const mats = new Set<Material>([
                    ...(Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : []),
                    ...(saved ? (Array.isArray(saved) ? saved : [saved]) : []),
                ]);
                for (const mat of mats) {
                    take(mat);
                    if (mat instanceof ShaderMaterial) this.releaseMaps(mat);
                    mat.dispose();
                }
            });
            group.remove(child);
        }
        for (const texture of textures) texture.dispose();
    }

    private applyEnv(source: string | undefined, maps: ShaderParam[] | undefined): void {
        const raw = source ?? "";
        const mapKey = raw.trim() ? bindingKey(raw, maps, ENV_RESERVED) : "";
        if (raw !== this.envSource) {
            this.envSource = raw;
            this.envMapKey = "";
            this.envFailed = false;
            if (!raw.trim()) {
                if (this.envMaterial) this.releaseMaps(this.envMaterial);
                this.envMaterial?.dispose();
                this.envMaterial = null;
                this.envMesh.material = this.envBlank;
                this.envMesh.visible = false;
                this.envWatch = false;
                this.showBackground();
                return;
            }
            const previous = this.envMesh.material as Material;
            if (previous instanceof ShaderMaterial) this.releaseMaps(previous);
            this.envMaterial = new ShaderMaterial({
                uniforms: {
                    uTime: { value: 0 },
                    uClock: { value: 0 },
                    uDate: { value: new Vector3() },
                    uResolution: { value: new Vector2(this.renderer.domElement.width, this.renderer.domElement.height) },
                    uZoom: { value: 1 },
                    uCenter: { value: new Vector2() },
                    uFocus: { value: new Vector3() },
                },
                vertexShader: ENV_VERTEX,
                fragmentShader: raw,
                side: BackSide,
                depthWrite: false,
                depthTest: true,
                toneMapped: false,
            });
            this.envMesh.material = this.envMaterial;
            if (previous !== this.envBlank) previous.dispose();
            this.envMesh.visible = true;
            this.envWatch = true;
        }
        if (!this.envMaterial) return;
        if (mapKey !== this.envMapKey) {
            this.envMapKey = mapKey;
            this.attachParams(this.envMaterial, maps, ENV_RESERVED, raw);
            return;
        }
        this.refreshEnvMaps(maps);
    }

    /** 图已经下好、但回调被清掉时，把环境采样器重新指到这张图。 */
    private refreshEnvMaps(maps: ShaderParam[] | undefined): void {
        if (!this.envMaterial) return;
        for (const decl of shaderDecls(this.envSource, ENV_RESERVED)) {
            if (decl.kind !== "sampler2D") continue;
            const url = maps?.find((item) => item.name === decl.name)?.url?.trim() ?? "";
            const texture = url ? this.images.current(url, decl.name) : null;
            const slot = this.envMaterial.uniforms[decl.name];
            if (!slot) continue;
            const next = texture ?? this.images.white;
            if (slot.value !== next) slot.value = next;
        }
    }

    /** 把扫到的参数写进着色器。贴图没选或还没下到时用空白图，避免采样器落到角色立绘上。 */
    private attachParams(material: ShaderMaterial, params: ShaderParam[] | undefined, reserved: ReadonlySet<string>, source: string): void {
        const token = ((material.userData.mapToken as number | undefined) ?? 0) + 1;
        material.userData.mapToken = token;
        const previous = (material.userData.boundNames as string[] | undefined) ?? [];
        const names = applyShaderParams(material.uniforms, source, params, reserved, (name, url) => {
            if (!url) return this.images.white;
            this.images.request(url, name, (texture) => {
                if (material.userData.mapToken !== token) return;
                const target = material.uniforms[name];
                if (target) target.value = texture;
            });
            return this.images.current(url, name) ?? this.images.white;
        });
        const live = new Set(names);
        for (const name of previous) {
            if (live.has(name)) continue;
            delete material.uniforms[name];
        }
        material.userData.boundNames = names;
        if (previous.join("\0") !== names.join("\0")) this.rememberSamplers(material);
    }

    /** 采样器是后加进材质的，Three 会沿用第一次编译时的名单，漏掉的就会去采样角色贴图。 */
    private rememberSamplers(material: ShaderMaterial): void {
        const props = this.renderer.properties.get(material) as { uniformsList?: unknown };
        props.uniformsList = null;
    }

    private releaseMaps(material: ShaderMaterial): void {
        material.userData.mapToken = ((material.userData.mapToken as number | undefined) ?? 0) + 1;
        const names = (material.userData.boundNames as string[] | undefined) ?? [];
        for (const name of names) delete material.uniforms[name];
        material.userData.boundNames = [];
    }

    /** 环境着色器盖住画面时，保留已加载的全景图，但不把它铺到背景上。 */
    private showBackground(): void {
        if (this.envMesh.visible) return;
        this.scene.background = this.sky ?? this.skyColor;
    }

    private clearSky(): void {
        this.sky = null;
        this.scene.backgroundRotation.set(0, 0, 0);
        this.showBackground();
    }
}

function closestPointInPoly(x: number, z: number, poly: { x: number; z: number }[]): { x: number; z: number } {
    if (pointInPoly(x, z, poly)) return { x, z };
    let best = poly[0];
    let bestD = Infinity;
    for (let i = 0; i < poly.length; i++) {
        const a = poly[i];
        const b = poly[(i + 1) % poly.length];
        const point = closestOnSegment(x, z, a.x, a.z, b.x, b.z);
        const dist = (point.x - x) ** 2 + (point.z - z) ** 2;
        if (dist < bestD) {
            bestD = dist;
            best = point;
        }
    }
    return best;
}

function closestOnTri(
    x: number,
    z: number,
    a: { x: number; z: number },
    b: { x: number; z: number },
    c: { x: number; z: number },
): { x: number; z: number } {
    const inside = (px: number, pz: number, from: { x: number; z: number }, to: { x: number; z: number }, other: { x: number; z: number }) => {
        const ex = to.x - from.x;
        const ez = to.z - from.z;
        const crossP = ex * (pz - from.z) - ez * (px - from.x);
        const crossO = ex * (other.z - from.z) - ez * (other.x - from.x);
        return crossP * crossO >= 0;
    };
    if (inside(x, z, a, b, c) && inside(x, z, b, c, a) && inside(x, z, c, a, b)) return { x, z };
    const edges = [
        closestOnSegment(x, z, a.x, a.z, b.x, b.z),
        closestOnSegment(x, z, b.x, b.z, c.x, c.z),
        closestOnSegment(x, z, c.x, c.z, a.x, a.z),
    ];
    let best = edges[0];
    let bestD = Infinity;
    for (const point of edges) {
        const dist = (point.x - x) ** 2 + (point.z - z) ** 2;
        if (dist < bestD) {
            bestD = dist;
            best = point;
        }
    }
    return best;
}

function closestOnSegment(px: number, pz: number, ax: number, az: number, bx: number, bz: number): { x: number; z: number } {
    const abx = bx - ax;
    const abz = bz - az;
    const len2 = abx * abx + abz * abz;
    if (len2 < 1e-8) return { x: ax, z: az };
    const t = Math.min(1, Math.max(0, ((px - ax) * abx + (pz - az) * abz) / len2));
    return { x: ax + abx * t, z: az + abz * t };
}

/** toward 为真时朝多边形内部挪，否则朝外挪。 */
function nudgeToward(poly: { x: number; z: number }[], point: { x: number; z: number }, dist: number, toward: boolean): { x: number; z: number } {
    let cx = 0;
    let cz = 0;
    for (const item of poly) {
        cx += item.x;
        cz += item.z;
    }
    cx /= poly.length;
    cz /= poly.length;
    const dx = toward ? cx - point.x : point.x - cx;
    const dz = toward ? cz - point.z : point.z - cz;
    const len = Math.hypot(dx, dz);
    if (len < 1e-4) return point;
    return { x: point.x + (dx / len) * dist, z: point.z + (dz / len) * dist };
}
