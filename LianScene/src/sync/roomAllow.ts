import { isEntityKind, type SceneData } from "../types";
import { addAllowedRoom, allowedRooms, autoAllowStaffRooms } from "./hostTrust";

let deniedRoom = "";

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

/** 允许当前房间，并写入房间白名单。 */
export function allowCurrentRoom(): boolean {
    const name = roomName();
    if (!name) return false;
    deniedRoom = "";
    return addAllowedRoom(name);
}

/** 这次进房先不允许。离开房间后再进来会再问。 */
export function denyCurrentRoomVisit(): void {
    deniedRoom = roomName();
}

export function clearRoomVisit(): void {
    deniedRoom = "";
}

export function currentRoomName(): string {
    return roomName();
}
