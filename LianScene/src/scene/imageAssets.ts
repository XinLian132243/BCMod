import {
    ClampToEdgeWrapping,
    DataTexture,
    MirroredRepeatWrapping,
    RepeatWrapping,
    SRGBColorSpace,
    Texture,
    TextureLoader,
    type Wrapping,
} from "three";
import { onlineAsset, sameAsset } from "../assetUrl";
import { kindLabel, labelSep, t } from "../locale";
import { mayDownload } from "../sync/hostTrust";
import type { SceneData, SceneTexture, WrapMode } from "../types";

export type ImageAssetState = "loading" | "ready" | "failed" | "blocked";

export interface ImageAssetItem {
    url: string;
    label: string;
    state: ImageAssetState;
}

interface ImageJob {
    url: string;
    label: string;
    state: ImageAssetState | "idle";
    texture: Texture | null;
    token: number;
    /** 这一轮已经自动重下了几次。 */
    tries: number;
    needed: boolean;
    waiters: ((texture: Texture) => void)[];
}

/** 下载失败后自动重下的等待时间（毫秒）。用完才算失败。 */
const AUTO_RETRY = [1500, 4000, 10000];

/** 房间里的图片统一在这里下载。没下完时画面用占位图，下完再换成这张。 */
export class ImageLibrary {
    readonly blank: Texture;
    readonly white: Texture;
    private readonly loader = new TextureLoader();
    private readonly jobs: ImageJob[] = [];
    private wraps: SceneTexture[] = [];
    private wrapKey = "";
    /** 有图下完或失败时加一，2D 背景据此重画。 */
    revision = 0;

    constructor() {
        this.loader.setCrossOrigin("anonymous");
        const blank = new Uint8Array([0, 0, 0, 0]);
        this.blank = new DataTexture(blank, 1, 1);
        this.blank.colorSpace = SRGBColorSpace;
        this.blank.needsUpdate = true;
        const white = new Uint8Array([255, 255, 255, 255]);
        this.white = new DataTexture(white, 1, 1);
        this.white.colorSpace = SRGBColorSpace;
        this.white.needsUpdate = true;
    }

    /** 当前房间还要用的图。新出现的开始下载，拿掉的只从名单里隐藏，缓存留着。 */
    watch(items: { url: string; label: string }[]): void {
        const live = new Set<ImageJob>();
        for (const item of items) {
            const job = this.ensure(item.url, item.label);
            job.label = item.label;
            job.url = item.url;
            job.needed = true;
            live.add(job);
            if (job.state === "idle" || job.state === "blocked") this.start(job);
        }
        for (const job of this.jobs) job.needed = live.has(job);
    }

    /** 另外几份场景也要用的图。只补进名单，不把当前场景的图拿掉。 */
    remember(items: { url: string; label: string }[]): void {
        for (const item of items) {
            const job = this.ensure(item.url, item.label);
            job.label = item.label;
            job.url = item.url;
            job.needed = true;
            if (job.state === "idle" || job.state === "blocked") this.start(job);
        }
    }

    /** 场景重建时丢掉上一批替换回调，避免换到已经拆掉的模型上。 */
    resetWaiters(): void {
        for (const job of this.jobs) job.waiters.length = 0;
    }

    /** 已经下好就返回这张图，否则开始下载并返回 null。 */
    current(url: string, label: string): Texture | null {
        const job = this.ensure(url, label);
        job.needed = true;
        if (job.state === "ready" && job.texture) return job.texture;
        if (job.state !== "loading" && job.state !== "ready") this.start(job);
        return null;
    }

    /** 界面用的图。下好后返回已经载入的画面，不把原网址交给页面。 */
    picture(url: string, label: string): { state: ImageAssetState; image: CanvasImageSource | null } {
        const job = this.ensure(url, label);
        job.needed = true;
        if (job.state !== "loading" && job.state !== "ready") this.start(job);
        const image = job.texture?.image;
        const ready = job.state === "ready" && image && typeof image === "object";
        return {
            state: (job.state === "idle" ? "loading" : job.state) as ImageAssetState,
            image: ready ? image as CanvasImageSource : null,
        };
    }

    /** 登记一张图。已经下好就立刻回调，否则先等，画面继续用占位图。 */
    request(url: string, label: string, apply: (texture: Texture) => void): void {
        const job = this.ensure(url, label);
        job.needed = true;
        if (job.state === "ready" && job.texture) {
            apply(job.texture);
            return;
        }
        job.waiters.push(apply);
        if (job.state !== "loading" && job.state !== "ready") this.start(job);
    }

    retry(url: string): void {
        const job = this.find(url);
        if (!job || job.state === "ready") return;
        this.start(job);
    }

    /** 白名单变了以后，已经允许的地址重新开始下载。 */
    releaseTrusted(): void {
        for (const job of this.jobs) {
            if (job.needed && job.state === "blocked") this.start(job);
        }
    }

    setWraps(list: SceneTexture[] | undefined): void {
        const next = list ?? [];
        const key = next.map((item) => `${item.wrap}\0${item.url}`).join("\n");
        if (key === this.wrapKey) return;
        this.wrapKey = key;
        this.wraps = next;
        for (const job of this.jobs) {
            if (job.texture) this.applyWrap(job.texture, job.url);
        }
    }

    pending(): boolean {
        return this.jobs.some((job) => job.needed && job.state !== "ready");
    }

    report(): ImageAssetItem[] {
        return this.jobs.filter((job) => job.needed && job.state !== "idle").map((job) => ({
            url: job.url,
            label: job.label,
            state: job.state as ImageAssetState,
        }));
    }

    keeps(map: Texture): boolean {
        if (map === this.white || map === this.blank) return true;
        return this.jobs.some((job) => job.texture === map);
    }

    private ensure(url: string, label: string): ImageJob {
        const found = this.find(url);
        if (found) return found;
        const job: ImageJob = {
            url,
            label,
            state: "idle",
            texture: null,
            token: 0,
            tries: 0,
            needed: false,
            waiters: [],
        };
        this.jobs.push(job);
        return job;
    }

    private find(url: string): ImageJob | undefined {
        return this.jobs.find((job) => sameAsset(job.url, url));
    }

    /** auto 为真时是失败后的自动重下，保留已用的次数；手动重下或新任务从头计数。 */
    private start(job: ImageJob, auto = false): void {
        if (!auto) job.tries = 0;
        if (!mayDownload(job.url)) {
            if (job.state !== "blocked") {
                job.state = "blocked";
                this.revision += 1;
            }
            return;
        }
        const token = ++job.token;
        job.state = "loading";
        this.loader.load(onlineAsset(job.url), (texture) => {
            if (token !== job.token) {
                texture.dispose();
                return;
            }
            if (!imageReady(texture)) {
                texture.dispose();
                job.state = "failed";
                this.revision += 1;
                return;
            }
            texture.colorSpace = SRGBColorSpace;
            this.applyWrap(texture, job.url);
            if (job.texture && job.texture !== texture) job.texture.dispose();
            job.texture = texture;
            job.state = "ready";
            this.revision += 1;
            const waiters = job.waiters.splice(0);
            for (const apply of waiters) apply(texture);
        }, undefined, () => {
            if (token !== job.token) return;
            // 网络抖动或服务器一时忙时自动再下，几次都不行才标失败。
            if (job.tries < AUTO_RETRY.length) {
                const wait = AUTO_RETRY[job.tries]!;
                job.tries += 1;
                window.setTimeout(() => {
                    if (token === job.token && job.needed) this.start(job, true);
                }, wait);
                return;
            }
            job.state = "failed";
            this.revision += 1;
        });
    }

    private applyWrap(texture: Texture, url: string): void {
        const saved = this.wraps.find((item) => sameAsset(item.url, url));
        const wrap = textureWrap(saved?.wrap ?? "repeat");
        if (texture.wrapS === wrap && texture.wrapT === wrap) return;
        texture.wrapS = wrap;
        texture.wrapT = wrap;
        texture.needsUpdate = true;
    }
}

/** 这个房间实际会采样的图，同一张只列一次。 */
export function sceneImages(data: SceneData): { url: string; label: string }[] {
    const items: { url: string; label: string }[] = [];
    const push = (url: string | undefined, label: string) => {
        const clean = url?.trim();
        if (!clean) return;
        const found = items.find((item) => sameAsset(item.url, clean));
        if (found) {
            if (!found.label.split("、").includes(label)) found.label = `${found.label}、${label}`;
            return;
        }
        const file = fileName(clean);
        items.push({ url: clean, label: file && file !== label ? `${label} · ${file}` : label });
    };
    for (const map of data.envMaps ?? []) push(map.url, map.name || "环境贴图");
    for (const node of data.nodes) {
        if (node.kind === "skybox") push(node.url, "天空");
        else if (node.kind === "fixedRoom" || node.kind === "sheet") push(node.url, "背景图");
        else if (node.kind === "roomBox") push(node.url, "房间盒");
        else if (node.kind === "image") push(node.url, node.name?.trim() || "图片");
        else if (node.kind === "mesh") push(node.url, node.name?.trim() || "贴图");
        if (node.kind === "fixedRoom") push(node.farUrl, "远景");
        for (const map of node.maps ?? []) push(map.url, map.name || "着色器贴图");
    }
    return items;
}

function fileName(url: string): string {
    const clean = (url.split(/[?#]/)[0] ?? url).replace(/\/+$/, "");
    const base = clean.split("/").pop() ?? "";
    try {
        return decodeURIComponent(base);
    } catch {
        return base;
    }
}

function imageReady(texture: Texture): boolean {
    const image = texture.image as { naturalWidth?: number; width?: number } | null | undefined;
    if (!image) return false;
    const width = image.naturalWidth ?? image.width ?? 0;
    return width > 0;
}

function textureWrap(mode: WrapMode): Wrapping {
    if (mode === "clamp") return ClampToEdgeWrapping;
    if (mode === "mirror") return MirroredRepeatWrapping;
    return RepeatWrapping;
}
