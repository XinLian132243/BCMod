import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { BODY_Y, fitPerspective, heightEnds, referenceCamera, worldHeightAt, type RoomMark } from "./roomBox";
import { FOV_MAX } from "../types";

function span(mark: RoomMark, x: number, z: number): number {
    const camera: PerspectiveCamera = referenceCamera(mark.pitch, mark.fov);
    const feet = new Vector3(x, BODY_Y, z);
    const top = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion).add(feet);
    return Math.abs(top.project(camera).y - feet.clone().project(camera).y);
}

function shownHeight(mark: RoomMark, x: number, z: number): number {
    return worldHeightAt(mark, 1) * span(mark, x, z) / 2;
}

function circleRatio(mark: RoomMark, x: number, z: number): number {
    const camera = referenceCamera(mark.pitch, mark.fov);
    const points: Vector3[] = [];
    for (let i = 0; i < 40; i++) {
        const angle = (i / 40) * Math.PI * 2;
        points.push(new Vector3(x + Math.cos(angle) * 0.28, 0.02, z + Math.sin(angle) * 0.28).project(camera));
    }
    const xs = points.map((point) => point.x);
    const ys = points.map((point) => point.y);
    return (Math.max(...ys) - Math.min(...ys)) / (Math.max(...xs) - Math.min(...xs));
}

const fairyHouse: RoomMark = {
    pitch: 0.6108652381980153,
    fov: 50,
    roomScale: 1,
    corners: [
        { u: 0.12818181818181817, v: 0.7192929292929293 },
        { u: 0.8236363636363636, v: 0.7144444444444444 },
        { u: 0.9490909090909091, v: 0.9471717171717172 },
        { u: 0.02909090909090909, v: 0.9633333333333334 },
    ],
    nearHeight: 0.3865684999755164,
    farHeight: 0.20544943505442992,
};

describe("固定视角透视", () => {
    it("近处和远处身高都对上配置，地面圆保持压扁", () => {
        const mark = { ...fairyHouse, corners: fairyHouse.corners.map((point) => ({ ...point })) };
        fitPerspective(mark, 1);
        const ends = heightEnds(mark, 1);
        expect(ends).not.toBeNull();
        expect(shownHeight(mark, ends!.near.x, ends!.near.z)).toBeCloseTo(mark.nearHeight!, 2);
        expect(shownHeight(mark, ends!.far.x, ends!.far.z)).toBeCloseTo(mark.farHeight!, 2);
        expect(mark.fov).toBeLessThanOrEqual(FOV_MAX);
        const cx = (ends!.near.x + ends!.far.x) / 2;
        const cz = (ends!.near.z + ends!.far.z) / 2;
        expect(circleRatio(mark, cx, cz)).toBeLessThan(1);
        expect(circleRatio(mark, ends!.near.x, ends!.near.z)).toBeLessThan(1);
    });

    it("从近处走到远处时，画面身高只随透视变矮", () => {
        const mark = { ...fairyHouse, corners: fairyHouse.corners.map((point) => ({ ...point })) };
        fitPerspective(mark, 1);
        const ends = heightEnds(mark, 1);
        expect(ends).not.toBeNull();
        let previous = shownHeight(mark, ends!.near.x, ends!.near.z);
        for (let i = 1; i <= 10; i++) {
            const t = i / 10;
            const x = ends!.near.x + (ends!.far.x - ends!.near.x) * t;
            const z = ends!.near.z + (ends!.far.z - ends!.near.z) * t;
            const shown = shownHeight(mark, x, z);
            expect(shown).toBeLessThan(previous);
            previous = shown;
        }
    });
});
