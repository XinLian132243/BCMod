import { bindSceneAssets, nameBoundAsset } from "../../document/assets";
import { nextNodeName } from "../../document/nodes";
import { keepWorldOf } from "../../document/transform";
import { kindLabel } from "../../locale";
import { normalizeTextLook } from "../../scene/textPlate";
import {
    clampFarDistance,
    clampRoomScale,
    DEFAULT_FAR_DISTANCE,
    isLockedBackdrop,
    isRoomKind,
    type ImageFacing,
    type LightType,
    type MeshMaterial,
    type MeshShape,
    type NodeRole,
    type SceneData,
    type SceneNode,
    type TextLook,
} from "../../types";

/**
 * 一次数据操作的结果。操作只改传进来的场景，不碰界面、历史和三维世界。
 * changed 为 false 时调用方不记撤销点；message 不管改没改都要显示。
 */
export interface OpResult {
    changed: boolean;
    /** 三维世界要整份重建。 */
    invalidate?: boolean;
    message?: string;
    /** 新建或选中的 GUID，比如新资产。 */
    id?: string;
}

export const NO: OpResult = { changed: false };

export function done(invalidate = false): OpResult {
    return { changed: true, invalidate };
}

export function refuse(message: string): OpResult {
    return { changed: false, message };
}

export type Part = "position" | "rotation" | "scale";
export type Axis = "x" | "y" | "z";

export interface FlatPlace {
    x: number;
    y: number;
    w: number;
    h: number;
    rotation: number;
}

export function nodeIn(scene: SceneData, id: string): SceneNode | undefined {
    return scene.nodes.find((item) => item.id === id);
}

export function setRole(scene: SceneData, id: string, role: NodeRole): OpResult {
    const node = nodeIn(scene, id);
    if (!node || isRoomKind(node.kind) || node.kind === "skybox" || node.kind === "light" || node.kind === "text" || node.role === role) return NO;
    node.role = role;
    return done(true);
}

export function setShape(scene: SceneData, id: string, shape: MeshShape): OpResult {
    const node = nodeIn(scene, id);
    if (!node || node.kind !== "mesh" || node.shape === shape) return NO;
    node.shape = shape;
    return done(true);
}

export function setMaterial(scene: SceneData, id: string, material: MeshMaterial): OpResult {
    const node = nodeIn(scene, id);
    if (!node || (node.kind !== "mesh" && node.kind !== "image")) return NO;
    node.material = {
        color: material.color,
        roughness: Math.min(1, Math.max(0, material.roughness)),
        metalness: Math.min(1, Math.max(0, material.metalness)),
        emissive: material.emissive,
    };
    return done();
}

export function setLight(scene: SceneData, id: string, light: LightType, color: string, intensity: number, distance: number, angle: number): OpResult {
    const node = nodeIn(scene, id);
    if (!node || node.kind !== "light") return NO;
    const typeChanged = node.light !== light;
    node.light = light;
    node.color = color;
    node.intensity = Number.isFinite(intensity) ? Math.min(40, Math.max(0, intensity)) : node.intensity;
    node.distance = Number.isFinite(distance) ? Math.min(40, Math.max(0, distance)) : node.distance;
    node.angle = Number.isFinite(angle) ? Math.min(Math.PI / 2 - 0.02, Math.max(Math.PI / 180, angle)) : node.angle;
    return done(typeChanged);
}

/** 换节点主图或模型。改完重建资源库，再给刚建的资产起名。 */
export function setUrl(scene: SceneData, id: string, url: string, name?: string): OpResult {
    const node = nodeIn(scene, id);
    if (!node || node.url === url) return NO;
    node.url = url;
    bindSceneAssets(scene);
    if (name && url) nameBoundAsset(scene, node.kind === "model" ? "model" : "image", url, "", name);
    return done(true);
}

export function setTransform(scene: SceneData, id: string, part: Part, axis: Axis, value: number): OpResult {
    const node = nodeIn(scene, id);
    if (!node || !Number.isFinite(value) || isLockedBackdrop(node.kind)) return NO;
    if (node[part][axis] === value) return NO;
    node[part][axis] = value;
    return done();
}

export function setName(scene: SceneData, id: string, name: string): OpResult {
    const node = nodeIn(scene, id);
    if (!node) return NO;
    const typed = name.trim().slice(0, 24);
    const next = typed || nextNodeName(scene.nodes, kindLabel(node.kind), node.id);
    if ((node.name ?? "") === next) return NO;
    node.name = next;
    return done();
}

export function closeFront(scene: SceneData, id: string, closed: boolean): OpResult {
    const node = nodeIn(scene, id);
    if (!node || !isRoomKind(node.kind) || node.frontClosed === closed) return NO;
    node.frontClosed = closed;
    return done(true);
}

export function setFrontColor(scene: SceneData, id: string, color: string): OpResult {
    const node = nodeIn(scene, id);
    if (!node || !isRoomKind(node.kind)) return NO;
    node.frontColor = color;
    return done(Boolean(node.frontClosed));
}

export function setRoomScale(scene: SceneData, id: string, roomScale: number): OpResult {
    const node = nodeIn(scene, id);
    if (!node || !isRoomKind(node.kind)) return NO;
    const next = clampRoomScale(roomScale);
    if (node.roomScale === next) return NO;
    node.roomScale = next;
    return done();
}

export function setFar(scene: SceneData, id: string, url: string, name?: string): OpResult {
    const node = nodeIn(scene, id);
    if (!node || node.kind !== "fixedRoom") return NO;
    const next = url.trim().slice(0, 500);
    if ((node.farUrl ?? "") === next) return NO;
    if (!next) delete node.farUrl;
    else {
        node.farUrl = next;
        if (typeof node.farDistance !== "number") node.farDistance = DEFAULT_FAR_DISTANCE;
    }
    bindSceneAssets(scene);
    if (next && name) nameBoundAsset(scene, "image", next, "", name);
    return done();
}

export function setFarDistance(scene: SceneData, id: string, distance: number): OpResult {
    const node = nodeIn(scene, id);
    if (!node || node.kind !== "fixedRoom" || !Number.isFinite(distance)) return NO;
    const next = clampFarDistance(distance);
    if (node.farDistance === next) return NO;
    node.farDistance = next;
    return done();
}

export function setFacing(scene: SceneData, id: string, facing: ImageFacing): OpResult {
    const node = nodeIn(scene, id);
    if (!node || (node.kind !== "image" && node.kind !== "text") || node.facing === facing) return NO;
    node.facing = facing;
    return done();
}

export function setTextLook(scene: SceneData, id: string, look: TextLook): OpResult {
    const node = nodeIn(scene, id);
    if (!node || node.kind !== "text") return NO;
    node.textStyle = normalizeTextLook(look);
    return done();
}

/** 背景模式里拖动或缩放图片、文字。 */
export function placeFlat(scene: SceneData, id: string, place: FlatPlace): OpResult {
    const node = nodeIn(scene, id);
    if (!node || (node.kind !== "image" && node.kind !== "text")) return NO;
    node.position.x = place.x;
    node.position.y = place.y;
    node.scale.x = place.w;
    node.scale.y = place.h;
    node.rotation.z = place.rotation;
    return done();
}

/** 删一个节点，子节点挂到它的父节点上，画面上的位置不变。 */
export function removeNode(scene: SceneData, id: string, space: { flat?: boolean; aspect?: number } = {}): OpResult {
    const removed = nodeIn(scene, id);
    if (!removed) return NO;
    const children = scene.nodes.filter((node) => node.parent === id).map((node) => node.id);
    const restore = keepWorldOf(() => scene.nodes, children, space);
    for (const node of scene.nodes) {
        if (node.parent === id) node.parent = removed.parent;
    }
    scene.nodes = scene.nodes.filter((node) => node.id !== id);
    restore();
    return done(true);
}
