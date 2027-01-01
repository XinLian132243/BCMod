/**
 * 牵引距离按地图：被牵的人离牵着的人最多 2 格。
 * 地图上一格大约是立绘宽度的 0.9，满身高身体宽 0.875 米，换成约 1.94 米。
 */
export const LEASH_TILES = 2;
export const LEASH_RANGE = LEASH_TILES * (0.875 / 0.9);

declare const ChatRoomLeashList: number[] | undefined;
declare const ChatRoomLeashPlayer: number | null | undefined;

/** 正在牵着自己的人。没被牵时返回 null。 */
export function leashHolder(): number | null {
    return typeof ChatRoomLeashPlayer === "number" ? ChatRoomLeashPlayer : null;
}

/** 自己正在牵着的人。 */
export function leashedMembers(): number[] {
    return Array.isArray(ChatRoomLeashList) ? ChatRoomLeashList.filter((member) => typeof member === "number") : [];
}

/** 把点收进以 anchor 为圆心、range 为半径的圆里。已经在圈内就原样返回。 */
export function clampToLeash(
    spot: { x: number; z: number },
    anchor: { x: number; z: number },
    range = LEASH_RANGE,
): { x: number; z: number } {
    const dx = spot.x - anchor.x;
    const dz = spot.z - anchor.z;
    const dist = Math.hypot(dx, dz);
    if (!(dist > range) || dist < 1e-8) return { x: spot.x, z: spot.z };
    const scale = range / dist;
    return { x: anchor.x + dx * scale, z: anchor.z + dz * scale };
}

export function beyondLeash(
    spot: { x: number; z: number },
    anchor: { x: number; z: number },
    range = LEASH_RANGE,
): boolean {
    return Math.hypot(spot.x - anchor.x, spot.z - anchor.z) > range;
}
