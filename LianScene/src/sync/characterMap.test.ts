import { describe, expect, it } from "vitest";
import { readPose, readShareHash } from "./characterMap";

describe("角色姿态读取", () => {
    it("只取坐标，不依赖分享库内容", () => {
        const map = {
            LianScene: {
                x: 1.5,
                z: -2,
                yaw: 0.3,
                pack: "x".repeat(200),
                hash: "abc123",
                data: { note: "keep" },
            },
        } as unknown as ChatRoomMapData;
        expect(readPose(map)).toEqual({ x: 1.5, y: 0, z: -2, yaw: 0.3 });
        expect(readShareHash(map)).toBe("abc123");
    });

    it("没有 LianScene 时返回空", () => {
        expect(readPose(undefined)).toBeNull();
        expect(readShareHash(undefined)).toBe("");
    });
});
