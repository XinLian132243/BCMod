import {
    buildScenePacket,
    packScenePayload,
    protocolMark,
    readSceneMessage,
    SCENE_MESSAGE,
    type SceneMessage,
} from "./envelope";
import { sendHiddenPacket } from "./hiddenOut";
import type { SendClass } from "./sendQueue";

export { readSceneMessage, SCENE_MESSAGE, type SceneMessage };
export { isBigDataProtocol } from "./envelope";

/** 发给房间里的一名玩家。对方没开插件时收不到脚本回调。 */
export function sendSceneMessage(member: number, params: unknown, node = ""): boolean {
    if (!Number.isFinite(member) || member <= 0) return false;
    if (!inRoom(member)) return false;
    return sendHidden(Math.floor(member), params, node);
}

/** 发给房间里所有玩家。发送者自己也会收到。 */
export function sendSceneMessageAll(params: unknown, node = ""): boolean {
    return sendHidden(0, params, node);
}

function sendHidden(target: number, params: unknown, node: string): boolean {
    const text = packScenePayload(params);
    if (text == null) return false;
    const packet = buildScenePacket(text, target, node);
    if (!packet) return false;
    return sendHiddenPacket(packet, sendClassOf(params, target), coalesceOf(params, target));
}

function sendClassOf(params: unknown, target: number): SendClass {
    const mark = protocolMark(params);
    if (mark === "c" || mark === "h") return target ? "normal" : "bulk";
    if (mark === "w") return "high";
    return "normal";
}

function coalesceOf(params: unknown, target: number): string {
    const mark = protocolMark(params);
    if (!mark || !params || typeof params !== "object") return "";
    const record = params as { id?: unknown; k?: unknown; i?: unknown };
    const id = String(record.id ?? "").trim();
    const key = String(record.k ?? "").trim();
    if (!id || !key) return "";
    if (mark === "h") return `bd-h:${id}:${key}`;
    if (mark === "w") return `bd-w:${target}:${id}:${key}`;
    if (mark === "c") return `bd-c:${target}:${id}:${key}:${Math.floor(Number(record.i) || 0)}`;
    return "";
}

function inRoom(member: number): boolean {
    if (typeof ChatRoomCharacter === "undefined" || !Array.isArray(ChatRoomCharacter)) return false;
    return ChatRoomCharacter.some((character) => character.MemberNumber === member);
}
