import { FlatBoard } from "../editor/flatBoard";
import type { SceneData } from "../types";
import { modeOf } from "./modes";
import { paintOfficialBackground } from "./flatPlay";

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

    constructor(
        private readonly picture: (scene: SceneData) => CanvasImageSource | null,
        private readonly grade: (scene: SceneData, source: CanvasImageSource | null) => CanvasImageSource | null,
        actions: {
            select(id: string | null): void;
            apply(id: string, place: FlatPlace): void;
            begin?(): void;
            end?(): void;
            refuse?(): void;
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
        paintOfficialBackground(picture, frame, options);
        return true;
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
