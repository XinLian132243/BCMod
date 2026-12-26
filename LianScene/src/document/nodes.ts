import { farWallCorners } from "../scene/roomBox";
import { postFragment, POST_DEFAULTS } from "../scene/postPass";
import { defaultTextLook } from "../scene/textPlate";
import { modeOf, sceneModeOf } from "../scene/modes";
import {
    DEFAULT_ROOM_SCALE,
    defaultCorners,
    defaultImageMaterial,
    defaultMaterial,
    isRoomKind,
    newGuid,
    type LightType,
    type MeshShape,
    type NodeKind,
    type NodeRole,
    type SceneData,
    type SceneMode,
    type SceneNode,
    type SceneSpawn,
    type Vec3,
} from "../types";

export function newNode(kind: NodeKind, url: string, role: NodeRole, mode?: SceneMode, flat?: FlatShape): SceneNode {
    const node: SceneNode = {
        id: newGuid(),
        kind,
        url,
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        facing: "plane",
        role: isRoomKind(kind) ? "ground" : kind === "skybox" ? "prop" : role,
    };
    if (kind === "image" || kind === "model" || kind === "sheet" || isRoomKind(kind) || kind === "mesh") node.materialType = "image";
    if (isRoomKind(kind)) {
        node.corners = kind === "roomBox" ? farWallCorners() : defaultCorners();
        node.roomScale = DEFAULT_ROOM_SCALE;
        node.frontClosed = false;
        node.frontColor = "#d9d3c7";
    }
    if (kind === "mesh") {
        node.shape = "box";
        node.material = defaultMaterial();
    }
    if (kind === "image") node.material = defaultImageMaterial();
    if (kind === "text") node.textStyle = defaultTextLook();
    if (kind === "light") {
        node.light = "point";
        node.color = "#ffffff";
        node.intensity = 8;
        node.distance = 0;
        node.angle = Math.PI / 6;
    }
    applyModeDefaults(node, mode, flat);
    return node;
}

export function newMesh(shape: MeshShape, role: NodeRole, mode?: SceneMode): SceneNode {
    const node = newNode("mesh", "", role, mode);
    node.shape = shape;
    node.position.y = 0.5;
    return node;
}

export function newPost(): SceneNode {
    const node = newNode("post", "", "prop");
    node.materialType = "shader";
    node.shader = postFragment();
    node.maps = POST_DEFAULTS.map((item) => ({ ...item, value: item.value ? [...item.value] : undefined }));
    return node;
}

export function newText(mode?: SceneMode, flat?: FlatShape): SceneNode {
    const node = newNode("text", "", "prop");
    node.position.y = 1.1;
    node.scale = { x: 1.8, y: 0.7, z: 1 };
    node.facing = "camera";
    applyModeDefaults(node, mode, flat);
    return node;
}

/**
 * 背景模式新建时用的比例。节点宽高按背景图归一，宽背景上同样的数会变扁，所以要除掉背景宽高比。
 * aspect 是背景图宽 / 高，image 是图片自身宽 / 高（还没下到时不填）。
 */
export interface FlatShape {
    aspect: number;
    image?: number;
}

/** 按场景模式补新建节点的位置、大小和朝向。固定视角的图片默认面向相机。 */
function applyModeDefaults(node: SceneNode, mode?: SceneMode, flat?: FlatShape): void {
    if (!mode) return;
    const profile = modeOf(mode);
    const aspect = flat && Number.isFinite(flat.aspect) && flat.aspect > 0 ? flat.aspect : 1;
    if (profile.flatEdit && node.kind === "image") {
        const own = flat?.image && Number.isFinite(flat.image) && flat.image > 0 ? flat.image : 1;
        node.position = { x: 0.5, y: 0.5, z: 0 };
        node.scale = { x: Math.min(0.9, 0.25 * own / aspect), y: 0.25, z: 1 };
        node.role = "prop";
    }
    if (profile.flatEdit && node.kind === "text") {
        node.position = { x: 0.5, y: 0.5, z: 0 };
        node.rotation = { x: 0, y: 0, z: 0 };
        node.scale = { x: Math.min(0.9, 0.46 / aspect), y: 0.16, z: 1 };
        node.facing = "plane";
    }
    if (mode === "fixed" && node.kind === "image") node.facing = "camera";
}

export function newLight(light: LightType): SceneNode {
    const node = newNode("light", "", "prop");
    node.light = light;
    node.position.y = 2.2;
    node.intensity = light === "directional" ? 2 : light === "spot" ? 12 : 8;
    node.distance = light === "spot" ? 8 : 0;
    return node;
}

export function descendantOf(nodes: SceneNode[], ancestorId: string, id: string): boolean {
    const byId = new Map(nodes.map((node) => [node.id, node]));
    const seen = new Set<string>();
    let current = byId.get(id);
    while (current?.parent) {
        if (current.parent === ancestorId) return true;
        if (seen.has(current.id)) return false;
        seen.add(current.id);
        current = byId.get(current.parent);
    }
    return false;
}

/** 调整父子和同层顺序。位置数值先不动，调用方再按世界坐标回写。 */
export function moveNodeInScene(nodes: SceneNode[], id: string, parentId: string | null, index: number): SceneNode[] | null {
    const node = nodes.find((item) => item.id === id);
    if (!node) return null;
    if (parentId === id || (parentId && descendantOf(nodes, id, parentId))) return null;
    if (parentId && !nodes.some((item) => item.id === parentId)) return null;
    const siblings = nodes.filter((item) => (item.parent ?? null) === parentId && item.id !== id);
    const at = Math.max(0, Math.min(index, siblings.length));
    node.parent = parentId ?? undefined;
    const rest = nodes.filter((item) => item.id !== id);
    const anchor = at === 0 ? siblings[0] : siblings[at - 1];
    const insertAt = anchor ? rest.findIndex((item) => item.id === anchor.id) + (at === 0 ? 0 : 1) : rest.length;
    rest.splice(Math.max(0, insertAt), 0, node);
    return rest;
}

/** 同一种类里最小的空号。图片1、图片2 这样递进。 */
export function nextNodeName(nodes: { id: string; name?: string }[], prefix: string, skipId?: string): string {
    const used = new Set<number>();
    const pattern = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}(\\d+)$`);
    for (const node of nodes) {
        if (node.id === skipId) continue;
        const found = pattern.exec(node.name?.trim() ?? "");
        if (found) used.add(Number(found[1]));
    }
    let index = 1;
    while (used.has(index)) index += 1;
    return `${prefix}${index}`;
}

export function sanitizeParents(nodes: SceneNode[]): void {
    const ids = new Set(nodes.map((node) => node.id));
    for (const node of nodes) {
        if (node.parent && !ids.has(node.parent)) delete node.parent;
    }
    for (const node of nodes) {
        if (node.parent && descendantOf(nodes, node.id, node.parent)) delete node.parent;
    }
}

export function cloneScene(scene: SceneData): SceneData {
    return JSON.parse(JSON.stringify(scene)) as SceneData;
}

export function sceneKey(scene: SceneData): string {
    return JSON.stringify(cloneScene(scene));
}

export function sceneMode(scene: SceneData): SceneMode {
    return sceneModeOf(scene.mode);
}

export function spawnTransform(position: Vec3, rotation: Vec3, scale: Vec3): SceneSpawn {
    return {
        x: position.x,
        y: position.y,
        z: position.z,
        rotation: { x: rotation.x, y: rotation.y, z: rotation.z },
        scale: { x: scale.x, y: scale.y, z: scale.z },
    };
}
