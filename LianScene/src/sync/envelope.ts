import { MAX_SCRIPT_MESSAGE } from "../types";
import { cleanJsonValue } from "./jsonValue";
import { BIG_CHUNK, PROTOCOL_JSON_MAX, SCRIPT_JSON_MAX } from "./limits";

/** LianScene Hidden 信封。Content 固定，正文在 Dictionary。 */

export const SCENE_MESSAGE = "LianScene";
const PAYLOAD_TAG = "LianScene";

export type ProtocolMark = "c" | "h" | "w";

export interface SceneMessage {
    from: number;
    target: number;
    params: unknown;
    /** 发送方脚本所在节点，作为 LSEvent.node 交给脚本。消息投递给所有写了 onMessage 的节点，由脚本自己筛选。 */
    node: string;
}

const NODE_TAG = "LianSceneNode";
const NODE_ID_MAX = 64;

export function isBigDataProtocol(params: unknown): params is { __bd: ProtocolMark } {
    if (!params || typeof params !== "object") return false;
    const mark = (params as { __bd?: unknown }).__bd;
    return mark === "c" || mark === "h" || mark === "w";
}

export function protocolMark(params: unknown): ProtocolMark | null {
    return isBigDataProtocol(params) ? params.__bd : null;
}

export function packScenePayload(params: unknown): string | null {
    const protocol = isBigDataProtocol(params);
    const clean = cleanJsonValue(params === undefined ? {} : params, 0, protocol
        ? { maxText: BIG_CHUNK, maxItems: 32, maxDepth: 4 }
        : undefined);
    if (clean === undefined) return null;
    try {
        const text = JSON.stringify(clean);
        const max = protocol ? PROTOCOL_JSON_MAX : SCRIPT_JSON_MAX;
        if (!text || text.length > max) return null;
        if (!protocol && text.length > MAX_SCRIPT_MESSAGE) return null;
        return text;
    } catch {
        return null;
    }
}

export function readScenePayload(dictionary: ChatMessageDictionary | undefined): unknown {
    if (!Array.isArray(dictionary)) return {};
    for (const entry of dictionary) {
        if (!entry || typeof entry !== "object") continue;
        const record = entry as { Tag?: unknown; Text?: unknown };
        if (record.Tag !== PAYLOAD_TAG || typeof record.Text !== "string") continue;
        try {
            const parsed = JSON.parse(record.Text) as unknown;
            const protocol = isBigDataProtocol(parsed);
            if (!protocol && record.Text.length > SCRIPT_JSON_MAX) return {};
            if (protocol && record.Text.length > PROTOCOL_JSON_MAX) return {};
            const clean = cleanJsonValue(parsed, 0, protocol
                ? { maxText: BIG_CHUNK, maxItems: 32, maxDepth: 4 }
                : undefined);
            return clean === undefined ? {} : clean;
        } catch {
            return {};
        }
    }
    return {};
}

export function readSceneMessage(data: ServerChatRoomMessage | undefined, self: number): SceneMessage | null {
    if (!data || data.Type !== "Hidden" || data.Content !== SCENE_MESSAGE) return null;
    if (typeof data.Sender !== "number" || !Number.isFinite(data.Sender)) return null;
    const target = typeof data.Target === "number" && Number.isFinite(data.Target) ? data.Target : 0;
    if (target && target !== self) return null;
    return {
        from: data.Sender,
        target,
        params: readScenePayload(data.Dictionary),
        node: readSceneNode(data.Dictionary),
    };
}

function readSceneNode(dictionary: ChatMessageDictionary | undefined): string {
    if (!Array.isArray(dictionary)) return "";
    for (const entry of dictionary) {
        if (!entry || typeof entry !== "object") continue;
        const record = entry as { Tag?: unknown; Text?: unknown };
        if (record.Tag !== NODE_TAG || typeof record.Text !== "string") continue;
        return record.Text.length <= NODE_ID_MAX ? record.Text : "";
    }
    return "";
}

export function buildScenePacket(text: string, target: number, node = ""): ServerChatRoomMessage | null {
    if (!Player || typeof Player.MemberNumber !== "number") return null;
    const packet: ServerChatRoomMessage = {
        Content: SCENE_MESSAGE,
        Type: "Hidden",
        Dictionary: [
            { SourceCharacter: Player.MemberNumber },
            { Tag: PAYLOAD_TAG, Text: text },
        ],
    };
    if (node && node.length <= NODE_ID_MAX) packet.Dictionary!.push({ Tag: NODE_TAG, Text: node });
    if (target) packet.Target = target;
    return packet;
}
