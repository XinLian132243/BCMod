import { rememberLocalScene } from "../../sync/mapRestore";
import { roomShareReady } from "../../sync/dataReady";
import { readLianScene, writeLocalData } from "../../sync/pose";

let owners = new Map<string, Set<string>>();
let ownersRoom = "";

function currentRoom(): string {
    const name = typeof ChatRoomData !== "undefined" ? ChatRoomData?.Name : "";
    return typeof name === "string" ? name.trim() : "";
}

function currentMember(): number {
    return typeof Player !== "undefined" && typeof Player.MemberNumber === "number" ? Player.MemberNumber : 0;
}

function roomKey(): string {
    const member = currentMember();
    const room = currentRoom();
    return member && room ? `${member}:${room}` : "";
}

function ensureRoom(): void {
    const key = roomKey();
    if (!key || ownersRoom === key) return;
    owners = new Map();
    ownersRoom = key;
}

/** 记下这个节点刚写下的同步数据键。 */
export function notePlayerDataWrite(nodeId: string, key: string): void {
    ensureRoom();
    const id = nodeId.trim();
    const name = key.trim().slice(0, 32);
    if (!id || !name) return;
    const set = owners.get(id) ?? new Set<string>();
    set.add(name);
    owners.set(id, set);
}

/** 脚本主动删键时，所有节点都不再认领这项。 */
export function notePlayerDataDelete(key: string): void {
    ensureRoom();
    const name = key.trim().slice(0, 32);
    if (!name) return;
    for (const set of owners.values()) set.delete(name);
}

/**
 * 节点从当前场景消失后，清掉只有它写过的同步数据。
 * 别的还在场的节点也写过同一键时，这项留下。
 */
export function releaseGonePlayerData(live: Set<string>): void {
    if (!roomShareReady()) return;
    ensureRoom();
    const gone: string[] = [];
    for (const id of owners.keys()) {
        if (!live.has(id)) gone.push(id);
    }
    if (!gone.length) return;
    const keep = new Set<string>();
    for (const [id, keys] of owners) {
        if (!live.has(id)) continue;
        for (const key of keys) keep.add(key);
    }
    const drop = new Set<string>();
    for (const id of gone) {
        for (const key of owners.get(id) ?? []) {
            if (!keep.has(key)) drop.add(key);
        }
        owners.delete(id);
    }
    if (!drop.size) return;
    const current = { ...(readLianScene(Player.MapData)?.data ?? {}) };
    let changed = false;
    for (const key of drop) {
        if (!Object.prototype.hasOwnProperty.call(current, key)) continue;
        delete current[key];
        changed = true;
    }
    if (!changed) return;
    writeLocalData(Object.keys(current).length ? current : undefined);
    rememberLocalScene();
}

/** 离开房间或换房时丢掉归属记录。同房重连要留着，方便回来后继续清理。 */
export function clearDataOwners(): void {
    owners = new Map();
    ownersRoom = "";
}
