import { Euler, Matrix4, Quaternion, Vector3 } from "three";
import { isLockedBackdrop, type SceneNode, type Vec3 } from "../types";

/**
 * 节点变换。节点上存的 position、rotation、scale 都是相对父节点的本地值，
 * 没有父节点时就是场景里的值。父节点动了，子节点在画面上跟着动。
 *
 * 三维：旋转是 XYZ 顺序的欧拉角（弧度），跟 three.js 的 Object3D 一致。
 * 背景模式（2D）：位置是背景图上 0 到 1 的坐标，scale 的 x、y 是占背景图宽、高的比例，
 * rotation.z 是画面上的顺时针角度。背景图宽高不等，所以 2D 的换算要带上宽高比 aspect（宽 / 高）。
 *
 * 背景图、固定视角房间这类锁定的背景始终停在原点，当父节点时按单位变换算。
 */
export interface Transform {
    position: Vec3;
    rotation: Vec3;
    scale: Vec3;
}

/** 2D 里一个节点在背景图上的摆放。x、y 是中心，w、h 是占背景图宽、高的比例。 */
export interface FlatPlace {
    x: number;
    y: number;
    w: number;
    h: number;
    rotation: number;
}

type Nodes = readonly Pick<SceneNode, "id" | "kind" | "parent" | "position" | "rotation" | "scale">[];
type NodeLike = Nodes[number];

const MAX_DEPTH = 64;

function finite(value: number, fallback: number): number {
    return Number.isFinite(value) ? value : fallback;
}

function cleanAspect(aspect: number | undefined): number {
    return aspect != null && Number.isFinite(aspect) && aspect > 0 ? aspect : 1;
}

function vec(value: Vec3 | undefined, fallback: number): Vec3 {
    return { x: finite(value?.x ?? fallback, fallback), y: finite(value?.y ?? fallback, fallback), z: finite(value?.z ?? fallback, fallback) };
}

export function identity(): Transform {
    return { position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 } };
}

export function transformOf(node: NodeLike): Transform {
    return { position: vec(node.position, 0), rotation: vec(node.rotation, 0), scale: vec(node.scale, 1) };
}

export function composeMatrix(value: Transform): Matrix4 {
    const quat = new Quaternion().setFromEuler(new Euler(value.rotation.x, value.rotation.y, value.rotation.z));
    return new Matrix4().compose(
        new Vector3(value.position.x, value.position.y, value.position.z),
        quat,
        new Vector3(value.scale.x, value.scale.y, value.scale.z),
    );
}

/** 拆回位置、旋转、缩放。父节点非等比缩放又带旋转时会有剪切，拆出来是最接近的值。 */
export function decomposeMatrix(matrix: Matrix4): Transform {
    const position = new Vector3();
    const quat = new Quaternion();
    const scale = new Vector3();
    matrix.decompose(position, quat, scale);
    const euler = new Euler().setFromQuaternion(quat);
    return {
        position: { x: position.x, y: position.y, z: position.z },
        rotation: { x: euler.x, y: euler.y, z: euler.z },
        scale: { x: scale.x, y: scale.y, z: scale.z },
    };
}

// ---------- 三维 ----------

/** 节点自己的本地矩阵。锁定的背景按单位矩阵。 */
export function localMatrix(node: NodeLike): Matrix4 {
    if (isLockedBackdrop(node.kind)) return new Matrix4();
    return composeMatrix(transformOf(node));
}

/** 节点的世界矩阵：从根一路乘到自己。找不到节点时返回单位矩阵。 */
export function worldMatrix(nodes: Nodes, id: string | null | undefined): Matrix4 {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    return worldMatrixIn(byId, id, 0);
}

function worldMatrixIn(byId: Map<string, NodeLike>, id: string | null | undefined, depth: number): Matrix4 {
    const node = id ? byId.get(id) : undefined;
    if (!node) return new Matrix4();
    const local = localMatrix(node);
    if (!node.parent || depth >= MAX_DEPTH) return local;
    return worldMatrixIn(byId, node.parent, depth + 1).multiply(local);
}

/** 节点在场景里的位置、旋转、缩放。 */
export function worldTransform(nodes: Nodes, id: string): Transform {
    return decomposeMatrix(worldMatrix(nodes, id));
}

export function worldPosition(nodes: Nodes, id: string): Vec3 {
    return worldTransform(nodes, id).position;
}

export function worldRotation(nodes: Nodes, id: string): Vec3 {
    return worldTransform(nodes, id).rotation;
}

export function worldScale(nodes: Nodes, id: string): Vec3 {
    return worldTransform(nodes, id).scale;
}

/** 场景里的一个变换换成挂在 parentId 下的本地值。parentId 为空时原样返回。 */
export function worldToLocal(nodes: Nodes, parentId: string | null | undefined, world: Transform): Transform {
    if (!parentId) return cloneTransform(world);
    const inverse = worldMatrix(nodes, parentId).invert();
    return decomposeMatrix(inverse.multiply(composeMatrix(world)));
}

/** 挂在 parentId 下的本地变换换成场景里的值。 */
export function localToWorld(nodes: Nodes, parentId: string | null | undefined, local: Transform): Transform {
    if (!parentId) return cloneTransform(local);
    return decomposeMatrix(worldMatrix(nodes, parentId).multiply(composeMatrix(local)));
}

/** 场景里的一个点换到节点自己的坐标里，比如判断点在不在节点范围内。 */
export function pointToLocal(nodes: Nodes, id: string, point: Vec3): Vec3 {
    const v = new Vector3(point.x, point.y, point.z).applyMatrix4(worldMatrix(nodes, id).invert());
    return { x: v.x, y: v.y, z: v.z };
}

/** 节点坐标里的一个点换到场景里。 */
export function pointToWorld(nodes: Nodes, id: string, point: Vec3): Vec3 {
    const v = new Vector3(point.x, point.y, point.z).applyMatrix4(worldMatrix(nodes, id));
    return { x: v.x, y: v.y, z: v.z };
}

// ---------- 背景模式（2D） ----------

/**
 * 2D 的值换成正比例的平面：横向乘宽高比，旋转只用 z。
 * 这样旋转不会被背景图的宽高比拉歪，父子相乘才对。
 */
function flatToSquare(place: FlatPlace, aspect: number): Transform {
    return {
        position: { x: place.x * aspect, y: place.y, z: 0 },
        rotation: { x: 0, y: 0, z: place.rotation },
        scale: { x: place.w * aspect, y: place.h, z: 1 },
    };
}

function squareToFlat(value: Transform, aspect: number): FlatPlace {
    return {
        x: value.position.x / aspect,
        y: value.position.y,
        w: value.scale.x / aspect,
        h: value.scale.y,
        rotation: value.rotation.z,
    };
}

export function flatPlaceOf(node: NodeLike): FlatPlace {
    return {
        x: finite(node.position.x, 0.5),
        y: finite(node.position.y, 0.5),
        w: finite(node.scale.x, 0.25),
        h: finite(node.scale.y, 0.25),
        rotation: finite(node.rotation?.z ?? 0, 0),
    };
}

function flatLocalMatrix(node: NodeLike, aspect: number): Matrix4 {
    if (isLockedBackdrop(node.kind)) return new Matrix4();
    return composeMatrix(flatToSquare(flatPlaceOf(node), aspect));
}

function flatMatrixIn(byId: Map<string, NodeLike>, id: string | null | undefined, aspect: number, depth: number): Matrix4 {
    const node = id ? byId.get(id) : undefined;
    if (!node) return new Matrix4();
    const local = flatLocalMatrix(node, aspect);
    if (!node.parent || depth >= MAX_DEPTH) return local;
    return flatMatrixIn(byId, node.parent, aspect, depth + 1).multiply(local);
}

export function flatWorldMatrix(nodes: Nodes, id: string | null | undefined, aspect?: number): Matrix4 {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    return flatMatrixIn(byId, id, cleanAspect(aspect), 0);
}

/** 节点在背景图上的实际摆放。 */
export function flatWorld(nodes: Nodes, id: string, aspect?: number): FlatPlace {
    const ratio = cleanAspect(aspect);
    return squareToFlat(decomposeMatrix(flatWorldMatrix(nodes, id, ratio)), ratio);
}

/** 背景图上的摆放换成挂在 parentId 下的本地值。 */
export function flatToLocal(nodes: Nodes, parentId: string | null | undefined, place: FlatPlace, aspect?: number): FlatPlace {
    if (!parentId) return { ...place };
    const ratio = cleanAspect(aspect);
    const inverse = flatWorldMatrix(nodes, parentId, ratio).invert();
    return squareToFlat(decomposeMatrix(inverse.multiply(composeMatrix(flatToSquare(place, ratio)))), ratio);
}

// ---------- 整份场景 ----------

/**
 * 每个节点换成场景里的实际变换、去掉 parent 的拷贝。给只认平铺节点的绘制、点选、脚本用。
 * flat 为真时按 2D 规则算，需要背景图宽高比。
 */
export function worldNodes<T extends NodeLike>(nodes: readonly T[], options: { flat?: boolean; aspect?: number } = {}): T[] {
    if (!nodes.some((node) => node.parent)) return nodes.slice();
    const byId = new Map<string, NodeLike>(nodes.map((node) => [node.id, node]));
    const ratio = cleanAspect(options.aspect);
    return nodes.map((node) => {
        if (!node.parent) return node;
        const next = { ...node };
        delete (next as { parent?: string }).parent;
        if (options.flat) {
            const place = squareToFlat(decomposeMatrix(flatMatrixIn(byId, node.id, ratio, 0)), ratio);
            next.position = { x: place.x, y: place.y, z: node.position.z };
            next.rotation = { x: node.rotation.x, y: node.rotation.y, z: place.rotation };
            next.scale = { x: place.w, y: place.h, z: node.scale.z };
        } else {
            const world = decomposeMatrix(worldMatrixIn(byId, node.id, 0));
            next.position = world.position;
            next.rotation = world.rotation;
            next.scale = world.scale;
        }
        return next;
    });
}

/**
 * 改父节点或删掉父节点之前记下世界变换，改完再换回新父节点下的本地值，画面上不动。
 * 返回一个函数，结构改完后调用它写回。
 */
export function keepWorldDuring(nodes: () => SceneNode[], id: string, options: { flat?: boolean; aspect?: number } = {}): () => void {
    const before = nodes();
    const node = before.find((item) => item.id === id);
    if (!node || isLockedBackdrop(node.kind)) return () => undefined;
    if (options.flat) {
        const place = flatWorld(before, id, options.aspect);
        return () => {
            const after = nodes();
            const moved = after.find((item) => item.id === id);
            if (!moved) return;
            writeFlat(moved, flatToLocal(after, moved.parent, place, options.aspect));
        };
    }
    const world = worldTransform(before, id);
    return () => {
        const after = nodes();
        const moved = after.find((item) => item.id === id);
        if (!moved) return;
        writeTransform(moved, worldToLocal(after, moved.parent, world));
    };
}

/** 一次改好几个节点的父子关系时用。先记下全部，再一起写回。 */
export function keepWorldOf(nodes: () => SceneNode[], ids: string[], options: { flat?: boolean; aspect?: number } = {}): () => void {
    const restores = ids.map((id) => keepWorldDuring(nodes, id, options));
    return () => {
        for (const restore of restores) restore();
    };
}

export function writeTransform(node: SceneNode, value: Transform): void {
    node.position = { ...value.position };
    node.rotation = { ...value.rotation };
    node.scale = { ...value.scale };
}

export function writeFlat(node: SceneNode, place: FlatPlace): void {
    node.position = { x: place.x, y: place.y, z: node.position.z };
    node.rotation = { x: node.rotation.x, y: node.rotation.y, z: place.rotation };
    node.scale = { x: place.w, y: place.h, z: node.scale.z };
}

function cloneTransform(value: Transform): Transform {
    return { position: { ...value.position }, rotation: { ...value.rotation }, scale: { ...value.scale } };
}
