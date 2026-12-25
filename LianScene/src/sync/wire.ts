/** 唯一直接调用游戏 ServerSend 的地方。排队和限速不在这里。 */

export function wireConnected(): boolean {
    return typeof ServerIsConnected === "undefined" || ServerIsConnected;
}

export function wireCanSend(): boolean {
    return typeof ServerSend === "function" && wireConnected();
}

export function wireInChatRoom(): boolean {
    if (typeof ServerPlayerIsInChatRoom === "function") return ServerPlayerIsInChatRoom();
    return typeof ChatRoomData !== "undefined" && Boolean(ChatRoomData);
}

export function emitCharacterMap(map: ChatRoomMapData): boolean {
    if (!wireCanSend() || !wireInChatRoom()) return false;
    ServerSend("ChatRoomCharacterMapDataUpdate", map);
    return true;
}

export function emitRoomChat(packet: ServerChatRoomMessage): boolean {
    if (!wireCanSend() || !wireInChatRoom() || !Player) return false;
    ServerSend("ChatRoomChat", packet);
    return true;
}

export function emitRoomAdmin(room: ServerChatRoomSettings): boolean {
    if (!wireCanSend() || !ChatRoomData || typeof ChatRoomPlayerIsAdmin !== "function" || !ChatRoomPlayerIsAdmin()) return false;
    ServerSend("ChatRoomAdmin", { MemberNumber: Player.ID, Action: "Update", Room: room });
    return true;
}
