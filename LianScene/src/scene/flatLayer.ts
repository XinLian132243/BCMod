import {
    BufferGeometry,
    CanvasTexture,
    Float32BufferAttribute,
    LinearFilter,
    Mesh,
    OrthographicCamera,
    Scene,
    ShaderMaterial,
    SRGBColorSpace,
    Vector3,
    type Texture,
    type WebGLRenderer,
} from "three";
import { t } from "../locale";
import type { SceneData, SceneNode } from "../types";
import { BACKDROP_FRAGMENT } from "./roomBox";
import type { ImageLibrary } from "./imageAssets";
import { applyShaderParams, bindingKey, ensureUv, IMAGE_FRAGMENT, PLATE_VERTEX, reservedFor, writeTime } from "./shaderPlate";
import { defaultTextLook, drawTextPlate, plateAspect } from "./textPlate";
import { worldNodes } from "../document/transform";

const MAX_EDGE = 1024;

interface Plate {
    id: string;
    mesh: Mesh;
    material: ShaderMaterial;
    source: string;
    label: string;
    mapKey: string;
}

export interface FlatCrop {
    left: number;
    right: number;
    top: number;
    bottom: number;
}

export interface FlatViewPort {
    x: number;
    y: number;
    w: number;
    h: number;
    canvasH: number;
}

export interface FlatPrepared {
    size: { w: number; h: number };
}

/** 横排 2D：一张背景图，图片按背景坐标叠在上面。着色器和房间背景同一套，只采 vUv。画到世界那一块 GL 上。 */
export class FlatLayer {
    private readonly scene = new Scene();
    private readonly camera = new OrthographicCamera(0, 1, 0, 1, 0.1, 20);
    private readonly geometry = sheetGeometry();
    private readonly plates: Plate[] = [];
    private layoutKey = "";
    private revision = -1;
    private started = performance.now();
    private size = { w: MAX_EDGE, h: MAX_EDGE };

    constructor() {
        this.camera.position.set(0, 0, 5);
    }

    /** 备好背景图和叠图。还没下到背景图时返回 null。 */
    prepare(data: SceneData, images: ImageLibrary, noteShader: (source: string, label: string) => void): FlatPrepared | null {
        const sheet = data.nodes.find((node) => node.kind === "sheet" && node.url.trim());
        if (!sheet) return null;
        const map = images.current(sheet.url, "背景图");
        if (!map) return null;
        const size = imageSize(map);
        this.size = size;
        const placed = worldNodes(data.nodes, { flat: true, aspect: size.w / size.h });
        const overlays = placed.filter((node) => node.kind === "image" || node.kind === "text");
        const layout = `${size.w}x${size.h}\n${stamp(sheet, overlays)}`;
        if (layout !== this.layoutKey) {
            this.rebuild(sheet, map, overlays, images, size, noteShader);
            this.layoutKey = layout;
            this.revision = -1;
        } else {
            this.syncMaps(sheet, map, overlays, images, size);
        }
        for (const plate of this.plates) {
            if (plate.label) noteShader(plate.source, plate.label);
        }
        return { size };
    }

    /** 把已经备好的背景图画到给定渲染器上。crop 和 view 用来按原作铺法裁切。 */
    draw(renderer: WebGLRenderer, clear: boolean, crop?: FlatCrop, view?: FlatViewPort): void {
        const time = (performance.now() - this.started) / 1000;
        for (const plate of this.plates) writeTime(plate.material.uniforms, time);
        this.camera.left = crop?.left ?? 0;
        this.camera.right = crop?.right ?? this.size.w;
        this.camera.top = crop?.top ?? 0;
        this.camera.bottom = crop?.bottom ?? this.size.h;
        this.camera.updateProjectionMatrix();
        const canvas = renderer.domElement;
        if (view) {
            renderer.setViewport(view.x, view.canvasH - view.y - view.h, view.w, view.h);
            renderer.setScissor(view.x, view.canvasH - view.y - view.h, view.w, view.h);
            renderer.setScissorTest(true);
        }
        const autoClear = renderer.autoClear;
        renderer.autoClear = clear;
        renderer.setRenderTarget(null);
        renderer.render(this.scene, this.camera);
        renderer.autoClear = autoClear;
        if (view) {
            renderer.setScissorTest(false);
            renderer.setViewport(0, 0, canvas.width, canvas.height);
            renderer.setScissor(0, 0, canvas.width, canvas.height);
        }
    }

    /** 节点大小按背景图归一。排字要用画面上的真实宽高比，不然字会被压扁。 */
    private textMap(node: SceneNode, frame: { w: number; h: number }): CanvasTexture {
        const canvas = document.createElement("canvas");
        drawTextPlate(canvas, node.textStyle ?? defaultTextLook(), plateAspect(node.scale.x * frame.w, node.scale.y * frame.h));
        const texture = new CanvasTexture(canvas);
        texture.colorSpace = SRGBColorSpace;
        texture.generateMipmaps = false;
        texture.minFilter = LinearFilter;
        texture.magFilter = LinearFilter;
        return texture;
    }

    private rebuild(
        sheet: SceneNode,
        map: Texture,
        overlays: SceneNode[],
        images: ImageLibrary,
        size: { w: number; h: number },
        noteShader: (source: string, label: string) => void,
    ): void {
        this.dropPlates();
        this.addPlate(sheet, map, images, 0, size, noteShader);
        overlays.forEach((node, index) => {
            this.addPlate(node, this.overlayMap(node, images, size), images, index + 1, size, noteShader);
        });
        this.revision = images.revision;
    }

    private syncMaps(sheet: SceneNode, map: Texture, overlays: SceneNode[], images: ImageLibrary, size: { w: number; h: number }): void {
        const sheetPlate = this.plates[0];
        if (sheetPlate) {
            if (sheetPlate.material.uniforms.uMap) sheetPlate.material.uniforms.uMap.value = map;
            this.bindMaps(sheetPlate, sheet, images);
        }
        overlays.forEach((node, index) => {
            const plate = this.plates[index + 1];
            if (!plate) return;
            if (node.kind !== "text" && plate.material.uniforms.uMap) {
                plate.material.uniforms.uMap.value = this.overlayMap(node, images, size);
            }
            this.bindMaps(plate, node, images);
        });
        this.revision = images.revision;
    }

    private overlayMap(node: SceneNode, images: ImageLibrary, size: { w: number; h: number }): Texture {
        if (node.kind === "text") return this.textMap(node, size);
        return node.url.trim() ? images.current(node.url, node.name?.trim() || "图片") ?? images.white : images.white;
    }

    private addPlate(
        node: SceneNode,
        map: Texture,
        images: ImageLibrary,
        order: number,
        frame: { w: number; h: number },
        noteShader: (source: string, label: string) => void,
    ): void {
        const source = fragmentOf(node);
        const label = node.kind !== "text" && node.materialType === "shader" && node.shader?.trim()
            ? (node.kind === "sheet" ? t("kind.sheet") : node.name?.trim() || t("kind.image"))
            : "";
        if (label) noteShader(source, label);
        const uniforms: Record<string, { value: unknown }> = {
            uMap: { value: map },
            uTime: { value: 0 },
            uClock: { value: 0 },
            uDate: { value: new Vector3() },
        };
        writeTime(uniforms, (performance.now() - this.started) / 1000);
        applyShaderParams(uniforms, source, node.maps, reservedFor(node.kind), (name, url) => this.textureFor(images, name, url));
        const material = new ShaderMaterial({
            uniforms,
            vertexShader: PLATE_VERTEX,
            fragmentShader: source,
            transparent: true,
            depthTest: false,
            depthWrite: false,
        });
        const mesh = new Mesh(this.geometry, material);
        mesh.frustumCulled = false;
        mesh.renderOrder = order;
        this.place(mesh, node, frame);
        this.scene.add(mesh);
        this.plates.push({
            id: node.id,
            mesh,
            material,
            source,
            label,
            mapKey: bindingKey(source, node.maps, reservedFor(node.kind)),
        });
    }

    private bindMaps(plate: Plate, node: SceneNode, images: ImageLibrary): void {
        const key = bindingKey(plate.source, node.maps, reservedFor(node.kind));
        if (plate.mapKey === key && this.revision === images.revision) return;
        plate.mapKey = key;
        applyShaderParams(plate.material.uniforms, plate.source, node.maps, reservedFor(node.kind), (name, url) => this.textureFor(images, name, url));
    }

    private textureFor(images: ImageLibrary, name: string, url: string): Texture {
        if (!url) return images.white;
        return images.current(url, name) ?? images.white;
    }

    private place(mesh: Mesh, node: SceneNode, frame: { w: number; h: number }): void {
        if (node.kind === "sheet") {
            mesh.position.set(frame.w / 2, frame.h / 2, 0);
            mesh.scale.set(frame.w, frame.h, 1);
            mesh.rotation.z = 0;
            return;
        }
        const w = (Number.isFinite(node.scale.x) ? node.scale.x : 0.25) * frame.w;
        const h = (Number.isFinite(node.scale.y) ? node.scale.y : 0.25) * frame.h;
        mesh.position.set(node.position.x * frame.w, node.position.y * frame.h, 0);
        mesh.scale.set(w, h, 1);
        // 相机的 Y 向下，正角度在画面上是顺时针，和编辑框一致。
        mesh.rotation.z = Number.isFinite(node.rotation.z) ? node.rotation.z : 0;
    }

    private dropPlates(): void {
        for (const plate of this.plates) {
            const map = plate.material.uniforms.uMap?.value;
            if (map instanceof CanvasTexture) map.dispose();
            plate.material.dispose();
        }
        this.plates.length = 0;
        this.scene.clear();
    }
}

function sheetGeometry(): BufferGeometry {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, -0.5, 0.5, 0, 0.5, 0.5, 0], 3));
    geometry.setAttribute("uv", new Float32BufferAttribute([0, 1, 1, 1, 0, 0, 1, 0], 2));
    geometry.setIndex([0, 2, 1, 1, 2, 3]);
    return geometry;
}

function imageSize(texture: Texture): { w: number; h: number } {
    const image = texture.image as { width?: number; height?: number } | undefined;
    const w = image?.width ?? 0;
    const h = image?.height ?? 0;
    if (w < 2 || h < 2) return { w: MAX_EDGE, h: MAX_EDGE };
    const scale = Math.min(1, MAX_EDGE / Math.max(w, h));
    return { w: Math.max(2, Math.round(w * scale)), h: Math.max(2, Math.round(h * scale)) };
}

function fragmentOf(node: SceneNode): string {
    const custom = node.materialType === "shader" ? node.shader?.trim() : "";
    const body = custom || (node.kind === "sheet" ? BACKDROP_FRAGMENT : IMAGE_FRAGMENT);
    return ensureUv(body);
}

function stamp(sheet: SceneNode, overlays: SceneNode[]): string {
    const one = (node: SceneNode) => [
        node.id, node.url, node.materialType ?? "", node.shader ?? "", bindingKey(node.shader ?? "", node.maps, reservedFor(node.kind)),
        node.position.x, node.position.y, node.scale.x, node.scale.y, node.rotation.z,
        textStamp(node),
    ].join("|");
    return [one(sheet), ...overlays.map(one)].join("\n");
}

function textStamp(node: SceneNode): string {
    return [
        node.textStyle?.text ?? "", node.textStyle?.font ?? "", node.textStyle?.color ?? "",
        node.textStyle?.align ?? "", node.textStyle?.bold ? 1 : 0, node.textStyle?.italic ? 1 : 0, node.textStyle?.stroke ?? "",
    ].join("|");
}
