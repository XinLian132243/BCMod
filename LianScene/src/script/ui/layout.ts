import { clamp01, type UiNode } from "./schema";

export interface ViewBox {
    left: number;
    top: number;
    width: number;
    height: number;
}

export interface LiveBox {
    tree: UiNode;
    root: HTMLDivElement;
    order: number;
    dragX: number | null;
    dragY: number | null;
    sizeW: number | null;
    sizeH: number | null;
}

/** 内容区窄到放不下两列时打标记。阈值按常见的「侧栏 + 主区」估，留出内边距。 */
export const NARROW_PANEL_PX = 360;

export function placeWindow(live: LiveBox, view: ViewBox | null, bounds: ViewBox | null = view): void {
    if (!view) return;
    const tree = live.tree;
    const x = clamp01(tree.x ?? 0.08);
    const y = clamp01(tree.y ?? 0.12);
    const w = live.sizeW != null
        ? Math.max(0.18, clamp01(live.sizeW))
        : Math.max(0.18, clamp01(tree.w ?? 0.42));
    const h = live.sizeH != null
        ? Math.max(0.16, clamp01(live.sizeH))
        : Math.max(0.16, clamp01(tree.h ?? 0.4));
    const boxW = Math.min(Math.min(w, live.dragX != null ? 1 : 1 - x) * view.width, view.width);
    const boxH = Math.min(Math.min(h, live.dragY != null ? 1 : 1 - y) * view.height, view.height);
    const left = live.dragX ?? view.left + x * view.width;
    const top = live.dragY ?? view.top + y * view.height;
    const placed = clampPanel(left, top, boxW, boxH, bounds ?? view);
    if (live.dragX != null) live.dragX = placed.x;
    if (live.dragY != null) live.dragY = placed.y;
    live.root.style.left = `${placed.x}px`;
    live.root.style.top = `${placed.y}px`;
    live.root.style.width = `${boxW}px`;
    live.root.style.height = `${boxH}px`;
    live.root.style.zIndex = String(100000 + live.order);
    // 窄面板（手机竖屏、窗口拖小）下让多列退化成单列、整行自动换行。
    // 脚本不用自己判断宽度，照常写两列布局即可。
    markNarrow(live.root, boxW);
}

export function markNarrow(root: HTMLElement, width: number): void {
    if (width > 0 && width < NARROW_PANEL_PX) root.dataset.narrow = "1";
    else delete root.dataset.narrow;
}

export function clampPanel(left: number, top: number, width: number, height: number, view: ViewBox | null): { x: number; y: number } {
    if (!view) return { x: left, y: top };
    const maxX = view.left + Math.max(0, view.width - width);
    const maxY = view.top + Math.max(0, view.height - height);
    return {
        x: Math.min(maxX, Math.max(view.left, left)),
        y: Math.min(maxY, Math.max(view.top, top)),
    };
}
