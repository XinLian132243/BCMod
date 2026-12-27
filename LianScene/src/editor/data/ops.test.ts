import { describe, expect, it } from "vitest";
import { bindSceneAssets, dropUnusedAssets, unusedAssets } from "../../document/assets";
import { newNode, newText } from "../../document/nodes";
import { emptyScene, type SceneData } from "../../types";
import * as asset from "./assetOps";
import * as library from "./libraryOps";
import * as node from "./nodeOps";

function sceneWith(...kinds: ("image" | "model" | "mesh")[]): SceneData {
    const scene = emptyScene();
    for (const kind of kinds) scene.nodes.push(newNode(kind, kind === "mesh" ? "" : `https://a.test/${kind}.png`, "prop"));
    bindSceneAssets(scene);
    return scene;
}

describe("nodeOps", () => {
    it("setName 留空时回到种类加序号", () => {
        const scene = sceneWith("image", "image");
        const [a] = scene.nodes;
        expect(node.setName(scene, a!.id, "  ").changed).toBe(true);
        expect(a!.name).toMatch(/1$/);
        expect(node.setName(scene, a!.id, "门").changed).toBe(true);
        expect(a!.name).toBe("门");
        expect(node.setName(scene, a!.id, "门").changed).toBe(false);
    });

    it("setTransform 拒绝背景和非法数", () => {
        const scene = sceneWith("image");
        const id = scene.nodes[0]!.id;
        expect(node.setTransform(scene, id, "position", "x", Number.NaN).changed).toBe(false);
        expect(node.setTransform(scene, id, "position", "x", 2).changed).toBe(true);
        expect(scene.nodes[0]!.position.x).toBe(2);
        const sheet = newNode("sheet", "https://a.test/bg.png", "prop");
        scene.nodes.push(sheet);
        expect(node.setTransform(scene, sheet.id, "position", "x", 3).changed).toBe(false);
    });

    it("setUrl 换图后资源库跟着换，同网址共用一条", () => {
        const scene = sceneWith("image", "image");
        const [a, b] = scene.nodes;
        node.setUrl(scene, b!.id, a!.url, "新图");
        expect(a!.asset).toBe(b!.asset);
        expect(scene.assets?.filter((item) => item.kind === "image")).toHaveLength(1);
    });

    it("setLight 夹住范围", () => {
        const scene = emptyScene();
        const light = newNode("light", "", "prop");
        scene.nodes.push(light);
        node.setLight(scene, light.id, "spot", "#ff0000", 99, -1, 10);
        expect(light.intensity).toBe(40);
        expect(light.distance).toBe(0);
        expect(light.angle).toBeLessThan(Math.PI / 2);
    });

    it("removeNode 子节点挂到上一级", () => {
        const scene = sceneWith("image", "image", "image");
        const [a, b, c] = scene.nodes;
        b!.parent = a!.id;
        c!.parent = b!.id;
        node.removeNode(scene, b!.id);
        expect(scene.nodes).toHaveLength(2);
        expect(c!.parent).toBe(a!.id);
    });

    it("setTextLook 规整文字样式", () => {
        const scene = emptyScene();
        const text = newText();
        scene.nodes.push(text);
        node.setTextLook(scene, text.id, { ...text.textStyle!, text: "你好" });
        expect(text.textStyle?.text).toBe("你好");
    });
});

describe("assetOps", () => {
    it("bindNodeShader 内嵌源码另建一条，选已有时沿用 GUID", () => {
        const scene = sceneWith("mesh", "mesh");
        const [a, b] = scene.nodes;
        asset.setMaterialType(scene, a!.id, "shader");
        asset.bindNodeShader(scene, a!.id, "", "void main(){}", "甲");
        const ref = a!.shaderRef;
        expect(ref).toBeTruthy();
        expect(scene.assets?.find((item) => item.id === ref)?.name).toBe("甲");
        asset.bindNodeShader(scene, b!.id, "", "void main(){}", undefined, ref);
        expect(b!.shaderRef).toBe(ref);
        expect(b!.shader).toBe("void main(){}");
    });

    it("setShader 网址着色器只读", () => {
        const scene = sceneWith("mesh");
        const id = scene.nodes[0]!.id;
        asset.bindNodeShader(scene, id, "https://a.test/x.glsl", "");
        const result = asset.setShader(scene, id, "x");
        expect(result.changed).toBe(false);
        expect(result.message).toBeTruthy();
    });

    it("bindNodeScript 绑定、清空", () => {
        const scene = sceneWith("image");
        const id = scene.nodes[0]!.id;
        asset.bindNodeScript(scene, id, "", "export function onClick(){}", "玩法");
        const ref = scene.nodes[0]!.script;
        expect(scene.assets?.find((item) => item.id === ref)?.kind).toBe("script");
        expect(scene.nodes[0]!.scriptSource).toContain("onClick");
        asset.bindNodeScript(scene, id, "", "");
        expect(scene.nodes[0]!.script).toBeUndefined();
    });

    it("bindEnvShader 写环境引用", () => {
        const scene = emptyScene();
        asset.bindEnvShader(scene, "", "void main(){}", "天");
        expect(scene.envRef).toBeTruthy();
        expect(scene.env).toBe("void main(){}");
    });
});

describe("libraryOps", () => {
    it("addLibraryAsset 同网址沿用 GUID", () => {
        const scene = emptyScene();
        const first = library.addLibraryAsset(scene, "image", "https://a.test/p.png", "", "repeat", "图");
        const again = library.addLibraryAsset(scene, "image", "https://a.test/p.png", "", "clamp", "");
        expect(again.id).toBe(first.id);
        expect(scene.assets?.find((item) => item.id === first.id)?.wrap).toBe("clamp");
    });

    it("setAssetUrl 改写引用它的节点", () => {
        const scene = sceneWith("image");
        const id = scene.nodes[0]!.asset!;
        library.setAssetUrl(scene, id, "https://a.test/q.png");
        expect(scene.nodes[0]!.url).toBe("https://a.test/q.png");
        expect(scene.nodes[0]!.asset).toBe(id);
    });

    it("setAssetScript 改正文同步到节点", () => {
        const scene = sceneWith("image");
        const nid = scene.nodes[0]!.id;
        asset.bindNodeScript(scene, nid, "", "a", "x");
        const sid = scene.nodes[0]!.script!;
        library.setAssetScript(scene, sid, "b");
        expect(scene.nodes[0]!.scriptSource).toBe("b");
    });

    it("dropLibraryAsset 清掉节点引用", () => {
        const scene = sceneWith("image");
        const id = scene.nodes[0]!.asset!;
        library.dropLibraryAsset(scene, id);
        expect(scene.nodes[0]!.url).toBe("");
        expect(scene.nodes[0]!.asset).toBeUndefined();
        expect(scene.assets?.some((item) => item.id === id) ?? false).toBe(false);
    });

    it("未引用的资产能找出来并删掉", () => {
        const scene = sceneWith("image");
        scene.assets = [...(scene.assets ?? []), { id: "spare", kind: "script", name: "闲置", source: "function onTick() {}" }];
        expect(unusedAssets(scene).map((item) => item.id)).toEqual(["spare"]);
        expect(dropUnusedAssets(scene)).toBe(1);
        expect(scene.assets?.some((item) => item.id === "spare")).toBe(false);
        expect(scene.nodes[0]!.asset).toBeTruthy();
    });
});
