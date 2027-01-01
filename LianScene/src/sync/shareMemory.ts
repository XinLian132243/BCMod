import type { CharacterLianScene } from "../types";
import { readLianScene, readShareHash } from "./characterMap";
import { clearExitNote, exitWasGone } from "./exitReason";
import { cloneShareBag, emptyShareBag, type ShareBag } from "./shareBag";
import { clearShareUnpackCache, readShareBag, shareBagReady } from "./shareWire";

const shareMemory = new Map<number, { hash: string; bag: ShareBag }>();
/** 掉线的人留多久。这段时间里他的分享节点还在，脚本和游戏不被打断。 */
export const SHARE_HOLD_MS = 30000;
/** 离开房间的时刻。还在房里的人不在这张表里。 */
const shareLeft = new Map<number, number>();

function nowMs(): number {
    return typeof CurrentTime === "number" ? CurrentTime : Date.now();
}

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

/**
 * 只有掉线的人才留。自己走的、被踢的、被封的，节点当场收掉。
 * 掉线的留 SHARE_HOLD_MS 等重连，这段时间节点还在，
 * 挂在上面的脚本和正在进行的游戏不会被打断。回来了就清掉离开时刻。
 */
export function pruneShareMemory(live: Set<number>): void {
    const now = nowMs();
    for (const member of live) {
        shareLeft.delete(member);
        clearExitNote(member);
    }
    for (const member of [...shareMemory.keys()]) {
        if (live.has(member)) continue;
        if (exitWasGone(member)) {
            shareMemory.delete(member);
            shareLeft.delete(member);
            continue;
        }
        const since = shareLeft.get(member);
        if (since == null) {
            shareLeft.set(member, now);
            continue;
        }
        if (now - since < SHARE_HOLD_MS) continue;
        shareMemory.delete(member);
        shareLeft.delete(member);
    }
}

/** 还在保留期里、等着重连的人。 */
export function heldShareMembers(): number[] {
    return [...shareLeft.keys()].filter((member) => shareMemory.has(member));
}

/** 这个人现在是不是只靠保留期留着（已经不在房里）。 */
export function shareHeldFor(member: number): boolean {
    return shareLeft.has(member) && shareMemory.has(member);
}

/** 保留期里那份分享项。人不在房里时拿这个顶上。 */
export function heldShareBag(member: number): ShareBag | null {
    if (!shareHeldFor(member)) return null;
    return shareMemory.get(member)?.bag ?? null;
}

export function clearShareMemory(): void {
    shareMemory.clear();
    shareLeft.clear();
    clearShareUnpackCache();
}

export function shareMemoryStamp(): string {
    if (typeof ChatRoomCharacter === "undefined") return "";
    const held = heldShareMembers().sort((a, b) => a - b).map((member) => `${member}:held`);
    return [...held, ...ChatRoomCharacter.map((character) => {
        const member = character.MemberNumber ?? 0;
        const map = character.IsPlayer() ? Player.MapData : character.MapData;
        const hash = readShareHash(map);
        if (hash) return `${member}:${hash}`;
        const scene = readLianScene(map);
        if (!scene) return `${member}:`;
        return `${member}:raw:${scene.pack ?? ""}:${JSON.stringify(scene.assets ?? [])}:${JSON.stringify(scene.share ?? [])}`;
    }).sort()].join(",");
}
