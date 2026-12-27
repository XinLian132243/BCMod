import { describe, expect, it } from "vitest";
import { ownedToSceneNode, sceneNodeToOwned } from "./shareParse";
import { scriptHash } from "../script/vm/hash";
import type { OwnedNode, SceneAsset } from "../types";

const SCRIPT_ID = "11111111-1111-4111-8111-111111111111";
const NODE_ID = "22222222-2222-4222-8222-222222222222";
const SOURCE = "function onClick() { return 1; }";

const assets: SceneAsset[] = [{ id: SCRIPT_ID, kind: "script", source: SOURCE }];

function owned(overrides: Partial<OwnedNode> = {}): OwnedNode {
    return {
        id: NODE_ID,
        sceneId: "a",
        kind: "mesh",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        script: SCRIPT_ID,
        scriptMaps: [{ name: "bet", value: 10 }],
        ...overrides,
    };
}

function keyOf(node: OwnedNode): string {
    const scene = ownedToSceneNode(node, assets, []);
    return `${scene.id}|${scriptHash(scene.scriptSource ?? "", scene.scriptMaps)}`;
}

describe("个人分享节点保持脚本运行", () => {
    it("只挪位置时，节点 GUID 和脚本哈希都不变", () => {
        const before = keyOf(owned());
        const after = keyOf(owned({ position: { x: 3, y: 0, z: -2 }, scale: { x: 2, y: 2, z: 2 } }));
        expect(after).toBe(before);
    });

    it("改名字和材质也不影响", () => {
        const before = keyOf(owned());
        const after = keyOf(owned({ name: "牌桌", materialType: "pbr" }));
        expect(after).toBe(before);
    });

    it("存回再读一轮，GUID 不变", () => {
        const scene = ownedToSceneNode(owned(), assets, []);
        const round = sceneNodeToOwned(scene, "a");
        expect(round?.id).toBe(NODE_ID);
        expect(keyOf(round!)).toBe(keyOf(owned()));
    });

    it("改脚本参数时哈希要变", () => {
        const before = keyOf(owned());
        const after = keyOf(owned({ scriptMaps: [{ name: "bet", value: 20 }] }));
        expect(after).not.toBe(before);
    });
});
