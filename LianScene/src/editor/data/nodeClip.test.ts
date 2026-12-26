import { describe, expect, it } from "vitest";
import { parseFavorite, readFavorites, saveFavorites, type Favorite, type FavoriteStore } from "../favorites";
import { exportNodes, importNodes, MAX_CLIP_ITEMS, NODE_CLIP_TYPE } from "../nodeClip";

function memory(): FavoriteStore {
    let text: string | null = null;
    return { read: () => text, write: (next) => { text = next; } };
}

const ROOT = "4d1f6a0e-2222-4aaa-8bbb-000000000001";
const CHILD = "4d1f6a0e-2222-4aaa-8bbb-000000000002";
const TEX = "4d1f6a0e-2222-4aaa-8bbb-000000000003";

function fav(x = 0, folder = "家具"): Favorite {
    return parseFavorite({
        id: "local-id",
        name: "桌子",
        folder,
        mode: "free",
        assets: [{ id: TEX, kind: "image", url: "https://example.com/wood.png", wrap: "repeat" }],
        nodes: [
            { id: ROOT, kind: "mesh", shape: "box", role: "prop", asset: TEX, position: { x, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, facing: "plane" },
            { id: CHILD, kind: "mesh", shape: "sphere", role: "prop", parent: ROOT, position: { x: 0, y: 1, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, facing: "plane" },
        ],
    })!;
}

describe("节点剪贴板", () => {
    it("导出再导入，内容哈希不变，id 换新", () => {
        const item = fav();
        const text = exportNodes([item]);
        expect((JSON.parse(text) as { type: string }).type).toBe(NODE_CLIP_TYPE);
        const result = importNodes(text);
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        expect(result.items.length).toBe(1);
        const back = result.items[0]!;
        expect(back.hash).toBe(item.hash);
        expect(back.id).not.toBe(item.id);
        expect(back.name).toBe("桌子");
        expect(back.folder).toBe("家具");
        expect(back.nodes[1]!.parent).toBe(back.nodes[0]!.id);
    });

    it("导入到某个文件夹时接在前面", () => {
        const result = importNodes(exportNodes([fav()]), "收到");
        expect(result.ok && result.items[0]!.folder).toBe("收到/家具");
    });

    it("认单条对象和数组，坏的条目跳过", () => {
        const one = importNodes(JSON.stringify(fav()));
        expect(one.ok && one.items.length).toBe(1);
        const list = importNodes(JSON.stringify([fav(), { nodes: [{ id: "x" }] }, 3]));
        expect(list.ok).toBe(true);
        if (list.ok) {
            expect(list.items.length).toBe(1);
            expect(list.skipped).toBe(2);
        }
    });

    it("不是节点文本时说明原因", () => {
        expect(importNodes("hello")).toEqual({ ok: false, reason: "notJson" });
        expect(importNodes("{\"a\":1}")).toEqual({ ok: false, reason: "notNodes" });
        expect(importNodes("[]")).toEqual({ ok: false, reason: "empty" });
        expect(importNodes(JSON.stringify(Array.from({ length: MAX_CLIP_ITEMS + 1 }, () => fav())))).toEqual({ ok: false, reason: "tooMany" });
    });

    it("一次存多条，和已有内容相同的跳过", () => {
        const store = memory();
        const first = saveFavorites([fav(0)], store);
        expect(first.added.length).toBe(1);
        const result = importNodes(exportNodes([fav(0), fav(2)]));
        expect(result.ok).toBe(true);
        if (!result.ok) return;
        const again = saveFavorites(result.items, store);
        expect(again.added.length).toBe(1);
        expect(again.same).toBe(1);
        expect(readFavorites(store).length).toBe(2);
    });
});
