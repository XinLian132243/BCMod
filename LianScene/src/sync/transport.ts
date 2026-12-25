import { enqueueCharacterMap, enqueueRoomChat, type SendClass } from "./sendQueue";
import { emitRoomAdmin, wireCanSend, wireInChatRoom } from "./wire";

/** 插件对外发包入口。MapData 和聊天进发送队列，房间管理整包仍直接交给游戏。 */

export function sendCharacterMap(map: ChatRoomMapData): boolean {
    if (!wireCanSend() || !wireInChatRoom()) return false;
    return enqueueCharacterMap(map);
}

export function sendRoomChat(packet: ServerChatRoomMessage, sendClass: SendClass = "high", coalesce = ""): boolean {
    if (!wireCanSend() || !wireInChatRoom() || !Player) return false;
    return enqueueRoomChat(packet, sendClass, coalesce);
}

export function sendRoomAdmin(room: ServerChatRoomSettings): boolean {
    return emitRoomAdmin(room);
}
