import { FlatBoard } from "../editor/flatBoard";
import type { SceneData, SceneNode } from "../types";
import { modeOf } from "./modes";
import { paintOfficialBackground } from "./flatPlay";
import { flatWorld } from "../document/transform";

declare function RectMakeRect(x: number, y: number, w: number, h: number): { x: number; y: number; w: number; h: number };
declare function RectFitIntoRect(source: { x: number; y: number; w: number; h: number }, dest: { x: number; y: number; w: number; h: number }, mode: number): [[number, number, number, number], [number, number, number, number]];
declare const DrawingResizeMode: { FillOriginalRatio: number };
declare const MainCanvas: CanvasRenderingContext2D;

interface FlatPlace {
    x: number;
    y: number;
    w: number;
    h: number;
    rotation: number;
}

/**
 * 2D 的唯一呈现。播放和编辑都向它要同一张整图：
 * 播放把这张图按原作背景铺进左侧，编辑把这张图放进整图句柄框。
 */
export class FlatView {
    private readonly board: FlatBoard;
    /** 超过一排人时原作每排各画一次背景，这里按排记下每次的铺法。 */
    private hoverMaps: FitMap[] = [];

    constructor(
        private readonly picture: (scene: SceneData) => CanvasImageSource | null,
        private readonly grade: (scene: SceneData, source: CanvasImageSource | null) => CanvasImageSource | null,
        actions: {
            select(id: string | null): void;
            apply(id: string, place: FlatPlace): void;
            begin?(): void;
            end?(): void;
            refuse?(): void;
            pickable?(id: string): boolean;
        },
    ) {
        this.board = new FlatBoard(actions);
    }

    setLocked(locked: boolean): void {
        this.board.setLocked(locked);
    }

    /** 播放时换掉原作背景。编辑时整图已经盖在上面，这里不再画第二遍。 */
    paintBackground(scene: SceneData, editing: boolean, bounds: unknown, opts: unknown): boolean {
        if (editing || !modeOf(scene.mode).flatEdit) return false;
        const rect = bounds as { x?: number; y?: number; w?: number; h?: number } | null;
        if (!rect || !Number.isFinite(rect.x) || !Number.isFinite(rect.y) || !Number.isFinite(rect.w) || !Number.isFinite(rect.h)) return false;
        const sheet = scene.nodes.find((node) => node.kind === "sheet" && node.url.trim());
        if (!sheet) return false;
        const options = (opts ?? {}) as {
            inverted?: boolean;
            blur?: number;
            darken?: number;
            tints?: { r: number; g: number; b: number; a: number }[];
            sizeMode?: number;
        };
        const frame = { x: rect.x ?? 0, y: rect.y ?? 0, w: rect.w ?? 0, h: rect.h ?? 0 };
        const picture = (options.darken ?? 1) > 0 ? this.picture(scene) : null;
        // 同一帧里各排自上而下画；纵坐标不再增大，说明是新的一帧。
        const last = this.hoverMaps[this.hoverMaps.length - 1];
        if (!last || frame.y <= last.bounds.y) this.hoverMaps = [];
        if (picture) this.hoverMaps.push(fitMap(picture, frame, options.sizeMode ?? DrawingResizeMode.FillOriginalRatio, Boolean(options.inverted)));
        paintOfficialBackground(picture, frame, options);
        return true;
    }

    /** 把左侧画面坐标换成背景图上的 0 到 1。铺法跟刚才那次背景绘制一致。 */
    picturePoint(mouseX: number, mouseY: number): { u: number; v: number; aspect: number } | null {
        if (mouseX < 0 || mouseX >= 1000 || mouseY < 0 || mouseY > 1000) return null;
        if (!this.hoverMaps.length) return { u: mouseX / 1000, v: mouseY / 1000, aspect: 1 };
        const map = this.mapAt(mouseX, mouseY);
        if (!map) return null;
        const dx = map.dest[0];
        const dy = map.dest[1];
        const dw = map.dest[2];
        const dh = map.dest[3];
        const sx = map.source[0] + ((mouseX - dx) / dw) * map.source[2];
        let sy = map.source[1] + ((mouseY - dy) / dh) * map.source[3];
        if (map.inverted) sy = map.size.h - sy;
        return { u: sx / map.size.w, v: sy / map.size.h, aspect: map.size.w / map.size.h };
    }

    /** 背景模式里，可点的图和文字用角色同一套描边。 */
    paintHover(scene: SceneData, id: string | null, outline: HTMLCanvasElement | null, mouseX: number, mouseY: number): void {
        if (!id || !outline || !MainCanvas) return;
        const map = this.mapAt(mouseX, mouseY);
        if (!map) return;
        const raw = scene.nodes.find((item) => item.id === id);
        if (!raw || (raw.kind !== "image" && raw.kind !== "text")) return;
        const place = flatWorld(scene.nodes, id, map.size.w / Math.max(1, map.size.h));
        const node = { ...raw, position: { ...raw.position, x: place.x, y: place.y }, scale: { ...raw.scale, x: place.w, y: place.h }, rotation: { ...raw.rotation, z: place.rotation } };
        const box = nodeBox(node, map.size);
        const x = map.dest[0] + ((box.x - map.source[0]) / map.source[2]) * map.dest[2];
        const y = map.dest[1] + ((box.y - map.source[1]) / map.source[3]) * map.dest[3];
        const w = (box.w / map.source[2]) * map.dest[2];
        const h = (box.h / map.source[3]) * map.dest[3];
        MainCanvas.save();
        MainCanvas.translate(x + w / 2, y + h / 2);
        MainCanvas.rotate(Number.isFinite(node.rotation.z) ? node.rotation.z : 0);
        if (map.inverted) MainCanvas.scale(1, -1);
        MainCanvas.drawImage(outline, -w / 2, -h / 2, w, h);
        MainCanvas.restore();
    }

    /** 光标所在那一排的背景铺法。 */
    private mapAt(mouseX: number, mouseY: number): FitMap | null {
        // 后画的排盖在前面的排上，先查后画的。
        for (let i = this.hoverMaps.length - 1; i >= 0; i -= 1) {
            const map = this.hoverMaps[i]!;
            const [dx, dy, dw, dh] = map.dest;
            if (dw <= 0 || dh <= 0 || map.size.w <= 0 || map.size.h <= 0) continue;
            const top = Math.max(dy, map.bounds.y);
            const bottom = Math.min(dy + dh, map.bounds.y + map.bounds.h);
            if (mouseX >= dx && mouseX <= dx + dw && mouseY >= top && mouseY <= bottom) return map;
        }
        return null;
    }

    /** 编辑时打开整图。关掉时只藏框。 */
    show(open: boolean, rect: DOMRect | null, scene: SceneData | null = null, selected: string | null = null): void {
        this.board.show(open, open ? rect : null);
        if (open && scene) {
            const picture = this.picture(scene);
            this.board.paint(scene, selected, this.grade(scene, picture));
        }
    }
}

function pictureSize(picture: CanvasImageSource): { w: number; h: number } {
    if (picture instanceof HTMLCanvasElement) return { w: picture.width, h: picture.height };
    if (picture instanceof HTMLImageElement) return { w: picture.naturalWidth || picture.width, h: picture.naturalHeight || picture.height };
    return { w: 1, h: 1 };
}

interface FitMap {
    bounds: { x: number; y: number; w: number; h: number };
    size: { w: number; h: number };
    source: [number, number, number, number];
    dest: [number, number, number, number];
    inverted: boolean;
}

function fitMap(picture: CanvasImageSource, bounds: { x: number; y: number; w: number; h: number }, sizeMode: number, inverted: boolean): FitMap {
    const size = pictureSize(picture);
    const [source, dest] = RectFitIntoRect(RectMakeRect(0, 0, size.w, size.h), bounds, sizeMode);
    return { bounds: { ...bounds }, size, source, dest, inverted };
}

function nodeBox(node: SceneNode, size: { w: number; h: number }): { x: number; y: number; w: number; h: number } {
    const w = (Number.isFinite(node.scale.x) ? node.scale.x : 0.25) * size.w;
    const h = (Number.isFinite(node.scale.y) ? node.scale.y : 0.25) * size.h;
    return {
        x: node.position.x * size.w - w / 2,
        y: node.position.y * size.h - h / 2,
        w,
        h,
    };
}
