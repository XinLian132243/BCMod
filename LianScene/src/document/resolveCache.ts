import type { SceneData } from "../types";

/** 正文长度加短哈希。用来判断下载源码有没有换，不必把整段正文拼进缓存键。 */
export function textMark(text: string | undefined): string {
    const value = text ?? "";
    let hash = 0x811c9dc5;
    for (let i = 0; i < value.length; i++) hash = Math.imul(hash ^ value.charCodeAt(i), 0x01000193);
    return `${value.length}:${(hash >>> 0).toString(16)}`;
}

/** 场景没改、下载修订也没变时，复用上一份解析结果。 */
export class ResolveCache {
    private view: SceneData | null = null;
    private key = "";

    resolve(stamp: string, extra: string, build: () => SceneData): SceneData {
        const key = `${stamp}|${extra}`;
        if (this.view && this.key === key) return this.view;
        this.key = key;
        this.view = build();
        return this.view;
    }

    clear(): void {
        this.view = null;
        this.key = "";
    }
}

/** 同一帧里多次读取同一份显示场景时，按标记复用，包括空结果。 */
export class SceneMemo {
    private key = "";
    private value: SceneData | null = null;
    private ready = false;

    read(key: string, build: () => SceneData | null): SceneData | null {
        if (this.ready && this.key === key) return this.value;
        this.key = key;
        this.value = build();
        this.ready = true;
        return this.value;
    }

    clear(): void {
        this.key = "";
        this.value = null;
        this.ready = false;
    }
}
