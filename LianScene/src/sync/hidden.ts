import { readSceneMessage, type SceneMessage } from "./envelope";
import { readWalk } from "./walk";
import { readShareRevoke, type ShareRevokeNotice } from "./shareNotice";

export interface HiddenIngress {
    walk: { x: number; z: number } | null;
    message: SceneMessage | null;
    revoke: ShareRevokeNotice | null;
}

/** 只从 ChatRoomMessageProcessHidden 读 LianScene 的 Hidden 消息。 */
export function readHiddenIngress(data: ServerChatRoomMessage | undefined, self: number): HiddenIngress {
    if (!data || data.Type !== "Hidden" || typeof data.Content !== "string") {
        return { walk: null, message: null, revoke: null };
    }
    return {
        walk: readWalk(data.Content),
        message: readSceneMessage(data, self),
        revoke: readShareRevoke(data, self),
    };
}
