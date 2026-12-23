import type { CharacterLianScene } from "../types";
import { isRecord, num } from "../document/json";
import { readData, readLianScene, writeLocalData, writeLocalPose } from "./pose";

const HOLD_KEY = "LianSceneMapHold";

interface MapHold {
    member: number;
    room: string;
    scene: CharacterLianScene;
}

let memoryHold: MapHold | null = null;
let visitRoom = "";
let published = false;
let selfReady = false;

function currentRoom(): string {
    const name = typeof ChatRoomData !== "undefined" ? ChatRoomData?.Name : "";
    return typeof name === "string" ? name.trim() : "";
}

function currentMember(): number {
    return typeof Player !== "undefined" && typeof Player.MemberNumber === "number" ? Player.MemberNumber : 0;
}

function connected(): boolean {
    return typeof ServerIsConnected !== "undefined" && ServerIsConnected;
}

function cleanScene(value: unknown): CharacterLianScene | null {
    if (!isRecord(value)) return null;
    const next: CharacterLianScene = {
        x: num(value.x, 0),
        y: 0,
        z: num(value.z, 0),
        yaw: num(value.yaw, 0),
    };
    const data = readData(value.data);
    if (data) next.data = data;
    return next;
}

function readStoredHold(): MapHold | null {
    try {
        const raw = localStorage.getItem(HOLD_KEY);
        if (!raw) return null;
        const parsed = JSON.parse(raw) as unknown;
        if (!isRecord(parsed)) return null;
        const member = typeof parsed.member === "number" ? parsed.member : 0;
        const room = typeof parsed.room === "string" ? parsed.room.trim() : "";
        const scene = cleanScene(parsed.scene);
        if (!member || !room || !scene) return null;
        return { member, room, scene };
    } catch {
        return null;
    }
}

function writeHold(hold: MapHold | null): void {
    memoryHold = hold;
    try {
        if (!hold) localStorage.removeItem(HOLD_KEY);
        else localStorage.setItem(HOLD_KEY, JSON.stringify(hold));
    } catch {
        // 本地存档失败时仍保留内存快照，同页重连还能恢复。
    }
}

function loadHold(): MapHold | null {
    if (memoryHold) return memoryHold;
    memoryHold = readStoredHold();
    return memoryHold;
}

function republish(scene: CharacterLianScene): void {
    writeLocalPose(scene);
    if (scene.data) writeLocalData(scene.data);
    else writeLocalData(undefined);
}

/** 记下当前房间里本机的 LianScene，供同房重连恢复。 */
export function rememberLocalScene(): void {
    const room = currentRoom();
    const member = currentMember();
    const scene = readLianScene(Player.MapData);
    if (!room || !member || !scene) return;
    writeHold({ member, room, scene });
}

/** 离开房间或换到别的房间时丢掉快照。掉线重连不清。 */
export function clearLocalSceneHold(): void {
    writeHold(null);
    visitRoom = "";
    published = false;
    selfReady = false;
}

/** 不在房间里时决定是否清快照。掉线和 Relog 保留，方便回到同一房间。 */
export function syncLocalSceneHold(): void {
    if (!connected()) return;
    if (currentRoom()) {
        ensureLocalScene();
        return;
    }
    const screen = typeof CurrentScreen === "string" ? CurrentScreen : "";
    if (!screen || screen === "ChatRoom" || screen === "ChatAdmin" || screen === "Relog") return;
    clearLocalSceneHold();
}

/** 本机这一次进房后，MapData 是否已经恢复并重播过。 */
export function localSceneReady(): boolean {
    return selfReady;
}

/** 离开当前房间画面时结束这一次进房。掉线时保留快照，下次同房再恢复重播。 */
export function pauseLocalSceneVisit(): void {
    visitRoom = "";
    published = false;
    selfReady = false;
}

/**
 * 同房重连时写回并重播 LianScene。
 * 离房、换房后没有快照，保持清空。
 */
export function ensureLocalScene(): void {
    if (!connected()) return;
    const room = currentRoom();
    if (!room) {
        const screen = typeof CurrentScreen === "string" ? CurrentScreen : "";
        if (screen && screen !== "ChatRoom" && screen !== "ChatAdmin" && screen !== "Relog") {
            clearLocalSceneHold();
        }
        return;
    }
    const member = currentMember();
    if (visitRoom !== room) {
        const hold = loadHold();
        if (hold && (hold.room !== room || hold.member !== member)) clearLocalSceneHold();
        visitRoom = room;
        published = false;
        selfReady = false;
    }
    const current = readLianScene(Player.MapData);
    if (current) {
        rememberLocalScene();
        if (!published) {
            republish(current);
            published = true;
        }
        selfReady = true;
        return;
    }
    const hold = loadHold();
    if (hold && hold.member === member && hold.room === room) {
        republish(hold.scene);
        rememberLocalScene();
        published = true;
        selfReady = true;
        return;
    }
    published = true;
    selfReady = true;
}
