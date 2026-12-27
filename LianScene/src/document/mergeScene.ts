import { cloneScene } from "./nodes";
import { cloneShareBag, incomingShareBag, filterShareBag, ownedToSceneNode, readSelfShareBag } from "../sync/ownedNodes";
import { characterDataReady } from "../sync/dataReady";
import { localRevision, localShareBag } from "../sync/localBag";
import { heldShareBag, heldShareMembers, pruneShareMemory, shareMemoryStamp } from "../sync/shareMemory";
import { readRoomBook } from "../sync/roomStore";
import type { RoomBook, SceneAsset, SceneData, SceneNode } from "../types";

export function shareNodeId(member: number, id: string): string {
    return `share:${member}:${id}`;
}

export function localNodeId(id: string): string {
    return `local:${id}`;
}

export function mineNodeId(id: string): string {
    return `mine:${id}`;
}

export function parseOwnedId(id: string): { scope: "share" | "local" | "mine"; member: number; id: string } | null {
    if (id.startsWith("local:")) return { scope: "local", member: 0, id: id.slice(6) };
    if (id.startsWith("mine:")) return { scope: "mine", member: 0, id: id.slice(5) };
    if (!id.startsWith("share:")) return null;
    const rest = id.slice(6);
    const cut = rest.indexOf(":");
    if (cut <= 0) return null;
    const member = Number(rest.slice(0, cut));
    if (!Number.isFinite(member)) return null;
    return { scope: "share", member, id: rest.slice(cut + 1) };
}

function prefixAsset(asset: SceneAsset, prefix: string): SceneAsset {
    return { ...asset, id: `${prefix}${asset.id}` };
}

function remapNode(node: SceneNode, prefix: string): SceneNode {
    const next: SceneNode = { ...node, id: `${prefix}${node.id}` };
    if (node.asset) next.asset = `${prefix}${node.asset}`;
    if (node.shaderRef) next.shaderRef = `${prefix}${node.shaderRef}`;
    if (node.script) next.script = `${prefix}${node.script}`;
    if (node.maps) {
        next.maps = node.maps.map((item) => item.tex ? { ...item, tex: `${prefix}${item.tex}` } : { ...item });
    }
    return next;
}

function roomAssetsOf(scene: SceneData): SceneAsset[] {
    return scene.assets ?? [];
}

function cloneShareNode(node: SceneNode): SceneNode {
    const next: SceneNode = {
        ...node,
        position: { ...node.position },
        rotation: { ...node.rotation },
        scale: { ...node.scale },
    };
    if (node.material) next.material = { ...node.material };
    if (node.textStyle) next.textStyle = { ...node.textStyle };
    if (node.maps) next.maps = node.maps.map((item) => ({ ...item }));
    if (node.scriptMaps) next.scriptMaps = node.scriptMaps.map((item) => ({ ...item }));
    return next;
}

let shareLayerStamp = "";
let shareLayerAssets: SceneAsset[] = [];
let shareLayerNodes: SceneNode[] = [];

function bookShareStamp(book: RoomBook): string {
    return [
        book.hash ?? "",
        book.main,
        book.sharePerm ?? "",
        (book.shareKinds ?? []).join(","),
        book.shareLibrary === false ? "0" : "1",
        book.shareScripts === false ? "0" : "1",
        JSON.stringify(book.shareRevoked ?? []),
    ].join("|");
}

function liveMembers(): Set<number> {
    const live = new Set<number>();
    if (typeof ChatRoomCharacter === "undefined") return live;
    for (const character of ChatRoomCharacter) {
        if (character.MemberNumber != null) live.add(character.MemberNumber);
    }
    return live;
}

function buildShareLayer(room: SceneData, book: RoomBook): { assets: SceneAsset[]; nodes: SceneNode[] } {
    const assets: SceneAsset[] = [];
    const nodes: SceneNode[] = [];
    const members = [...ChatRoomCharacter]
        .filter((character) => character.MemberNumber != null)
        .sort((a, b) => (a.MemberNumber ?? 0) - (b.MemberNumber ?? 0));
    for (const character of members) {
        const member = character.MemberNumber ?? 0;
        if (!character.IsPlayer() && !characterDataReady(member)) continue;
        const bag = incomingShareBag(character, book, roomAssetsOf(room));
        const prefix = `share:${member}:`;
        for (const asset of bag.assets) assets.push(prefixAsset(asset, prefix));
        for (const owned of bag.share) {
            if (owned.sceneId !== book.main) continue;
            nodes.push(remapNode(ownedToSceneNode(owned, bag.assets, roomAssetsOf(room)), prefix));
        }
    }
    // 掉线的人先留着，等他重连。节点还在，挂在上面的脚本和正在进行的游戏就不会被打断。
    for (const member of heldShareMembers().sort((a, b) => a - b)) {
        const held = heldShareBag(member);
        if (!held) continue;
        const bag = filterShareBag(cloneShareBag(held), book, roomAssetsOf(room), member, false);
        const prefix = `share:${member}:`;
        for (const asset of bag.assets) assets.push(prefixAsset(asset, prefix));
        for (const owned of bag.share) {
            if (owned.sceneId !== book.main) continue;
            nodes.push(remapNode(ownedToSceneNode(owned, bag.assets, roomAssetsOf(room)), prefix));
        }
    }
    const local = filterShareBag(localShareBag(), book, roomAssetsOf(room), 0, true);
    for (const asset of local.assets) assets.push(prefixAsset(asset, "local:"));
    for (const owned of local.share) {
        if (owned.sceneId !== book.main) continue;
        nodes.push(remapNode(ownedToSceneNode(owned, local.assets, roomAssetsOf(room)), "local:"));
    }
    return { assets, nodes };
}

function shareLayerOf(room: SceneData, book: RoomBook): { assets: SceneAsset[]; nodes: SceneNode[] } {
    // 保留期到点后这里会把人丢掉，shareMemoryStamp 跟着变，下一帧就重新合成。
    pruneShareMemory(liveMembers());
    const ready = [...liveMembers()].sort((a, b) => a - b).map((member) => `${member}:${characterDataReady(member) ? 1 : 0}`).join(",");
    const stamp = `${bookShareStamp(book)}|${shareMemoryStamp()}|${ready}|${localRevision()}|${roomAssetsOf(room).map((item) => item.id).join(",")}`;
    if (stamp === shareLayerStamp) {
        return {
            assets: shareLayerAssets.map((item) => ({ ...item })),
            nodes: shareLayerNodes.map((item) => cloneShareNode(item)),
        };
    }
    const built = buildShareLayer(room, book);
    shareLayerStamp = stamp;
    shareLayerAssets = built.assets;
    shareLayerNodes = built.nodes;
    return {
        assets: built.assets.map((item) => ({ ...item })),
        nodes: built.nodes.map((item) => cloneShareNode(item)),
    };
}

/** 房间场景加上通过检查的分享项和本机本地项。哈希没变时沿用上次合成的个人节点列表。 */
export function mergePlayScene(room: SceneData, book = readRoomBook()): SceneData {
    const next = cloneScene(room);
    if (!book) return next;
    const layer = shareLayerOf(room, book);
    next.assets = [...(next.assets ?? []), ...layer.assets];
    next.nodes = [...next.nodes, ...layer.nodes];
    return next;
}

/** 房间编辑时带上分享节点，本地脚本节点不放进房管列表。 */
export function mergeRoomEditScene(room: SceneData, book: RoomBook): SceneData {
    const next = mergePlayScene(room, book);
    next.nodes = next.nodes.filter((node) => !node.id.startsWith("local:"));
    next.assets = (next.assets ?? []).filter((asset) => !asset.id.startsWith("local:"));
    return next;
}

/** 个人编辑时，自己的分享节点用 mine: 前缀，方便和房间节点分开。 */
export function mergePersonalScene(room: SceneData, book: RoomBook, mine: { assets: SceneAsset[]; share: import("../types").OwnedNode[] }): SceneData {
    // 场景照常全量绘制，只把自己的分享换成 mine: 版本。列表和点选另行只放行 mine: 节点。
    const next = mergePlayScene(room, book);
    const self = typeof Player !== "undefined" ? Player.MemberNumber : 0;
    next.nodes = next.nodes.filter((node) => !node.id.startsWith(`share:${self}:`));
    next.assets = (next.assets ?? []).filter((asset) => !asset.id.startsWith(`share:${self}:`));
    const bag = filterShareBag(mine, book, roomAssetsOf(room), self, false);
    for (const asset of bag.assets) next.assets!.push(prefixAsset(asset, "mine:"));
    for (const owned of bag.share) {
        next.nodes.push(remapNode(ownedToSceneNode(owned, bag.assets, roomAssetsOf(room)), "mine:"));
    }
    return next;
}

export function readSelfShare() {
    if (typeof Player === "undefined") return { assets: [], share: [] };
    return readSelfShareBag();
}

export function clearShareLayer(): void {
    shareLayerStamp = "";
    shareLayerAssets = [];
    shareLayerNodes = [];
}
