import { describe, expect, it } from "vitest";
import { PerspectiveCamera, Vector3 } from "three";
import { BODY_Y, cameraScaleOf, fitPerspective, heightEnds, PORTRAIT_H, referenceCamera, resolvedHeights, worldHeightAt, type RoomMark } from "./roomBox";
import { PORTRAIT_CANVAS_H, PORTRAIT_CANVAS_W, portraitWorldSize } from "./portraitDraw";
import { FOV_MAX, FOV_MIN } from "../types";

function span(mark: RoomMark, x: number, z: number): number {
    const camera: PerspectiveCamera = referenceCamera(mark.pitch, mark.fov, cameraScaleOf(mark));
    const feet = new Vector3(x, BODY_Y, z);
    const top = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion).add(feet);
    return Math.abs(top.project(camera).y - feet.clone().project(camera).y);
}

function shownHeight(mark: RoomMark, x: number, z: number, aspect = 1): number {
    const fitH = aspect >= 1 ? 1 : 1 / aspect;
    return PORTRAIT_H * span(mark, x, z) / (2 * fitH);
}

function circleRatio(mark: RoomMark, x: number, z: number): number {
    const camera = referenceCamera(mark.pitch, mark.fov, cameraScaleOf(mark));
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

function cloneMark(source: RoomMark, patch?: Partial<RoomMark>): RoomMark {
    return {
        ...source,
        ...patch,
        corners: source.corners.map((point) => ({ ...point })),
    };
}

describe("固定视角透视与固定角色世界高度", () => {
    it("角色世界高度始终固定为 PORTRAIT_H，近处和远处视野身高都精确命中且地面圆保持压扁", () => {
        const mark = cloneMark(fairyHouse);
        fitPerspective(mark, 1);
        const ends = heightEnds(mark, 1);
        expect(ends).not.toBeNull();
        expect(worldHeightAt()).toBe(PORTRAIT_H);
        expect(shownHeight(mark, ends!.near.x, ends!.near.z)).toBeCloseTo(mark.nearHeight!, 3);
        expect(shownHeight(mark, ends!.far.x, ends!.far.z)).toBeCloseTo(mark.farHeight!, 3);
        expect(mark.fov).toBeGreaterThanOrEqual(FOV_MIN);
        expect(mark.fov).toBeLessThanOrEqual(FOV_MAX);
        const cx = (ends!.near.x + ends!.far.x) / 2;
        const cz = (ends!.near.z + ends!.far.z) / 2;
        expect(circleRatio(mark, cx, cz)).toBeLessThan(1);
        expect(circleRatio(mark, ends!.near.x, ends!.near.z)).toBeLessThan(1);
    });

    it("从近处走到远处时，角色保持固定世界高度且画面身高严格按透视单调变矮", () => {
        const mark = cloneMark(fairyHouse);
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

    it("不同视野身高只改变世界大小与相机尺度，不改变角色世界高度，且超大场景不被远裁面裁切", () => {
        const smallRoom = cloneMark(fairyHouse, { nearHeight: 0.72, farHeight: 0.36 });
        const mediumRoom = cloneMark(fairyHouse, { nearHeight: 0.36, farHeight: 0.18 });
        const hugeHall = cloneMark(fairyHouse, { nearHeight: 0.10, farHeight: 0.05 });

        fitPerspective(smallRoom, 1);
        fitPerspective(mediumRoom, 1);
        fitPerspective(hugeHall, 1);

        const smallEnds = heightEnds(smallRoom, 1)!;
        const mediumEnds = heightEnds(mediumRoom, 1)!;
        const hugeEnds = heightEnds(hugeHall, 1)!;

        // 角色世界高度恒定，视野身高减半则世界深度精确翻倍
        const depthOf = (ends: NonNullable<ReturnType<typeof heightEnds>>) =>
            Math.hypot(ends.far.x - ends.near.x, ends.far.z - ends.near.z);
        expect(cameraScaleOf(mediumRoom) / cameraScaleOf(smallRoom)).toBeCloseTo(2, 1);
        expect(depthOf(mediumEnds) / depthOf(smallEnds)).toBeCloseTo(2, 1);
        expect(depthOf(hugeEnds)).toBeGreaterThan(depthOf(mediumEnds) * 3);

        // 三种尺度下近远角都精确匹配配置身高
        for (const [m, e] of [[smallRoom, smallEnds], [mediumRoom, mediumEnds], [hugeHall, hugeEnds]] as const) {
            expect(shownHeight(m, e.near.x, e.near.z)).toBeCloseTo(m.nearHeight!, 3);
            expect(shownHeight(m, e.far.x, e.far.z)).toBeCloseTo(m.farHeight!, 3);
        }

        // 超大广场远角必须在相机远裁面内（ndc.z < 1）
        const hugeCam = referenceCamera(hugeHall.pitch, hugeHall.fov, cameraScaleOf(hugeHall));
        const farProj = new Vector3(hugeEnds.far.x, 0, hugeEnds.far.z).project(hugeCam);
        expect(farProj.z).toBeLessThan(1);
        expect(farProj.z).toBeGreaterThan(-1);
    });

    it("非正方形宽屏背景图下近远视野身高依然精确匹配", () => {
        const aspect = 16 / 9;
        const mark = cloneMark(fairyHouse, { nearHeight: 0.44, farHeight: 0.22 });
        fitPerspective(mark, aspect);
        const ends = heightEnds(mark, aspect)!;
        expect(shownHeight(mark, ends.near.x, ends.near.z, aspect)).toBeCloseTo(0.44, 3);
        expect(shownHeight(mark, ends.far.x, ends.far.z, aspect)).toBeCloseTo(0.22, 3);
    });

    it("低机位微仰角场景（地平线在画面中线以下）相机仍离地为正且近远透视准确", () => {
        const mark = cloneMark(fairyHouse, { nearHeight: 0.60, farHeight: 0.20 });
        fitPerspective(mark, 1);
        expect(mark.pitch).toBeLessThan(0);
        const cam = referenceCamera(mark.pitch, mark.fov, cameraScaleOf(mark));
        expect(cam.position.y).toBeGreaterThan(0);
        const ends = heightEnds(mark, 1)!;
        expect(shownHeight(mark, ends.near.x, ends.near.z)).toBeCloseTo(0.60, 3);
        expect(shownHeight(mark, ends.far.x, ends.far.z)).toBeCloseTo(0.20, 3);
        expect(new Vector3(ends.far.x, 0, ends.far.z).project(cam).z).toBeLessThan(1);
    });

    it("旧档仅有 roomScale 时，先量成近远画面身高，再走同一套固定身高透视", () => {
        const legacy: RoomMark = {
            pitch: 35 * Math.PI / 180,
            fov: 50,
            roomScale: 2,
            corners: fairyHouse.corners.map((p) => ({ ...p })),
        };
        const base: RoomMark = {
            pitch: 35 * Math.PI / 180,
            fov: 50,
            roomScale: 1,
            corners: fairyHouse.corners.map((p) => ({ ...p })),
        };
        const legacySeed = resolvedHeights(legacy, 1);
        const baseSeed = resolvedHeights(base, 1);
        expect(legacySeed.near / baseSeed.near).toBeCloseTo(0.5, 2);
        expect(legacySeed.far / baseSeed.far).toBeCloseTo(0.5, 2);
        fitPerspective(legacy, 1);
        fitPerspective(base, 1);
        expect(legacy.nearHeight).toBeCloseTo(legacySeed.near, 5);
        expect(legacy.farHeight).toBeCloseTo(legacySeed.far, 5);
        const legacyEnds = heightEnds(legacy, 1)!;
        const baseEnds = heightEnds(base, 1)!;
        expect(shownHeight(legacy, legacyEnds.near.x, legacyEnds.near.z)).toBeCloseTo(legacy.nearHeight!, 3);
        expect(shownHeight(legacy, legacyEnds.far.x, legacyEnds.far.z)).toBeCloseTo(legacy.farHeight!, 3);
        expect(shownHeight(base, baseEnds.near.x, baseEnds.near.z)).toBeCloseTo(base.nearHeight!, 3);
        expect(cameraScaleOf(legacy)).toBeGreaterThan(cameraScaleOf(base));
    });

    it("第三方插件修改画布宽度或高度时，像素到米的物理比例尺保持恒定", () => {
        const vanilla = portraitWorldSize(PORTRAIT_CANVAS_W, PORTRAIT_CANVAS_H, PORTRAIT_H);
        // 例如 echo-clothing-ext 将画布扩宽为 1000x1000
        const widened = portraitWorldSize(1000, PORTRAIT_CANVAS_H, PORTRAIT_H);
        // 若有插件同时纵向扩展画布为 1000x1200
        const taller = portraitWorldSize(1000, 1200, PORTRAIT_H);

        expect(vanilla.height).toBeCloseTo(PORTRAIT_H, 6);
        expect(vanilla.width).toBeCloseTo(PORTRAIT_H * 0.5, 6);
        expect(widened.height).toBeCloseTo(PORTRAIT_H, 6);
        expect(widened.width).toBeCloseTo(PORTRAIT_H, 6);
        expect(taller.height / 1200).toBeCloseTo(PORTRAIT_H / PORTRAIT_CANVAS_H, 6);
        expect(taller.width / 1000).toBeCloseTo(PORTRAIT_H / PORTRAIT_CANVAS_H, 6);
    });
});
