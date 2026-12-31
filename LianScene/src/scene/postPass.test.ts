import { describe, expect, it } from "vitest";
import { postChain } from "./postPass";
import type { SceneNode } from "../types";

describe("后处理作用范围", () => {
    it("不传范围时两档都收", () => {
        const chain = postChain([post("a"), post("b", "bg")]);
        expect(chain.map((node) => node.id)).toEqual(["a", "b"]);
    });

    it("只要全部那一档", () => {
        const chain = postChain([post("a"), post("b", "bg"), post("c", "all")], "all");
        expect(chain.map((node) => node.id)).toEqual(["a", "c"]);
    });

    it("只要背景那一档", () => {
        const chain = postChain([post("a"), post("b", "bg")], "bg");
        expect(chain.map((node) => node.id)).toEqual(["b"]);
    });

    it("没写着色器的不参与", () => {
        const bare = post("a");
        delete bare.shader;
        expect(postChain([bare])).toHaveLength(0);
    });
});

function post(id: string, scope?: "all" | "bg"): SceneNode {
    return {
        id,
        kind: "post",
        url: "",
        role: "prop",
        materialType: "shader",
        shader: "void main() {}",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        ...(scope ? { postScope: scope } : {}),
    } as SceneNode;
}
