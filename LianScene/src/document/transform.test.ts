import { describe, expect, it } from "vitest";
import { newNode } from "./nodes";
import {
    flatToLocal,
    flatWorld,
    keepWorldDuring,
    localToWorld,
    pointToLocal,
    worldNodes,
    worldPosition,
    worldToLocal,
    worldTransform,
} from "./transform";
import type { SceneNode } from "../types";

function tree(): { nodes: SceneNode[]; root: SceneNode; child: SceneNode; grand: SceneNode } {
    const root = newNode("mesh", "", "prop");
    const child = newNode("mesh", "", "prop");
    const grand = newNode("image", "", "prop");
    child.parent = root.id;
    grand.parent = child.id;
    root.position = { x: 2, y: 0, z: 0 };
    root.rotation = { x: 0, y: Math.PI / 2, z: 0 };
    root.scale = { x: 2, y: 2, z: 2 };
    child.position = { x: 1, y: 0, z: 0 };
    grand.position = { x: 0, y: 1, z: 0 };
    return { nodes: [root, child, grand], root, child, grand };
}

function close(a: { x: number; y: number; z: number }, b: { x: number; y: number; z: number }): void {
    expect(a.x).toBeCloseTo(b.x, 5);
    expect(a.y).toBeCloseTo(b.y, 5);
    expect(a.z).toBeCloseTo(b.z, 5);
}

describe("三维变换继承", () => {
    it("子节点的世界坐标乘上了父节点的平移、旋转、缩放", () => {
        const { nodes, child, grand } = tree();
        // 根绕 Y 转 90°，本地 +X 指向世界 -Z；再放大 2 倍。
        close(worldPosition(nodes, child.id), { x: 2, y: 0, z: -2 });
        close(worldPosition(nodes, grand.id), { x: 2, y: 2, z: -2 });
        close(worldTransform(nodes, grand.id).scale, { x: 2, y: 2, z: 2 });
    });

    it("移动父节点，子节点跟着移动", () => {
        const { nodes, root, grand } = tree();
        const before = worldPosition(nodes, grand.id);
        root.position.x += 5;
        const after = worldPosition(nodes, grand.id);
        expect(after.x - before.x).toBeCloseTo(5, 5);
        expect(grand.position).toEqual({ x: 0, y: 1, z: 0 });
    });

    it("世界和本地互换能还原", () => {
        const { nodes, child } = tree();
        const world = { position: { x: 3, y: 1, z: -4 }, rotation: { x: 0.2, y: 0.4, z: 0.1 }, scale: { x: 1, y: 1, z: 1 } };
        const local = worldToLocal(nodes, child.id, world);
        const back = localToWorld(nodes, child.id, local);
        close(back.position, world.position);
        close(back.rotation, world.rotation);
        close(back.scale, world.scale);
    });

    it("换父节点时画面上不动", () => {
        const { nodes, root, grand } = tree();
        const before = worldTransform(nodes, grand.id);
        const restore = keepWorldDuring(() => nodes, grand.id);
        grand.parent = root.id;
        restore();
        const after = worldTransform(nodes, grand.id);
        close(after.position, before.position);
        close(after.scale, before.scale);
    });

    it("场景里的点换到节点坐标", () => {
        const { nodes, child } = tree();
        close(pointToLocal(nodes, child.id, { x: 2, y: 0, z: -2 }), { x: 0, y: 0, z: 0 });
    });

    it("worldNodes 给出平铺的拷贝，不改原节点", () => {
        const { nodes, grand } = tree();
        const flat = worldNodes(nodes);
        expect(flat.every((node) => !node.parent)).toBe(true);
        close(flat[2]!.position, { x: 2, y: 2, z: -2 });
        expect(grand.parent).toBeTruthy();
    });

    it("锁定的背景当父节点时按单位变换算", () => {
        const sheet = newNode("sheet", "", "prop");
        sheet.position = { x: 9, y: 9, z: 9 };
        const image = newNode("image", "", "prop");
        image.parent = sheet.id;
        image.position = { x: 1, y: 2, z: 3 };
        close(worldPosition([sheet, image], image.id), { x: 1, y: 2, z: 3 });
    });
});

describe("2D 变换继承", () => {
    function flatTree(): { nodes: SceneNode[]; parent: SceneNode; child: SceneNode } {
        const parent = newNode("image", "", "prop", "2d");
        const child = newNode("image", "", "prop", "2d");
        parent.position = { x: 0.5, y: 0.5, z: 0 };
        parent.scale = { x: 0.2, y: 0.4, z: 1 };
        child.parent = parent.id;
        child.position = { x: 0.1, y: 0, z: 0 };
        child.scale = { x: 1, y: 1, z: 1 };
        return { nodes: [parent, child], parent, child };
    }

    it("子节点的位置按父节点平移，大小按父节点缩放", () => {
        const { nodes, child } = flatTree();
        const place = flatWorld(nodes, child.id, 1);
        expect(place.x).toBeCloseTo(0.5 + 0.1 * 0.2, 5);
        expect(place.y).toBeCloseTo(0.5, 5);
        expect(place.w).toBeCloseTo(0.2, 5);
        expect(place.h).toBeCloseTo(0.4, 5);
    });

    it("父节点转 90°，子节点绕父节点转过去", () => {
        const { nodes, parent, child } = flatTree();
        parent.scale = { x: 1, y: 1, z: 1 };
        parent.rotation.z = Math.PI / 2;
        const place = flatWorld(nodes, child.id, 1);
        expect(place.x).toBeCloseTo(0.5, 5);
        expect(place.y).toBeCloseTo(0.6, 5);
        expect(place.rotation).toBeCloseTo(Math.PI / 2, 5);
    });

    it("宽背景下旋转不被拉歪：世界和本地互换能还原", () => {
        const { nodes, parent, child } = flatTree();
        parent.rotation.z = 0.7;
        const aspect = 16 / 9;
        const world = flatWorld(nodes, child.id, aspect);
        const local = flatToLocal(nodes, parent.id, world, aspect);
        expect(local.x).toBeCloseTo(child.position.x, 5);
        expect(local.y).toBeCloseTo(child.position.y, 5);
        expect(local.w).toBeCloseTo(child.scale.x, 5);
        expect(local.h).toBeCloseTo(child.scale.y, 5);
    });
});
