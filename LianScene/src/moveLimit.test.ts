import { afterEach, describe, expect, it, vi } from "vitest";
import { moveLimitOf } from "./types";

afterEach(() => {
    vi.unstubAllGlobals();
});

function setPlayer(canWalk: boolean, slow: boolean): void {
    vi.stubGlobal("Player", { CanWalk: () => canWalk, IsSlow: () => slow });
}

describe("按拘束限制移动", () => {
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
