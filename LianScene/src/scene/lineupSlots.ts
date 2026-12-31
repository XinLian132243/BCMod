/** 没装插件的玩家不写位置，由本机按入口的位置表给他们安排。 */

export interface SlotClaim {
    /** 会员号。排位只看它，不看名单顺序。 */
    member: number;
    /** 这个人自己写了位置，不用安排。 */
    placed: boolean;
}

/**
 * 给没写位置的人分配入口里的第几格。
 *
 * 按会员号从小到大依次占格。会员号不随名单变动，所以原版调整顺序、
 * 或者有人进出，已经定下的格子都不会变。每个人本机算出的结果也一致。
 */
export function lineupSlots(roster: SlotClaim[]): Map<number, number> {
    const out = new Map<number, number>();
    let next = 0;
    for (const row of [...roster].sort((a, b) => a.member - b.member)) {
        if (row.placed) continue;
        out.set(row.member, next);
        next += 1;
    }
    return out;
}
