import { describe, expect, it } from "vitest";
import { PACK_PREFIX, packSceneText, unpackSceneText } from "./scenePack";
import { zstdReady } from "./zstdCodec";

/**
 * 压缩器是异步加载的 WASM，没就绪时 packSceneText 会原样留下文本。
 * 场景和分享库都常驻在存档里，每次进房都会重发，所以保存路径必须先查 zstdReady，
 * 否则一次早保存会让房间长期按原文发，体积差好几倍。
 * 这里不加载 WASM（测试环境取不到 zstd.wasm），只锁住未就绪时的行为。
 */
describe("场景压缩", () => {
    it("压缩器没就绪时留原文，所以保存前必须自己查就绪状态", () => {
        expect(zstdReady()).toBe(false);
        const text = JSON.stringify({ v: 1, nodes: [], assets: [] });
        const packed = packSceneText(text);
        expect(packed).toBe(text);
        expect(packed.startsWith(PACK_PREFIX)).toBe(false);
    });

    it("没有前缀的原文仍能读回来，兼容旧房间", () => {
        const text = JSON.stringify({ v: 1, nodes: [] });
        expect(unpackSceneText(text)).toBe(text);
    });
});
