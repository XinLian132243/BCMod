import { afterEach, describe, expect, it, vi } from "vitest";
import { moveLimitOf } from "./types";
import { localWalkSpeed, SLOW_WALK_SPEED, WALK_SPEED } from "./scene/world";

afterEach(() => {
    vi.unstubAllGlobals();
});

function setPlayer(canWalk: boolean, slow: boolean): void {
    vi.stubGlobal("Player", { CanWalk: () => canWalk, IsSlow: () => slow });
}

describe("按拘束限制移动", () => {
    it("正常移速为 2 m/s，缓慢移速为 0.5 m/s", () => {
        expect(WALK_SPEED).toBe(2);
        expect(SLOW_WALK_SPEED).toBe(0.5);
        expect(localWalkSpeed(SLOW_WALK_SPEED / WALK_SPEED, false)).toBe(SLOW_WALK_SPEED);
        expect(localWalkSpeed(SLOW_WALK_SPEED / WALK_SPEED, true)).toBe(WALK_SPEED);
    });
    it("房间没开这项时一律放行", () => {
        setPlayer(false, true);
        expect(moveLimitOf(false)).toBe("free");
    });

    it("走不动时是 stuck", () => {
        setPlayer(false, false);
        expect(moveLimitOf(true)).toBe("stuck");
    });

    it("缓慢时是 slow", () => {
        setPlayer(true, true);
        expect(moveLimitOf(true)).toBe("slow");
    });

    it("没被拘束时放行", () => {
        setPlayer(true, false);
        expect(moveLimitOf(true)).toBe("free");
    });

    it("拿不到角色时放行", () => {
        expect(moveLimitOf(true)).toBe("free");
    });
});
