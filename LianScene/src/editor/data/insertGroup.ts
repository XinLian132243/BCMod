import { worldNodes } from "../../document/transform";
import { sameAsset } from "../../assetUrl";
import { kindLabel, t } from "../../locale";
import { canAdd, modeOf } from "../../scene/modes";
import {
    isInlineSourceKind,
    MAX_LIGHTS,
    MAX_NODES,
    newGuid,
    type NodeKind,
    type SceneAsset,
    type SceneData,
    type SceneMode,
    type SceneNode,
    type ShareKind,
} from "../../types";
import { nodeAssetIds, remapAssets } from "../favorites";

/** 一组要拷进场景的节点。第一个是根，子孙的 parent 指向组内节点，节点上只有资产 GUID。 */
export interface NodeGroup {
    mode: SceneMode;
    nodes: SceneNode[];
    assets: SceneAsset[];
}

/** 个人编辑的限制。房间编辑不填。 */
export interface PersonalRules {
    allowed: boolean;
    kinds: ShareKind[];
    nodeCount: number;
    assetCount: number;
    maxNodes: number;
    maxAssets: number;
    library: boolean;
    scripts: boolean;
    /** 房间资源库。关了个人资产库时只能复用这里的。 */
    roomAssets: SceneAsset[];
}

export interface InsertResult {
    /** 新根节点的 GUID。 */
    rootId: string;
    /** 拷进来的节点，已换新 GUID，资产引用指向目标场景。 */
    nodes: SceneNode[];
    /** 目标资源库里要新建的资产。 */
    added: SceneAsset[];
}

const SINGLE: NodeKind[] = ["roomBox", "fixedRoom", "sheet", "skybox"];
const PERSONAL_KINDS: NodeKind[] = ["image", "model", "mesh", "text", "post"];

function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

/** 这组节点能不能放进目标场景。返回拒绝的原因，能放时返回 null。 */
export function insertProblem(group: NodeGroup, target: SceneData, personal?: PersonalRules): string | null {
    if (!group.nodes.length) return t("fav.empty");
    const mode = modeOf(target.mode).id;
    for (const node of group.nodes) {
        if (!canAdd(mode, node.kind)) return t("fav.kindMode", { kind: kindLabel(node.kind) });
    }
    for (const kind of SINGLE) {
        const count = group.nodes.filter((node) => node.kind === kind).length;
        if (!count) continue;
        if (count > 1 || target.nodes.some((node) => node.kind === kind)) return t("fav.single", { kind: kindLabel(kind) });
    }
    if (personal) {
        if (!personal.allowed) return t("msg.shareDenied");
        for (const node of group.nodes) {
            if (!PERSONAL_KINDS.includes(node.kind)) return t("fav.personalKind", { kind: kindLabel(node.kind) });
            if (!personal.kinds.includes(node.kind as ShareKind)) return t("msg.shareKindDenied");
        }
        if (personal.nodeCount + group.nodes.length > personal.maxNodes) return t("msg.shareNodeCap");
        if (!personal.scripts && group.nodes.some((node) => node.script)) return t("msg.shareScriptDenied");
        const fresh = freshAssets(group, [...target.assets ?? [], ...personal.roomAssets]);
        if (fresh.length && !personal.library) return t("msg.shareLibraryDenied");
        if (personal.assetCount + fresh.length > personal.maxAssets) return t("msg.shareAssetCap");
        return null;
    }
    if (target.nodes.length + group.nodes.length > MAX_NODES) return t("msg.nodeLimit", { max: MAX_NODES });
    const lights = target.nodes.filter((node) => node.kind === "light").length + group.nodes.filter((node) => node.kind === "light").length;
    if (lights > MAX_LIGHTS) return t("msg.lightLimit", { max: MAX_LIGHTS });
    return null;
}

/** 在已有资源库里找同类、同网址或同正文的资产。 */
export function matchAsset(asset: SceneAsset, library: SceneAsset[]): SceneAsset | undefined {
    const url = asset.url?.trim() ?? "";
    if (url) return library.find((item) => item.kind === asset.kind && item.url && sameAsset(item.url, url));
    if (isInlineSourceKind(asset.kind) && asset.source?.trim()) {
        return library.find((item) => item.kind === asset.kind && !item.url && item.source === asset.source);
    }
    return undefined;
}

function usedAssets(group: NodeGroup): SceneAsset[] {
    const used = new Set(group.nodes.flatMap(nodeAssetIds));
    return group.assets.filter((asset) => used.has(asset.id));
}

function freshAssets(group: NodeGroup, library: SceneAsset[]): SceneAsset[] {
    return usedAssets(group).filter((asset) => !matchAsset(asset, library));
}

/** 按资源库补上网址和正文，跟编辑草稿里的节点一样。 */
function hydrateNode(node: SceneNode, assets: SceneAsset[]): void {
    const of = (id: string | undefined) => (id ? assets.find((item) => item.id === id) : undefined);
    const main = of(node.asset);
    node.url = main && main.kind !== "shader" ? main.url ?? "" : "";
    const far = of(node.far);
    if (far?.url) node.farUrl = far.url;
    const shader = of(node.shaderRef);
    if (shader?.url) node.shaderUrl = shader.url;
    else if (shader?.source) node.shader = shader.source;
    const script = of(node.script);
    if (script?.source && !script.url) node.scriptSource = script.source;
    for (const item of node.maps ?? []) {
        const tex = of(item.tex);
        if (tex?.url) item.url = tex.url;
    }
}

/** 跨 2D 和 3D 时根节点回到这个模式的默认位置。 */
function resetRoot(node: SceneNode, mode: SceneMode): void {
    if (modeOf(mode).flatEdit) {
        node.position = { x: 0.5, y: 0.5, z: 0 };
        node.rotation = { x: 0, y: 0, z: 0 };
        node.scale = node.kind === "text" ? { x: 0.46, y: 0.16, z: 1 } : { x: 0.25, y: 0.25, z: 1 };
        node.facing = "plane";
        return;
    }
    node.position = { x: 0, y: node.kind === "text" ? 1.1 : node.kind === "mesh" ? 0.5 : 0, z: 0 };
    node.rotation = { x: 0, y: 0, z: 0 };
    node.scale = node.kind === "text" ? { x: 1.8, y: 0.7, z: 1 } : { x: 1, y: 1, z: 1 };
}

/** 个人节点没有父子关系，整组拆成独立节点，子孙改用自己在场景里的实际变换。 */
export function flattenGroup(nodes: SceneNode[], space: { flat?: boolean; aspect?: number } = {}): void {
    const world = worldNodes(nodes, space);
    nodes.forEach((node, index) => {
        const next = world[index]!;
        node.position = { ...next.position };
        node.rotation = { ...next.rotation };
        node.scale = { ...next.scale };
        delete node.parent;
    });
}

/**
 * 把一组节点拷进目标场景。调用前先用 insertProblem 检查。
 * 每个节点换新 GUID，parent 按新旧对应改写，根挂在场景根上；
 * 资产先在 reuse 里找同类同网址同正文的，找到就用它的 GUID，找不到才新建。
 * 不改目标场景，调用方把 nodes 和 added 加进去。
 */
export function insertGroup(group: NodeGroup, target: SceneData, options: { reuse?: SceneAsset[]; flatten?: boolean; aspect?: number } = {}): InsertResult {
    const nodes = group.nodes.map((node) => clone(node));
    const library = [...target.assets ?? [], ...options.reuse ?? []];
    const assetMap = new Map<string, string>();
    const added: SceneAsset[] = [];
    for (const asset of usedAssets(group)) {
        const found = matchAsset(asset, [...library, ...added]);
        if (found) {
            assetMap.set(asset.id, found.id);
            continue;
        }
        const copy = clone(asset);
        copy.id = newGuid();
        added.push(copy);
        assetMap.set(asset.id, copy.id);
    }
    const idMap = new Map<string, string>();
    for (const node of nodes) idMap.set(node.id, newGuid());
    for (const [index, node] of nodes.entries()) {
        node.id = idMap.get(node.id)!;
        if (index === 0 || !node.parent) delete node.parent;
        else node.parent = idMap.get(node.parent);
        remapAssets(node, assetMap);
    }
    const mode = modeOf(target.mode).id;
    const crossing = modeOf(group.mode).flatEdit !== modeOf(mode).flatEdit;
    if (crossing && nodes[0]) resetRoot(nodes[0], mode);
    if (options.flatten) flattenGroup(nodes, { flat: modeOf(mode).flatEdit, aspect: options.aspect });
    const pool = [...library, ...added];
    for (const node of nodes) hydrateNode(node, pool);
    return { rootId: nodes[0]?.id ?? "", nodes, added };
}
