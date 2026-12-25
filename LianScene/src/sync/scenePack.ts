import { MAX_SCENE_JSON } from "../types";
import { z85Decode, z85Encode } from "./z85";
import { zstdCompress, zstdDecompress, zstdReady } from "./zstdCodec";

/** 新压缩字符的前缀。后面是 Zstd 5 帧的 Z85 文本。 */
export const PACK_PREFIX = "z5:";

interface LzString {
    decompressFromBase64(input: string): string | null;
}

const utf8 = new TextEncoder();
const utf8Text = new TextDecoder();

function lz(): LzString | null {
    const lib = (globalThis as unknown as { LZString?: LzString }).LZString;
    return lib && typeof lib.decompressFromBase64 === "function" ? lib : null;
}

function asJson(text: string): string | null {
    return (text.startsWith("{") || text.startsWith("[")) && text.length <= MAX_SCENE_JSON ? text : null;
}

function unpackZstd(pack: string): string | null {
    if (!zstdReady()) return null;
    const binary = z85Decode(pack.slice(PACK_PREFIX.length));
    if (!binary) return null;
    const raw = zstdDecompress(binary);
    if (!raw) return null;
    try {
        const text = utf8Text.decode(raw);
        return text.length <= MAX_SCENE_JSON ? text : null;
    } catch {
        return null;
    }
}

function unpackLz(pack: string): string | null {
    const lib = lz();
    if (!lib) return null;
    try {
        const text = lib.decompressFromBase64(pack);
        return text && text.length <= MAX_SCENE_JSON ? text : null;
    } catch {
        return null;
    }
}

/** 把文本收成 Zstd 5 + Z85 字符。WASM 还没就绪时先留原文。场景、分享库和大数据共用。 */
export function packSceneText(text: string): string {
    const packed = zstdCompress(utf8.encode(text));
    if (!packed) return text;
    return PACK_PREFIX + z85Encode(packed);
}

/**
 * 解开线路上的压缩字符。
 * 有 `z5:` 前缀就按 Zstd 解开；没有前缀的当作旧原文，避免把笔迹误当成 LZString。
 */
export function unpackWireText(pack: string, max = MAX_SCENE_JSON): string | null {
    if (pack.startsWith(PACK_PREFIX)) {
        const text = unpackZstd(pack);
        return text != null && text.length <= max ? text : null;
    }
    return pack.length <= max ? pack : null;
}

/**
 * 解开压缩字符。
 * 先认新的 Zstd 5 + Z85；再认旧的 LZString；本身就是 JSON 也收下。
 */
export function unpackSceneText(pack: string): string | null {
    const clean = pack.trim();
    if (!clean) return null;
    const json = asJson(clean);
    if (json) return json;
    if (clean.startsWith(PACK_PREFIX)) return unpackZstd(clean);
    return unpackLz(clean) ?? asJson(clean);
}
