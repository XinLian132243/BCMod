import type { CharacterLianScene } from "../types";
import { readLianScene } from "./characterMap";
import { cloneShareBag, emptyShareBag, type ShareBag } from "./shareBag";
import { clearShareUnpackCache, readShareBag, shareBagReady } from "./shareWire";

const shareMemory = new Map<number, { hash: string; bag: ShareBag }>();

/** 对照上次记下的哈希。没变就沿用本地那份，不重算哈希，也不再解开。 */
export function rememberedShareBag(member: number, scene: CharacterLianScene | null): ShareBag {
    if (!scene) {
        shareMemory.delete(member);
        return emptyShareBag();
    }
    const hash = scene.hash?.trim() ?? "";
    const prev = shareMemory.get(member);
    if (hash && prev?.hash === hash) return prev.bag;
    if (scene.pack && !shareBagReady(scene)) return emptyShareBag();
    const bag = readShareBag(scene);
    if (hash) shareMemory.set(member, { hash, bag });
    else shareMemory.delete(member);
    return bag;
}

export function readMemberShareBag(character: Character): ShareBag {
    const member = character.MemberNumber ?? 0;
    if (!member) return emptyShareBag();
    const map = character.IsPlayer() ? Player.MapData : character.MapData;
    return rememberedShareBag(member, readLianScene(map));
}

export function readSelfShareBag(): ShareBag {
    if (typeof Player === "undefined" || typeof Player.MemberNumber !== "number") return emptyShareBag();
    return cloneShareBag(rememberedShareBag(Player.MemberNumber, readLianScene(Player.MapData)));
}

export function pruneShareMemory(live: Set<number>): void {
    for (const member of [...shareMemory.keys()]) {
        if (!live.has(member)) shareMemory.delete(member);
    }
}

export function clearShareMemory(): void {
    shareMemory.clear();
    clearShareUnpackCache();
}

export function shareMemoryStamp(): string {
    if (typeof ChatRoomCharacter === "undefined") return "";
    return ChatRoomCharacter.map((character) => {
        const member = character.MemberNumber ?? 0;
        const map = character.IsPlayer() ? Player.MapData : character.MapData;
        const scene = readLianScene(map);
        const hash = scene?.hash?.trim() ?? "";
        if (hash) return `${member}:${hash}`;
        if (!scene) return `${member}:`;
        return `${member}:raw:${scene.pack ?? ""}:${JSON.stringify(scene.assets ?? [])}:${JSON.stringify(scene.share ?? [])}`;
    }).sort().join(",");
}
