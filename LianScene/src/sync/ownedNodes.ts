import { MAX_LOCAL_ASSETS, MAX_LOCAL_NODES, type RoomBook, type SceneAsset } from "../types";
import { characterShareAllowed, shareKindsOf, shareLibraryOf, shareScriptsOf } from "./sharePerm";
import { cloneShareBag, emptyShareBag, type ShareBag } from "./shareBag";
import { readMemberShareBag, clearShareMemory as clearShareMemoryStore } from "./shareMemory";
import { filterShareBag, parseShareBag } from "./shareParse";
import { readShareHash } from "./characterMap";

const incomingCache = new Map<number, { key: string; bag: ShareBag }>();

export type { ShareBag };
export { cloneShareBag, emptyShareBag };
export { parseShareBag, filterShareBag, ownedToSceneNode, sceneNodeToOwned } from "./shareParse";
export { readShareBag, shareBagPacketBytes, writeLocalShare, clearLocalShare, keepShareFields } from "./shareWire";
export { readSelfShareBag, pruneShareMemory, shareMemoryStamp } from "./shareMemory";
export { readData } from "./characterMap";

export function clearShareMemory(): void {
    clearShareMemoryStore();
    incomingCache.clear();
}

export function incomingShareBag(character: Character, book: RoomBook, roomAssets: SceneAsset[]): ShareBag {
    const member = character.MemberNumber ?? 0;
    if (!member || !characterShareAllowed(character, book)) return emptyShareBag();
    const map = character.IsPlayer() ? Player.MapData : character.MapData;
    const packed = (map as { LianScene?: { pack?: unknown } } | undefined)?.LianScene?.pack;
    const key = [
        readShareHash(map),
        typeof packed === "string" ? String(packed.length) : "0",
        book.hash ?? "",
        shareScriptsOf(book) ? 1 : 0,
        shareLibraryOf(book) ? 1 : 0,
        shareKindsOf(book).join(","),
        roomAssets.map((item) => item.id).join(","),
    ].join("|");
    const hit = incomingCache.get(member);
    if (hit && hit.key === key) return hit.bag;
    const bag = filterShareBag(cloneShareBag(readMemberShareBag(character)), book, roomAssets, member, false);
    incomingCache.set(member, { key, bag });
    return bag;
}

export function parseLocalBag(assets: unknown, share: unknown): ShareBag {
    return parseShareBag({ assets, share }, MAX_LOCAL_ASSETS, MAX_LOCAL_NODES);
}
