import { isEntityKind, type SceneData } from "../types";
import { addAllowedRoom, allowedRooms, autoAllowStaffRooms } from "./hostTrust";

let deniedRoom = "";
/** 这次进房里玩家点过允许。名单写不进去时（满了、名字存不下）仍按他的回答算。 */
let allowedRoom = "";

function roomName(): string {
    const name = typeof ChatRoomData !== "undefined" ? ChatRoomData?.Name : "";
    return typeof name === "string" ? name.trim() : "";
}

function staffRoom(): boolean {
    if (typeof ChatRoomData === "undefined" || !ChatRoomData) return false;
    if (typeof ChatRoomPlayerIsAdmin === "function" && ChatRoomPlayerIsAdmin()) return true;
    if (typeof ChatRoomCharacterIsWhitelisted === "function" && typeof Player !== "undefined") {
        return ChatRoomCharacterIsWhitelisted(Player);
    }
    return false;
}

/** 当前房间的功能脚本是否允许执行。 */
export function roomScriptsAllowed(): boolean {
    const name = roomName();
    if (!name) return false;
    if (name === allowedRoom) return true;
    if (allowedRooms().includes(name)) return true;
    return autoAllowStaffRooms() && staffRoom();
}

/** 这个场景里有没有功能脚本。没有就不弹询问。 */
export function sceneHasScripts(scene: SceneData | null): boolean {
    if (!scene) return false;
    return scene.nodes.some((node) => isEntityKind(node.kind) && Boolean(node.scriptSource?.trim() || node.script));
}

/** 需要向玩家询问是否允许这个房间跑功能脚本。 */
export function roomScriptsNeedAsk(): boolean {
    const name = roomName();
    if (!name || roomScriptsAllowed()) return false;
    return deniedRoom !== name;
}

/**
 * 允许当前房间，并写入房间白名单。
 * 名单满了或名字存不下时写不进去，这一次仍按允许算，否则下一帧会再问一次，问个不停。
 */
export function allowCurrentRoom(): boolean {
    const name = roomName();
    if (!name) return false;
    deniedRoom = "";
    allowedRoom = name;
    return addAllowedRoom(name);
}

/** 这次进房先不允许。离开房间后再进来会再问。 */
export function denyCurrentRoomVisit(): void {
    allowedRoom = "";
    deniedRoom = roomName();
}

export function clearRoomVisit(): void {
    deniedRoom = "";
    allowedRoom = "";
}

export function currentRoomName(): string {
    return roomName();
}
