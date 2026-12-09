import { DoubleSide, Mesh, MeshBasicMaterial, PlaneGeometry, SRGBColorSpace, Texture } from "three";
import type { ImagePoint, SceneNode } from "../types";

export const FLOOR_W = 6;
export const FLOOR_D = 6;
export const WALL_H = 3;

interface FloorPoint {
    x: number;
    z: number;
    uv: ImagePoint;
}

interface Corner {
    x: number;
    y: number;
    z: number;
    u: number;
    v: number;
}

export function pointOnFloor(x: number, z: number): boolean {
    return Math.abs(x) <= FLOOR_W / 2 && Math.abs(z) <= FLOOR_D / 2;
}

function clampPoint(point: ImagePoint): ImagePoint {
    return {
        u: Math.min(1, Math.max(0, point.u)),
        v: Math.min(1, Math.max(0, point.v)),
    };
}

/** 从墙边的一端，沿同一条边继续延伸。scale 为 2 时，延伸长度等于这条边本身。 */
function extendEdge(from: ImagePoint, toward: ImagePoint, scale: number): ImagePoint {
    return clampPoint({
        u: from.u + (toward.u - from.u) * scale,
        v: from.v + (toward.v - from.v) * scale,
    });
}

/** PlaneGeometry 的四个顶点：0 左上、1 右上、2 左下、3 右下。 */
function quad(name: string, verts: [Corner, Corner, Corner, Corner], texture: Texture, role: "ground" | "wall"): Mesh {
    const geo = new PlaneGeometry(1, 1, 1, 1);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    verts.forEach((c, i) => {
        pos.setXYZ(i, c.x, c.y, c.z);
        uv.setXY(i, c.u, 1 - c.v);
    });
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    geo.computeVertexNormals();
    const mesh = new Mesh(geo, new MeshBasicMaterial({ map: texture, side: DoubleSide }));
    mesh.name = name;
    mesh.userData.role = role;
    return mesh;
}

function corner(p: FloorPoint, y: number, uv: ImagePoint = p.uv): Corner {
    return { x: p.x, y, z: p.z, u: uv.u, v: uv.v };
}

/** 四个点是远处墙面：左上、左下、右上、右下。地板和天花板顺着左右边往外延。近边默认开口。 */
export function buildRoomBox(node: SceneNode, texture: Texture): Mesh[] {
    texture.colorSpace = SRGBColorSpace;
    texture.flipY = true;
    const source = node.corners?.length === 4 ? node.corners : [
        { u: 0.32, v: 0.18 },
        { u: 0.24, v: 0.58 },
        { u: 0.68, v: 0.18 },
        { u: 0.76, v: 0.58 },
    ];
    const [topLeft, bottomLeft, topRight, bottomRight] = source;
    const nearLeftUv = extendEdge(topLeft, bottomLeft, 2);
    const nearRightUv = extendEdge(topRight, bottomRight, 2);
    const ceilLeftUv = extendEdge(bottomLeft, topLeft, 2);
    const ceilRightUv = extendEdge(bottomRight, topRight, 2);
    const hw = FLOOR_W / 2;
    const hd = FLOOR_D / 2;
    const nearL: FloorPoint = { x: -hw, z: hd, uv: nearLeftUv };
    const nearR: FloorPoint = { x: hw, z: hd, uv: nearRightUv };
    const farR: FloorPoint = { x: hw, z: -hd, uv: bottomRight };
    const farL: FloorPoint = { x: -hw, z: -hd, uv: bottomLeft };
    const floor = quad("floor", [
        corner(nearL, 0),
        corner(nearR, 0),
        corner(farL, 0),
        corner(farR, 0),
    ], texture, "ground");
    const left = quad("left", [
        corner(nearL, 0),
        corner(farL, 0),
        corner(nearL, WALL_H, ceilLeftUv),
        corner(farL, WALL_H, topLeft),
    ], texture, "wall");
    const right = quad("right", [
        corner(farR, 0),
        corner(nearR, 0),
        corner(farR, WALL_H, topRight),
        corner(nearR, WALL_H, ceilRightUv),
    ], texture, "wall");
    const back = quad("back", [
        corner(farL, 0),
        corner(farR, 0),
        corner(farL, WALL_H, topLeft),
        corner(farR, WALL_H, topRight),
    ], texture, "wall");
    const ceiling = quad("ceiling", [
        { x: nearL.x, y: WALL_H, z: nearL.z, u: ceilLeftUv.u, v: ceilLeftUv.v },
        { x: nearR.x, y: WALL_H, z: nearR.z, u: ceilRightUv.u, v: ceilRightUv.v },
        { x: farL.x, y: WALL_H, z: farL.z, u: topLeft.u, v: topLeft.v },
        { x: farR.x, y: WALL_H, z: farR.z, u: topRight.u, v: topRight.v },
    ], texture, "wall");
    const meshes = [floor, left, right, back, ceiling];
    if (node.frontClosed) {
        const front = new Mesh(
            new PlaneGeometry(FLOOR_W, WALL_H),
            new MeshBasicMaterial({ color: node.frontColor || "#d9d3c7", side: DoubleSide }),
        );
        front.position.set(0, WALL_H / 2, FLOOR_D / 2);
        front.userData.role = "wall";
        meshes.push(front);
    }
    return meshes;
}
