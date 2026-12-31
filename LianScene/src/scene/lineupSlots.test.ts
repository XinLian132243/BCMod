import { describe, expect, it } from "vitest";
import { lineupSlots } from "./lineupSlots";

describe("入口排位", () => {
    it("按会员号从小到大依次占格", () => {
        const slots = lineupSlots([
            { member: 70, placed: false },
            { member: 12, placed: false },
            { member: 40, placed: false },
        ]);
        expect(slots.get(12)).toBe(0);
        expect(slots.get(40)).toBe(1);
        expect(slots.get(70)).toBe(2);
    });

    it("名单顺序变了，格子不变", () => {
        const rows = [
            { member: 12, placed: false },
            { member: 40, placed: false },
            { member: 70, placed: false },
        ];
        const before = lineupSlots(rows);
        const after = lineupSlots([...rows].reverse());
        for (const row of rows) expect(after.get(row.member)).toBe(before.get(row.member));
    });

    it("自己写了位置的人不占格，也不排进来", () => {
        const slots = lineupSlots([
            { member: 12, placed: true },
            { member: 40, placed: false },
            { member: 70, placed: false },
        ]);
        expect(slots.has(12)).toBe(false);
        expect(slots.get(40)).toBe(0);
        expect(slots.get(70)).toBe(1);
    });

    it("前面的人走了，后面的人补上空位", () => {
        const slots = lineupSlots([
            { member: 40, placed: false },
            { member: 70, placed: false },
        ]);
        expect(slots.get(40)).toBe(0);
        expect(slots.get(70)).toBe(1);
    });

    it("新来的会员号最大，排在最后", () => {
        const slots = lineupSlots([
            { member: 12, placed: false },
            { member: 70, placed: false },
            { member: 99, placed: false },
        ]);
        expect(slots.get(12)).toBe(0);
        expect(slots.get(99)).toBe(2);
    });
});
