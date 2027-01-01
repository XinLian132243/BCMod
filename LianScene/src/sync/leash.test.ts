import { describe, expect, it } from "vitest";
import { LEASH_RANGE, beyondLeash, clampToLeash, leashRangeOf } from "./leash";
import { PORTRAIT_H } from "../scene/roomBox";

describe("牵引距离", () => {
    it("圈内的点不动", () => {
        const spot = clampToLeash({ x: 0.2, z: 0.1 }, { x: 0, z: 0 });
        expect(spot).toEqual({ x: 0.2, z: 0.1 });
        expect(beyondLeash(spot, { x: 0, z: 0 })).toBe(false);
    });

    it("超出时收到圆周上", () => {
        expect(LEASH_RANGE).toBe(PORTRAIT_H);
        expect(leashRangeOf(0.996)).toBeCloseTo(0.996);
        const spot = clampToLeash({ x: 4, z: 0 }, { x: 0, z: 0 });
        expect(spot.x).toBeCloseTo(LEASH_RANGE);
        expect(spot.z).toBeCloseTo(0);
        expect(beyondLeash({ x: 4, z: 0 }, { x: 0, z: 0 })).toBe(true);
        expect(beyondLeash({ x: 1.4, z: 0 }, { x: 0, z: 0 })).toBe(false);
        expect(beyondLeash({ x: 1.1, z: 0 }, { x: 0, z: 0 }, 0.996)).toBe(true);
    });
});
