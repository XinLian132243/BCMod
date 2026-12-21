import { t } from "../locale";
import type { NodeKind, SceneMode } from "../types";

/**
 * 三种模式共用一份场景文档。差别只在：谁来画左侧、编辑时看什么、哪些节点留得下来。
 * 固定和自由都接管角色视图，用三维场景。2D 把角色留给原作，只换背景。
 */
export interface ModeProfile {
    id: SceneMode;
    label: string;
    summary: string;
    hint: string;
    /** 播放时接管左侧角色视图。2D 为 false，角色仍走原版横排。 */
    ownsView: boolean;
    /** 编辑时盖住左半边看整张图。固定和自由用三维预览。 */
    flatEdit: boolean;
    /** 左键拖动是否转动相机。只有自由视角转。 */
    orbit: boolean;
    /** 图片怎么朝向。2D 的图片贴在背景上，不朝向相机。 */
    imageFacing: "billboard" | "lookAt" | "flat";
    /** 这个模式的那一张主背景。 */
    background: "fixedRoom" | "roomBox" | "sheet";
}

export const MODES: Record<SceneMode, ModeProfile> = {
    fixed: {
        id: "fixed",
        get label() { return t("mode.fixed.label"); },
        get summary() { return t("mode.fixed.summary"); },
        get hint() { return t("mode.fixed.hint"); },
        ownsView: true,
        flatEdit: false,
        orbit: false,
        imageFacing: "billboard",
        background: "fixedRoom",
    },
    free: {
        id: "free",
        get label() { return t("mode.free.label"); },
        get summary() { return t("mode.free.summary"); },
        get hint() { return t("mode.free.hint"); },
        ownsView: true,
        flatEdit: false,
        orbit: true,
        imageFacing: "lookAt",
        background: "roomBox",
    },
    "2d": {
        id: "2d",
        get label() { return t("mode.2d.label"); },
        get summary() { return t("mode.2d.summary"); },
        get hint() { return t("mode.2d.hint"); },
        ownsView: false,
        flatEdit: true,
        orbit: false,
        imageFacing: "flat",
        background: "sheet",
    },
};

export const MODE_ORDER: SceneMode[] = ["2d", "fixed", "free"];

export function sceneModeOf(mode: unknown): SceneMode {
    return mode === "fixed" || mode === "free" || mode === "2d" ? mode : "free";
}

export function modeOf(mode: unknown): ModeProfile {
    return MODES[sceneModeOf(mode)];
}

/** 这个模式留得下的节点。背景模式只留背景图、叠上去的图片、文字和后处理。 */
export function keepsKind(mode: SceneMode, kind: NodeKind): boolean {
    if (kind === "post") return true;
    const profile = MODES[mode];
    if (profile.background === "sheet") return kind === "sheet" || kind === "image" || kind === "text";
    if (kind === "sheet") return false;
    if (kind === "roomBox" || kind === "fixedRoom") return kind === profile.background;
    return true;
}

/** 添加菜单里能新建的种类。背景模式的背景图在场景设置里放，不从这里加。 */
export function canAdd(mode: SceneMode, kind: NodeKind): boolean {
    if (!keepsKind(mode, kind)) return false;
    return mode !== "2d" || kind === "image" || kind === "text" || kind === "post";
}

/** 读档和切换时丢掉不属于这个模式的节点。2D 只留第一张背景。 */
export function nodesForMode<T extends { kind: NodeKind }>(mode: SceneMode, nodes: T[]): T[] {
    const matched = nodes.filter((node) => keepsKind(mode, node.kind));
    if (MODES[mode].background !== "sheet") return matched;
    let sheet = false;
    return matched.filter((node) => {
        if (node.kind !== "sheet") return true;
        if (sheet) return false;
        sheet = true;
        return true;
    });
}
