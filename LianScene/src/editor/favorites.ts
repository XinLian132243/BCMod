import { bindSceneAssets, packSceneGraph } from "../document/assets";
import { parseScene } from "../document/parse";
import { sceneModeOf } from "../scene/modes";
import { isGuid, newGuid, type SceneAsset, type SceneData, type SceneMode, type SceneNode } from "../types";
import { browserFolderStore, cleanFolder, insideFolder, movePath, readFolders, writeFolders, type FolderStore } from "./favoriteFolders";

/** 本地收藏夹。只存在这个浏览器的 localStorage 里，不同步到房间。 */
export const FAVORITES_KEY = "LianScene.favorites";
export const MAX_FAVORITE_BYTES = 200_000;
export const MAX_FAVORITES_BYTES = 2_000_000;

export interface Favorite {
    id: string;
    name: string;
    hash: string;
    savedAt: number;
    /** 所在文件夹路径，用 / 分层。空字符串是最外层。不参与哈希。 */
    folder: string;
    mode: SceneMode;
    /** 第一个是根节点，根没有 parent，子孙的 parent 指向组内节点。节点只存 GUID 引用。 */
    nodes: SceneNode[];
    assets: SceneAsset[];
}

export type FavoriteError = "itemTooBig" | "totalTooBig" | "storage";

/** 本地存储的读写口。测试里换成内存版。 */
export interface FavoriteStore {
    read(): string | null;
    write(text: string): void;
}

export const browserStore: FavoriteStore = {
    read: () => {
        try {
            return globalThis.localStorage?.getItem(FAVORITES_KEY) ?? null;
        } catch {
            return null;
        }
    },
    write: (text) => {
        globalThis.localStorage.setItem(FAVORITES_KEY, text);
    },
};

function clone<T>(value: T): T {
    return JSON.parse(JSON.stringify(value)) as T;
}

function stableText(value: unknown): string {
    if (value === undefined) return "null";
    if (value === null || typeof value !== "object") return JSON.stringify(value);
    if (Array.isArray(value)) return `[${value.map((item) => stableText(item)).join(",")}]`;
    const record = value as Record<string, unknown>;
    const keys = Object.keys(record).filter((key) => record[key] !== undefined).sort();
    return `{${keys.map((key) => `${JSON.stringify(key)}:${stableText(record[key])}`).join(",")}}`;
}

function hashText(text: string): string {
    let h1 = 0x811c9dc5;
    let h2 = 0x811c9dc5 ^ 0x12345678;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ code, 0x01000193);
        h2 = Math.imul(h2 ^ code, 0x01000193);
    }
    return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}

/** 节点里引用资产的 GUID。 */
export function nodeAssetIds(node: SceneNode): string[] {
    const ids: string[] = [];
    for (const id of [node.asset, node.shaderRef, node.script, node.far]) if (id) ids.push(id);
    for (const item of node.maps ?? []) if (item.tex) ids.push(item.tex);
    return ids;
}

/** 这个节点加上全部子孙，按场景里的顺序，根在第一个。 */
export function subtreeOf(nodes: SceneNode[], rootId: string): SceneNode[] {
    const root = nodes.find((node) => node.id === rootId);
    if (!root) return [];
    const inside = new Set([rootId]);
    let grew = true;
    while (grew) {
        grew = false;
        for (const node of nodes) {
            if (node.parent && inside.has(node.parent) && !inside.has(node.id)) {
                inside.add(node.id);
                grew = true;
            }
        }
    }
    return [root, ...nodes.filter((node) => node.id !== rootId && inside.has(node.id))];
}

/**
 * 从场景里取出一组节点和它们用到的资产，换成存盘格式：节点只留 GUID 引用，资产去重。
 * 场景可以是编辑中的草稿（带网址和正文），先整理一遍资源库。
 */
export function collectGroup(scene: SceneData, rootId: string): { nodes: SceneNode[]; assets: SceneAsset[] } | null {
    const work = clone(scene);
    bindSceneAssets(work);
    const at = work.nodes.findIndex((node) => node.id === rootId);
    if (at < 0) return null;
    // 打包时不是 GUID 的节点 id 会换新，顺序不变，所以按位置找回根。
    const packed = packSceneGraph(work);
    const nodes = subtreeOf(packed.nodes, packed.nodes[at]!.id).map((node) => clone(node));
    if (!nodes.length) return null;
    delete nodes[0]!.parent;
    const used = new Set(nodes.flatMap(nodeAssetIds));
    const assets = (packed.assets ?? []).filter((asset) => used.has(asset.id)).map((asset) => clone(asset));
    // 个人编辑里的资产带 mine:、share: 前缀，存盘前换成普通 GUID。
    const rename = new Map<string, string>();
    for (const asset of assets) {
        if (isGuid(asset.id)) continue;
        const next = newGuid();
        rename.set(asset.id, next);
        asset.id = next;
    }
    if (rename.size) for (const node of nodes) remapAssets(node, rename);
    return { nodes, assets };
}

/** 按对照表改写节点上的资产引用。 */
export function remapAssets(node: SceneNode, map: Map<string, string>): void {
    const pick = (id: string | undefined) => (id && map.get(id)) || id;
    if (node.asset) node.asset = pick(node.asset);
    if (node.shaderRef) node.shaderRef = pick(node.shaderRef);
    if (node.script) node.script = pick(node.script);
    if (node.far) node.far = pick(node.far);
    for (const item of node.maps ?? []) if (item.tex) item.tex = pick(item.tex);
}

/**
 * 整组内容的哈希。节点 id、parent 换成组内序号，资产 GUID 换成资产序号并去掉 id，
 * 所以添加到场景后 GUID 全换、资产复用已有的，哈希仍和收藏一致。
 */
export function groupHash(group: { nodes: SceneNode[]; assets: SceneAsset[] }): string {
    const nodeIndex = new Map(group.nodes.map((node, index) => [node.id, index]));
    const assetOrder: string[] = [];
    const assetIndex = (id: string | undefined): number | undefined => {
        if (!id) return undefined;
        let index = assetOrder.indexOf(id);
        if (index < 0) {
            assetOrder.push(id);
            index = assetOrder.length - 1;
        }
        return index;
    };
    const nodes = group.nodes.map((raw, index) => {
        const node = clone(raw) as unknown as Record<string, unknown> & SceneNode;
        delete (node as { url?: string }).url;
        delete node.farUrl;
        delete node.shader;
        delete node.shaderUrl;
        delete node.scriptSource;
        const out: Record<string, unknown> = { ...node, id: index };
        out.parent = index === 0 || !raw.parent ? undefined : nodeIndex.get(raw.parent);
        out.asset = assetIndex(raw.asset);
        out.shaderRef = assetIndex(raw.shaderRef);
        out.script = assetIndex(raw.script);
        out.far = assetIndex(raw.far);
        if (raw.maps) out.maps = raw.maps.map((item) => ({ ...item, url: undefined, tex: assetIndex(item.tex) }));
        return out;
    });
    const byId = new Map(group.assets.map((asset) => [asset.id, asset]));
    const assets = assetOrder.map((id) => {
        const asset = byId.get(id);
        if (!asset) return null;
        const { id: _drop, name: _name, ...rest } = asset;
        return rest;
    });
    return hashText(stableText({ nodes, assets }));
}

/** 读入一条收藏。节点和资产都过一遍场景校验，坏的整条丢掉。 */
export function parseFavorite(value: unknown): Favorite | null {
    if (!value || typeof value !== "object") return null;
    const raw = value as Record<string, unknown>;
    if (typeof raw.id !== "string" || !Array.isArray(raw.nodes) || !Array.isArray(raw.assets)) return null;
    const mode = sceneModeOf(raw.mode);
    const scene = parseScene({ v: 1, mode, nodes: raw.nodes, assets: raw.assets });
    if (!scene || scene.nodes.length === 0) return null;
    if (scene.nodes.length !== raw.nodes.length) return null;
    const packed = packSceneGraph(scene);
    const nodes = packed.nodes;
    delete nodes[0]!.parent;
    const group = { nodes, assets: packed.assets ?? [] };
    return {
        id: raw.id.slice(0, 64),
        name: typeof raw.name === "string" ? raw.name.slice(0, 40) : "",
        hash: groupHash(group),
        savedAt: typeof raw.savedAt === "number" && Number.isFinite(raw.savedAt) ? raw.savedAt : 0,
        folder: cleanFolder(raw.folder),
        mode,
        nodes: group.nodes,
        assets: group.assets,
    };
}

export function readFavorites(store: FavoriteStore = browserStore): Favorite[] {
    const text = store.read();
    if (!text) return [];
    try {
        const list = JSON.parse(text) as unknown;
        if (!Array.isArray(list)) return [];
        return list.map(parseFavorite).filter((item): item is Favorite => item !== null);
    } catch {
        return [];
    }
}

let hashMemo: { text: string | null; hashes: Set<string> } | null = null;

/** 收藏里全部整组哈希。本地存储正文没变时不重新解析。 */
export function favoriteHashes(store: FavoriteStore = browserStore): Set<string> {
    const text = store.read();
    if (hashMemo && hashMemo.text === text) return hashMemo.hashes;
    const hashes = new Set(readFavorites(store).map((item) => item.hash));
    hashMemo = { text, hashes };
    return hashes;
}

function writeList(list: Favorite[], store: FavoriteStore): FavoriteError | null {
    const text = JSON.stringify(list);
    if (text.length > MAX_FAVORITES_BYTES) return "totalTooBig";
    try {
        store.write(text);
        return null;
    } catch {
        return "storage";
    }
}

/** 先读最新列表再替换或追加这一条，别的页面新加的收藏不会被冲掉。 */
export function saveFavorite(item: Favorite, store: FavoriteStore = browserStore): FavoriteError | null {
    if (JSON.stringify(item).length > MAX_FAVORITE_BYTES) return "itemTooBig";
    const list = readFavorites(store);
    const index = list.findIndex((entry) => entry.id === item.id);
    if (index >= 0) list[index] = item;
    else list.push(item);
    return writeList(list, store);
}

export function removeFavorite(id: string, store: FavoriteStore = browserStore): FavoriteError | null {
    return writeList(readFavorites(store).filter((item) => item.id !== id), store);
}

/** 从场景里新建一条收藏，还没写进存储。 */
export function makeFavorite(scene: SceneData, rootId: string, name: string, folder = ""): Favorite | null {
    const group = collectGroup(scene, rootId);
    if (!group) return null;
    return {
        id: newGuid(),
        name: name.slice(0, 40),
        hash: groupHash(group),
        savedAt: Date.now(),
        folder: cleanFolder(folder),
        mode: sceneModeOf(scene.mode),
        nodes: group.nodes,
        assets: group.assets,
    };
}

/** 收藏解开成一份能编辑的小场景：节点带网址和正文，跟普通草稿一样。 */
export function favoriteScene(item: Favorite): SceneData {
    const scene = parseScene({ v: 1, mode: item.mode, nodes: clone(item.nodes), assets: clone(item.assets) });
    return scene ?? { v: 1, mode: item.mode, nodes: [], assets: [] };
}

/** 编辑完的小场景写回成收藏，重算哈希和时间。 */
export function favoriteFromScene(base: Favorite, scene: SceneData): Favorite | null {
    const root = scene.nodes.find((node) => !node.parent) ?? scene.nodes[0];
    if (!root) return null;
    const group = collectGroup(scene, root.id);
    if (!group) return null;
    return { ...base, hash: groupHash(group), savedAt: Date.now(), nodes: group.nodes, assets: group.assets };
}

/** 按节点内容缓存的哈希，场景没变不重算。 */
export class GroupHashCache {
    private readonly memo = new Map<string, string>();

    hashOf(scene: SceneData, rootId: string): string {
        const key = `${rootId}|${stableText(subtreeOf(scene.nodes, rootId))}|${stableText(scene.assets ?? [])}`;
        const cached = this.memo.get(key);
        if (cached) return cached;
        const group = collectGroup(scene, rootId);
        const hash = group ? groupHash(group) : "";
        if (this.memo.size > 200) this.memo.clear();
        this.memo.set(key, hash);
        return hash;
    }
}

/**
 * 一次存进多条，只写一次存储。内容和已有收藏相同（哈希一样）的跳过。
 * 有一条超过单条上限或合起来超过总上限时一条都不存。
 */
export function saveFavorites(items: Favorite[], store: FavoriteStore = browserStore): { error: FavoriteError | null; added: Favorite[]; same: number } {
    const list = readFavorites(store);
    const known = new Set(list.map((item) => item.hash));
    const added: Favorite[] = [];
    let same = 0;
    for (const item of items) {
        if (known.has(item.hash)) {
            same += 1;
            continue;
        }
        if (JSON.stringify(item).length > MAX_FAVORITE_BYTES) return { error: "itemTooBig", added: [], same };
        known.add(item.hash);
        added.push(item);
    }
    if (!added.length) return { error: null, added, same };
    const error = writeList([...list, ...added], store);
    return { error, added: error ? [] : added, same };
}

/** 把一条收藏挪到别的文件夹。 */
export function moveFavorite(id: string, folder: string, store: FavoriteStore = browserStore): FavoriteError | null {
    const list = readFavorites(store);
    const item = list.find((entry) => entry.id === id);
    if (!item) return null;
    item.folder = cleanFolder(folder);
    return writeList(list, store);
}

/** 新建空文件夹。已经有了也算成功。 */
export function addFolder(path: string, folders: FolderStore = browserFolderStore): boolean {
    const clean = cleanFolder(path);
    if (!clean) return false;
    return writeFolders([...readFolders(folders), clean], folders);
}

/**
 * 文件夹改名或挪到别处：from 和里面的子文件夹、收藏都换成 to 开头。
 * to 不能落在 from 里面。
 */
export function renameFolder(from: string, to: string, store: FavoriteStore = browserStore, folders: FolderStore = browserFolderStore): FavoriteError | "inside" | null {
    const src = cleanFolder(from);
    const dst = cleanFolder(to);
    if (!src || src === dst) return null;
    if (dst && insideFolder(dst, src)) return "inside";
    const list = readFavorites(store);
    for (const item of list) item.folder = movePath(item.folder, src, dst);
    const error = writeList(list, store);
    if (error) return error;
    writeFolders(readFolders(folders).map((path) => movePath(path, src, dst)), folders);
    return null;
}

/**
 * 删文件夹。keep 为真时里面的收藏挪到上一层，否则一起删掉。
 */
export function removeFolder(path: string, keep: boolean, store: FavoriteStore = browserStore, folders: FolderStore = browserFolderStore): FavoriteError | null {
    const src = cleanFolder(path);
    if (!src) return null;
    const up = src.includes("/") ? src.slice(0, src.lastIndexOf("/")) : "";
    const list = readFavorites(store);
    const next = keep
        ? list.map((item) => insideFolder(item.folder, src) ? { ...item, folder: movePath(item.folder, src, up) } : item)
        : list.filter((item) => !insideFolder(item.folder, src));
    const error = writeList(next, store);
    if (error) return error;
    const rest = readFolders(folders).filter((item) => !insideFolder(item, src));
    writeFolders(keep ? [...rest, ...readFolders(folders).filter((item) => insideFolder(item, src) && item !== src).map((item) => movePath(item, src, up))] : rest, folders);
    return null;
}
