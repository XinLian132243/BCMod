import { cloneBook, packRoomBook, parseRoomBook } from "../document/book";
import { packedBookHash } from "../document/hash";
import { MAX_ROOM_PACKET_BYTES, type RoomBook } from "../types";
import { roomUpdateBytes } from "./packet";
import { sendRoomAdmin } from "./transport";
import { loadZstdCodec, onZstdReady, zstdReady } from "./zstdCodec";

let roomRaw: unknown;
let roomBook: RoomBook | null = null;
let roomSeen = false;

onZstdReady(() => {
    // 就绪前读到的压缩场景解不开。清掉缓存，下一帧重新解。
    roomSeen = false;
});

/** 丢掉上次解开的房间场景。服务器重发房间设置、或离开房间后再进来时调用。 */
export function forgetRoomBook(): void {
    roomSeen = false;
    roomRaw = undefined;
    roomBook = null;
}

export function readRoomBook(): RoomBook | null {
    const map = ChatRoomData?.MapData as (ServerChatRoomMapData & { LianScene?: unknown }) | undefined;
    const raw = map?.LianScene;
    const hash = roomHashOf(raw);
    // 同一个对象也要看哈希。房间数据若被就地改写，引用没变但哈希已经换了。
    if (roomSeen && raw === roomRaw && (!hash || roomBook?.hash === hash)) return roomBook;
    // 玩家只对照房间里带来的哈希和上次打开时记下的值，不在本地重算。
    // 这条成立的前提是：内容变了哈希一定变。见 publishRoomBook。
    if (hash && roomBook?.hash === hash) {
        roomSeen = true;
        roomRaw = raw;
        return roomBook;
    }
    const parsed = parseRoomBook(raw);
    // 压缩场景还没解开时不要记住这次结果，否则解压器就绪后也不会再读。
    if (parsed && parsed.scenes.some((slot) => slot.pack && !slot.scene && !slot.url)) {
        void loadZstdCodec();
        return null;
    }
    roomSeen = true;
    roomRaw = raw;
    roomBook = parsed;
    return roomBook ? cloneBook(roomBook) : null;
}

function roomHashOf(value: unknown): string {
    if (!value || typeof value !== "object" || Array.isArray(value)) return "";
    const hash = (value as { hash?: unknown }).hash;
    return typeof hash === "string" ? hash.trim().slice(0, 32) : "";
}

export function publishRoomBook(book: RoomBook): boolean {
    if (!ChatRoomData || !ChatRoomPlayerIsAdmin()) return false;
    // 压缩器没就绪就存，场景会以明文写进房间并一直留着，之后每次进房都按明文往账号里写。
    if (!zstdReady()) return false;
    const packed = packRoomBook(book);
    // 哈希按即将发出的正文算。内容变了这个值一定变，客人只对照它。
    packed.hash = packedBookHash(packed);
    if (roomUpdateBytes(packed) > MAX_ROOM_PACKET_BYTES) return false;
    const map = (ChatRoomData.MapData ?? { Type: "Never" }) as ServerChatRoomMapData & { LianScene?: RoomBook };
    if (!map.Type) map.Type = "Never";
    map.LianScene = packed;
    ChatRoomData.MapData = map;
    return sendRoomSettings();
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

function sendRoomSettings(): boolean {
    if (!ChatRoomData) return false;
    const room = ChatRoomGetSettings(ChatRoomData);
    // 房间设置必须带上刚写入的 MapData。有的环境会给出一份不含插件字段的副本。
    room.MapData = ChatRoomData.MapData;
    // 服务器拒绝「对自己」的管理操作。官方保存房间时发的是 Player.ID（玩家固定为 0），不能发自己的会员号。
    return sendRoomAdmin(room);
}
