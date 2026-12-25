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
export function sendSceneMessage(member: number, params: unknown): boolean {
    if (!Number.isFinite(member) || member <= 0) return false;
    if (!inRoom(member)) return false;
    return sendHidden(Math.floor(member), params);
}

/** 发给房间里所有玩家。发送者自己也会收到。 */
export function sendSceneMessageAll(params: unknown): boolean {
    return sendHidden(0, params);
}

function sendHidden(target: number, params: unknown): boolean {
    const text = packScenePayload(params);
    if (text == null) return false;
    const packet = buildScenePacket(text, target);
    if (!packet) return false;
    return sendHiddenPacket(packet, sendClassOf(params, target));
}

function sendClassOf(params: unknown, target: number): SendClass {
    const mark = protocolMark(params);
    if (mark === "c") return target ? "normal" : "bulk";
    if (mark === "n" || mark === "w" || mark === "a") return "high";
    return "normal";
}

function inRoom(member: number): boolean {
    if (typeof ChatRoomCharacter === "undefined" || !Array.isArray(ChatRoomCharacter)) return false;
    return ChatRoomCharacter.some((character) => character.MemberNumber === member);
}
