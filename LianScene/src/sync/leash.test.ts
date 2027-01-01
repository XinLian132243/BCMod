import { describe, expect, it } from "vitest";
import { LEASH_RANGE, beyondLeash, clampToLeash } from "./leash";

describe("牵引距离", () => {
    it("牵引距离为 1 米", () => {
        expect(LEASH_RANGE).toBe(1);
    });

    it("圈内的点不动", () => {
        const spot = clampToLeash({ x: 0.2, z: 0.1 }, { x: 0, z: 0 });
        expect(spot).toEqual({ x: 0.2, z: 0.1 });
        expect(beyondLeash(spot, { x: 0, z: 0 })).toBe(false);
    });

    it("超出时收到圆周上", () => {
        const spot = clampToLeash({ x: 4, z: 0 }, { x: 0, z: 0 });
        expect(spot.x).toBeCloseTo(LEASH_RANGE);
        expect(spot.z).toBeCloseTo(0);
        expect(beyondLeash({ x: 4, z: 0 }, { x: 0, z: 0 })).toBe(true);
        expect(beyondLeash({ x: 0.8, z: 0 }, { x: 0, z: 0 })).toBe(false);
        expect(beyondLeash({ x: 1.1, z: 0 }, { x: 0, z: 0 })).toBe(true);
    });
});
