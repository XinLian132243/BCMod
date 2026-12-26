import { parseAssets, readGuid } from "../document/assets";
import { isRecord, num, vec3 } from "../document/json";
import {
    isGuid,
    isShareKind,
    MAX_ENV_SHADER,
    MAX_SHARE_ASSETS,
    MAX_SHARE_NODES,
    type MaterialType,
    type MeshShape,
    type NodeRole,
    type OwnedNode,
    type RoomBook,
    type SceneAsset,
    type SceneNode,
    type ScriptParam,
    type ShaderParam,
} from "../types";
import { revokedOf, shareKindAllowed, shareLibraryOf, shareScriptsOf } from "./sharePerm";
import type { ShareBag } from "./shareBag";

const SHAPES = new Set<MeshShape>(["box", "plane", "sphere"]);
const ROLES = new Set<NodeRole>(["ground", "wall", "prop", "byNormal"]);

function safeUrl(url: string): boolean {
    const text = url.trim().toLowerCase();
    return Boolean(text) && !text.startsWith("javascript:") && !text.startsWith("data:");
}

function finiteVec(value: unknown, fallback: { x: number; y: number; z: number }): { x: number; y: number; z: number } | null {
    const next = vec3(value, fallback);
    if (![next.x, next.y, next.z].every((item) => Number.isFinite(item))) return null;
    if (Math.abs(next.x) > 200 || Math.abs(next.y) > 200 || Math.abs(next.z) > 200) return null;
    return next;
}

function cleanAsset(asset: SceneAsset, scripts: boolean): SceneAsset | null {
    if (asset.kind === "script" && !scripts) return null;
    if (asset.url && !safeUrl(asset.url)) return null;
    if (asset.kind === "shader" && asset.source) asset.source = asset.source.slice(0, MAX_ENV_SHADER);
    if (!asset.url && !asset.source) return null;
    return asset;
}

function parseOwnedNode(value: unknown): OwnedNode | null {
    if (!isRecord(value)) return null;
    const id = readGuid(value.id);
    const sceneId = typeof value.sceneId === "string" ? value.sceneId.trim().slice(0, 40) : "";
    if (!id || !isGuid(id) || !sceneId || !isShareKind(String(value.kind ?? ""))) return null;
    const position = finiteVec(value.position, { x: 0, y: 0, z: 0 });
    const rotation = finiteVec(value.rotation, { x: 0, y: 0, z: 0 });
    const scale = finiteVec(value.scale, { x: 1, y: 1, z: 1 });
    if (!position || !rotation || !scale) return null;
    const node: OwnedNode = {
        id,
        sceneId,
        kind: value.kind as OwnedNode["kind"],
        position,
        rotation,
        scale,
    };
    if (typeof value.name === "string") {
        const name = value.name.trim().slice(0, 24);
        if (name) node.name = name;
    }
    const asset = readGuid(value.asset);
    if (asset && isGuid(asset)) node.asset = asset;
    if (value.facing === "camera" || value.facing === "upright" || value.facing === "plane") node.facing = value.facing;
    if (ROLES.has(value.role as NodeRole)) node.role = value.role as NodeRole;
    if (SHAPES.has(value.shape as MeshShape)) node.shape = value.shape as MeshShape;
    if (isRecord(value.material)) {
        node.material = {
            color: typeof value.material.color === "string" ? value.material.color.slice(0, 20) : "#ffffff",
            roughness: Math.min(1, Math.max(0, num(value.material.roughness, 1))),
            metalness: Math.min(1, Math.max(0, num(value.material.metalness, 0))),
            emissive: typeof value.material.emissive === "string" ? value.material.emissive.slice(0, 20) : "#000000",
        };
    }
    if (value.materialType === "pbr" || value.materialType === "shader" || value.materialType === "image") {
        node.materialType = value.materialType as MaterialType;
    }
    const shaderRef = readGuid(value.shaderRef);
    if (shaderRef && isGuid(shaderRef)) node.shaderRef = shaderRef;
    if (isRecord(value.textStyle) && typeof value.textStyle.text === "string") {
        node.textStyle = {
            text: value.textStyle.text.slice(0, 200),
            font: "Arial",
            color: typeof value.textStyle.color === "string" ? value.textStyle.color.slice(0, 20) : "#ffffff",
            align: value.textStyle.align === "left" || value.textStyle.align === "right" ? value.textStyle.align : "center",
            bold: value.textStyle.bold === true,
            italic: value.textStyle.italic === true,
            stroke: typeof value.textStyle.stroke === "string" ? value.textStyle.stroke.slice(0, 20) : "",
        };
    }
    if (Array.isArray(value.maps)) node.maps = value.maps.filter((item) => isRecord(item) && typeof item.name === "string").slice(0, 24) as ShaderParam[];
    const script = readGuid(value.script);
    if (script && isGuid(script) && node.kind !== "post") node.script = script;
    if (Array.isArray(value.scriptMaps)) node.scriptMaps = value.scriptMaps.filter((item) => isRecord(item) && typeof item.name === "string").slice(0, 24) as ScriptParam[];
    return node;
}

export function parseShareBag(value: unknown, assetCap = MAX_SHARE_ASSETS, nodeCap = MAX_SHARE_NODES): ShareBag {
    if (!isRecord(value)) return { assets: [], share: [] };
    const assets = parseAssets(value.assets).slice(0, assetCap);
    const share: OwnedNode[] = [];
    const seen = new Set<string>();
    if (Array.isArray(value.share)) {
        for (const item of value.share) {
            const node = parseOwnedNode(item);
            if (!node || seen.has(node.id)) continue;
            seen.add(node.id);
            share.push(node);
            if (share.length >= nodeCap) break;
        }
    }
    return { assets, share };
}

function assetMap(assets: SceneAsset[]): Map<string, SceneAsset> {
    return new Map(assets.map((item) => [item.id, item]));
}

function nodeUsesAsset(node: OwnedNode, assets: Map<string, SceneAsset>, room: Map<string, SceneAsset>): boolean {
    if (node.kind === "mesh" || node.kind === "text") {
        if (node.shaderRef && !assets.get(node.shaderRef) && room.get(node.shaderRef)?.kind !== "shader") return false;
        return true;
    }
    if (node.kind === "post") {
        const id = node.asset || node.shaderRef;
        if (!id) return false;
        const asset = assets.get(id) ?? room.get(id);
        return Boolean(asset && asset.kind === "shader" && (asset.url || asset.source?.trim()));
    }
    if (!node.asset) return false;
    const asset = assets.get(node.asset) ?? room.get(node.asset);
    if (!asset) return false;
    if (node.kind === "image") return asset.kind === "image";
    if (node.kind === "model") return asset.kind === "model";
    return false;
}

/** 外来分享库按房间规则过滤。不合格的项直接丢掉。 */
export function filterShareBag(
    bag: ShareBag,
    book: RoomBook,
    roomAssets: SceneAsset[],
    member: number,
    local = false,
): ShareBag {
    const scripts = local || shareScriptsOf(book);
    const library = local || shareLibraryOf(book);
    const revoked = local ? { assets: new Set<string>(), nodes: new Set<string>() } : revokedOf(book, member);
    const room = assetMap(roomAssets);
    const assets: SceneAsset[] = [];
    if (library) {
        for (const raw of bag.assets) {
            if (revoked.assets.has(raw.id)) continue;
            const asset = cleanAsset({ ...raw }, scripts);
            if (asset) assets.push(asset);
        }
    }
    const own = assetMap(assets);
    const sceneIds = new Set(book.scenes.map((slot) => slot.id));
    const share: OwnedNode[] = [];
    for (const node of bag.share) {
        if (revoked.nodes.has(node.id)) continue;
        if (!sceneIds.has(node.sceneId)) continue;
        if (!local && !shareKindAllowed(node.kind, book)) continue;
        if (!nodeUsesAsset(node, own, room)) continue;
        const next = { ...node };
        if (next.script) {
            const script = own.get(next.script) ?? room.get(next.script);
            if (!scripts || !script || script.kind !== "script") delete next.script;
        }
        if (next.kind === "post") delete next.script;
        share.push(next);
    }
    return { assets, share };
}

export function ownedToSceneNode(node: OwnedNode, assets: SceneAsset[], roomAssets: SceneAsset[]): SceneNode {
    const all = [...assets, ...roomAssets];
    const asset = node.asset ? all.find((item) => item.id === node.asset) : undefined;
    const shader = node.shaderRef ? all.find((item) => item.id === node.shaderRef && item.kind === "shader") : undefined;
    const postShader = node.kind === "post" ? (asset?.kind === "shader" ? asset : shader) : shader;
    const sceneNode: SceneNode = {
        id: node.id,
        kind: node.kind,
        url: asset?.url ?? "",
        position: { ...node.position },
        rotation: { ...node.rotation },
        scale: { ...node.scale },
        facing: node.facing ?? "plane",
        role: node.role ?? "prop",
    };
    if (node.name) sceneNode.name = node.name;
    if (node.asset) sceneNode.asset = node.asset;
    if (node.shape) sceneNode.shape = node.shape;
    if (node.material) sceneNode.material = { ...node.material };
    if (node.materialType) sceneNode.materialType = node.materialType;
    if (node.textStyle) sceneNode.textStyle = { ...node.textStyle };
    if (node.maps) sceneNode.maps = node.maps.map((item) => ({ ...item }));
    if (postShader) {
        sceneNode.shaderRef = postShader.id;
        if (postShader.url) sceneNode.shaderUrl = postShader.url;
        else if (postShader.source) sceneNode.shader = postShader.source;
        if (node.kind === "post") sceneNode.materialType = "shader";
    }
    if (node.script) {
        const script = all.find((item) => item.id === node.script && item.kind === "script");
        if (script) {
            sceneNode.script = script.id;
            if (script.source) sceneNode.scriptSource = script.source;
        }
    }
    if (node.scriptMaps) sceneNode.scriptMaps = node.scriptMaps.map((item) => ({ ...item }));
    return sceneNode;
}

export function sceneNodeToOwned(node: SceneNode, sceneId: string): OwnedNode | null {
    if (!isShareKind(node.kind)) return null;
    const owned: OwnedNode = {
        id: node.id,
        sceneId,
        kind: node.kind,
        position: { ...node.position },
        rotation: { ...node.rotation },
        scale: { ...node.scale },
        facing: node.facing,
        role: node.role,
    };
    if (node.name) owned.name = node.name;
    if (node.asset) owned.asset = node.asset;
    if (node.shape) owned.shape = node.shape;
    if (node.material) owned.material = { ...node.material };
    if (node.materialType) owned.materialType = node.materialType;
    if (node.shaderRef) owned.shaderRef = node.shaderRef;
    if (node.kind === "post" && node.shaderRef) owned.asset = node.shaderRef;
    if (node.textStyle) owned.textStyle = { ...node.textStyle };
    if (node.maps) owned.maps = node.maps.map((item) => ({ ...item }));
    if (node.script && node.kind !== "post") owned.script = node.script;
    if (node.scriptMaps) owned.scriptMaps = node.scriptMaps.map((item) => ({ ...item }));
    return owned;
}
