import type { CharacterLianScene } from "../types";
import { readLianScene, writeSceneLocal } from "./characterMap";
import { onMapPublished, publishCharacterMap } from "./mapPublish";

interface MapHold {
    member: number;
    room: string;
    scene: CharacterLianScene;
}

/** 进房或重连后先等这一小段，避开登录和进房那一阵连发。 */
const RESTORE_SEND_DELAY_MS = 1200;

let memoryHold: MapHold | null = null;
let visitRoom = "";
let selfReady = false;
/** 这一次连接里，已经向这个房间广播过恢复数据。 */
let broadcastRoom = "";
let pendingTimer = 0;
let pendingScene: CharacterLianScene | null = null;
/** 本次页面里确实离开过房间。之后进的新房间不该沿用旧房间的脚本数据。 */
let leftRoom = false;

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

function writeHold(hold: MapHold | null): void {
    memoryHold = hold;
}

function loadHold(): MapHold | null {
    return memoryHold;
}

function cancelPending(): void {
    if (pendingTimer) {
        clearTimeout(pendingTimer);
        pendingTimer = 0;
    }
    pendingScene = null;
}

function noteDisconnected(): void {
    broadcastRoom = "";
    cancelPending();
}

function markBroadcast(room: string): void {
    if (!room) return;
    broadcastRoom = room;
    cancelPending();
}

function flushBroadcast(): void {
    pendingTimer = 0;
    const scene = pendingScene;
    pendingScene = null;
    if (!connected()) return;
    const room = currentRoom();
    if (!room || room !== visitRoom || broadcastRoom === room) return;
    const current = readLianScene(Player.MapData) ?? scene;
    if (!current) {
        broadcastRoom = room;
        return;
    }
    writeSceneLocal(current);
    publishCharacterMap();
}

function scheduleBroadcast(scene: CharacterLianScene): void {
    const room = currentRoom();
    if (!room || broadcastRoom === room) return;
    pendingScene = scene;
    if (pendingTimer) return;
    pendingTimer = window.setTimeout(flushBroadcast, RESTORE_SEND_DELAY_MS);
}

function restoreLocal(scene: CharacterLianScene): void {
    writeSceneLocal(scene);
    rememberLocalScene();
    selfReady = true;
    scheduleBroadcast(scene);
}

onMapPublished(() => {
    const room = currentRoom();
    if (room) markBroadcast(room);
});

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
    leftRoom = true;
    visitRoom = "";
    selfReady = false;
    broadcastRoom = "";
    cancelPending();
}

/** 不在房间里时决定是否清快照。掉线和 Relog 保留，方便回到同一房间。 */
export function syncLocalSceneHold(): void {
    if (!connected()) {
        noteDisconnected();
        return;
    }
    if (currentRoom()) {
        ensureLocalScene();
        return;
    }
    const screen = typeof CurrentScreen === "string" ? CurrentScreen : "";
    if (!screen || screen === "ChatRoom" || screen === "ChatAdmin" || screen === "Relog") return;
    clearLocalSceneHold();
}

/** 本机这一次进房后，MapData 是否已经恢复。广播可以稍后再发。 */
export function localSceneReady(): boolean {
    return selfReady;
}

/** 离开当前房间画面时结束这一次进房。掉线时保留快照，下次同房再恢复。 */
export function pauseLocalSceneVisit(): void {
    visitRoom = "";
    selfReady = false;
    cancelPending();
}

/**
 * 同房重连时先写回本机 LianScene，再延后只广播一次。
 * 离房、换房后没有快照，保持清空。
 */
export function ensureLocalScene(): void {
    if (!connected()) {
        noteDisconnected();
        return;
    }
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
        selfReady = false;
    }
    if (selfReady) {
        rememberLocalScene();
        return;
    }
    const hold = loadHold();
    const sameVisit = Boolean(hold && hold.member === member && hold.room === room);
    const current = readLianScene(Player.MapData);
    if (current) {
        // 脚本数据只属于写下它的房间。离房后再进别的房间时丢掉，免得旧对局状态带进来。
        // 刷新页面后第一次进房没有离房记录，保留数据，方便同房接着玩。
        if (!sameVisit && leftRoom) delete current.data;
        leftRoom = false;
        restoreLocal(current);
        return;
    }
    if (hold && sameVisit) {
        restoreLocal(hold.scene);
        return;
    }
    selfReady = true;
    if (broadcastRoom !== room) broadcastRoom = room;
}
