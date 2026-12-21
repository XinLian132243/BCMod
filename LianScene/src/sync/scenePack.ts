import { MAX_SCENE_JSON } from "../types";

interface LzString {
    compressToBase64(input: string): string;
    decompressFromBase64(input: string): string | null;
}

function lz(): LzString | null {
    const lib = (globalThis as unknown as { LZString?: LzString }).LZString;
    return lib && typeof lib.compressToBase64 === "function" && typeof lib.decompressFromBase64 === "function" ? lib : null;
}

/** 把场景 JSON 收成压缩字符。不另存原文长度。 */
export function packSceneText(text: string): string {
    const lib = lz();
    if (!lib) return text;
    return lib.compressToBase64(text);
}

/**
 * 二次解码压缩字符。
 * 先按 LZString 解开；解不开时，若本身就是 JSON 也收下。
 */
export function unpackSceneText(pack: string): string | null {
    const clean = pack.trim();
    if (!clean) return null;
    const lib = lz();
    if (lib) {
        try {
            const text = lib.decompressFromBase64(clean);
            if (text && text.length <= MAX_SCENE_JSON) return text;
        } catch {
            // 不是压缩字符时再看它是不是原文。
        }
    }
    if ((clean.startsWith("{") || clean.startsWith("[")) && clean.length <= MAX_SCENE_JSON) return clean;
    return null;
}
