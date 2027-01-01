import { describe, expect, it } from "vitest";
import { activitySpot, planActivityMove } from "./activityMove";

describe("动作站位", () => {
    it("钻进怀里时发起的人走到对方身前", () => {
        const plan = planActivityMove({
            Type: "Activity",
            Content: "钻进怀里",
            Sender: 2,
            Dictionary: [
                { Tag: "SourceCharacter", MemberNumber: 2 },
                { Tag: "DestinationCharacter", MemberNumber: 5 },
            ],
        });
        expect(plan).toEqual({ mover: 2, anchor: 5, kind: "front" });
    });

    it("抱入怀中时发起的人走到对方身后", () => {
        const plan = planActivityMove({
            Type: "Activity",
            Content: "抱入怀中",
            Sender: 2,
            Dictionary: [
                { Tag: "SourceCharacter", MemberNumber: 2 },
                { Tag: "DestinationCharacter", MemberNumber: 5 },
            ],
        });
        expect(plan).toEqual({ mover: 2, anchor: 5, kind: "behind" });
    });

    it("拉到身边时被拉的人站到左侧", () => {
        const plan = planActivityMove({
            Type: "Activity",
            Content: "拉到身边",
            Sender: 2,
            Dictionary: [
                { Tag: "SourceCharacter", MemberNumber: 2 },
                { Tag: "DestinationCharacter", MemberNumber: 5 },
            ],
        });
        expect(plan).toEqual({ mover: 5, anchor: 2, kind: "side" });
        const spot = activitySpot("side", { x: 0, z: 0, yaw: 0 });
        expect(spot.x).toBeLessThan(0);
        expect(Math.abs(spot.z)).toBeLessThan(0.001);
    });

    it("认出原作发出的活动标签和新字典", () => {
        const plan = planActivityMove({
            Type: "Activity",
            Content: "ChatOther-ItemTorso-钻进怀里",
            Sender: 2,
            Dictionary: [
                { SourceCharacter: 2 },
                { TargetCharacter: 5 },
                { Tag: "FocusAssetGroup", FocusGroupName: "ItemTorso" },
                { ActivityName: "钻进怀里" },
            ],
        });
        expect(plan).toEqual({ mover: 2, anchor: 5, kind: "front" });
    });

    it("自己对自己做动作时字典里的目标也能读到", () => {
        const plan = planActivityMove({
            Type: "Activity",
            Content: "ChatSelf-ItemTorso-抱入怀中",
            Sender: 2,
            Dictionary: [
                { SourceCharacter: 2 },
                { TargetCharacter: 5 },
                { ActivityName: "抱入怀中" },
            ],
        });
        expect(plan).toEqual({ mover: 2, anchor: 5, kind: "behind" });
    });

    it("固定视角身后只改深度，X 与对方对齐", () => {
        const spot = activitySpot("behind", { x: 1.2, z: 0.4, yaw: Math.PI / 2 }, { x: 0, z: -1 });
        expect(spot.x).toBeCloseTo(1.2);
        expect(spot.z).toBeLessThan(0.4);
    });

    it("固定视角身前只改深度，X 与对方对齐", () => {
        const spot = activitySpot("front", { x: 1.2, z: 0.4, yaw: Math.PI / 2 }, { x: 0, z: -1 });
        expect(spot.x).toBeCloseTo(1.2);
        expect(spot.z).toBeGreaterThan(0.4);
    });
});
