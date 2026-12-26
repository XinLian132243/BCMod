import type { OwnedNode, RoomBook, SceneAsset, SceneData, SceneSlot } from "../types";
import { resolveScripts } from "./scripts";
import { resolveShaders } from "./shaders";

function stableText(value: unknown): string {
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map((item) => stableText(item)).join(",")}]`;
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableText(record[key])}`).join(",")}}`;
}

function hashText(text: string): string {
    let h1 = 0x811c9dc5;
    let h2 = 0x811c9dc5 ^ 0x12345678;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ code, 0x01000193);
        h2 = Math.imul(h2 ^ code, 0x01000193);
    }
    return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

/**
 * 保存时的内容哈希。本地场景用解开后的完整对象，网址场景用下载后的正文，
 * 着色器网址也换成已下载的源码。
 */
export function fullBookHash(
    book: RoomBook,
    sceneOf: (slot: SceneSlot) => SceneData | null,
    textOf: (url: string) => string | null,
): string {
    const scenes = book.scenes.map((slot) => {
        const raw = sceneOf(slot);
        const scene = raw ? resolveScripts(resolveShaders(raw, textOf), textOf) : null;
        return {
            id: slot.id,
            name: slot.name ?? "",
            url: slot.url ?? "",
            scene,
        };
    });
    return hashText(stableText({ main: book.main, scenes }));
}

/** 分享库保存时的内容哈希。只在本机保存时计算，收到别人的包时沿用对方带来的哈希。 */
export function shareBagHash(assets: SceneAsset[], share: OwnedNode[]): string {
    return hashText(stableText({ assets, share }));
}
