import { newGuid } from "../types";
import { cleanFolder } from "./favoriteFolders";
import { groupHash, parseFavorite, type Favorite } from "./favorites";

/** 剪贴板里节点的格式标记。别的文本贴进来时据此认出是不是节点。 */
export const NODE_CLIP_TYPE = "LianScene.nodes";
export const NODE_CLIP_VERSION = 1;
/** 一次最多导入的条数，免得贴进一大段东西把本地存储撑满。 */
export const MAX_CLIP_ITEMS = 50;

interface ClipEntry {
    name: string;
    folder: string;
    mode: Favorite["mode"];
    nodes: Favorite["nodes"];
    assets: Favorite["assets"];
}

/** 写成剪贴板文本：带格式标记的 JSON。id、保存时间、哈希都不带，导入时重新生成。 */
export function exportNodes(items: Favorite[]): string {
    const entries: ClipEntry[] = items.map((item) => ({ name: item.name, folder: item.folder, mode: item.mode, nodes: item.nodes, assets: item.assets }));
    return JSON.stringify({ type: NODE_CLIP_TYPE, v: NODE_CLIP_VERSION, items: entries }, null, 2);
}

export type ImportResult = { ok: true; items: Favorite[]; skipped: number } | { ok: false; reason: "notJson" | "notNodes" | "empty" | "tooMany" };

/**
 * 读剪贴板文本。认三种写法：带标记的整包、单条收藏对象、收藏数组。
 * 每条都过一遍场景校验，坏的跳过并计数。每条换新 id，folder 前面接上 into。
 */
export function importNodes(text: string, into = ""): ImportResult {
    let data: unknown;
    try {
        data = JSON.parse(text.trim());
    } catch {
        return { ok: false, reason: "notJson" };
    }
    let list: unknown[];
    if (Array.isArray(data)) list = data;
    else if (data && typeof data === "object" && (data as { type?: unknown }).type === NODE_CLIP_TYPE) {
        const items = (data as { items?: unknown }).items;
        if (!Array.isArray(items)) return { ok: false, reason: "notNodes" };
        list = items;
    } else if (data && typeof data === "object" && Array.isArray((data as { nodes?: unknown }).nodes)) list = [data];
    else return { ok: false, reason: "notNodes" };
    if (!list.length) return { ok: false, reason: "empty" };
    if (list.length > MAX_CLIP_ITEMS) return { ok: false, reason: "tooMany" };
    const now = Date.now();
    const items: Favorite[] = [];
    let skipped = 0;
    for (const raw of list) {
        if (!raw || typeof raw !== "object") {
            skipped += 1;
            continue;
        }
        const entry = raw as Record<string, unknown>;
        const folder = cleanFolder([into, typeof entry.folder === "string" ? entry.folder : ""].filter(Boolean).join("/"));
        const item = parseFavorite({ ...entry, id: newGuid(), folder, savedAt: now });
        if (!item) {
            skipped += 1;
            continue;
        }
        items.push({ ...item, hash: groupHash(item) });
    }
    if (!items.length) return { ok: false, reason: "notNodes" };
    return { ok: true, items, skipped };
}
