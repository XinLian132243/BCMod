import { cleanJsonValue } from "./jsonValue";

/** 聊天室 Hidden 消息的专用 Content。BC 的 Type 不能另开一种。 */
export const SCENE_MESSAGE = "LianScene";
const PAYLOAD_TAG = "LianScene";
const MAX_PAYLOAD = 1200;
const RECEIVE_LIMIT = 8;
const RECEIVE_WINDOW = 1000;

export interface SceneMessage {
    from: number;
    target: number;
    params: unknown;
}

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

/** 只从 ChatRoomMessageProcessHidden 的 Hidden 消息里读 LianScene 专用消息。Action / Activity 不走这里。 */
export function readSceneMessage(data: ServerChatRoomMessage | undefined, self: number): SceneMessage | null {
    if (!data || data.Type !== "Hidden" || data.Content !== SCENE_MESSAGE) return null;
    if (typeof data.Sender !== "number" || !Number.isFinite(data.Sender)) return null;
    const target = typeof data.Target === "number" && Number.isFinite(data.Target) ? data.Target : 0;
    if (target && target !== self) return null;
    return {
        from: data.Sender,
        target,
        params: readPayload(data.Dictionary),
    };
}

function sendHidden(target: number, params: unknown): boolean {
    if (typeof ServerSend !== "function" || !Player || typeof Player.MemberNumber !== "number") return false;
    if (typeof ServerPlayerIsInChatRoom === "function" && !ServerPlayerIsInChatRoom()) return false;
    const text = packPayload(params);
    if (text == null) return false;
    const packet: ServerChatRoomMessage = {
        Content: SCENE_MESSAGE,
        Type: "Hidden",
        Dictionary: [
            { SourceCharacter: Player.MemberNumber },
            { Tag: PAYLOAD_TAG, Text: text },
        ],
    };
    if (target) packet.Target = target;
    ServerSend("ChatRoomChat", packet);
    return true;
}

/** 每秒最多收下这么多条 LianScene 专用消息。 */
export function createReceiveGate(): (now: number) => boolean {
    let times: number[] = [];
    return (now) => {
        times = times.filter((time) => now - time < RECEIVE_WINDOW);
        if (times.length >= RECEIVE_LIMIT) return false;
        times.push(now);
        return true;
    };
}

function packPayload(params: unknown): string | null {
    const clean = cleanJsonValue(params === undefined ? {} : params, 0);
    if (clean === undefined) return null;
    try {
        const text = JSON.stringify(clean);
        if (!text || text.length > MAX_PAYLOAD) return null;
        return text;
    } catch {
        return null;
    }
}

function readPayload(dictionary: ChatMessageDictionary | undefined): unknown {
    if (!Array.isArray(dictionary)) return {};
    for (const entry of dictionary) {
        if (!entry || typeof entry !== "object") continue;
        const record = entry as { Tag?: unknown; Text?: unknown };
        if (record.Tag !== PAYLOAD_TAG || typeof record.Text !== "string") continue;
        try {
            const parsed = JSON.parse(record.Text) as unknown;
            const clean = cleanJsonValue(parsed, 0);
            return clean === undefined ? {} : clean;
        } catch {
            return {};
        }
    }
    return {};
}

function inRoom(member: number): boolean {
    if (typeof ChatRoomCharacter === "undefined" || !Array.isArray(ChatRoomCharacter)) return false;
    return ChatRoomCharacter.some((character) => character.MemberNumber === member);
}
