import { packRoomBook } from "../document/book";
import type { RoomBook } from "../types";

const sceneBytes = new TextEncoder();

/**
 * 这次保存会发出去的 `ChatRoomAdmin` 有多少字节。
 * 场景按压缩后的真实长度计算。前面的 `42` 是 Socket 事件包的包头，服务器按整包计算 180000 字节。
 */
export function roomUpdateBytes(book: RoomBook): number {
    const current = ChatRoomData ? ChatRoomGetSettings(ChatRoomData) : { MapData: { Type: "Never" as const } };
    const map = { ...(current.MapData ?? { Type: "Never" }), LianScene: packRoomBook(book) };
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
