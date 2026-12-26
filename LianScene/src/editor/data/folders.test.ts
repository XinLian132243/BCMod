import { describe, expect, it } from "vitest";
import { cleanFolder, folderTree, movePath, readFolders, type FolderStore } from "../favoriteFolders";
import { addFolder, groupHash, moveFavorite, parseFavorite, readFavorites, removeFolder, renameFolder, saveFavorite, type Favorite, type FavoriteStore } from "../favorites";

function memory(): FavoriteStore & FolderStore {
    let text: string | null = null;
    return { read: () => text, write: (next) => { text = next; } };
}

const GUIDS = ["9b7c1e2a-1111-4aaa-8bbb-000000000001", "9b7c1e2a-1111-4aaa-8bbb-000000000002", "9b7c1e2a-1111-4aaa-8bbb-000000000003"];

function item(index: number, folder: string): Favorite {
    const node = { id: GUIDS[index]!, kind: "mesh", shape: "box", role: "prop", position: { x: index, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, facing: "plane" };
    return parseFavorite({ id: `fav-${index}`, name: `n${index}`, folder, mode: "free", nodes: [node], assets: [] })!;
}

describe("文件夹路径", () => {
    it("整理空白、空层、层数和字数", () => {
        expect(cleanFolder(" 家具 // 桌椅 /")).toBe("家具/桌椅");
        expect(cleanFolder("a/b/c/d/e")).toBe("a/b/c/d");
        expect(cleanFolder("x".repeat(30))).toBe("x".repeat(24));
        expect(cleanFolder(3)).toBe("");
    });

    it("改名只换开头一段", () => {
        expect(movePath("a/b/c", "a/b", "x")).toBe("x/c");
        expect(movePath("ab/c", "a", "x")).toBe("ab/c");
    });

    it("按路径挂成树，空文件夹也在", () => {
        const tree = folderTree([item(0, "a/b"), item(1, ""), item(2, "a")], (entry) => entry.folder, ["z"]);
        expect(tree.items.length).toBe(1);
        expect(tree.folders.map((node) => node.path)).toEqual(["a", "z"]);
        expect(tree.folders[0]!.total).toBe(2);
        expect(tree.folders[0]!.folders[0]!.path).toBe("a/b");
    });
});

describe("收藏的文件夹", () => {
    it("文件夹不影响整组哈希", () => {
        expect(item(0, "a").hash).toBe(item(0, "b").hash);
        expect(groupHash(item(0, "a"))).toBe(item(0, "").hash);
    });

    it("挪动、改名、删除", () => {
        const store = memory();
        const folders = memory();
        saveFavorite(item(0, "a/b"), store);
        saveFavorite(item(1, "a"), store);
        saveFavorite(item(2, ""), store);
        expect(addFolder("空的", folders)).toBe(true);

        moveFavorite("fav-2", "a/b", store);
        expect(readFavorites(store).find((entry) => entry.id === "fav-2")!.folder).toBe("a/b");

        expect(renameFolder("a", "a/b/c", store, folders)).toBe("inside");
        expect(renameFolder("a", "家具", store, folders)).toBeNull();
        expect(readFavorites(store).map((entry) => entry.folder).sort()).toEqual(["家具", "家具/b", "家具/b"]);

        expect(removeFolder("家具/b", true, store, folders)).toBeNull();
        expect(readFavorites(store).map((entry) => entry.folder)).toEqual(["家具", "家具", "家具"]);

        expect(removeFolder("家具", false, store, folders)).toBeNull();
        expect(readFavorites(store)).toEqual([]);
        expect(readFolders(folders)).toEqual(["空的"]);
    });
});
