import { beforeEach, describe, expect, it, vi } from "vitest";
import { forgetRoomBook, readRoomBook } from "./roomStore";

function packOf(mode: string): string {
    return JSON.stringify({ v: 1, mode, nodes: [], assets: [] });
}

function setRoomScene(scene: unknown): void {
    (globalThis as { ChatRoomData?: unknown }).ChatRoomData = { MapData: { Type: "Never", LianScene: scene } };
}

describe("房间场景同步", () => {
    beforeEach(() => {
        forgetRoomBook();
        vi.stubGlobal("ChatRoomPlayerIsAdmin", () => false);
    });

    it("房主改完场景后，客人读到的是新的一份", () => {
        setRoomScene({ v: 1, main: "a", hash: "h1", scenes: [{ id: "a", pack: packOf("2d") }] });
        expect(readRoomBook()?.scenes[0]?.scene?.mode).toBe("2d");

        // 服务器重发整份房间设置，是一个新对象。内容变了哈希一定变。
        setRoomScene({ v: 1, main: "a", hash: "h2", scenes: [{ id: "a", pack: packOf("free") }] });
        expect(readRoomBook()?.scenes[0]?.scene?.mode).toBe("free");
    });

    it("同一个对象上的哈希变了，要重新读", () => {
        const scene = { v: 1, main: "a", hash: "h1", scenes: [{ id: "a", pack: packOf("2d") }] };
        setRoomScene(scene);
        expect(readRoomBook()?.scenes[0]?.scene?.mode).toBe("2d");
        scene.hash = "h2";
        scene.scenes[0]!.pack = packOf("free");
        expect(readRoomBook()?.scenes[0]?.scene?.mode).toBe("free");
    });

    it("哈希没变时沿用上一份，不因对象换了就重解", () => {
        setRoomScene({ v: 1, main: "a", hash: "same", scenes: [{ id: "a", pack: packOf("2d") }] });
        expect(readRoomBook()?.scenes[0]?.scene?.mode).toBe("2d");
        setRoomScene({ v: 1, main: "a", hash: "same", scenes: [{ id: "a", pack: packOf("free") }] });
        expect(readRoomBook()?.scenes[0]?.scene?.mode).toBe("2d");
    });

    it("没带哈希时按正文重新读，不沿用上一份", () => {
        setRoomScene({ v: 1, main: "a", scenes: [{ id: "a", pack: packOf("2d") }] });
        expect(readRoomBook()?.scenes[0]?.scene?.mode).toBe("2d");

        setRoomScene({ v: 1, main: "a", scenes: [{ id: "a", pack: packOf("free") }] });
        expect(readRoomBook()?.scenes[0]?.scene?.mode).toBe("free");
    });
});
