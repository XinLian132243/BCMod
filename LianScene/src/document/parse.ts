import { nodesForMode, sceneModeOf } from "../scene/modes";
import { farWallCorners } from "../scene/roomBox";
import { ENV_RESERVED, POST_RESERVED, reservedFor } from "../scene/shaderPlate";
import { normalizeTextLook } from "../scene/textPlate";
import {
    clampFarDistance,
    clampRoomScale,
    DEFAULT_FIXED_PITCH,
    DEFAULT_FOV,
    DEFAULT_ROOM_SCALE,
    defaultCorners,
    defaultImageMaterial,
    defaultMaterial,
    FIXED_PITCH_MAX,
    FIXED_PITCH_MIN,
    FOV_MAX,
    FOV_MIN,
    isEntityKind,
    isGuid,
    isLockedBackdrop,
    isRoomKind,
    MAX_LIGHTS,
    MAX_NODES,
    MAX_SCRIPT_ARRAY,
    MAX_SCRIPT_PARAMS,
    MAX_SHADER_PARAMS,
    orderBodyHeights,
    type ImagePoint,
    type LightType,
    type MeshShape,
    type NodeKind,
    type NodeRole,
    type SceneAsset,
    type SceneData,
    type SceneNode,
    type ScriptParam,
    type ShaderParam,
} from "../types";
import { hydrateScene, parseAssets, readGuid } from "./assets";
import { clamp, hexColor, imageRect, isRecord, num, parseMaterial, point, vec3 } from "./json";
import { sanitizeParents } from "./nodes";

const SHADABLE = new Set<NodeKind>(["image", "model", "roomBox", "fixedRoom", "sheet", "mesh"]);
const MAP_NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const KINDS = new Set<NodeKind>(["image", "model", "roomBox", "fixedRoom", "sheet", "skybox", "mesh", "light", "text", "post"]);
const ROLES = new Set<NodeRole>(["ground", "wall", "prop", "byNormal"]);
const SHAPES = new Set<MeshShape>(["box", "plane", "sphere"]);
const LIGHTS = new Set<LightType>(["directional", "point", "spot"]);

function parseNode(value: unknown, assets: SceneAsset[]): SceneNode | null {
    if (!isRecord(value) || typeof value.id !== "string" || !isGuid(value.id.trim())) return null;
    if (!KINDS.has(value.kind as NodeKind)) return null;
    const kind = value.kind as NodeKind;
    const assetId = readGuid(value.asset);
    if (assetId && !isGuid(assetId)) return null;
    const asset = assetId ? assets.find((item) => item.id === assetId) : undefined;
    if (assetId && !asset) return null;
    const url = asset?.url ?? "";
    if (kind === "model" && assetId && !url) return null;
    const role = ROLES.has(value.role as NodeRole) ? value.role as NodeRole : "prop";
    const facing = value.facing === "camera" || value.facing === "upright" || value.facing === "plane" ? value.facing : "plane";
    const node: SceneNode = {
        id: value.id.trim(),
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
    if (typeof value.parent === "string" && isGuid(value.parent.trim()) && value.parent.trim() !== node.id) node.parent = value.parent.trim();
    if (isLockedBackdrop(kind)) {
        node.position = { x: 0, y: 0, z: 0 };
        node.rotation = { x: 0, y: 0, z: 0 };
        node.scale = { x: 1, y: 1, z: 1 };
        delete node.parent;
    }
    if (isRoomKind(kind) || kind === "sheet") {
        const corners = Array.isArray(value.corners) ? value.corners.map(point).filter((p): p is ImagePoint => p !== null) : [];
        if (corners.length === 4) node.corners = corners;
        else if (isRoomKind(kind)) node.corners = kind === "roomBox" ? farWallCorners() : defaultCorners();
        if (typeof value.roomScale === "number" || isRoomKind(kind)) {
            node.roomScale = clampRoomScale(typeof value.roomScale === "number" ? value.roomScale : DEFAULT_ROOM_SCALE);
        }
        if (kind === "fixedRoom" && typeof value.nearHeight === "number" && typeof value.farHeight === "number") {
            const ordered = orderBodyHeights(value.nearHeight, value.farHeight);
            node.nearHeight = ordered.near;
            node.farHeight = ordered.far;
        }
        const blocks = Array.isArray(value.blocks) ? value.blocks.map(imageRect).filter((rect): rect is NonNullable<typeof rect> => rect !== null).slice(0, 16) : [];
        if (blocks.length) node.blocks = blocks;
        if (isRoomKind(kind)) {
            node.frontClosed = value.frontClosed === true;
            node.frontColor = typeof value.frontColor === "string" ? value.frontColor.slice(0, 20) : "#d9d3c7";
        }
        if (kind === "fixedRoom" || kind === "sheet") {
            const farId = readGuid(value.far);
            const farAsset = farId && isGuid(farId) ? assets.find((item) => item.id === farId) : undefined;
            if (farId && !farAsset) return null;
            if (farAsset?.url) {
                node.far = farAsset.id;
                node.farUrl = farAsset.url;
            }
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
        const shaderRef = readGuid(value.shaderRef);
        if (shaderRef) {
            if (!isGuid(shaderRef)) return null;
            const shaderAsset = assets.find((item) => item.id === shaderRef);
            if (!shaderAsset || shaderAsset.kind !== "shader") return null;
            node.shaderRef = shaderAsset.id;
            if (shaderAsset.url) node.shaderUrl = shaderAsset.url;
            else if (shaderAsset.source) node.shader = shaderAsset.source;
        }
        const maps = parseParams(value.maps, POST_RESERVED, assets);
        if (maps.length) node.maps = maps;
        if (value.postScope === "bg") node.postScope = "bg";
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
    if (SHADABLE.has(kind)) {
        const shaderRef = readGuid(value.shaderRef);
        if (shaderRef) {
            if (!isGuid(shaderRef)) return null;
            const shaderAsset = assets.find((item) => item.id === shaderRef);
            if (!shaderAsset || shaderAsset.kind !== "shader") return null;
            node.shaderRef = shaderAsset.id;
            if (shaderAsset.url) node.shaderUrl = shaderAsset.url;
            else if (shaderAsset.source) node.shader = shaderAsset.source;
        }
    }
    if (assetId) node.asset = assetId;
    if (SHADABLE.has(kind)) {
        const maps = parseParams(value.maps, reservedFor(kind), assets);
        if (maps.length) node.maps = maps;
    }
    if (isEntityKind(kind)) {
        const scriptId = readGuid(value.script);
        if (scriptId) {
            if (!isGuid(scriptId)) return null;
            const scriptAsset = assets.find((item) => item.id === scriptId && item.kind === "script");
            if (!scriptAsset) return null;
            node.script = scriptAsset.id;
            if (scriptAsset.source) node.scriptSource = scriptAsset.source;
        }
        const scriptMaps = parseScriptMaps(value.scriptMaps);
        if (scriptMaps.length) node.scriptMaps = scriptMaps;
    }
    return node;
}

function parseScriptMaps(value: unknown): ScriptParam[] {
    if (!Array.isArray(value)) return [];
    const params: ScriptParam[] = [];
    const seen = new Set<string>();
    for (const item of value) {
        if (!isRecord(item) || params.length >= MAX_SCRIPT_PARAMS) continue;
        const name = typeof item.name === "string" ? item.name.trim().slice(0, 32) : "";
        if (!MAP_NAME.test(name) || seen.has(name)) continue;
        const param: ScriptParam = { name };
        if (typeof item.value === "number" && Number.isFinite(item.value)) param.value = item.value;
        if (typeof item.text === "string") param.text = item.text.slice(0, 200);
        if (Array.isArray(item.values)) {
            const values = item.values.filter((entry): entry is number => typeof entry === "number" && Number.isFinite(entry)).slice(0, MAX_SCRIPT_ARRAY);
            if (values.length) param.values = values;
        }
        if (Array.isArray(item.texts)) {
            const texts = item.texts.filter((entry): entry is string => typeof entry === "string").map((entry) => entry.slice(0, 200)).slice(0, MAX_SCRIPT_ARRAY);
            if (texts.length) param.texts = texts;
        }
        if (param.value == null && param.text == null && !param.values && !param.texts) continue;
        seen.add(name);
        params.push(param);
    }
    return params;
}

function parseParams(value: unknown, reserved: ReadonlySet<string>, assets: SceneAsset[]): ShaderParam[] {
    if (!Array.isArray(value)) return [];
    const params: ShaderParam[] = [];
    const seen = new Set<string>();
    for (const item of value) {
        if (!isRecord(item) || params.length >= MAX_SHADER_PARAMS) continue;
        const name = typeof item.name === "string" ? item.name.trim().slice(0, 32) : "";
        if (!MAP_NAME.test(name) || reserved.has(name) || seen.has(name)) continue;
        const tex = readGuid(item.tex);
        const texAsset = tex && isGuid(tex) ? assets.find((entry) => entry.id === tex && entry.kind === "image") : undefined;
        const url = texAsset?.url ?? "";
        const color = typeof item.color === "string" && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(item.color) ? item.color.toLowerCase() : "";
        const numbers = Array.isArray(item.value)
            ? item.value.filter((entry): entry is number => typeof entry === "number" && Number.isFinite(entry)).slice(0, 4)
            : [];
        if (!url && !color && !numbers.length) continue;
        seen.add(name);
        const param: ShaderParam = { name };
        if (texAsset) param.tex = texAsset.id;
        if (url) param.url = url;
        if (color) param.color = color;
        if (numbers.length) param.value = numbers;
        params.push(param);
    }
    return params;
}

export function parseScene(value: unknown): SceneData | null {
    if (!isRecord(value) || !Array.isArray(value.nodes) || !Array.isArray(value.assets)) return null;
    const assets = parseAssets(value.assets);
    const nodes: SceneNode[] = [];
    let lights = 0;
    for (const raw of value.nodes) {
        const node = parseNode(raw, assets);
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
    if (mode !== "fixed") {
        for (const node of kept) {
            delete node.nearHeight;
            delete node.farHeight;
        }
    }
    sanitizeParents(kept);
    const scene: SceneData = { v: 1, nodes: kept, mode, assets };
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
    const envRef = readGuid(value.envRef);
    if (envRef) {
        if (!isGuid(envRef)) return null;
        const shader = assets.find((item) => item.id === envRef && item.kind === "shader");
        if (!shader) return null;
        scene.envRef = shader.id;
        if (shader.url) scene.envUrl = shader.url;
        else if (shader.source) scene.env = shader.source;
    }
    const envMaps = parseParams(value.envMaps, ENV_RESERVED, assets);
    if (envMaps.length) scene.envMaps = envMaps;
    return hydrateScene(scene);
}
