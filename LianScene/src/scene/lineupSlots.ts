/** 没装插件的玩家不写位置，由本机按入口的位置表给他们安排。 */

export interface SlotClaim {
    member: number;
    /** 已经写下的站位。没有站位的人按空着的预定格安排。 */
    pose: { x: number; z: number } | null;
}

/** 站在格子附近多远还算占着这一格。入口间距是 0.72 米。 */
const SLOT_RADIUS = 0.36;
const SLOT_SCAN = 128;

/**
 * 给没写位置的人分配入口里的第几格。
 *
 * 先看每个预定位置上有没有人。有人站着的格子留下，没人的格子按名单顺序补给还没站位的人。
 * 所以新来的人会站到空着的预定位置上，已经站好的人不动。
 */
export function lineupSlots(
    roster: SlotClaim[],
    pointOf: (slot: number) => { x: number; z: number },
): Map<number, number> {
    const taken = new Set<number>();
    for (const row of roster) {
        if (!row.pose) continue;
        const slot = slotNear(row.pose, pointOf);
        if (slot != null) taken.add(slot);
    }
    const out = new Map<number, number>();
    let next = 0;
    for (const row of roster) {
        if (row.pose) continue;
        while (taken.has(next)) next += 1;
        out.set(row.member, next);
        taken.add(next);
        next += 1;
    }
    return out;
}

function slotNear(
    pose: { x: number; z: number },
    pointOf: (slot: number) => { x: number; z: number },
): number | null {
    let best: number | null = null;
    let bestDist = SLOT_RADIUS;
    for (let slot = 0; slot < SLOT_SCAN; slot += 1) {
        const point = pointOf(slot);
        const dist = Math.hypot(point.x - pose.x, point.z - pose.z);
        if (dist <= bestDist) {
            bestDist = dist;
            best = slot;
        }
    }
    return best;
}
