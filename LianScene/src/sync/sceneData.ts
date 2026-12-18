import { sameAsset } from "../assetUrl";
import { nodesForMode, sceneModeOf } from "../scene/modes";
import { farWallCorners } from "../scene/roomBox";
import { POST_FRAGMENT, POST_DEFAULTS } from "../scene/postPass";
import { ENV_RESERVED, POST_RESERVED, reservedFor } from "../scene/shaderPlate";
import { defaultTextLook, normalizeTextLook } from "../scene/textPlate";
import { clampFarDistance, clampRoomScale, DEFAULT_FIXED_PITCH, DEFAULT_FOV, DEFAULT_ROOM_SCALE, defaultCorners, defaultImageMaterial, defaultMaterial, FIXED_PITCH_MAX, FIXED_PITCH_MIN, FOV_MAX, FOV_MIN, isRoomKind, MAX_ENV_SHADER, MAX_LIGHTS, MAX_NODES, MAX_SHADER_PARAMS, type ImagePoint, type ImageRect, type LightType, type MeshMaterial, type MeshShape, type NodeKind, type NodeRole, type SceneData, type SceneMode, type SceneNode, type ScenePose, type SceneSpawn, type SceneTexture, type ShaderParam, type Vec3, type WrapMode } from "../types";

const SHADABLE = new Set<NodeKind>(["image", "model", "roomBox", "fixedRoom", "sheet", "mesh"]);
const MAP_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;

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
    return { u: Math.min(2, Math.max(-1, u)), v: Math.min(2, Math.max(-1, v)) };
}

function imageRect(value: unknown): ImageRect | null {
    if (!isRecord(value)) return null;
    const u = num(value.u, NaN);
    const v = num(value.v, NaN);
    const w = num(value.w, NaN);
    const h = num(value.h, NaN);
    if (![u, v, w, h].every((item) => Number.isFinite(item))) return null;
    if (w < 0.01 || h < 0.01) return null;
    return {
        u: Math.min(1, Math.max(0, u)),
        v: Math.min(1, Math.max(0, v)),
        w: Math.min(1, Math.max(0.01, w)),
        h: Math.min(1, Math.max(0.01, h)),
    };
}

const KINDS = new Set<NodeKind>(["image", "model", "roomBox", "fixedRoom", "sheet", "skybox", "mesh", "light", "text", "post"]);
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
    const facing = value.facing === "camera" || value.facing === "upright" || value.facing === "plane" ? value.facing : "plane";
    const node: SceneNode = {
        id: value.id.slice(0, 40),
        kind,
        url,
        position: vec3(value.position, { x: 0, y: 0, z: 0 }),
        rotation: vec3(value.rotation, { x: 0, y: 0, z: 0 }),
        scale: vec3(value.scale, { x: 1, y: 1, z: 1 }),
        facing,
        role: isRoomKind(kind) ? "ground" : kind === "skybox" || kind === "light" || kind === "text" ? "prop" : role,
    };
    if (typeof value.name === "string") {
        const name = value.name.trim().slice(0, 24);
        if (name) node.name = name;
    }
    if (typeof value.parent === "string" && value.parent && value.parent !== node.id) node.parent = value.parent.slice(0, 40);
    if (isRoomKind(kind) || kind === "sheet") {
        const corners = Array.isArray(value.corners) ? value.corners.map(point).filter((p): p is ImagePoint => p !== null) : [];
        if (corners.length === 4) node.corners = corners;
        else if (isRoomKind(kind)) node.corners = kind === "roomBox" ? farWallCorners() : defaultCorners();
        if (typeof value.roomScale === "number" || isRoomKind(kind)) {
            node.roomScale = clampRoomScale(typeof value.roomScale === "number" ? value.roomScale : DEFAULT_ROOM_SCALE);
        }
        const blocks = Array.isArray(value.blocks) ? value.blocks.map(imageRect).filter((rect): rect is ImageRect => rect !== null).slice(0, 16) : [];
        if (blocks.length) node.blocks = blocks;
        if (isRoomKind(kind)) {
            node.frontClosed = value.frontClosed === true;
            node.frontColor = typeof value.frontColor === "string" ? value.frontColor.slice(0, 20) : "#d9d3c7";
        }
        if (kind === "fixedRoom" || kind === "sheet") {
            const farUrl = typeof value.farUrl === "string" ? value.farUrl.trim().slice(0, 500) : "";
            if (farUrl) node.farUrl = farUrl;
            if (typeof value.farDistance === "number") node.farDistance = clampFarDistance(value.farDistance);
        }
    }
    if (kind === "mesh") {
        node.shape = SHAPES.has(value.shape as MeshShape) ? value.shape as MeshShape : "box";
        node.material = parseMaterial(value.material, defaultMaterial());
    }
    if (kind === "image") node.material = parseMaterial(value.material, defaultImageMaterial());
    if (kind === "text") {
        node.url = "";
        node.textStyle = normalizeTextLook(value.textStyle);
    }
    if (kind === "post") {
        node.url = "";
        node.role = "prop";
        node.materialType = "shader";
        if (typeof value.shader === "string") {
            const shader = value.shader.slice(0, MAX_ENV_SHADER);
            if (shader.trim()) node.shader = shader;
        }
        const maps = parseParams(value.maps, POST_RESERVED);
        if (maps.length) node.maps = maps;
    }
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
    if (SHADABLE.has(kind)) {
        node.materialType = value.materialType === "pbr" || value.materialType === "shader" ? value.materialType : "image";
    }
    if (SHADABLE.has(kind) && typeof value.shader === "string") {
        const shader = value.shader.slice(0, MAX_ENV_SHADER);
        if (shader.trim()) node.shader = shader;
    }
    if (SHADABLE.has(kind)) {
        const maps = parseParams(value.maps, reservedFor(kind));
        if (maps.length) node.maps = maps;
    }
    return node;
}

function parseParams(value: unknown, reserved: ReadonlySet<string>): ShaderParam[] {
    if (!Array.isArray(value)) return [];
    const params: ShaderParam[] = [];
    const seen = new Set<string>();
    for (const item of value) {
        if (!isRecord(item) || params.length >= MAX_SHADER_PARAMS) continue;
        const name = typeof item.name === "string" ? item.name.trim().slice(0, 32) : "";
        if (!MAP_NAME.test(name) || reserved.has(name) || seen.has(name)) continue;
        const url = typeof item.url === "string" ? item.url.trim().slice(0, 500) : "";
        const color = typeof item.color === "string" && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(item.color) ? item.color.toLowerCase() : "";
        const numbers = Array.isArray(item.value)
            ? item.value.filter((entry): entry is number => typeof entry === "number" && Number.isFinite(entry)).slice(0, 4)
            : [];
        if (!url && !color && !numbers.length) continue;
        seen.add(name);
        const param: ShaderParam = { name };
        if (url) param.url = url;
        if (color) param.color = color;
        if (numbers.length) param.value = numbers;
        params.push(param);
    }
    return params;
}

function parseTextures(value: unknown): SceneTexture[] {
    if (!Array.isArray(value)) return [];
    const list: SceneTexture[] = [];
    for (const item of value) {
        if (!isRecord(item) || list.length >= MAX_NODES) continue;
        const url = typeof item.url === "string" ? item.url.trim().slice(0, 500) : "";
        if (!url || list.some((saved) => sameAsset(saved.url, url))) continue;
        const wrap: WrapMode = item.wrap === "clamp" || item.wrap === "mirror" ? item.wrap : "repeat";
        list.push({ url, wrap });
    }
    return list;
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
    const mode = sceneModeOf(value.mode);
    const kept = nodesForMode(mode, nodes);
    sanitizeParents(kept);
    const scene: SceneData = { v: 1, nodes: kept, mode };
    if (typeof value.pitch === "number" && Number.isFinite(value.pitch)) {
        scene.pitch = clamp(value.pitch, FIXED_PITCH_MIN, FIXED_PITCH_MAX);
    } else if (scene.mode === "fixed") {
        scene.pitch = DEFAULT_FIXED_PITCH;
    }
    if (typeof value.fov === "number" && Number.isFinite(value.fov)) {
        scene.fov = clamp(value.fov, FOV_MIN, FOV_MAX);
    } else if (scene.mode === "fixed") {
        scene.fov = DEFAULT_FOV;
    }
    if (isRecord(value.spawn)) {
        scene.spawn = {
            x: num(value.spawn.x, 0),
            y: num(value.spawn.y, 0),
            z: num(value.spawn.z, 0),
            rotation: vec3(value.spawn.rotation, { x: 0, y: 0, z: 0 }),
            scale: vec3(value.spawn.scale, { x: 1, y: 1, z: 1 }),
        };
    }
    if (typeof value.env === "string") {
        const env = value.env.slice(0, MAX_ENV_SHADER);
        if (env.trim()) scene.env = env;
    }
    const envMaps = parseParams(value.envMaps, ENV_RESERVED);
    if (envMaps.length) scene.envMaps = envMaps;
    const textures = parseTextures(value.textures);
    absorbLegacyWraps(value.envMaps, textures);
    if (Array.isArray(value.nodes)) {
        for (const node of value.nodes) {
            if (isRecord(node)) absorbLegacyWraps(node.maps, textures);
        }
    }
    if (textures.length) scene.textures = textures;
    return scene;
}

/** 早期把包裹方式写在着色器绑定上，读入时归到图本身。 */
function absorbLegacyWraps(value: unknown, textures: SceneTexture[]): void {
    if (!Array.isArray(value)) return;
    for (const item of value) {
        if (!isRecord(item)) continue;
        const url = typeof item.url === "string" ? item.url.trim().slice(0, 500) : "";
        const wrap: WrapMode | null = item.wrap === "clamp" || item.wrap === "mirror" || item.wrap === "repeat" ? item.wrap : null;
        if (!url || !wrap || textures.some((saved) => sameAsset(saved.url, url))) continue;
        textures.push({ url, wrap });
    }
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
    sendRoomSettings();
}

/** 去掉房间上插件写入的场景。没有这块数据时不发房间更新。 */
export function clearRoomScene(): void {
    if (!ChatRoomData || !ChatRoomPlayerIsAdmin()) return;
    const map = ChatRoomData.MapData as (ServerChatRoomMapData & { LianScene?: unknown }) | undefined;
    if (!map || !Object.prototype.hasOwnProperty.call(map, "LianScene")) return;
    delete map.LianScene;
    if (!map.Type) map.Type = "Never";
    ChatRoomData.MapData = map;
    sendRoomSettings();
}

function sendRoomSettings(): void {
    if (!ChatRoomData) return;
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
    return node;
}

export function newMesh(shape: MeshShape, role: NodeRole): SceneNode {
    const node = newNode("mesh", "", role);
    node.shape = shape;
    node.position.y = 0.5;
    return node;
}

export function newPost(): SceneNode {
    const node = newNode("post", "", "prop");
    node.materialType = "shader";
    node.shader = POST_FRAGMENT;
    node.maps = POST_DEFAULTS.map((item) => ({ ...item, value: item.value ? [...item.value] : undefined }));
    return node;
}

export function newText(): SceneNode {
    const node = newNode("text", "", "prop");
    node.position.y = 1.1;
    node.scale = { x: 1.8, y: 0.7, z: 1 };
    node.facing = "camera";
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

const WALK_MESSAGE = "LianSceneWalk";

/** 让对方客户端按自己的走路逻辑走向这个点。对方没开插件时收不到。 */
export function requestWalk(member: number, x: number, z: number): void {
    if (!Number.isFinite(member) || !Number.isFinite(x) || !Number.isFinite(z)) return;
    ServerSend("ChatRoomChat", {
        Content: `${WALK_MESSAGE} ${x.toFixed(3)} ${z.toFixed(3)}`,
        Type: "Hidden",
        Target: member,
    });
}

/** 从隐藏消息里读出走到哪里。不是这条消息时返回 null。 */
export function readWalk(content: string): { x: number; z: number } | null {
    if (!content.startsWith(`${WALK_MESSAGE} `)) return null;
    const parts = content.split(" ");
    const x = Number(parts[1]);
    const z = Number(parts[2]);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    if (Math.abs(x) > 80 || Math.abs(z) > 80) return null;
    return { x, z };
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
