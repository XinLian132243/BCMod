import { describe, expect, it } from "vitest";
import { parseRoomBook } from "./book";
import { zstdReady } from "../sync/zstdCodec";

describe("房间场景模式", () => {
    it("明文场景保留背景模式", () => {
        const pack = JSON.stringify({ v: 1, mode: "2d", nodes: [], assets: [] });
        const book = parseRoomBook({ v: 1, main: "a", scenes: [{ id: "a", pack }] });
        expect(book?.scenes[0]?.scene?.mode).toBe("2d");
    });

    it("压缩器没就绪时不把压缩场景落成自由场景", () => {
        expect(zstdReady()).toBe(false);
        const book = parseRoomBook({ v: 1, main: "a", scenes: [{ id: "a", pack: "z5:not-ready" }] });
        expect(book?.scenes[0]?.pack).toBe("z5:not-ready");
        expect(book?.scenes[0]?.scene).toBeUndefined();
    });
});
