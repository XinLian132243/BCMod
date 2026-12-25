import type { SendClass } from "./sendQueue";
import { sendRoomChat } from "./transport";

/** 发一条 Hidden。对方没开插件时收不到。走路和撤销默认走高优先级。 */
export function sendHiddenPacket(packet: ServerChatRoomMessage, sendClass: SendClass = "high", coalesce = ""): boolean {
    if (packet.Type !== "Hidden") return false;
    return sendRoomChat(packet, sendClass, coalesce);
}
