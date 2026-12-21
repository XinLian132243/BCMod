import { cloneBook, packRoomBook, parseRoomBook } from "../document/book";
import { MAX_ROOM_PACKET_BYTES, type RoomBook } from "../types";
import { roomUpdateBytes } from "./packet";

let roomRaw: unknown;
let roomBook: RoomBook | null = null;
let roomSeen = false;

export function readRoomBook(): RoomBook | null {
    const map = ChatRoomData?.MapData as (ServerChatRoomMapData & { LianScene?: unknown }) | undefined;
    const raw = map?.LianScene;
    if (roomSeen && raw === roomRaw) return roomBook;
    const hash = roomHashOf(raw);
    // 玩家只对照房间里带来的哈希和上次打开时记下的值，不在本地重算。
    if (hash && roomBook?.hash === hash) {
        roomSeen = true;
        roomRaw = raw;
        return roomBook;
    }
    roomSeen = true;
    roomRaw = raw;
    roomBook = parseRoomBook(raw);
    return roomBook ? cloneBook(roomBook) : null;
}

function roomHashOf(value: unknown): string {
    if (!value || typeof value !== "object" || Array.isArray(value)) return "";
    const hash = (value as { hash?: unknown }).hash;
    return typeof hash === "string" ? hash.trim().slice(0, 32) : "";
}

export function publishRoomBook(book: RoomBook): boolean {
    if (!ChatRoomData || !ChatRoomPlayerIsAdmin()) return false;
    const packed = packRoomBook(book);
    if (roomUpdateBytes(packed) > MAX_ROOM_PACKET_BYTES) return false;
    const map = (ChatRoomData.MapData ?? { Type: "Never" }) as ServerChatRoomMapData & { LianScene?: RoomBook };
    if (!map.Type) map.Type = "Never";
    map.LianScene = packed;
    ChatRoomData.MapData = map;
    sendRoomSettings();
    return true;
}

/** 去掉房间上插件写入的场景。没有这块数据时不发房间更新。 */
export function clearRoomScene(): void {
    if (!ChatRoomData || !ChatRoomPlayerIsAdmin()) return;
    const map = ChatRoomData.MapData as (ServerChatRoomMapData & { LianScene?: unknown }) | undefined;
    if (!map || !Object.prototype.hasOwnProperty.call(map, "LianScene")) return;
    delete map.LianScene;
    if (!map.Type) map.Type = "Never";
    ChatRoomData.MapData = map;
    sendRoomSettings();
}

function sendRoomSettings(): void {
    if (!ChatRoomData) return;
    const room = ChatRoomGetSettings(ChatRoomData);
    // 服务器拒绝「对自己」的管理操作。官方保存房间时发的是 Player.ID（玩家固定为 0），不能发自己的会员号。
    ServerSend("ChatRoomAdmin", { MemberNumber: Player.ID, Action: "Update", Room: room });
}
