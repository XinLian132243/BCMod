import {
    BufferGeometry,
    CanvasTexture,
    Color,
    Float32BufferAttribute,
    LinearFilter,
    Mesh,
    NoColorSpace,
    OrthographicCamera,
    Scene,
    ShaderMaterial,
    SRGBColorSpace,
    Vector3,
    WebGLRenderTarget,
    type Texture,
    type WebGLRenderer,
} from "three";
import { t } from "../locale";
import type { SceneData, SceneNode, ShaderParam } from "../types";
import { BACKDROP_FRAGMENT } from "./roomBox";
import type { ImageLibrary } from "./imageAssets";
import { applyShaderParams, bindingKey, ensureUv, IMAGE_FRAGMENT, PLATE_VERTEX, reservedFor, writeTime } from "./shaderPlate";
import { defaultTextLook, drawTextPlate, plateAspect } from "./textPlate";
import { worldNodes } from "../document/transform";

const MAX_EDGE = 1024;

/** 横排 2D：一张背景图，图片按背景坐标叠在上面。着色器和房间背景同一套，只采 vUv。 */
export class FlatLayer {
    private readonly scene = new Scene();
    private readonly camera = new OrthographicCamera(0, 1, 0, 1, 0.1, 20);
    private readonly geometry = sheetGeometry();
    private readonly target = new WebGLRenderTarget(2, 2);
    private readonly canvas = document.createElement("canvas");
    private readonly ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    private pixels = new Uint8Array(0);
    private key = "";
    private started = performance.now();

    constructor() {
        this.camera.position.set(0, 0, 5);
        this.target.texture.colorSpace = NoColorSpace;
        this.target.texture.generateMipmaps = false;
    }

    /**
     * 画好整张背景（含叠上去的图片）并返回。还没下到背景图时返回 null。
     * 同一帧里多次铺背景时复用这一张。
     */
    paint(data: SceneData, images: ImageLibrary, renderer: WebGLRenderer, noteShader: (source: string, label: string) => void): HTMLCanvasElement | HTMLImageElement | null {
        const sheet = data.nodes.find((node) => node.kind === "sheet" && node.url.trim());
        if (!sheet || !this.ctx) return null;
        const map = images.current(sheet.url, "背景图");
        if (!map) return null;
        const sourceImage = map.image as (HTMLImageElement | undefined);
        const size = imageSize(map);
        // 子节点存的是相对父节点的值，画之前换成背景图上的实际摆放。
        const placed = worldNodes(data.nodes, { flat: true, aspect: size.w / size.h });
        const overlays = placed.filter((node) => node.kind === "image" || node.kind === "text");
        const plain = sheet.materialType !== "shader" && overlays.length === 0;
        if (plain && sourceImage && sourceImage.width > 1 && sourceImage.height > 1) return sourceImage;
        const time = (performance.now() - this.started) / 1000;
        const animated = [sheet, ...overlays].some((node) => /uTime|uClock/.test(node.shader ?? ""));
        const key = `${size.w}x${size.h}\n${images.revision}\n${stamp(sheet, overlays)}${animated ? `\n${Math.floor(time * 30)}` : ""}`;
        if (key === this.key && this.canvas.width === size.w && this.canvas.height === size.h) return this.canvas;

        this.wipe();
        this.scene.add(this.plate(sheet, map, images, 0, size, noteShader));
        overlays.forEach((node, index) => {
            const texture = node.kind === "text"
                ? this.textMap(node, size)
                : node.url.trim() ? images.current(node.url, node.name?.trim() || "图片") ?? images.white : images.white;
            this.scene.add(this.plate(node, texture, images, index + 1, size, noteShader));
        });
        if (this.target.width !== size.w || this.target.height !== size.h) this.target.setSize(size.w, size.h);
        this.camera.left = 0;
        this.camera.right = size.w;
        this.camera.top = 0;
        this.camera.bottom = size.h;
        this.camera.updateProjectionMatrix();
        renderer.initTexture(images.white);
        const previous = renderer.getRenderTarget();
        const clear = renderer.getClearColor(new Color());
        const alpha = renderer.getClearAlpha();
        renderer.setRenderTarget(this.target);
        renderer.setClearColor(0x000000, 1);
        renderer.render(this.scene, this.camera);
        const count = size.w * size.h * 4;
        if (this.pixels.length !== count) this.pixels = new Uint8Array(count);
        renderer.readRenderTargetPixels(this.target, 0, 0, size.w, size.h, this.pixels);
        renderer.setRenderTarget(previous);
        renderer.setClearColor(clear, alpha);
        this.blit(size.w, size.h);
        this.key = key;
        return this.canvas;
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

    private plate(node: SceneNode, map: Texture, images: ImageLibrary, order: number, frame: { w: number; h: number }, noteShader: (source: string, label: string) => void): Mesh {
        const source = fragmentOf(node);
        if (node.kind !== "text" && node.materialType === "shader" && node.shader?.trim()) noteShader(source, node.kind === "sheet" ? t("kind.sheet") : node.name?.trim() || t("kind.image"));
        const uniforms: Record<string, { value: unknown }> = {
            uMap: { value: map },
            uTime: { value: 0 },
            uClock: { value: 0 },
            uDate: { value: new Vector3() },
        };
        writeTime(uniforms, (performance.now() - this.started) / 1000);
        applyShaderParams(uniforms, source, node.maps, reservedFor(node.kind), (name, url) => {
            if (!url) return images.white;
            return images.current(url, name) ?? images.white;
        });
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
        if (node.kind === "sheet") {
            mesh.position.set(frame.w / 2, frame.h / 2, 0);
            mesh.scale.set(frame.w, frame.h, 1);
        } else {
            const w = (Number.isFinite(node.scale.x) ? node.scale.x : 0.25) * frame.w;
            const h = (Number.isFinite(node.scale.y) ? node.scale.y : 0.25) * frame.h;
            mesh.position.set(node.position.x * frame.w, node.position.y * frame.h, 0);
            mesh.scale.set(w, h, 1);
            // 相机的 Y 向下，正角度在画面上是顺时针，和编辑框一致。
            mesh.rotation.z = Number.isFinite(node.rotation.z) ? node.rotation.z : 0;
        }
        return mesh;
    }

    private wipe(): void {
        for (const child of this.scene.children) {
            const material = (child as Mesh).material;
            if (material instanceof ShaderMaterial) {
                const map = material.uniforms.uMap?.value;
                if (map instanceof CanvasTexture) map.dispose();
                material.dispose();
            }
        }
        this.scene.clear();
    }

    private blit(width: number, height: number): void {
        if (!this.ctx) return;
        if (this.canvas.width !== width || this.canvas.height !== height) {
            this.canvas.width = width;
            this.canvas.height = height;
        }
        const image = this.ctx.createImageData(width, height);
        const row = width * 4;
        for (let y = 0; y < height; y++) {
            const src = (height - 1 - y) * row;
            const dst = y * row;
            for (let x = 0; x < row; x += 4) {
                image.data[dst + x] = linearByte(this.pixels[src + x]!);
                image.data[dst + x + 1] = linearByte(this.pixels[src + x + 1]!);
                image.data[dst + x + 2] = linearByte(this.pixels[src + x + 2]!);
                image.data[dst + x + 3] = this.pixels[src + x + 3]!;
            }
        }
        this.ctx.putImageData(image, 0, 0);
    }
}

/** 离屏目标按线性写出。贴回画面前要编回 sRGB，否则会比原图暗一截。 */
function linearByte(value: number): number {
    const c = value / 255;
    const s = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
    return Math.max(0, Math.min(255, Math.round(s * 255)));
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
        node.textStyle?.text ?? "", node.textStyle?.font ?? "", node.textStyle?.color ?? "",
        node.textStyle?.align ?? "", node.textStyle?.bold ? 1 : 0, node.textStyle?.italic ? 1 : 0, node.textStyle?.stroke ?? "",
    ].join("|");
    return [one(sheet), ...overlays.map(one)].join("\n");
}
