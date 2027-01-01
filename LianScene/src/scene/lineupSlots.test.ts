import { describe, expect, it } from "vitest";
import { lineupSlots } from "./lineupSlots";

const pointOf = (slot: number) => ({ x: slot, z: 0 });

describe("入口排位", () => {
    it("没人占格时按名单顺序站上空位", () => {
        const slots = lineupSlots([
            { member: 70, pose: null },
            { member: 12, pose: null },
            { member: 40, pose: null },
        ], pointOf);
        expect(slots.get(70)).toBe(0);
        expect(slots.get(12)).toBe(1);
        expect(slots.get(40)).toBe(2);
    });

    it("预定位置空着就站上去，不排到末尾", () => {
        const slots = lineupSlots([
            { member: 12, pose: { x: 0, z: 0 } },
            { member: 70, pose: { x: 2, z: 0 } },
            { member: 5, pose: null },
        ], pointOf);
        expect(slots.has(12)).toBe(false);
        expect(slots.has(70)).toBe(false);
        expect(slots.get(5)).toBe(1);
    });

    it("新来的人补上空位，已有的人不动", () => {
        const before = lineupSlots([
            { member: 70, pose: null },
            { member: 12, pose: null },
            { member: 40, pose: { x: 3, z: 0 } },
        ], pointOf);
        const after = lineupSlots([
            { member: 70, pose: null },
            { member: 12, pose: null },
            { member: 40, pose: { x: 3, z: 0 } },
            { member: 5, pose: null },
        ], pointOf);
        expect(after.get(70)).toBe(before.get(70));
        expect(after.get(12)).toBe(before.get(12));
        expect(after.get(5)).toBe(2);
    });

    it("人走开后，空出来的预定位置可以再站人", () => {
        const slots = lineupSlots([
            { member: 12, pose: { x: 8, z: 4 } },
            { member: 40, pose: { x: 1, z: 0 } },
            { member: 5, pose: null },
        ], pointOf);
        expect(slots.get(5)).toBe(0);
    });
});
