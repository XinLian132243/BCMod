import { initialize } from "zstd-wasm/module";
import { compress } from "zstd-wasm/compress";
import { decompress } from "zstd-wasm/decompress";
import zstdWasm from "zstd-wasm/binary";
import { MAX_SCENE_JSON } from "../types";

/** 场景和分享库统一用的压缩等级。 */
export const ZSTD_LEVEL = 5;

let ready = false;
let loading: Promise<boolean> | null = null;
const readyWaiters: (() => void)[] = [];

/** 压缩器就绪后调用。已经就绪则立刻调用。 */
export function onZstdReady(fn: () => void): void {
    if (ready) fn();
    else readyWaiters.push(fn);
}

/** 插件启动时就把内联的 Zstd WASM 准备好。没准备好之前不要读写压缩数据。 */
export function loadZstdCodec(): Promise<boolean> {
    if (ready) return Promise.resolve(true);
    if (!loading) {
        loading = initialize(() => Promise.resolve(zstdWasm))
            .then(() => {
                ready = true;
                for (const fn of readyWaiters.splice(0)) fn();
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
