import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { clearExitNotes, noteExitMessage } from "./exitReason";
import {
    SHARE_HOLD_MS,
    clearShareMemory,
    heldShareMembers,
    pruneShareMemory,
    rememberedShareBag,
    shareHeldFor,
} from "./shareMemory";

const GUEST = 1234;

function remember(member: number, hash: string): void {
    rememberedShareBag(member, { hash, assets: [], share: [] } as never);
}

function announce(content: string): void {
    noteExitMessage({ Type: "Action", Content: content }, GUEST);
}

describe("掉线保留分享节点", () => {
    beforeEach(() => {
        vi.stubGlobal("CurrentTime", 0);
        clearShareMemory();
        clearExitNotes();
        remember(GUEST, "h1");
    });

    afterEach(() => {
        clearShareMemory();
        clearExitNotes();
        vi.unstubAllGlobals();
    });

    it("掉线后节点还留着", () => {
        announce("ServerDisconnect");
        pruneShareMemory(new Set());
        expect(shareHeldFor(GUEST)).toBe(true);
        expect(heldShareMembers()).toEqual([GUEST]);
    });

    it("自己离开的节点当场收掉", () => {
        announce("ServerLeave");
        pruneShareMemory(new Set());
        expect(shareHeldFor(GUEST)).toBe(false);
        expect(heldShareMembers()).toEqual([]);
    });

    it("被请出房间的也当场收掉", () => {
        announce("ServerKick");
        pruneShareMemory(new Set());
        expect(heldShareMembers()).toEqual([]);
    });

    it("没有离开消息时按掉线处理，先留着", () => {
        pruneShareMemory(new Set());
        expect(shareHeldFor(GUEST)).toBe(true);
    });

    it("保留期内重连，立刻回到在房状态", () => {
        announce("ServerDisconnect");
        pruneShareMemory(new Set());
        vi.stubGlobal("CurrentTime", SHARE_HOLD_MS - 1);
        pruneShareMemory(new Set([GUEST]));
        expect(shareHeldFor(GUEST)).toBe(false);
        expect(heldShareMembers()).toEqual([]);
    });

    it("超过保留期还没回来才丢掉", () => {
        announce("ServerDisconnect");
        pruneShareMemory(new Set());
        vi.stubGlobal("CurrentTime", SHARE_HOLD_MS + 1);
        pruneShareMemory(new Set());
        expect(shareHeldFor(GUEST)).toBe(false);
        expect(heldShareMembers()).toEqual([]);
    });
});
