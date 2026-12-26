import { MAX_LOCAL_ASSETS, MAX_LOCAL_NODES, type RoomBook, type SceneAsset } from "../types";
import { characterShareAllowed } from "./sharePerm";
import { cloneShareBag, emptyShareBag, type ShareBag } from "./shareBag";
import { readMemberShareBag } from "./shareMemory";
import { filterShareBag, parseShareBag } from "./shareParse";

export type { ShareBag };
export { cloneShareBag, emptyShareBag };
export { parseShareBag, filterShareBag, ownedToSceneNode, sceneNodeToOwned } from "./shareParse";
export { readShareBag, shareBagPacketBytes, writeLocalShare, clearLocalShare, keepShareFields } from "./shareWire";
export { readSelfShareBag, clearShareMemory, pruneShareMemory, shareMemoryStamp } from "./shareMemory";
export { readData } from "./characterMap";

export function incomingShareBag(character: Character, book: RoomBook, roomAssets: SceneAsset[]): ShareBag {
    const member = character.MemberNumber ?? 0;
    if (!member || !characterShareAllowed(character, book)) return emptyShareBag();
    return filterShareBag(cloneShareBag(readMemberShareBag(character)), book, roomAssets, member, false);
}

export function parseLocalBag(assets: unknown, share: unknown): ShareBag {
    return parseShareBag({ assets, share }, MAX_LOCAL_ASSETS, MAX_LOCAL_NODES);
}
