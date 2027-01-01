import { onlineAsset } from "../assetUrl";

interface RoomCustom {
    BackgroundURL?: unknown;
    BackgroundUrl?: unknown;
    Background?: unknown;
}

interface RoomLive {
    Background?: unknown;
    BackgroundURL?: unknown;
    Custom?: RoomCustom;
}

function textOf(value: unknown): string {
    return typeof value === "string" ? value.trim() : "";
}

function looksLikeUrl(value: string): boolean {
    return /^https?:\/\//i.test(value) || value.includes("/");
}

/**
 * 当前房间正在用的背景。
 * 有自定义图地址就用那条，否则用原作 Backgrounds 目录里的图。
 */
export function defaultRoomBackgroundUrl(): string {
    const room = (globalThis as { ChatRoomData?: RoomLive }).ChatRoomData;
    if (!room) return "";
    const custom = textOf(room.Custom?.BackgroundURL) || textOf(room.Custom?.BackgroundUrl) || textOf(room.BackgroundURL);
    if (custom) return custom;
    const named = textOf(room.Custom?.Background) || textOf(room.Background);
    if (!named) return "";
    if (looksLikeUrl(named)) return named;
    return onlineAsset(`Backgrounds/${named}.jpg`);
}
