import { PORTRAIT_H } from "../scene/roomBox";

/** 默认牵引距离。等于满身高立绘窗口，1.75 米。场景里再改成当前立绘高度。 */
export const LEASH_RANGE = PORTRAIT_H;

/** 牵引距离跟当前立绘高度走。高度无效时退回默认窗口。 */
export function leashRangeOf(height: number): number {
    return Number.isFinite(height) && height > 0.2 ? height : LEASH_RANGE;
}

/** 正在牵着自己的人。没被牵时返回 null。读页面上的原作变量，模块里不能只靠未声明的名字。 */
export function leashHolder(): number | null {
    const holder = (globalThis as { ChatRoomLeashPlayer?: unknown }).ChatRoomLeashPlayer;
    return typeof holder === "number" ? holder : null;
}

/** 自己正在牵着的人。 */
export function leashedMembers(): number[] {
    const list = (globalThis as { ChatRoomLeashList?: unknown }).ChatRoomLeashList;
    if (!Array.isArray(list)) return [];
    return list.filter((member) => typeof member === "number");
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
