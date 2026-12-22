import { readSceneMessage, type SceneMessage } from "./message";
import { readWalk } from "./walk";

export interface HiddenIngress {
    walk: { x: number; z: number } | null;
    message: SceneMessage | null;
}

/** 只从 ChatRoomMessageProcessHidden 读 LianScene 的 Hidden 消息。 */
export function readHiddenIngress(data: ServerChatRoomMessage | undefined, self: number): HiddenIngress {
    if (!data || data.Type !== "Hidden" || typeof data.Content !== "string") {
        return { walk: null, message: null };
    }
    return {
        walk: readWalk(data.Content),
        message: readSceneMessage(data, self),
    };
}
