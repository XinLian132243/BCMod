import { describe, expect, it } from "vitest";
import { clampHandleCenter, clampSheetTop, DOCK_HANDLE_H } from "./dock";

describe("dock handle clamp", () => {
    it("keeps the handle inside the canvas height", () => {
        expect(clampHandleCenter(10, 80, 400)).toBe(80 + DOCK_HANDLE_H / 2);
        expect(clampHandleCenter(600, 80, 400)).toBe(80 + 400 - DOCK_HANDLE_H / 2);
        expect(clampHandleCenter(280, 80, 400)).toBe(280);
    });

    it("keeps the sheet inside the canvas height while following the handle", () => {
        expect(clampSheetTop(96, 200, 80, 400)).toBe(80);
        expect(clampSheetTop(464, 200, 80, 400)).toBe(280);
        expect(clampSheetTop(280, 200, 80, 400)).toBe(180);
        expect(clampSheetTop(280, 500, 80, 400)).toBe(80);
    });
});
