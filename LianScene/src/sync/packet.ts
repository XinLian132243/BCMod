import { packRoomBook } from "../document/book";
import type { RoomBook } from "../types";

const sceneBytes = new TextEncoder();

/**
 * 这次保存会发出去的 `ChatRoomAdmin` 有多少字节。
 * 场景按压缩后的真实长度计算。前面的 `42` 是 Socket 事件包的包头。房间保存上限见 `MAX_ROOM_PACKET_BYTES`。
 */
export function roomUpdateBytes(book: RoomBook): number {
    const current = ChatRoomData ? ChatRoomGetSettings(ChatRoomData) : { MapData: { Type: "Never" as const } };
    const packed = packRoomBook(book);
    if (book.hash) packed.hash = book.hash;
    const map = { ...(current.MapData ?? { Type: "Never" }), LianScene: packed };
    const packet = JSON.stringify(["ChatRoomAdmin", {
        MemberNumber: Player.ID,
        Action: "Update",
        Room: { ...current, MapData: map },
    }]);
    return sceneBytes.encode(`42${packet}`).length;
}

/** 这次角色 MapData 更新会发出去多少字节。分享库按压缩后的真实长度计算。 */
export function shareUpdateBytes(map: unknown): number {
    const packet = JSON.stringify(["ChatRoomCharacterMapDataUpdate", map]);
    return sceneBytes.encode(`42${packet}`).length;
}

const ACCOUNT_PACKET_BYTES = 180_000;

/**
 * 房间场景写在 LastChatRoom.MapData 里。账号更新若因此超过服务器整包上限，客人会掉线，
 * 看起来就像没收到场景。超限时只从即将发出的账号副本里拿掉这块，不改房间里正在用的数据。
 */
export function shrinkAccountUpdate(data: unknown): unknown {
    if (!data || typeof data !== "object") return data;
    const room = (data as { LastChatRoom?: { MapData?: Record<string, unknown> } }).LastChatRoom;
    const map = room?.MapData;
    if (!room || !map || !Object.prototype.hasOwnProperty.call(map, "LianScene")) return data;
    const bytes = sceneBytes.encode(`42${JSON.stringify(["AccountUpdate", data])}`).length;
    if (bytes <= ACCOUNT_PACKET_BYTES) return data;
    const nextMap = { ...map };
    delete nextMap.LianScene;
    return { ...(data as Record<string, unknown>), LastChatRoom: { ...room, MapData: nextMap } };
}
