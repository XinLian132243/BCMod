import { DEFAULT_FIXED_PITCH, defaultCorners, defaultImageMaterial, defaultMaterial, MAX_LIGHTS, MAX_NODES, PITCH_MAX, PITCH_MIN, type ImagePoint, type LightType, type MeshMaterial, type MeshShape, type NodeKind, type NodeRole, type SceneData, type SceneMode, type SceneNode, type ScenePose, type SceneSpawn, type Vec3 } from "../types";

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function num(value: unknown, fallback: number): number {
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function vec3(value: unknown, fallback: Vec3): Vec3 {
    if (!isRecord(value)) return { ...fallback };
    return { x: num(value.x, fallback.x), y: num(value.y, fallback.y), z: num(value.z, fallback.z) };
}

function point(value: unknown): ImagePoint | null {
    if (!isRecord(value)) return null;
    const u = num(value.u, NaN);
    const v = num(value.v, NaN);
    if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
    return { u: Math.min(1, Math.max(0, u)), v: Math.min(1, Math.max(0, v)) };
}

const KINDS = new Set<NodeKind>(["image", "model", "roomBox", "skybox", "mesh", "light"]);
const ROLES = new Set<NodeRole>(["ground", "wall", "prop", "byNormal"]);
const SHAPES = new Set<MeshShape>(["box", "plane", "sphere"]);
const LIGHTS = new Set<LightType>(["directional", "point", "spot"]);

function hexColor(value: unknown, fallback: string): string {
    return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : fallback;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function parseMaterial(value: unknown, fallback: MeshMaterial): MeshMaterial {
    if (!isRecord(value)) return { ...fallback };
    return {
        color: hexColor(value.color, fallback.color),
        roughness: clamp(num(value.roughness, fallback.roughness), 0, 1),
        metalness: clamp(num(value.metalness, fallback.metalness), 0, 1),
        emissive: hexColor(value.emissive, fallback.emissive),
    };
}

function parseNode(value: unknown): SceneNode | null {
    if (!isRecord(value) || typeof value.id !== "string") return null;
    if (!KINDS.has(value.kind as NodeKind)) return null;
    const kind = value.kind as NodeKind;
    const url = typeof value.url === "string" ? value.url.slice(0, 500) : "";
    if (kind === "model" && !url) return null;
    const role = ROLES.has(value.role as NodeRole) ? value.role as NodeRole : "prop";
    const facing = value.facing === "camera" || value.facing === "upright" || value.facing === "plane"
        ? value.facing
        : value.billboard === true ? "camera" : "plane";
    const node: SceneNode = {
        id: value.id.slice(0, 40),
        kind,
        url,
        position: vec3(value.position, { x: 0, y: 0, z: 0 }),
        rotation: vec3(value.rotation, { x: 0, y: 0, z: 0 }),
        scale: vec3(value.scale, { x: 1, y: 1, z: 1 }),
        billboard: facing === "camera",
        facing,
        role: kind === "roomBox" ? "ground" : kind === "skybox" || kind === "light" ? "prop" : role,
    };
    if (typeof value.name === "string") {
        const name = value.name.trim().slice(0, 24);
        if (name) node.name = name;
    }
    if (typeof value.parent === "string" && value.parent && value.parent !== node.id) node.parent = value.parent.slice(0, 40);
    if (kind === "roomBox") {
        const corners = Array.isArray(value.corners) ? value.corners.map(point).filter((p): p is ImagePoint => p !== null) : [];
        node.corners = corners.length === 4 ? corners : defaultCorners();
        node.frontClosed = value.frontClosed === true;
        node.frontColor = typeof value.frontColor === "string" ? value.frontColor.slice(0, 20) : "#d9d3c7";
    }
    if (kind === "mesh") {
        node.shape = SHAPES.has(value.shape as MeshShape) ? value.shape as MeshShape : "box";
        node.material = parseMaterial(value.material, defaultMaterial());
    }
    if (kind === "image") node.material = parseMaterial(value.material, defaultImageMaterial());
    if (kind === "light") {
        const light = LIGHTS.has(value.light as LightType) ? value.light as LightType : "point";
        node.url = "";
        node.role = "prop";
        node.light = light;
        node.color = hexColor(value.color, "#ffffff");
        node.intensity = clamp(num(value.intensity, light === "directional" ? 2 : light === "spot" ? 12 : 8), 0, 40);
        node.distance = clamp(num(value.distance, 0), 0, 40);
        node.angle = clamp(num(value.angle, Math.PI / 6), Math.PI / 180, Math.PI / 2 - 0.02);
    }
    return node;
}

export function parseScene(value: unknown): SceneData | null {
    if (!isRecord(value) || !Array.isArray(value.nodes)) return null;
    const nodes: SceneNode[] = [];
    let lights = 0;
    for (const raw of value.nodes) {
        const node = parseNode(raw);
        if (!node) continue;
        if (node.kind === "light") {
            lights += 1;
            if (lights > MAX_LIGHTS) continue;
        }
        nodes.push(node);
        if (nodes.length >= MAX_NODES) break;
    }
    sanitizeParents(nodes);
    const scene: SceneData = { v: 1, nodes };
    if (value.mode === "fixed" || value.mode === "free") scene.mode = value.mode;
    if (typeof value.pitch === "number" && Number.isFinite(value.pitch)) {
        scene.pitch = clamp(value.pitch, PITCH_MIN, PITCH_MAX);
    } else if (scene.mode === "fixed") {
        scene.pitch = DEFAULT_FIXED_PITCH;
    }
    if (isRecord(value.spawn)) {
        const yaw = num(value.spawn.yaw, 0);
        const rotation = vec3(value.spawn.rotation, { x: 0, y: yaw, z: 0 });
        scene.spawn = {
            x: num(value.spawn.x, 0),
            y: num(value.spawn.y, 0),
            z: num(value.spawn.z, 0),
            yaw: rotation.y,
            rotation,
            scale: vec3(value.spawn.scale, { x: 1, y: 1, z: 1 }),
        };
    }
    return scene;
}

export function readRoomScene(): SceneData | null {
    const map = ChatRoomData?.MapData as (ServerChatRoomMapData & { LianScene?: unknown }) | undefined;
    return parseScene(map?.LianScene);
}

export function publishRoomScene(scene: SceneData): void {
    if (!ChatRoomData || !ChatRoomPlayerIsAdmin()) return;
    const map = (ChatRoomData.MapData ?? { Type: "Never" }) as ServerChatRoomMapData & { LianScene?: SceneData };
    if (!map.Type) map.Type = "Never";
    map.LianScene = cloneScene(scene);
    ChatRoomData.MapData = map;
    const room = ChatRoomGetSettings(ChatRoomData);
    // 服务器拒绝「对自己」的管理操作。官方保存房间时发的是 Player.ID（玩家固定为 0），不能发自己的会员号。
    ServerSend("ChatRoomAdmin", { MemberNumber: Player.ID, Action: "Update", Room: room });
}

export function newNode(kind: NodeKind, url: string, role: NodeRole): SceneNode {
    const node: SceneNode = {
        id: `n${Math.random().toString(36).slice(2, 10)}`,
        kind,
        url,
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        billboard: false,
        facing: "plane",
        role: kind === "roomBox" ? "ground" : kind === "skybox" ? "prop" : role,
    };
    if (kind === "roomBox") {
        node.corners = defaultCorners();
        node.frontClosed = false;
        node.frontColor = "#d9d3c7";
    }
    if (kind === "mesh") {
        node.shape = "box";
        node.material = defaultMaterial();
    }
    if (kind === "image") node.material = defaultImageMaterial();
    if (kind === "light") {
        node.light = "point";
        node.color = "#ffffff";
        node.intensity = 8;
        node.distance = 0;
        node.angle = Math.PI / 6;
    }
    return node;
}

export function newMesh(shape: MeshShape, role: NodeRole): SceneNode {
    const node = newNode("mesh", "", role);
    node.shape = shape;
    node.position.y = 0.5;
    return node;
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

function sanitizeParents(nodes: SceneNode[]): void {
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

/** 把场景写成可读的文本。导入时再解析回来。 */
export function sceneText(scene: SceneData): string {
    return JSON.stringify(cloneScene(scene), null, 2);
}

export function sceneFromText(text: string): SceneData | null {
    const trimmed = text.trim();
    if (!trimmed) return null;
    try {
        return parseScene(JSON.parse(trimmed));
    } catch {
        return null;
    }
}

export function readPose(map: ChatRoomMapData | undefined): ScenePose | null {
    const extra = map as (ChatRoomMapData & { LianScene?: unknown }) | undefined;
    const pose = extra?.LianScene;
    if (!isRecord(pose)) return null;
    return { x: num(pose.x, 0), y: 0, z: num(pose.z, 0), yaw: num(pose.yaw, 0) };
}

export function writeLocalPose(pose: ScenePose): void {
    const map = (Player.MapData ?? {
        Pos: { X: 20, Y: 20 },
        PrivateState: {},
    }) as ChatRoomMapData & { LianScene?: ScenePose };
    if (!map.Pos) map.Pos = { X: 20, Y: 20 };
    if (!map.PrivateState) map.PrivateState = {};
    map.LianScene = { x: pose.x, y: 0, z: pose.z, yaw: pose.yaw };
    Player.MapData = map;
    ServerSend("ChatRoomCharacterMapDataUpdate", map);
}

export function sceneMode(scene: SceneData): SceneMode {
    return scene.mode === "fixed" ? "fixed" : "free";
}

export function spawnTransform(position: Vec3, rotation: Vec3, scale: Vec3): SceneSpawn {
    return {
        x: position.x,
        y: position.y,
        z: position.z,
        yaw: rotation.y,
        rotation: { x: rotation.x, y: rotation.y, z: rotation.z },
        scale: { x: scale.x, y: scale.y, z: scale.z },
    };
}
