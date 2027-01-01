import { AddEquation, BufferAttribute, BufferGeometry, ClampToEdgeWrapping, CustomBlending, DoubleSide, Matrix4, Mesh, MeshBasicMaterial, OneMinusSrcAlphaFactor, PerspectiveCamera, PlaneGeometry, ShaderMaterial, SrcAlphaFactor, SRGBColorSpace, Texture, Vector2, Vector3, Vector4 } from "three";
import { clampRoomScale, DEFAULT_FIXED_PITCH, DEFAULT_FOV, defaultCorners, FIXED_PITCH_MAX, FIXED_PITCH_MIN, FOV_MAX, FOV_MIN, orderBodyHeights, type ImagePoint, type ImageRect, type SceneNode, type SceneSpawn } from "../types";

/**
 * 标准 1000px BC 立绘窗口在三维世界中的固定高度（单位米）。
 * BC 身高档位 HeightRatio ∈ [0.90, 1.00]（见 Female3DCG.js），满高人物在 1000px 框中占约 900~950px，
 * 故 1.75m 窗高对应人均实际净身高约 1.50m ~ 1.70m。角色世界高度始终固定，远近大小由相机与世界尺度决定。
 */
export const PORTRAIT_H = 1.75;
/** 人物脚底高度。负数往地面里压，鞋子才会踩实。 */
export const BODY_Y = -0.03;

export const FLOOR_D = 6;
/** scale = 1 时的基准机位。实际固定视角会按 worldScale 均匀缩放焦点、机位与世界地面。 */
export const ROOM_RADIUS = 4.5;
export const ROOM_FOCUS_Y = 1.05;
export const BASE_CAMERA_FAR = 80;
export const WORLD_SCALE_MIN = 0.05;
export const WORLD_SCALE_MAX = 40;

export interface RoomMark {
    pitch: number;
    fov: number;
    corners: ImagePoint[];
    /** 旧档房间缩放。只在缺少近远身高时，用来量出画面身高。 */
    roomScale: number;
    /** 固定视角下由近/远视野身高反推的世界与相机缩放因子（相对基准机位）。 */
    worldScale?: number;
    /** 最近角上的标准立绘窗口（1000px = PORTRAIT_H）占背景图高度的比例。 */
    nearHeight?: number;
    /** 最远角上的标准立绘窗口（1000px = PORTRAIT_H）占背景图高度的比例。不能高于最近处。 */
    farHeight?: number;
}

export function pointInPoly(x: number, z: number, poly: { x: number; z: number }[]): boolean {
    let inside = false;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i];
        const b = poly[j];
        const cross = (a.z > z) !== (b.z > z) && x < ((b.x - a.x) * (z - a.z)) / (b.z - a.z + 0) + a.x;
        if (cross) inside = !inside;
    }
    return inside;
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

export function cameraScaleOf(mark: Pick<RoomMark, "worldScale"> | undefined): number {
    if (!mark) return 1;
    if (typeof mark.worldScale === "number" && Number.isFinite(mark.worldScale) && mark.worldScale > 0) {
        return clamp(mark.worldScale, WORLD_SCALE_MIN, WORLD_SCALE_MAX);
    }
    return 1;
}

export function cameraNearFor(scale: number): number {
    const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
    return clamp(0.1 * Math.min(s, 4), 0.05, 0.4);
}

export function cameraFarFor(scale: number): number {
    const s = Number.isFinite(scale) && scale > 0 ? scale : 1;
    return Math.max(BASE_CAMERA_FAR, BASE_CAMERA_FAR * s * 2);
}

export function referencePose(pitch: number, scale = 1): { position: Vector3; focus: Vector3 } {
    const s = Number.isFinite(scale) && scale > 0 ? clamp(scale, WORLD_SCALE_MIN, WORLD_SCALE_MAX) : 1;
    const cp = Math.cos(pitch);
    const sp = Math.sin(pitch);
    const baseCamY = pitch >= 0 ? ROOM_FOCUS_Y + ROOM_RADIUS * sp : ROOM_FOCUS_Y;
    const baseFocusY = baseCamY - ROOM_RADIUS * sp;
    return {
        position: new Vector3(0, baseCamY * s, ROOM_RADIUS * cp * s),
        focus: new Vector3(0, baseFocusY * s, 0),
    };
}

export function referenceCamera(pitch: number, fov: number, scale = 1): PerspectiveCamera {
    const s = Number.isFinite(scale) && scale > 0 ? clamp(scale, WORLD_SCALE_MIN, WORLD_SCALE_MAX) : 1;
    const camera = new PerspectiveCamera(fov, 1, cameraNearFor(s), cameraFarFor(s));
    const pose = referencePose(pitch, s);
    camera.position.copy(pose.position);
    camera.lookAt(pose.focus);
    camera.updateMatrixWorld();
    camera.updateProjectionMatrix();
    return camera;
}

function finitePoint(point: ImagePoint | undefined, fallback: ImagePoint): ImagePoint {
    if (!point || !Number.isFinite(point.u) || !Number.isFinite(point.v)) return fallback;
    return { u: clamp(point.u, -1, 2), v: clamp(point.v, -1, 2) };
}

export function roomMarkOf(node: SceneNode, pitch: number, fov: number): RoomMark {
    const corners = defaultCorners();
    const mark: RoomMark = {
        pitch: Number.isFinite(pitch) ? pitch : DEFAULT_FIXED_PITCH,
        fov: Number.isFinite(fov) ? fov : DEFAULT_FOV,
        roomScale: clampRoomScale(node.roomScale),
        corners: [0, 1, 2, 3].map((index) => finitePoint(node.corners?.[index], corners[index])),
    };
    if (node.kind === "fixedRoom") {
        if (typeof node.nearHeight === "number") mark.nearHeight = node.nearHeight;
        if (typeof node.farHeight === "number") mark.farHeight = node.farHeight;
    }
    return mark;
}

/**
 * 固定角色世界高度为 PORTRAIT_H，由近处和远处视野身高反推相机俯角、视野角与世界尺度：
 * 1) 根据近/远角纵坐标与视野身高比值解析出地平线 NDC 坐标 y_h = cot(fov/2) * tan(pitch)，
 *    优先保持自然视野角并求出对应俯角（越界时再调视野角）。
 * 2) 在该机位姿态下，反算出让角色以固定世界高度 PORTRAIT_H 精确匹配 nearHeight 所需的
 *    世界/相机缩放因子 worldScale（进而决定地面真实米制尺寸与相机矩阵），并对 BODY_Y 做精修。
 */
export function fitPerspective(mark: RoomMark, aspect: number): void {
    const heights = resolvedHeights(mark, aspect);
    mark.nearHeight = heights.near;
    mark.farHeight = heights.far;
    const ordered = heights;
    if (mark.corners.length < 4) {
        mark.worldScale = 1;
        return;
    }
    const fit = imageFit(aspect);
    let nearUv = mark.corners[0];
    let farUv = mark.corners[0];
    for (const point of mark.corners) {
        if (point.v > nearUv.v) nearUv = point;
        if (point.v < farUv.v) farUv = point;
    }
    const yNear = 1 - 2 * (fit.y + nearUv.v * fit.h);
    const yFar = 1 - 2 * (fit.y + farUv.v * fit.h);

    const prefFov = Number.isFinite(mark.fov) ? clamp(mark.fov, FOV_MIN, FOV_MAX) : DEFAULT_FOV;
    let pitch = Number.isFinite(mark.pitch) ? clamp(mark.pitch, FIXED_PITCH_MIN, FIXED_PITCH_MAX) : DEFAULT_FIXED_PITCH;
    let fov = prefFov;

    if (yFar > yNear + 1e-4) {
        if (ordered.near > ordered.far + 1e-4) {
            const yh = (ordered.near * yFar - ordered.far * yNear) / (ordered.near - ordered.far);
            const tanHalf = Math.tan((prefFov * Math.PI) / 360);
            const solvedPitch = Math.atan(yh * tanHalf);
            if (solvedPitch >= FIXED_PITCH_MIN && solvedPitch <= FIXED_PITCH_MAX) {
                pitch = solvedPitch;
                fov = prefFov;
            } else {
                pitch = clamp(solvedPitch, FIXED_PITCH_MIN, FIXED_PITCH_MAX);
                const ratio = Math.abs(yh) > 1e-5 ? Math.tan(pitch) / yh : 0;
                if (ratio > 0) {
                    const solvedFov = (360 / Math.PI) * Math.atan(ratio);
                    fov = clamp(solvedFov, FOV_MIN, FOV_MAX);
                } else {
                    fov = FOV_MAX;
                }
            }
        } else {
            // 近远等高时，尽量抬高地平线让透视最平缓。
            pitch = FIXED_PITCH_MAX;
            fov = FOV_MIN;
        }
        // 确保最远角始终落在地平线下方，避免射线发散到无穷远。
        const minHorizon = yFar + 0.05;
        let f = 1 / Math.tan((fov * Math.PI) / 360);
        if (f * Math.tan(pitch) < minHorizon) {
            const neededPitch = Math.atan(minHorizon / f);
            if (neededPitch <= FIXED_PITCH_MAX) {
                pitch = Math.max(FIXED_PITCH_MIN, neededPitch);
            } else {
                pitch = FIXED_PITCH_MAX;
                const neededFov = (360 / Math.PI) * Math.atan(Math.tan(pitch) / Math.max(minHorizon, 1e-4));
                fov = clamp(neededFov, FOV_MIN, FOV_MAX);
                f = 1 / Math.tan((fov * Math.PI) / 360);
            }
        }
    }

    const f = 1 / Math.tan((fov * Math.PI) / 360);
    const baseCamY = referencePose(pitch, 1).position.y;
    const raySlope = Math.max(f * Math.sin(pitch) - yNear * Math.cos(pitch), 1e-4);
    const targetCamY = (PORTRAIT_H * raySlope) / Math.max(2 * fit.h * ordered.near, 1e-5);
    let scale = clamp(targetCamY / Math.max(baseCamY, 1e-4), WORLD_SCALE_MIN, WORLD_SCALE_MAX);

    // 吸收固定 BODY_Y 压地偏移带来的微小深度差，使近角投影高度精确命中 nearHeight。
    for (let iter = 0; iter < 3; iter++) {
        const cam = referenceCamera(pitch, fov, scale);
        const point = hitFloor(cam, nearUv.u, nearUv.v, fit);
        const span = billboardSpan(cam, point.x, point.z);
        if (!(span > 1e-6)) break;
        const shown = (PORTRAIT_H * span) / (2 * fit.h);
        const next = clamp(scale * (shown / ordered.near), WORLD_SCALE_MIN, WORLD_SCALE_MAX);
        if (Math.abs(next - scale) <= 1e-6 * scale) {
            scale = next;
            break;
        }
        scale = next;
    }

    mark.pitch = pitch;
    mark.fov = fov;
    mark.worldScale = scale;
}

interface ImageFit {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** 原图盖住整个正方形画面，多出来的边在画面外。v 向下。 */
export function imageFit(aspect: number): ImageFit {
    const ratio = Number.isFinite(aspect) && aspect > 0.05 ? aspect : 1;
    if (ratio >= 1) return { x: (1 - ratio) / 2, y: 0, w: ratio, h: 1 };
    const h = 1 / ratio;
    return { x: 0, y: (1 - h) / 2, w: 1, h };
}

function screenOf(u: number, v: number, fit: ImageFit): { u: number; v: number } {
    return { u: fit.x + u * fit.w, v: fit.y + v * fit.h };
}

function rayThrough(camera: PerspectiveCamera, u: number, v: number, fit: ImageFit): { origin: Vector3; dir: Vector3 } {
    const screen = screenOf(u, v, fit);
    const origin = camera.position.clone();
    const dir = new Vector3(screen.u * 2 - 1, 1 - screen.v * 2, 0.5).unproject(camera).sub(origin);
    if (dir.lengthSq() < 1e-8) dir.set(0, -0.2, -1);
    dir.normalize();
    return { origin, dir };
}

function hitFloor(camera: PerspectiveCamera, u: number, v: number, fit: ImageFit): Vector3 {
    const { origin, dir } = rayThrough(camera, u, v, fit);
    const t = -origin.y / dir.y;
    const maxDist = Math.max(200, camera.far * 2);
    if (Number.isFinite(t) && t > camera.near && t < maxDist) return origin.addScaledVector(dir, t);
    const forward = new Vector3();
    camera.getWorldDirection(forward);
    const fallbackDist = Math.max(6, Math.abs(origin.y) * 2);
    const point = origin.addScaledVector(forward, fallbackDist);
    point.y = 0;
    return point;
}

function solveHomography(tl: ImagePoint, tr: ImagePoint, bl: ImagePoint, br: ImagePoint): number[] | null {
    const samples = [
        [0, 0, tl],
        [1, 0, tr],
        [0, 1, bl],
        [1, 1, br],
    ] as const;
    const matrix: number[][] = [];
    const rhs: number[] = [];
    for (const [s, t, point] of samples) {
        matrix.push([s, t, 1, 0, 0, 0, -s * point.u, -t * point.u]);
        rhs.push(point.u);
        matrix.push([0, 0, 0, s, t, 1, -s * point.v, -t * point.v]);
        rhs.push(point.v);
    }
    const rows = matrix.map((row, index) => [...row, rhs[index]]);
    for (let col = 0; col < 8; col++) {
        let pivot = col;
        for (let row = col + 1; row < 8; row++) {
            if (Math.abs(rows[row][col]) > Math.abs(rows[pivot][col])) pivot = row;
        }
        if (Math.abs(rows[pivot][col]) < 1e-8) return null;
        [rows[col], rows[pivot]] = [rows[pivot], rows[col]];
        const scale = rows[col][col];
        for (let c = col; c <= 8; c++) rows[col][c] /= scale;
        for (let row = 0; row < 8; row++) {
            if (row === col) continue;
            const factor = rows[row][col];
            for (let c = col; c <= 8; c++) rows[row][c] -= factor * rows[col][c];
        }
    }
    return rows.map((row) => row[8]);
}

function applyHomography(h: number[], s: number, t: number): ImagePoint | null {
    const w = h[6] * s + h[7] * t + 1;
    if (Math.abs(w) < 1e-6) return null;
    return { u: (h[0] * s + h[1] * t + h[2]) / w, v: (h[3] * s + h[4] * t + h[5]) / w };
}

function faceGrid(tl: ImagePoint, tr: ImagePoint, bl: ImagePoint, br: ImagePoint): ImagePoint[][] {
    const h = solveHomography(tl, tr, bl, br);
    if (!h) return [];
    const lines: ImagePoint[][] = [];
    const divisions = 5;
    const push = (s0: number, t0: number, s1: number, t1: number) => {
        const current: ImagePoint[] = [];
        for (let step = 0; step <= 12; step++) {
            const k = step / 12;
            const point = applyHomography(h, s0 + (s1 - s0) * k, t0 + (t1 - t0) * k);
            const last = current[current.length - 1];
            const runaway = !point || Math.abs(point.u) > 3 || Math.abs(point.v) > 3
                || (last != null && Math.hypot(point.u - last.u, point.v - last.v) > 2.2);
            if (runaway) {
                if (current.length >= 2) lines.push(current.splice(0));
                else current.length = 0;
                continue;
            }
            current.push(point);
        }
        if (current.length >= 2) lines.push(current);
    };
    for (let i = 0; i <= divisions; i++) {
        const t = i / divisions;
        push(t, 0, t, 1);
        push(0, t, 1, t);
    }
    push(0.5, 0, 0.5, 1);
    push(0, 0.5, 1, 0.5);
    return lines;
}

function invertHomography(h: number[]): number[] | null {
    const a = h[0];
    const b = h[1];
    const c = h[2];
    const d = h[3];
    const e = h[4];
    const f = h[5];
    const g = h[6];
    const hh = h[7];
    const i = 1;
    const det = a * (e * i - f * hh) - b * (d * i - f * g) + c * (d * hh - e * g);
    if (Math.abs(det) < 1e-8) return null;
    return [
        (e * i - f * hh) / det, (c * hh - b * i) / det, (b * f - c * e) / det,
        (f * g - d * i) / det, (a * i - c * g) / det, (c * d - a * f) / det,
        (d * hh - e * g) / det, (b * g - a * hh) / det, (a * e - b * d) / det,
    ];
}

function applyInverse(inv: number[], u: number, v: number): { s: number; t: number } | null {
    const w = inv[6] * u + inv[7] * v + inv[8];
    if (Math.abs(w) < 1e-6) return null;
    return { s: (inv[0] * u + inv[1] * v + inv[2]) / w, t: (inv[3] * u + inv[4] * v + inv[5]) / w };
}

function projectGround(camera: PerspectiveCamera, fit: ImageFit, x: number, z: number): ImagePoint | null {
    const ndc = new Vector3(x, 0, z).project(camera);
    if (!Number.isFinite(ndc.x) || !Number.isFinite(ndc.y) || ndc.z < -1 || ndc.z > 1) return null;
    const su = ndc.x * 0.5 + 0.5;
    const sv = -ndc.y * 0.5 + 0.5;
    return { u: (su - fit.x) / fit.w, v: (sv - fit.y) / fit.h };
}

/** 标记时的地面网格：四个角之间的透视格。场景里的矩形要贴这张网。 */
export function roomGrids(mark: RoomMark): { floor: ImagePoint[][]; walls: ImagePoint[][] } {
    const corner = mark.corners;
    if (corner.length < 4) return { floor: [], walls: [] };
    return { floor: faceGrid(corner[0], corner[1], corner[3], corner[2]), walls: [] };
}

/**
 * 同一张地面网格落到 y=0 上。画面上的直线落到地面仍是直线，每段只取两端。
 * 返回 LineSegments 用的点列。
 */
export function floorGridWorld(mark: RoomMark, aspect: number): Vector3[] {
    const frame = gridFrame(mark, aspect);
    if (!frame) return [];
    const points: Vector3[] = [];
    const divisions = 5;
    const push = (s0: number, t0: number, s1: number, t1: number) => {
        const a = worldOnGrid(frame, s0, t0);
        const b = worldOnGrid(frame, s1, t1);
        if (!a || !b) return;
        points.push(a, b);
    };
    for (let i = 0; i <= divisions; i++) {
        const t = i / divisions;
        push(t, 0, t, 1);
        push(0, t, 1, t);
    }
    push(0.5, 0, 0.5, 1);
    push(0, 0.5, 1, 0.5);
    return points;
}

interface GridFrame {
    h: number[];
    inv: number[];
    camera: PerspectiveCamera;
    fit: ImageFit;
}

function gridFrame(mark: RoomMark, aspect: number): GridFrame | null {
    if (mark.corners.length < 4) return null;
    const h = solveHomography(mark.corners[0], mark.corners[1], mark.corners[3], mark.corners[2]);
    const inv = h ? invertHomography(h) : null;
    if (!h || !inv) return null;
    return { h, inv, camera: referenceCamera(mark.pitch, mark.fov, cameraScaleOf(mark)), fit: imageFit(aspect) };
}

function worldOnGrid(frame: GridFrame, s: number, t: number): Vector3 | null {
    const point = applyHomography(frame.h, s, t);
    return point ? hitFloor(frame.camera, point.u, point.v, frame.fit) : null;
}

function stOnGrid(frame: GridFrame, x: number, z: number): { s: number; t: number } | null {
    const uv = projectGround(frame.camera, frame.fit, x, z);
    return uv ? applyInverse(frame.inv, uv.u, uv.v) : null;
}

function billboardSpan(camera: PerspectiveCamera, x: number, z: number): number {
    const feet = new Vector3(x, BODY_Y, z);
    const top = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion).add(feet);
    const foot = feet.clone().project(camera);
    const head = top.project(camera);
    if (foot.z > 1 || head.z > 1 || !Number.isFinite(foot.y) || !Number.isFinite(head.y)) return 0;
    return Math.abs(head.y - foot.y);
}

/** 从地面上的一点，沿网格的横竖方向挪。lx 是横向，lz 是纵深，单位米。 */
export function gridShift(mark: RoomMark, aspect: number, x: number, z: number, yaw: number, lx: number, lz: number): Vector3 | null {
    const frame = gridFrame(mark, aspect);
    if (!frame) return null;
    const st = stOnGrid(frame, x, z);
    if (!st) return null;
    const origin = worldOnGrid(frame, st.s, st.t);
    const towardS = worldOnGrid(frame, st.s + 0.02, st.t);
    const towardT = worldOnGrid(frame, st.s, st.t + 0.02);
    if (!origin || !towardS || !towardT) return null;
    const lenS = towardS.distanceTo(origin) / 0.02;
    const lenT = towardT.distanceTo(origin) / 0.02;
    if (lenS < 1e-4 || lenT < 1e-4) return null;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const alongS = (lx * cos + lz * sin) / lenS;
    const alongT = (-lx * sin + lz * cos) / lenT;
    return worldOnGrid(frame, st.s + alongS, st.t + alongT);
}

/** 包住整块地面网格的入口。朝向对着相机，横排沿网格的左右。 */
export function gridEntrance(mark: RoomMark, aspect: number): SceneSpawn | null {
    const frame = gridFrame(mark, aspect);
    if (!frame) return null;
    const center = worldOnGrid(frame, 0.5, 0.5);
    const towardS = worldOnGrid(frame, 0.52, 0.5);
    const towardT = worldOnGrid(frame, 0.5, 0.52);
    if (!center || !towardS || !towardT) return null;
    const lenS = towardS.distanceTo(center) / 0.02;
    const lenT = towardT.distanceTo(center) / 0.02;
    if (lenS < 1e-4 || lenT < 1e-4) return null;
    return {
        x: center.x,
        y: 0,
        z: center.z,
        rotation: { x: 0, y: Math.PI, z: 0 },
        scale: { x: lenS, y: 1, z: lenT },
    };
}

/** 出生点底面的四个角。按网格的横竖方向落在地面上，投影回去就贴着网格。 */
export function gridFootprint(mark: RoomMark, aspect: number, x: number, z: number, yaw: number, halfX: number, halfZ: number): Vector3[] | null {
    const corners: Vector3[] = [];
    for (const [lx, lz] of [[-halfX, -halfZ], [halfX, -halfZ], [halfX, halfZ], [-halfX, halfZ]] as const) {
        const point = gridShift(mark, aspect, x, z, yaw, lx, lz);
        if (!point) return null;
        corners.push(point);
    }
    return corners;
}

interface CornerStand {
    index: number;
    uv: ImagePoint;
    x: number;
    z: number;
    distance: number;
}

/** 视线方向上的纵深。地面上的直线，这个值也按直线变化，不会中途变近。 */
function viewDepth(camera: PerspectiveCamera, x: number, z: number): number {
    const forward = new Vector3();
    camera.getWorldDirection(forward);
    return (x - camera.position.x) * forward.x
        - camera.position.y * forward.y
        + (z - camera.position.z) * forward.z;
}

function cornerStands(mark: RoomMark, aspect: number): CornerStand[] | null {
    if (mark.corners.length < 4) return null;
    const camera = referenceCamera(mark.pitch, mark.fov, cameraScaleOf(mark));
    const fit = imageFit(aspect);
    const stands: CornerStand[] = [];
    for (let index = 0; index < 4; index++) {
        const uv = mark.corners[index];
        const ground = hitFloor(camera, uv.u, uv.v, fit);
        stands.push({
            index,
            uv,
            x: ground.x,
            z: ground.z,
            distance: viewDepth(camera, ground.x, ground.z),
        });
    }
    return stands;
}

/** 四个角里离相机最近和最远的两个。 */
export function heightEnds(mark: RoomMark, aspect: number): { near: CornerStand; far: CornerStand } | null {
    const stands = cornerStands(mark, aspect);
    if (!stands) return null;
    let near = stands[0];
    let far = stands[0];
    for (const stand of stands) {
        if (stand.distance < near.distance) near = stand;
        if (stand.distance > far.distance) far = stand;
    }
    return { near, far };
}

/** 按固定角色世界高度 PORTRAIT_H 与当前世界尺度，计算某落点上的标准立绘窗口画面身高。 */
function projectedImageHeight(mark: RoomMark, aspect: number, x: number, z: number): number {
    const fit = imageFit(aspect);
    const camera = referenceCamera(mark.pitch, mark.fov, cameraScaleOf(mark));
    const span = billboardSpan(camera, x, z);
    if (span < 1e-5) return 0.2;
    return PORTRAIT_H * span / (2 * fit.h);
}

/** 旧档没有近远身高时，按保存的俯角、视野和 roomScale 量出当时的画面身高。 */
function legacyHeights(mark: RoomMark, aspect: number): { near: number; far: number } {
    const probe: RoomMark = {
        ...mark,
        worldScale: clampRoomScale(mark.roomScale),
        corners: mark.corners.map((point) => ({ ...point })),
    };
    const ends = heightEnds(probe, aspect);
    if (!ends) return orderBodyHeights(0.42, 0.28);
    return orderBodyHeights(
        projectedImageHeight(probe, aspect, ends.near.x, ends.near.z),
        projectedImageHeight(probe, aspect, ends.far.x, ends.far.z),
    );
}

/** 最近、最远两处的画面身高。没写时，先按旧档 roomScale 量成同一套画面约束。 */
export function resolvedHeights(mark: RoomMark, aspect: number): { near: number; far: number } {
    if (typeof mark.nearHeight === "number" && typeof mark.farHeight === "number") {
        return orderBodyHeights(mark.nearHeight, mark.farHeight);
    }
    return legacyHeights(mark, aspect);
}

/** 固定视角里立绘窗口的世界高度。始终恒定为 PORTRAIT_H（1.75m），远近大小与房间尺度全部由相机矩阵和世界大小承担。 */
export function worldHeightAt(): number {
    return PORTRAIT_H;
}


/** 地面四边：左上、右上、右下、左下。 */
export function floorOutline(mark: RoomMark): ImagePoint[] {
    if (mark.corners.length < 4) return [];
    return mark.corners.map((point) => ({ u: point.u, v: point.v }));
}

export interface BackdropLock {
    pitch: number;
    fov: number;
    scale: number;
    fit: ImageFit;
}

export interface FilmFrame {
    /** 1 是整幅配置画面，更小就是放大。 */
    zoom: number;
    /** 屏幕中心对应配置画面里的位置。 */
    x: number;
    y: number;
}

export function filmBounds(fit: ImageFit): { minX: number; maxX: number; minY: number; maxY: number } {
    return {
        minX: fit.x * 2 - 1,
        maxX: (fit.x + fit.w) * 2 - 1,
        maxY: 1 - 2 * fit.y,
        minY: 1 - 2 * (fit.y + fit.h),
    };
}

/** 把取景中心限制在背景里面。 */
export function filmWindow(lock: BackdropLock, x: number, y: number, zoom: number): FilmFrame {
    const span = clamp(zoom, 0.28, 1);
    const bounds = filmBounds(lock.fit);
    return {
        zoom: span,
        x: clamp(x, bounds.minX + span, bounds.maxX - span),
        y: clamp(y, bounds.minY + span, bounds.maxY - span),
    };
}

/** 把一名角色放大到接近满屏。取景仍停在背景里面。 */
export function filmFocus(lock: BackdropLock, x: number, z: number, height: number): FilmFrame {
    const camera = referenceCamera(lock.pitch, lock.fov, lock.scale);
    const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const footPos = new Vector3(x, BODY_Y, z);
    const feet = footPos.clone().project(camera);
    const head = footPos.clone().addScaledVector(up, Math.max(height, 0.2)).project(camera);
    let cx = 0;
    let cy = 0;
    let spanY = 0.45;
    if (Number.isFinite(feet.x) && feet.z <= 1) {
        cx = feet.x;
        cy = feet.y;
        if (Number.isFinite(head.x) && head.z <= 1) {
            cx = (feet.x + head.x) / 2;
            cy = (feet.y + head.y) / 2;
            spanY = Math.max(0.08, Math.abs(head.y - feet.y));
        }
    }
    const zoom = clamp(spanY / 1.7, 0.08, 1);
    const bounds = filmBounds(lock.fit);
    return {
        zoom,
        x: clamp(cx, bounds.minX + zoom, bounds.maxX - zoom),
        y: clamp(cy, bounds.minY + zoom, bounds.maxY - zoom),
    };
}

/** 在配置好的那张画面上取一块，对准角色。取景不会伸出背景。 */
export function filmFrame(lock: BackdropLock, x: number, z: number, height: number, zoom: number): FilmFrame {
    const span = clamp(zoom, 0.28, 1);
    const camera = referenceCamera(lock.pitch, lock.fov, lock.scale);
    const up = new Vector3(0, 1, 0).applyQuaternion(camera.quaternion);
    const footPos = new Vector3(x, BODY_Y, z);
    const feet = footPos.clone().project(camera);
    const head = footPos.clone().addScaledVector(up, Math.max(height, 0.2)).project(camera);
    let cx = 0;
    let cy = 0;
    if (Number.isFinite(feet.x) && feet.z <= 1) {
        cx = feet.x;
        cy = feet.y;
        if (Number.isFinite(head.x) && head.z <= 1) {
            cx = (feet.x + head.x) / 2;
            cy = (feet.y + head.y) / 2;
        }
    }
    const bounds = filmBounds(lock.fit);
    return {
        zoom: span,
        x: clamp(cx, bounds.minX + span, bounds.maxX - span),
        y: clamp(cy, bounds.minY + span, bounds.maxY - span),
    };
}

/** 背景按配置画面取样。放大时从原图取更小的一块，不把画好的画面拉大。 */
export function syncBackdrop(mesh: Mesh, play: PerspectiveCamera): void {
    const material = mesh.material;
    if (!(material instanceof ShaderMaterial)) return;
    const lock = mesh.userData.lock as BackdropLock | undefined;
    if (!lock) return;
    const locked = Boolean(play.userData.filmLocked);
    material.uniforms.uLocked.value = locked ? 1 : 0;
    const film = play.userData.film as FilmFrame | undefined;
    material.uniforms.uZoom.value = film?.zoom ?? 1;
    const center = material.uniforms.uCenter.value as Vector2;
    center.set(film?.x ?? 0, film?.y ?? 0);
    const focus = material.uniforms.uFocus?.value as Vector3 | undefined;
    const point = play.userData.focusPoint as Vector3 | undefined;
    if (focus && point) focus.copy(point);
    const distance = material.uniforms.uDistance;
    if (distance) distance.value = typeof mesh.userData.distance === "number" ? mesh.userData.distance : 0;
    if (!locked) {
        const ref = referenceCamera(lock.pitch, lock.fov, lock.scale);
        const refMatrix = material.uniforms.uRefMatrix.value as Matrix4;
        refMatrix.multiplyMatrices(ref.projectionMatrix, ref.matrixWorldInverse);
        play.updateMatrixWorld();
        const inv = material.uniforms.uInvMatrix.value as Matrix4;
        inv.multiplyMatrices(play.projectionMatrix, play.matrixWorldInverse);
        inv.invert();
    }
    const fit = material.uniforms.uFit.value as Vector4;
    fit.set(lock.fit.x, lock.fit.y, lock.fit.w, lock.fit.h);
    const resolution = material.uniforms.uResolution.value as Vector2;
    const canvas = play.userData.viewSize as { width: number; height: number } | undefined;
    if (canvas) resolution.set(canvas.width, canvas.height);
    placeBackdrop(mesh, play, lock, locked);
}

/** 房间背景板的默认片段着色器。顶点已经带好图片坐标，这里只取样。 */
export const BACKDROP_FRAGMENT = `uniform sampler2D uMap;
varying vec2 vUv;
void main() {
    gl_FragColor = linearToOutputTexel(texture2D(uMap, vUv));
}`;

const _focusView = new Vector3();
const _floorHit = new Vector3();
const _clip = new Vector4();

/** 把取景写进四个顶点。position.xy 是裁剪坐标，position.z 是 w；uv 是原图坐标。 */
function placeBackdrop(mesh: Mesh, play: PerspectiveCamera, lock: BackdropLock, locked: boolean): void {
    const position = mesh.geometry.getAttribute("position") as BufferAttribute;
    const uv = mesh.geometry.getAttribute("uv") as BufferAttribute;
    if (locked) {
        const film = play.userData.film as FilmFrame | undefined;
        const zoom = Math.max(film?.zoom ?? 1, 1e-4);
        const distance = typeof mesh.userData.distance === "number" ? mesh.userData.distance : 0;
        let follow = 1;
        const focus = play.userData.focusPoint as Vector3 | undefined;
        if (distance > 0 && focus) {
            _focusView.copy(focus).applyMatrix4(play.matrixWorldInverse);
            follow = clamp(Math.max(-_focusView.z, 0.05) / distance, 0, 1);
        }
        placeLockedPlate(mesh, position, uv, lock.fit, zoom, (film?.x ?? 0) * follow, (film?.y ?? 0) * follow);
        return;
    }
    const ref = referenceCamera(lock.pitch, lock.fov, lock.scale);
    const corners: [number, number][] = [[0, 0], [1, 0], [0, 1], [1, 1]];
    mesh.visible = true;
    corners.forEach(([u, v], index) => {
        _floorHit.copy(hitFloor(ref, u, v, lock.fit));
        _clip.set(_floorHit.x, _floorHit.y, _floorHit.z, 1).applyMatrix4(play.matrixWorldInverse).applyMatrix4(play.projectionMatrix);
        position.setXYZ(index, _clip.x, _clip.y, _clip.w);
        uv.setXY(index, u, 1 - v);
    });
    position.needsUpdate = true;
    uv.needsUpdate = true;
}

function placeLockedPlate(mesh: Mesh, position: BufferAttribute, uv: BufferAttribute, fit: ImageFit, zoom: number, ox: number, oy: number): void {
    if (fit.w < 1e-4 || fit.h < 1e-4) {
        mesh.visible = false;
        return;
    }
    const a = imageToNdc(0, 0, fit, zoom, ox, oy);
    const b = imageToNdc(1, 1, fit, zoom, ox, oy);
    const minX = clamp(Math.min(a.x, b.x), -1, 1);
    const maxX = clamp(Math.max(a.x, b.x), -1, 1);
    const minY = clamp(Math.min(a.y, b.y), -1, 1);
    const maxY = clamp(Math.max(a.y, b.y), -1, 1);
    if (maxX - minX < 1e-4 || maxY - minY < 1e-4) {
        mesh.visible = false;
        return;
    }
    mesh.visible = true;
    const corners: [number, number][] = [[minX, maxY], [maxX, maxY], [minX, minY], [maxX, minY]];
    corners.forEach(([x, y], index) => {
        const image = ndcToImage(x, y, fit, zoom, ox, oy);
        position.setXYZ(index, x, y, 1);
        uv.setXY(index, image.u, 1 - image.v);
    });
    position.needsUpdate = true;
    uv.needsUpdate = true;
}

function imageToNdc(u: number, v: number, fit: ImageFit, zoom: number, ox: number, oy: number): { x: number; y: number } {
    const screenX = fit.x + u * fit.w;
    const screenY = fit.y + v * fit.h;
    return {
        x: (screenX * 2 - 1 - ox) / zoom,
        y: (1 - screenY * 2 - oy) / zoom,
    };
}

function ndcToImage(x: number, y: number, fit: ImageFit, zoom: number, ox: number, oy: number): { u: number; v: number } {
    const screenX = (x * zoom + ox) * 0.5 + 0.5;
    const screenY = 0.5 - (y * zoom + oy) * 0.5;
    return { u: (screenX - fit.x) / fit.w, v: (screenY - fit.y) / fit.h };
}

function backdropMesh(texture: Texture, camera: PerspectiveCamera, fit: ImageFit, pitch: number, scale: number): Mesh {
    const material = new ShaderMaterial({
        uniforms: {
            uMap: { value: texture },
            uLocked: { value: 1 },
            uZoom: { value: 1 },
            uCenter: { value: new Vector2() },
            uFocus: { value: new Vector3() },
            uDistance: { value: 0 },
            uRefMatrix: { value: new Matrix4() },
            uInvMatrix: { value: new Matrix4() },
            uFit: { value: new Vector4(fit.x, fit.y, fit.w, fit.h) },
            uResolution: { value: new Vector2(1000, 1000) },
            uTime: { value: 0 },
            uClock: { value: 0 },
            uDate: { value: new Vector3() },
        },
        depthTest: false,
        depthWrite: false,
        side: DoubleSide,
        toneMapped: false,
        blending: CustomBlending,
        blendEquation: AddEquation,
        blendSrc: SrcAlphaFactor,
        blendDst: OneMinusSrcAlphaFactor,
        premultipliedAlpha: false,
        vertexShader: `
            varying vec2 vUv;
            void main() {
                vUv = uv;
                float w = max(position.z, 0.0001);
                gl_Position = vec4(position.xy, 0.9999 * w, w);
            }
        `,
        fragmentShader: BACKDROP_FRAGMENT,
    });
    const mesh = new Mesh(new PlaneGeometry(2, 2), material);
    const position = mesh.geometry.getAttribute("position") as BufferAttribute;
    for (let i = 0; i < position.count; i++) position.setZ(i, 1);
    mesh.name = "backdrop";
    mesh.frustumCulled = false;
    mesh.renderOrder = -100;
    mesh.raycast = () => {};
    mesh.userData.backdrop = true;
    mesh.userData.distance = 0;
    mesh.userData.lock = { pitch, fov: camera.fov, scale, fit: { x: fit.x, y: fit.y, w: fit.w, h: fit.h } } satisfies BackdropLock;
    return mesh;
}

/** 窗户后面的远景。距离是离相机多少米，着色器按固定机位到焦点的距离来比。 */
export function farBackdrop(texture: Texture, distance: number, pitch: number, fov: number, scale = 1): Mesh {
    texture.colorSpace = SRGBColorSpace;
    texture.flipY = true;
    texture.wrapS = ClampToEdgeWrapping;
    texture.wrapT = ClampToEdgeWrapping;
    const image = texture.image as { width?: number; height?: number } | undefined;
    const aspect = image && image.width && image.height ? image.width / image.height : 1;
    const camera = referenceCamera(pitch, fov, scale);
    const mesh = backdropMesh(texture, camera, imageFit(aspect), pitch, scale);
    mesh.renderOrder = -200;
    mesh.userData.farPlate = true;
    mesh.userData.distance = distance;
    return mesh;
}

function groundMesh(points: Vector3[], mark: RoomMark, aspect: number): Mesh {
    const position = new Float32Array(12);
    points.forEach((point, index) => {
        position[index * 3] = point.x;
        position[index * 3 + 1] = 0;
        position[index * 3 + 2] = point.z;
    });
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(position, 3));
    geo.setIndex([0, 3, 1, 1, 3, 2]);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new Mesh(geo, new MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
        side: DoubleSide,
    }));
    mesh.name = "floor";
    mesh.userData.role = "ground";
    mesh.userData.floorLoop = points.map((point) => ({ x: point.x, z: point.z }));
    mesh.userData.groundMark = mark;
    mesh.userData.imageAspect = aspect;
    let minX = Infinity;
    let maxX = -Infinity;
    for (const point of points) {
        minX = Math.min(minX, point.x);
        maxX = Math.max(maxX, point.x);
    }
    const half = Number.isFinite(maxX - minX) ? (maxX - minX) / 2 : 2;
    mesh.userData.roomLimit = clamp(Math.min(0.4, Math.max(0.2, half) * 0.2), 0.05, 0.4);
    return mesh;
}

function blockVolume(rect: ImageRect, camera: PerspectiveCamera, fit: ImageFit): Mesh | null {
    const u0 = clamp(rect.u, 0, 1);
    const v0 = clamp(rect.v, 0, 1);
    const u1 = clamp(rect.u + rect.w, 0, 1);
    const v1 = clamp(rect.v + rect.h, 0, 1);
    if (u1 - u0 < 0.01 || v1 - v0 < 0.01) return null;
    const samples = [
        [u0, v0],
        [u1, v0],
        [u1, v1],
        [u0, v1],
    ].map(([u, v]) => hitFloor(camera, u, v, fit));
    const height = 1.1;
    const positions = new Float32Array(24);
    samples.forEach((point, index) => {
        positions[index * 3] = point.x;
        positions[index * 3 + 1] = 0;
        positions[index * 3 + 2] = point.z;
        positions[12 + index * 3] = point.x;
        positions[13 + index * 3] = height;
        positions[14 + index * 3] = point.z;
    });
    const indices: number[] = [];
    for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        indices.push(i, j, i + 4, j, j + 4, i + 4);
    }
    indices.push(4, 5, 6, 4, 6, 7);
    const geo = new BufferGeometry();
    geo.setAttribute("position", new BufferAttribute(positions, 3));
    geo.setIndex(indices);
    geo.computeVertexNormals();
    geo.computeBoundingSphere();
    const mesh = new Mesh(geo, new MeshBasicMaterial({
        transparent: true,
        opacity: 0,
        depthWrite: false,
        colorWrite: false,
        side: DoubleSide,
    }));
    mesh.name = "block";
    mesh.userData.role = "wall";
    mesh.userData.block = true;
    return mesh;
}

const FOLDED_W = 6;
const FOLDED_H = 3;

/** 房间盒的远处墙面：左上、左下、右上、右下。 */
export function farWallCorners(): ImagePoint[] {
    return [
        { u: 0.32, v: 0.18 },
        { u: 0.24, v: 0.58 },
        { u: 0.68, v: 0.18 },
        { u: 0.76, v: 0.58 },
    ];
}

function clampImagePoint(point: ImagePoint): ImagePoint {
    return { u: clamp(point.u, 0, 1), v: clamp(point.v, 0, 1) };
}

function extendEdge(from: ImagePoint, toward: ImagePoint, scale: number): ImagePoint {
    return clampImagePoint({
        u: from.u + (toward.u - from.u) * scale,
        v: from.v + (toward.v - from.v) * scale,
    });
}

interface FoldedCorner {
    x: number;
    y: number;
    z: number;
    u: number;
    v: number;
}

/** PlaneGeometry 的四个顶点：0 左上、1 右上、2 左下、3 右下。 */
function foldedQuad(name: string, verts: [FoldedCorner, FoldedCorner, FoldedCorner, FoldedCorner], texture: Texture, role: "ground" | "wall"): Mesh {
    const geo = new PlaneGeometry(1, 1, 1, 1);
    const pos = geo.attributes.position;
    const uv = geo.attributes.uv;
    verts.forEach((point, index) => {
        pos.setXYZ(index, point.x, point.y, point.z);
        uv.setXY(index, point.u, 1 - point.v);
    });
    pos.needsUpdate = true;
    uv.needsUpdate = true;
    geo.computeVertexNormals();
    const mesh = new Mesh(geo, new MeshBasicMaterial({
        map: texture,
        side: DoubleSide,
        transparent: true,
        depthWrite: false,
    }));
    mesh.name = name;
    mesh.renderOrder = -50;
    mesh.userData.role = role;
    return mesh;
}

/** 自由视角的房间盒：四个点是远处墙面，地板和天花板顺着左右边延伸，近边开口。 */
function buildFoldedRoom(node: SceneNode, texture: Texture): Mesh[] {
    texture.colorSpace = SRGBColorSpace;
    texture.flipY = true;
    const source = node.corners?.length === 4 ? node.corners : farWallCorners();
    const [topLeft, bottomLeft, topRight, bottomRight] = source;
    const nearLeftUv = extendEdge(topLeft, bottomLeft, 2);
    const nearRightUv = extendEdge(topRight, bottomRight, 2);
    const ceilLeftUv = extendEdge(bottomLeft, topLeft, 2);
    const ceilRightUv = extendEdge(bottomRight, topRight, 2);
    const halfW = FOLDED_W / 2;
    const halfD = FLOOR_D / 2;
    const at = (x: number, y: number, z: number, uv: ImagePoint): FoldedCorner => ({ x, y, z, u: uv.u, v: uv.v });
    const nearL = { x: -halfW, z: halfD };
    const nearR = { x: halfW, z: halfD };
    const farL = { x: -halfW, z: -halfD };
    const farR = { x: halfW, z: -halfD };
    const meshes = [
        foldedQuad("floor", [
            at(nearL.x, 0, nearL.z, nearLeftUv),
            at(nearR.x, 0, nearR.z, nearRightUv),
            at(farL.x, 0, farL.z, bottomLeft),
            at(farR.x, 0, farR.z, bottomRight),
        ], texture, "ground"),
        foldedQuad("left", [
            at(nearL.x, 0, nearL.z, nearLeftUv),
            at(farL.x, 0, farL.z, bottomLeft),
            at(nearL.x, FOLDED_H, nearL.z, ceilLeftUv),
            at(farL.x, FOLDED_H, farL.z, topLeft),
        ], texture, "wall"),
        foldedQuad("right", [
            at(farR.x, 0, farR.z, bottomRight),
            at(nearR.x, 0, nearR.z, nearRightUv),
            at(farR.x, FOLDED_H, farR.z, topRight),
            at(nearR.x, FOLDED_H, nearR.z, ceilRightUv),
        ], texture, "wall"),
        foldedQuad("back", [
            at(farL.x, 0, farL.z, bottomLeft),
            at(farR.x, 0, farR.z, bottomRight),
            at(farL.x, FOLDED_H, farL.z, topLeft),
            at(farR.x, FOLDED_H, farR.z, topRight),
        ], texture, "wall"),
        foldedQuad("ceiling", [
            at(nearL.x, FOLDED_H, nearL.z, ceilLeftUv),
            at(nearR.x, FOLDED_H, nearR.z, ceilRightUv),
            at(farL.x, FOLDED_H, farL.z, topLeft),
            at(farR.x, FOLDED_H, farR.z, topRight),
        ], texture, "wall"),
    ];
    if (node.frontClosed) {
        const front = new Mesh(
            new PlaneGeometry(FOLDED_W, FOLDED_H),
            new MeshBasicMaterial({ color: node.frontColor || "#d9d3c7", side: DoubleSide }),
        );
        front.position.set(0, FOLDED_H / 2, FLOOR_D / 2);
        front.userData.role = "wall";
        meshes.push(front);
    }
    return meshes;
}

/** 固定视角画房间背景。四个角只生成可走的地面。自由视角的房间盒走折面。 */
export function buildRoomBox(node: SceneNode, texture: Texture, pitch: number, fov: number): Mesh[] {
    if (node.kind === "roomBox") return buildFoldedRoom(node, texture);
    texture.colorSpace = SRGBColorSpace;
    texture.flipY = true;
    const image = texture.image as { width?: number; height?: number } | undefined;
    const aspect = image && image.width && image.height ? image.width / image.height : 1;
    const fit = imageFit(aspect);
    const mark = roomMarkOf(node, pitch, fov);
    fitPerspective(mark, aspect);
    const scale = cameraScaleOf(mark);
    const camera = referenceCamera(mark.pitch, mark.fov, scale);
    const floor = mark.corners.map((point) => hitFloor(camera, point.u, point.v, fit));
    const meshes = [backdropMesh(texture, camera, fit, mark.pitch, scale), groundMesh(floor, mark, aspect)];
    for (const rect of node.blocks ?? []) {
        const block = blockVolume(rect, camera, fit);
        if (block) meshes.push(block);
    }
    return meshes;
}
