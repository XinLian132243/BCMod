import { sendRoomChat } from "./transport";

/** 发一条 Hidden。对方没开插件时收不到。 */
export function sendHiddenPacket(packet: ServerChatRoomMessage): boolean {
    if (packet.Type !== "Hidden") return false;
    return sendRoomChat(packet);
}
