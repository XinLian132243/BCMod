import type { SceneMessage } from "./envelope";
import {
    clearRecvQueue,
    drainSceneMessages,
    dropPlayReceives,
    enqueueSceneMessage,
} from "./recvQueue";
import {
    clearSendQueue,
    dropPlaySends,
    noteServerSend,
    pumpSendQueue,
} from "./sendQueue";

/** 消息门面。外面只通过这里收、泵、清空。 */

export { noteServerSend };
export type { SceneMessage };

export function receiveSceneMessage(message: SceneMessage): void {
    enqueueSceneMessage(message);
}

export function pumpNet(handle: (message: SceneMessage) => void): void {
    drainSceneMessages(handle);
    pumpSendQueue();
}

export function clearNet(): void {
    clearSendQueue();
    clearRecvQueue();
}

export function dropPlayNet(): void {
    dropPlaySends();
    dropPlayReceives();
}
