import { MAX_LOCAL_ASSETS, MAX_LOCAL_NODES, newGuid, type OwnedNode, type SceneAsset } from "../types";
import { parseLocalBag, type ShareBag } from "./ownedNodes";

export interface LocalNode extends OwnedNode {
    owner: string;
}

let assets: SceneAsset[] = [];
let nodes: LocalNode[] = [];
let revision = 0;

export function localRevision(): number {
    return revision;
}

export function localShareBag(): ShareBag {
    return { assets: assets.map((item) => ({ ...item })), share: nodes.map((item) => ({ ...item })) };
}

export function localNodes(): LocalNode[] {
    return nodes.map((item) => ({ ...item }));
}

export function clearLocalBag(): void {
    assets = [];
    nodes = [];
    revision += 1;
}

export function dropLocalOwnedBy(owners: Set<string>): void {
    const next = nodes.filter((item) => !owners.has(item.owner));
    if (next.length === nodes.length) return;
    nodes = next;
    revision += 1;
}

export function replaceLocalBag(nextAssets: SceneAsset[], nextNodes: LocalNode[]): boolean {
    const parsed = parseLocalBag(nextAssets, nextNodes);
    assets = parsed.assets;
    const kept = new Map(nextNodes.map((item) => [item.id, item.owner]));
    nodes = parsed.share.map((item) => ({ ...item, owner: kept.get(item.id) ?? "" }));
    revision += 1;
    return true;
}

export function addLocalAsset(asset: SceneAsset): SceneAsset | null {
    if (assets.length >= MAX_LOCAL_ASSETS) return null;
    const next = { ...asset, id: asset.id || newGuid() };
    assets = [...assets.filter((item) => item.id !== next.id), next];
    revision += 1;
    return next;
}

export function removeLocalAsset(id: string): void {
    assets = assets.filter((item) => item.id !== id);
    nodes = nodes.filter((item) => item.asset !== id && item.shaderRef !== id && item.script !== id);
    revision += 1;
}

export function addLocalNode(node: LocalNode): LocalNode | null {
    if (nodes.length >= MAX_LOCAL_NODES) return null;
    const next = { ...node, id: node.id || newGuid() };
    nodes = [...nodes.filter((item) => item.id !== next.id), next];
    revision += 1;
    return next;
}

export function updateLocalNode(id: string, patch: Partial<OwnedNode>): boolean {
    const index = nodes.findIndex((item) => item.id === id);
    if (index < 0) return false;
    nodes[index] = { ...nodes[index]!, ...patch, id, owner: nodes[index]!.owner };
    revision += 1;
    return true;
}

export function removeLocalNode(id: string): void {
    const before = nodes.length;
    nodes = nodes.filter((item) => item.id !== id);
    if (nodes.length !== before) revision += 1;
}
