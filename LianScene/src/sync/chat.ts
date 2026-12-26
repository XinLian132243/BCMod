import { sendSceneMessage, sendSceneMessageAll } from "./message";
import { sendRoomChat } from "./transport";

/** 脚本代发的公屏 Action / Activity，以及 Hidden 专用消息。发送者固定为当前玩家。 */

const CHAT_SEND_LIMIT = 2;
const HIDDEN_SEND_LIMIT = 6;

export function clipChat(text: string): string {
    const clean = text.trim();
    if (!clean) return "";
    const max = typeof ServerChatMessageMaxLength === "number" ? ServerChatMessageMaxLength : 2000;
    return clean.slice(0, max);
}

export function sendRoomAction(text: string): boolean {
    return sendBeep("Action", text);
}

export function sendRoomActivity(text: string): boolean {
    return sendBeep("Activity", text);
}

function sendBeep(type: "Action" | "Activity", text: string): boolean {
    const body = clipChat(text);
    if (!body || !Player) return false;
    return sendRoomChat({
        Content: "Beep",
        Type: type,
        Dictionary: [
            { Tag: "Beep", Text: body },
            { SourceCharacter: Player.MemberNumber },
        ],
    });
}

/** 一次脚本执行的发送额度。nodeId 写进 Hidden 信封，接收方作为 LSEvent.node 交给脚本。 */
export function createSendBudget(nodeId = ""): {
    action: (text: string) => boolean;
    activity: (text: string) => boolean;
    message: (member: number, params: unknown) => boolean;
    messageAll: (params: unknown) => boolean;
} {
    let chatUsed = 0;
    let hiddenUsed = 0;
    const takeChat = (send: () => boolean): boolean => {
        if (chatUsed >= CHAT_SEND_LIMIT) return false;
        if (!send()) return false;
        chatUsed += 1;
        return true;
    };
    const takeHidden = (send: () => boolean): boolean => {
        if (hiddenUsed >= HIDDEN_SEND_LIMIT) return false;
        if (!send()) return false;
        hiddenUsed += 1;
        return true;
    };
    return {
        action: (text) => takeChat(() => sendRoomAction(text)),
        activity: (text) => takeChat(() => sendRoomActivity(text)),
        message: (member, params) => takeHidden(() => sendSceneMessage(member, params, nodeId)),
        messageAll: (params) => takeHidden(() => sendSceneMessageAll(params, nodeId)),
    };
}
