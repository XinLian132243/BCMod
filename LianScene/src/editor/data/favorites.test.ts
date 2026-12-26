import { describe, expect, it } from "vitest";
import { bindSceneAssets } from "../../document/assets";
import { newNode, newText } from "../../document/nodes";
import { emptyScene, type SceneData, type SceneNode } from "../../types";
import { bindNodeScript, bindNodeShader, setMaterialType } from "./assetOps";
import { favoriteFromScene, favoriteScene, groupHash, makeFavorite, readFavorites, removeFavorite, saveFavorite, subtreeOf, type FavoriteStore } from "../favorites";
import { flattenGroup, insertGroup, insertProblem } from "./insertGroup";

function memoryStore(): FavoriteStore & { text: string | null } {
    const store = {
        text: null as string | null,
        read: () => store.text,
        write: (text: string) => {
            store.text = text;
        },
    };
    return store;
}

/** 根节点 → 子节点 → 孙节点，外加一个不相干的节点。根挂着色器，子节点挂脚本。 */
function sampleScene(): { scene: SceneData; root: string; child: string; grand: string } {
    const scene = emptyScene();
    scene.mode = "free";
    const root = newNode("mesh", "https://a.test/wood.png", "prop");
    const child = newNode("image", "https://a.test/cat.png", "prop");
    const grand = newText();
    const other = newNode("image", "https://a.test/dog.png", "prop");
    child.parent = root.id;
    grand.parent = child.id;
    child.position = { x: 1, y: 0, z: 0 };
    grand.position = { x: 0, y: 2, z: 0 };
    root.position = { x: 3, y: 0, z: 0 };
    root.name = "箱子";
    scene.nodes.push(root, other, child, grand);
    bindSceneAssets(scene);
    setMaterialType(scene, root.id, "shader");
    bindNodeShader(scene, root.id, "", "void main(){}", "木纹");
    bindNodeScript(scene, child.id, "", "export function onClick(){}", "点击");
    return { scene, root: root.id, child: child.id, grand: grand.id };
}

describe("收藏", () => {
    it("收集整组：根加子孙、引用的资产，根没有 parent", () => {
        const { scene, root } = sampleScene();
        const fav = makeFavorite(scene, root, "箱子")!;
        expect(fav.nodes).toHaveLength(3);
        expect(fav.nodes[0]!.parent).toBeUndefined();
        expect(fav.nodes[0]!.id).toBe(root);
        expect(fav.assets.map((item) => item.kind).sort()).toEqual(["image", "image", "script", "shader"]);
        expect(fav.assets.some((item) => item.url === "https://a.test/dog.png")).toBe(false);
        expect((fav.nodes[1] as { url?: string }).url).toBeUndefined();
    });

    it("存取：写入后读回，哈希不变；删除", () => {
        const { scene, root } = sampleScene();
        const store = memoryStore();
        const fav = makeFavorite(scene, root, "箱子")!;
        expect(saveFavorite(fav, store)).toBeNull();
        const list = readFavorites(store);
        expect(list).toHaveLength(1);
        expect(list[0]!.hash).toBe(fav.hash);
        expect(removeFavorite(fav.id, store)).toBeNull();
        expect(readFavorites(store)).toHaveLength(0);
    });

    it("坏数据整条丢掉", () => {
        const store = memoryStore();
        store.text = JSON.stringify([{ id: "x", nodes: [{ id: "nope", kind: "image" }], assets: [] }, 5]);
        expect(readFavorites(store)).toHaveLength(0);
    });

    it("超过单条上限时不写入", () => {
        const { scene, root } = sampleScene();
        const store = memoryStore();
        const fav = makeFavorite(scene, root, "x")!;
        fav.assets.push({ id: crypto.randomUUID(), kind: "shader", source: "x".repeat(210_000) });
        expect(saveFavorite(fav, store)).toBe("itemTooBig");
        expect(store.text).toBeNull();
    });

    it("添加后 GUID 全换、资产复用，哈希仍然一致", () => {
        const { scene, root } = sampleScene();
        const fav = makeFavorite(scene, root, "箱子")!;
        const result = insertGroup(fav, scene);
        const oldIds = new Set(scene.nodes.map((node) => node.id));
        expect(result.nodes.every((node) => !oldIds.has(node.id))).toBe(true);
        expect(result.added).toHaveLength(0);
        expect(result.nodes[1]!.parent).toBe(result.nodes[0]!.id);
        expect(result.nodes[2]!.parent).toBe(result.nodes[1]!.id);
        scene.nodes.push(...result.nodes);
        bindSceneAssets(scene);
        expect(makeFavorite(scene, result.rootId, "")!.hash).toBe(fav.hash);
    });

    it("目标场景没有这些资产时新建，且第二次添加复用第一次的", () => {
        const { scene, root } = sampleScene();
        const fav = makeFavorite(scene, root, "箱子")!;
        const target = emptyScene();
        target.mode = "free";
        const first = insertGroup(fav, target);
        expect(first.added).toHaveLength(4);
        target.nodes.push(...first.nodes);
        target.assets = [...first.added];
        const second = insertGroup(fav, target);
        expect(second.added).toHaveLength(0);
    });

    it("收藏里改名字不影响哈希；改内容会影响", () => {
        const { scene, root } = sampleScene();
        const fav = makeFavorite(scene, root, "箱子")!;
        const work = favoriteScene(fav);
        const same = favoriteFromScene({ ...fav, name: "别的名字" }, work)!;
        expect(same.hash).toBe(fav.hash);
        work.nodes[0]!.position.x = 9;
        expect(favoriteFromScene(fav, work)!.hash).not.toBe(fav.hash);
    });

    it("2D 收藏放进 3D 时根节点回到默认位置，子孙相对变换保留", () => {
        const scene = emptyScene();
        scene.mode = "2d";
        const image = newNode("image", "https://a.test/p.png", "prop", "2d");
        image.position = { x: 0.8, y: 0.2, z: 0 };
        scene.nodes.push(image);
        bindSceneAssets(scene);
        const fav = makeFavorite(scene, image.id, "")!;
        const target = emptyScene();
        target.mode = "free";
        const result = insertGroup(fav, target);
        expect(result.nodes[0]!.position).toEqual({ x: 0, y: 0, z: 0 });
        const { scene: free, root } = sampleScene();
        const tree = makeFavorite(free, root, "")!;
        const flat = emptyScene();
        flat.mode = "2d";
        expect(insertProblem(tree, flat)).toBeTruthy();
        const into = insertGroup(tree, target);
        expect(into.nodes[1]!.position).toEqual({ x: 1, y: 0, z: 0 });
    });

    it("场景里已有天空时拒绝第二个天空", () => {
        const scene = emptyScene();
        scene.mode = "free";
        const sky = newNode("skybox", "https://a.test/sky.png", "prop");
        scene.nodes.push(sky);
        bindSceneAssets(scene);
        const fav = makeFavorite(scene, sky.id, "")!;
        expect(insertProblem(fav, scene)).toBeTruthy();
        const empty = emptyScene();
        empty.mode = "free";
        expect(insertProblem(fav, empty)).toBeNull();
    });

    it("个人编辑规则：脚本、资产库、类型", () => {
        const { scene, root } = sampleScene();
        const fav = makeFavorite(scene, root, "")!;
        const target = emptyScene();
        target.mode = "free";
        const rules = { allowed: true, kinds: ["image", "model", "mesh", "text", "post"] as const, nodeCount: 0, assetCount: 0, maxNodes: 16, maxAssets: 16, library: true, scripts: true, roomAssets: [] };
        expect(insertProblem(fav, target, { ...rules, kinds: [...rules.kinds] })).toBeNull();
        expect(insertProblem(fav, target, { ...rules, kinds: [...rules.kinds], scripts: false })).toBeTruthy();
        expect(insertProblem(fav, target, { ...rules, kinds: [...rules.kinds], library: false })).toBeTruthy();
        expect(insertProblem(fav, target, { ...rules, kinds: ["image"] })).toBeTruthy();
    });

    it("拆平后子孙用世界坐标", () => {
        const { scene, root } = sampleScene();
        const nodes = subtreeOf(scene.nodes, root).map((node) => JSON.parse(JSON.stringify(node)) as SceneNode);
        flattenGroup(nodes);
        expect(nodes.every((node) => node.parent === undefined)).toBe(true);
        expect(nodes[1]!.position.x).toBeCloseTo(4);
        expect(nodes[2]!.position.x).toBeCloseTo(4);
        expect(nodes[2]!.position.y).toBeCloseTo(2);
    });

    it("groupHash 和节点 GUID 无关", () => {
        const { scene, root } = sampleScene();
        const fav = makeFavorite(scene, root, "")!;
        const swapped = JSON.parse(JSON.stringify(fav)) as typeof fav;
        const map = new Map<string, string>();
        for (const node of swapped.nodes) map.set(node.id, crypto.randomUUID());
        for (const node of swapped.nodes) {
            node.id = map.get(node.id)!;
            if (node.parent) node.parent = map.get(node.parent);
        }
        expect(groupHash(swapped)).toBe(fav.hash);
    });
});
