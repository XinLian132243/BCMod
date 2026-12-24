import { readLianScene } from "./characterMap";
import { localSceneReady } from "./mapRestore";

/** 进房后若一直没有 LianScene，等到这个时间再视为数据已就绪。 */
export const DATA_READY_WAIT_MS = 8000;

const seen = new Map<number, { at: number; ready: boolean }>();
let visitRoom = "";

function nowMs(): number {
    return typeof CurrentTime === "number" ? CurrentTime : Date.now();
}

function roomName(): string {
    const name = typeof ChatRoomData !== "undefined" ? ChatRoomData?.Name : "";
    return typeof name === "string" ? name.trim() : "";
}

function sceneOf(character: Character) {
    return readLianScene(character.IsPlayer() ? Player.MapData : character.MapData);
}

/** 按当前房间成员刷新数据就绪状态。离房的人从记录里去掉。 */
export function syncDataReady(): void {
    const room = roomName();
    if (!room) {
        seen.clear();
        visitRoom = "";
        return;
    }
    if (room !== visitRoom) {
        seen.clear();
        visitRoom = room;
    }
    const now = nowMs();
    const live = new Set<number>();
    for (const character of ChatRoomCharacter) {
        if (character.MemberNumber == null) continue;
        const member = character.MemberNumber;
        live.add(member);
        let row = seen.get(member);
        if (!row) {
            row = { at: now, ready: false };
            seen.set(member, row);
        }
        if (character.IsPlayer()) {
            if (localSceneReady()) row.ready = true;
            continue;
        }
        if (sceneOf(character)) row.ready = true;
        else if (now - row.at >= DATA_READY_WAIT_MS) row.ready = true;
    }
    for (const member of [...seen.keys()]) {
        if (!live.has(member)) seen.delete(member);
    }
}

/** 收到对方 MapData 更新后，若已带上 LianScene，立刻视为就绪。 */
export function markMapDataReady(member: number): void {
    if (!Number.isFinite(member) || member <= 0) return;
    const character = ChatRoomCharacter.find((item) => item.MemberNumber === member);
    if (!character || !sceneOf(character)) return;
    const row = seen.get(member) ?? { at: nowMs(), ready: false };
    row.ready = true;
    seen.set(member, row);
}

export function characterDataReady(member: number): boolean {
    if (!Number.isFinite(member) || member <= 0) return false;
    return seen.get(member)?.ready === true;
}

/** 本机和房间里其他人都已就绪后，合成场景里的分享节点才算齐。 */
export function roomShareReady(): boolean {
    if (!localSceneReady()) return false;
    if (typeof ChatRoomCharacter === "undefined") return false;
    for (const character of ChatRoomCharacter) {
        if (character.MemberNumber == null || character.IsPlayer()) continue;
        if (!characterDataReady(character.MemberNumber)) return false;
    }
    return true;
}

export function clearDataReady(): void {
    seen.clear();
    visitRoom = "";
}
