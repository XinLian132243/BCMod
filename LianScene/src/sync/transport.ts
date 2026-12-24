/** 插件对外发包只走这里。游戏自己的 ServerSend 队列仍然负责限速。 */

function connected(): boolean {
    return typeof ServerIsConnected === "undefined" || ServerIsConnected;
}

function canSend(): boolean {
    return typeof ServerSend === "function" && connected();
}

function inChatRoom(): boolean {
    if (typeof ServerPlayerIsInChatRoom === "function") return ServerPlayerIsInChatRoom();
    return typeof ChatRoomData !== "undefined" && Boolean(ChatRoomData);
}

/** 广播本机角色 MapData。 */
export function sendCharacterMap(map: ChatRoomMapData): boolean {
    if (!canSend() || !inChatRoom()) return false;
    ServerSend("ChatRoomCharacterMapDataUpdate", map);
    return true;
}

/** 发一条聊天室消息，包括 Hidden、Action、Activity。 */
export function sendRoomChat(packet: ServerChatRoomMessage): boolean {
    if (!canSend() || !inChatRoom() || !Player) return false;
    ServerSend("ChatRoomChat", packet);
    return true;
}

/** 房管更新房间设置。MemberNumber 必须用 Player.ID。 */
export function sendRoomAdmin(room: ServerChatRoomSettings): boolean {
    if (!canSend() || !ChatRoomData || typeof ChatRoomPlayerIsAdmin !== "function" || !ChatRoomPlayerIsAdmin()) return false;
    ServerSend("ChatRoomAdmin", { MemberNumber: Player.ID, Action: "Update", Room: room });
    return true;
}
