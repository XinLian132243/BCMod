import { initialize } from "zstd-wasm/module";
import { compress } from "zstd-wasm/compress";
import { decompress } from "zstd-wasm/decompress";
import zstdWasm from "zstd-wasm/binary";
import { MAX_SCENE_JSON } from "../types";

/** 场景和分享库统一用的压缩等级。 */
export const ZSTD_LEVEL = 5;

let ready = false;
let loading: Promise<boolean> | null = null;

/** 启动时把内联的 Zstd WASM 准备好。失败时压缩退回原文。 */
export function loadZstdCodec(): Promise<boolean> {
    if (ready) return Promise.resolve(true);
    if (!loading) {
        loading = initialize(() => Promise.resolve(zstdWasm))
            .then(() => {
                ready = true;
                return true;
            })
            .catch((error) => {
                loading = null;
                console.error("[LianScene] Zstd 初始化失败", error);
                return false;
            });
    }
    return loading;
}

export function zstdReady(): boolean {
    return ready;
}

export function zstdCompress(bytes: Uint8Array): Uint8Array | null {
    if (!ready) return null;
    try {
        return compress(bytes, ZSTD_LEVEL);
    } catch {
        return null;
    }
}

export function zstdDecompress(bytes: Uint8Array): Uint8Array | null {
    if (!ready || !bytes.length) return null;
    try {
        const out = decompress(bytes, { defaultHeapSize: MAX_SCENE_JSON });
        if (!out.length || out.length > MAX_SCENE_JSON) return null;
        return out;
    } catch {
        return null;
    }
}
