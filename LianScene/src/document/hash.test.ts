import { describe, expect, it } from "vitest";
import { fullBookHash, packedBookHash } from "./hash";
import { emptyScene, type RoomBook, type SceneData } from "../types";

function sceneWith(script: string | undefined): SceneData {
    const scene = emptyScene();
    scene.nodes = [{
        id: "n1",
        kind: "image",
        url: "",
        name: "物品",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        ...(script ? { script } : {}),
    } as SceneData["nodes"][number]];
    scene.assets = script ? [{ id: script, kind: "script", source: "function onClick() {}" }] : [];
    return scene;
}

function bookWith(scene: SceneData, extra: Partial<RoomBook> = {}): RoomBook {
    return { v: 1, main: "a", scenes: [{ id: "a", scene }], ...extra };
}

const noText = (): string | null => null;

describe("房间场景哈希", () => {
    it("挪动物体后哈希要变", () => {
        const beforeScene = sceneWith(undefined);
        const afterScene = sceneWith(undefined);
        afterScene.nodes[0]!.position = { x: 1, y: 0, z: 0 };
        const before = fullBookHash(bookWith(beforeScene), (slot) => slot.scene ?? null, noText);
        const after = fullBookHash(bookWith(afterScene), (slot) => slot.scene ?? null, noText);
        expect(after).not.toBe(before);
    });

    it("删掉节点上的脚本后哈希要变", () => {
        const before = fullBookHash(bookWith(sceneWith("s1")), (slot) => slot.scene ?? null, noText);
        const after = fullBookHash(bookWith(sceneWith(undefined)), (slot) => slot.scene ?? null, noText);
        expect(after).not.toBe(before);
    });

    it("开关按拘束限制移动也要让哈希变", () => {
        const before = bookWith(sceneWith(undefined));
        const after = { ...bookWith(sceneWith(undefined)), bindMove: true };
        expect(fullBookHash(after, (slot) => slot.scene ?? null, noText))
            .not.toBe(fullBookHash(before, (slot) => slot.scene ?? null, noText));
    });

    it("只改分享设置也要让哈希变", () => {
        const scene = sceneWith(undefined);
        const before = fullBookHash(bookWith(scene), (slot) => slot.scene ?? null, noText);
        const after = fullBookHash(bookWith(scene, { shareScripts: false }), (slot) => slot.scene ?? null, noText);
        expect(after).not.toBe(before);
    });

    it("发出去的压缩正文变了，写入房间的哈希也要变", () => {
        const before = packedBookHash({ v: 1, main: "a", scenes: [{ id: "a", pack: "before" }] });
        const after = packedBookHash({ v: 1, main: "a", scenes: [{ id: "a", pack: "after" }] });
        expect(after).not.toBe(before);
    });

    it("撤销分享项也要让哈希变", () => {
        const scene = sceneWith(undefined);
        const before = fullBookHash(bookWith(scene), (slot) => slot.scene ?? null, noText);
        const after = fullBookHash(
            bookWith(scene, { shareRevoked: [{ member: 42, nodes: ["x"] }] }),
            (slot) => slot.scene ?? null,
            noText,
        );
        expect(after).not.toBe(before);
    });
});
