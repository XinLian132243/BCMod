import { sameAsset } from "../assetUrl";
import { bookSceneUrls, slotOf } from "../document/book";
import { sceneScriptUrls } from "../document/scripts";
import { sceneShaderUrls } from "../document/shaders";
import type { SceneWorld } from "../scene/world";
import { emptyScene, MAX_ENV_SHADER, type RoomBook, type SceneData } from "../types";
import type { ImageAssetItem } from "../scene/imageAssets";
import { JsonLibrary } from "./jsonLibrary";
import { TextLibrary } from "./textLibrary";

/** 网址场景、着色器、图片和模型走同一条下载管线。 */
export class DownloadPipeline {
    readonly files = new JsonLibrary();
    readonly texts = new TextLibrary();

    constructor(private readonly world: SceneWorld) {}

    stamp(): string {
        return `${this.files.revision}|${this.texts.revision}|${this.world.assetRevision}`;
    }

    watchBook(book: RoomBook | null): void {
        this.files.watch(book ? bookSceneUrls(book) : []);
        this.texts.watch(book ? this.textItems(book) : []);
    }

    watchScenes(scenes: SceneData[] | null): void {
        this.world.watchAssets(scenes);
    }

    pending(): boolean {
        return this.files.pending() || this.texts.pending() || this.world.assetsPending();
    }

    retry(url: string): void {
        this.files.retry(url);
        this.texts.retry(url);
        this.world.retryAsset(url);
    }

    releaseTrusted(): void {
        this.world.releaseTrusted();
        this.files.releaseTrusted();
        this.texts.releaseTrusted();
    }

    trust(url: string): void {
        this.world.trustAsset(url);
        this.files.releaseTrusted();
        this.texts.releaseTrusted();
    }

    report(): ImageAssetItem[] {
        return [...this.files.report(), ...this.texts.report(), ...this.world.assetReport()];
    }

    resolveSlot(book: RoomBook, id: string | null): SceneData | null {
        const slot = slotOf(book, id);
        if (!slot) return null;
        if (slot.url) return this.files.current(slot.url) ?? slot.scene ?? null;
        if (slot.scene) return slot.scene;
        // 压缩字符还没解开时先不要当成空场景，否则模式会落成自由场景。
        if (slot.pack) return null;
        return emptyScene();
    }

    resolvedScenes(book: RoomBook): SceneData[] {
        const scenes: SceneData[] = [];
        for (const slot of book.scenes) {
            if (slot.url) {
                const remote = this.files.current(slot.url);
                if (remote) scenes.push(remote);
                continue;
            }
            if (slot.scene) scenes.push(slot.scene);
        }
        return scenes;
    }

    private textItems(book: RoomBook): { url: string; label: string; kind: "shader" | "script"; limit: number }[] {
        const items: { url: string; label: string; kind: "shader" | "script"; limit: number }[] = [];
        const push = (url: string, label: string, kind: "shader" | "script", limit: number) => {
            const found = items.find((item) => sameAsset(item.url, url));
            if (found) {
                if (kind === "script" || found.kind === "script") {
                    found.kind = "script";
                    found.limit = 0;
                } else found.limit = Math.max(found.limit, limit);
                return;
            }
            items.push({ url, label, kind, limit });
        };
        for (const slot of book.scenes) {
            const scene = this.resolveSlot(book, slot.id);
            if (!scene) continue;
            for (const item of sceneShaderUrls(scene)) push(item.url, item.label, "shader", MAX_ENV_SHADER);
            for (const item of sceneScriptUrls(scene)) push(item.url, item.label, "script", 0);
        }
        return items;
    }
}
