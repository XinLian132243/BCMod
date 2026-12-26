import {
    CanvasTexture,
    Color,
    LinearFilter,
    Mesh,
    NoColorSpace,
    OrthographicCamera,
    PlaneGeometry,
    Scene,
    ShaderMaterial,
    SRGBColorSpace,
    Vector2,
    Vector3,
    WebGLRenderTarget,
    type CanvasTexture as CanvasTextureType,
    type Texture,
    type WebGLRenderer,
} from "three";
import type { SceneData, SceneNode } from "../types";
import type { ImageLibrary } from "./imageAssets";
import type { ShaderParam } from "../types";
import { t } from "../locale";
import { applyShaderParams, ensureUv, IMAGE_FRAGMENT, PLATE_VERTEX, POST_RESERVED, writeTime } from "./shaderPlate";

const POST_BODY = `uniform sampler2D uScene;
uniform vec3 uTint;
uniform float uAmount;
varying vec2 vUv;
void main() {
    vec4 color = texture2D(uScene, vUv);
    color.rgb *= mix(vec3(1.0), uTint, clamp(uAmount, 0.0, 1.0));
    gl_FragColor = linearToOutputTexel(color);
}`;

/** 整幅画面按染色和浓度混色。别名跟当前语言走，代码本身不变。 */
export function postFragment(): string {
    return `uniform sampler2D uScene;
uniform vec3 uTint; // ${t("alias.tint")}
uniform float uAmount; // ${t("alias.amount")} [0, 1]
varying vec2 vUv;
void main() {
    vec4 color = texture2D(uScene, vUv);
    color.rgb *= mix(vec3(1.0), uTint, clamp(uAmount, 0.0, 1.0));
    gl_FragColor = linearToOutputTexel(color);
}`;
}

/** 去掉注释和空白后，和示例是同一份着色器。中英文别名都算。 */
export function isPostExample(source: string): boolean {
    const fold = (text: string): string => text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "").replace(/\s+/g, "");
    return fold(source) === fold(POST_BODY);
}

/** 示例刚加上时的染色和浓度。代码里没有写初值，WebGL 1 也不让 uniform 带初值。 */
export const POST_DEFAULTS: ShaderParam[] = [
    { name: "uTint", color: "#ffb8d1" },
    { name: "uAmount", value: [0.65] },
];

/** 按列表从上往下。空着色器不参与。 */
export function postChain(nodes: SceneNode[]): SceneNode[] {
    const posts: SceneNode[] = [];
    const seen = new Set<string>();
    const walk = (parent: string | null) => {
        for (const node of nodes) {
            if ((node.parent ?? null) !== parent || seen.has(node.id)) continue;
            seen.add(node.id);
            if (node.kind === "post" && node.shader?.trim()) posts.push(node);
            walk(node.id);
        }
    };
    walk(null);
    for (const node of nodes) {
        if (seen.has(node.id)) continue;
        if (node.kind === "post" && node.shader?.trim()) posts.push(node);
    }
    return posts;
}

/**
 * 把已经画好的画面再过一遍片段着色器。
 * 输入按 sRGB 取样，着色器里是线性颜色，最后一行仍写 linearToOutputTexel。
 * 输出画布是可以直接贴回游戏画面的像素。
 */
export class PostPass {
    private readonly scene = new Scene();
    private readonly camera = new OrthographicCamera(-1, 1, 1, -1, 0.1, 10);
    private readonly geometry = new PlaneGeometry(2, 2);
    private readonly mesh: Mesh;
    private readonly present: ShaderMaterial;
    private readonly target = new WebGLRenderTarget(2, 2, { depthBuffer: false, stencilBuffer: false });
    private readonly input = document.createElement("canvas");
    private readonly inputCtx = this.input.getContext("2d", { willReadFrequently: true });
    private readonly output = document.createElement("canvas");
    private readonly outputCtx = this.output.getContext("2d", { willReadFrequently: true });
    private readonly clear = new Color();
    private inputTexture: CanvasTextureType | null = null;
    private outputTexture: CanvasTextureType | null = null;
    private pixels = new Uint8Array(0);
    private width = 0;
    private height = 0;
    private readonly cache = new Map<string, { source: string; material: ShaderMaterial }>();

    constructor() {
        this.camera.position.set(0, 0, 5);
        this.mesh = new Mesh(this.geometry, new ShaderMaterial());
        this.mesh.frustumCulled = false;
        this.scene.add(this.mesh);
        this.present = new ShaderMaterial({
            uniforms: { uMap: { value: null } },
            vertexShader: PLATE_VERTEX,
            fragmentShader: IMAGE_FRAGMENT,
            depthTest: false,
            depthWrite: false,
        });
        this.target.texture.colorSpace = NoColorSpace;
        this.target.texture.generateMipmaps = false;
        this.target.texture.minFilter = LinearFilter;
        this.target.texture.magFilter = LinearFilter;
    }

    /** 染游戏画面上的一块。没有后处理时不动。 */
    gradeContext(
        renderer: WebGLRenderer,
        target: CanvasRenderingContext2D,
        x: number,
        y: number,
        w: number,
        h: number,
        scene: SceneData,
        images: ImageLibrary,
        note: (source: string, label: string) => void,
        time: number,
    ): void {
        const nodes = postChain(scene.nodes);
        if (!nodes.length || w < 1 || h < 1) return;
        const out = this.run(renderer, target.canvas, x, y, w, h, nodes, images, note, time);
        if (out) target.drawImage(out, x, y);
    }

    /** 染一张整图，给背景模式的编辑框用。没有后处理时返回空，调用方继续用原图。 */
    gradeSource(
        renderer: WebGLRenderer,
        source: CanvasImageSource,
        scene: SceneData,
        images: ImageLibrary,
        note: (source: string, label: string) => void,
        time: number,
    ): HTMLCanvasElement | null {
        const nodes = postChain(scene.nodes);
        if (!nodes.length) return null;
        const size = sourceSize(source);
        if (!size) return null;
        return this.run(renderer, source, 0, 0, size.w, size.h, nodes, images, note, time);
    }

    /** 编辑时画布上已经是场景。染完再画回这块 WebGL 画布。 */
    gradeFramebuffer(
        renderer: WebGLRenderer,
        scene: SceneData | null,
        images: ImageLibrary,
        note: (source: string, label: string) => void,
        time: number,
    ): void {
        if (!scene) return;
        const nodes = postChain(scene.nodes);
        if (!nodes.length) return;
        const el = renderer.domElement;
        const out = this.run(renderer, el, 0, 0, el.width, el.height, nodes, images, note, time);
        if (!out || !this.outputTexture) return;
        this.outputTexture.needsUpdate = true;
        this.present.uniforms.uMap.value = this.outputTexture;
        this.mesh.material = this.present;
        renderer.setRenderTarget(null);
        renderer.render(this.scene, this.camera);
    }

    private run(
        renderer: WebGLRenderer,
        source: CanvasImageSource,
        sx: number,
        sy: number,
        width: number,
        height: number,
        nodes: SceneNode[],
        images: ImageLibrary,
        note: (source: string, label: string) => void,
        time: number,
    ): HTMLCanvasElement | null {
        if (!this.inputCtx || !this.outputCtx) return null;
        this.ensure(width, height);
        if (!this.inputTexture || !this.outputTexture) return null;
        this.inputCtx.drawImage(source, sx, sy, width, height, 0, 0, width, height);
        this.inputTexture.needsUpdate = true;
        const clear = renderer.getClearColor(this.clear);
        const alpha = renderer.getClearAlpha();
        const previous = renderer.getRenderTarget();
        renderer.initTexture(images.white);
        renderer.setClearColor(0x000000, 1);
        let current: Texture = this.inputTexture;
        try {
            for (let index = 0; index < nodes.length; index += 1) {
                const node = nodes[index];
                if (!node) continue;
                const material = this.materialFor(node, note);
                this.bind(material, current, node, images, width, height, time);
                this.mesh.material = material;
                renderer.setRenderTarget(this.target);
                renderer.render(this.scene, this.camera);
                renderer.readRenderTargetPixels(this.target, 0, 0, width, height, this.pixels);
                this.blit(width, height);
                if (index < nodes.length - 1) {
                    this.outputTexture.needsUpdate = true;
                    current = this.outputTexture;
                }
            }
        } finally {
            renderer.setRenderTarget(previous);
            renderer.setClearColor(clear, alpha);
        }
        const live = new Set(nodes.map((node) => node.id));
        for (const [id, item] of this.cache) {
            if (live.has(id)) continue;
            item.material.dispose();
            this.cache.delete(id);
        }
        return this.output;
    }

    private materialFor(node: SceneNode, note: (source: string, label: string) => void): ShaderMaterial {
        const source = ensureUv(node.shader?.trim() || "");
        note(source, node.name?.trim() || t("kind.post"));
        const found = this.cache.get(node.id);
        if (found && found.source === source) return found.material;
        found?.material.dispose();
        const uniforms: Record<string, { value: unknown }> = {
            uScene: { value: this.inputTexture },
            uTime: { value: 0 },
            uClock: { value: 0 },
            uDate: { value: new Vector3() },
            uResolution: { value: new Vector2() },
        };
        const material = new ShaderMaterial({
            uniforms,
            vertexShader: PLATE_VERTEX,
            fragmentShader: source,
            depthTest: false,
            depthWrite: false,
        });
        this.cache.set(node.id, { source, material });
        return material;
    }

    private bind(material: ShaderMaterial, sceneTexture: Texture, node: SceneNode, images: ImageLibrary, width: number, height: number, time: number): void {
        material.uniforms.uScene.value = sceneTexture;
        writeTime(material.uniforms, time);
        const resolution = material.uniforms.uResolution.value as Vector2;
        resolution.set(width, height);
        const source = this.cache.get(node.id)?.source ?? "";
        applyShaderParams(material.uniforms, source, node.maps, POST_RESERVED, (name, url) => {
            if (!url) return images.white;
            return images.current(url, name) ?? images.white;
        });
    }

    private ensure(width: number, height: number): void {
        if (this.width === width && this.height === height && this.inputTexture && this.outputTexture) return;
        this.width = width;
        this.height = height;
        this.input.width = width;
        this.input.height = height;
        this.output.width = width;
        this.output.height = height;
        this.target.setSize(width, height);
        this.target.texture.colorSpace = NoColorSpace;
        this.inputTexture?.dispose();
        this.outputTexture?.dispose();
        this.inputTexture = canvasTexture(this.input);
        this.outputTexture = canvasTexture(this.output);
        this.pixels = new Uint8Array(width * height * 4);
    }

    private blit(width: number, height: number): void {
        if (!this.outputCtx) return;
        const image = this.outputCtx.createImageData(width, height);
        const row = width * 4;
        for (let y = 0; y < height; y += 1) {
            const src = (height - 1 - y) * row;
            const dst = y * row;
            for (let x = 0; x < row; x += 4) {
                image.data[dst + x] = linearByte(this.pixels[src + x]!);
                image.data[dst + x + 1] = linearByte(this.pixels[src + x + 1]!);
                image.data[dst + x + 2] = linearByte(this.pixels[src + x + 2]!);
                image.data[dst + x + 3] = this.pixels[src + x + 3]!;
            }
        }
        this.outputCtx.putImageData(image, 0, 0);
    }
}

/** 离屏目标按线性写出。贴回画面前要编回 sRGB。 */
function linearByte(value: number): number {
    const c = value / 255;
    const s = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
    return Math.max(0, Math.min(255, Math.round(s * 255)));
}

function canvasTexture(canvas: HTMLCanvasElement): CanvasTexture {
    const texture = new CanvasTexture(canvas);
    texture.colorSpace = SRGBColorSpace;
    texture.generateMipmaps = false;
    texture.minFilter = LinearFilter;
    texture.magFilter = LinearFilter;
    texture.flipY = true;
    return texture;
}

function sourceSize(source: CanvasImageSource): { w: number; h: number } | null {
    const width = source instanceof HTMLImageElement ? source.naturalWidth
        : source instanceof HTMLVideoElement ? source.videoWidth
        : source instanceof HTMLCanvasElement ? source.width
        : source instanceof ImageBitmap ? source.width
        : 0;
    const height = source instanceof HTMLImageElement ? source.naturalHeight
        : source instanceof HTMLVideoElement ? source.videoHeight
        : source instanceof HTMLCanvasElement ? source.height
        : source instanceof ImageBitmap ? source.height
        : 0;
    if (width < 1 || height < 1) return null;
    const max = 1024;
    if (width <= max && height <= max) return { w: width, h: height };
    const scale = max / Math.max(width, height);
    return { w: Math.max(1, Math.round(width * scale)), h: Math.max(1, Math.round(height * scale)) };
}
