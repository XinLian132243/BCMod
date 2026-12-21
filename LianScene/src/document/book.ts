import { sameAsset } from "../assetUrl";
import {
    emptyScene,
    MAX_SCENE_NAME,
    MAX_SCENE_URL,
    MAX_SCENES,
    newSceneId,
    type RoomBook,
    type SceneData,
    type SceneSlot,
} from "../types";
import { packScene, unpackScene } from "./codec";
import { isRecord, slotName, slotUrl } from "./json";
import { parseScene } from "./parse";

function parseSlot(value: unknown): SceneSlot | null {
    if (!isRecord(value)) return null;
    const id = typeof value.id === "string" && value.id.trim() ? value.id.trim().slice(0, 40) : newSceneId();
    const slot: SceneSlot = { id };
    const name = slotName(value.name, MAX_SCENE_NAME);
    if (name) slot.name = name;
    const url = slotUrl(value.url, MAX_SCENE_URL);
    if (url) {
        slot.url = url;
        return slot;
    }
    const packed = typeof value.pack === "string" ? sceneFromPackedSlot(value.pack) : null;
    slot.scene = packed ?? emptyScene();
    return slot;
}

function sceneFromPackedSlot(pack: string): SceneData | null {
    const text = unpackScene(pack);
    if (!text) return null;
    try {
        return parseScene(JSON.parse(text) as unknown);
    } catch {
        return null;
    }
}

/** 读房间文档。只收多场景槽，每槽是压缩字符或网址。 */
export function parseRoomBook(value: unknown): RoomBook | null {
    if (!isRecord(value) || !Array.isArray(value.scenes)) return null;
    const scenes: SceneSlot[] = [];
    const seen = new Set<string>();
    for (const raw of value.scenes) {
        const slot = parseSlot(raw);
        if (!slot || seen.has(slot.id)) continue;
        seen.add(slot.id);
        scenes.push(slot);
        if (scenes.length >= MAX_SCENES) break;
    }
    if (scenes.length === 0) return null;
    const main = typeof value.main === "string" && scenes.some((slot) => slot.id === value.main) ? value.main : scenes[0]!.id;
    const book: RoomBook = { v: 1, main, scenes };
    if (typeof value.hash === "string" && value.hash.trim()) book.hash = value.hash.trim().slice(0, 32);
    return book;
}

export function slotOf(book: RoomBook, id: string | null | undefined): SceneSlot | null {
    if (!id) return book.scenes.find((item) => item.id === book.main) ?? book.scenes[0] ?? null;
    return book.scenes.find((item) => item.id === id) ?? null;
}

export function cloneBook(book: RoomBook): RoomBook {
    return JSON.parse(JSON.stringify(book)) as RoomBook;
}

/**
 * 写回房间的文档。每个场景只留压缩字符或网址，两边都要再解一次才能用。
 */
export function packRoomBook(book: RoomBook): RoomBook {
    const scenes: SceneSlot[] = [];
    for (const slot of book.scenes) {
        const packed: SceneSlot = { id: slot.id };
        if (slot.name) packed.name = slot.name;
        if (slot.url) packed.url = slot.url;
        else if (slot.scene) packed.pack = packScene(slot.scene);
        else if (slot.pack) packed.pack = slot.pack;
        else packed.pack = packScene(emptyScene());
        scenes.push(packed);
    }
    const main = scenes.some((slot) => slot.id === book.main) ? book.main : scenes[0]?.id ?? book.main;
    const packed: RoomBook = { v: 1, main, scenes };
    if (book.hash) packed.hash = book.hash;
    return packed;
}

/** 房间里要下载的场景 JSON。同一地址只列一次。 */
export function bookSceneUrls(book: RoomBook): { url: string; label: string }[] {
    const items: { url: string; label: string }[] = [];
    for (const slot of book.scenes) {
        const url = slot.url?.trim();
        if (!url) continue;
        if (items.some((item) => sameAsset(item.url, url))) continue;
        items.push({ url, label: slot.name?.trim() || url });
    }
    return items;
}
