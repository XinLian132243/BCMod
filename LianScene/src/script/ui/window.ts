import { t } from "../../locale";
import { cssKey } from "./css";
import { clampPanel, markNarrow, type ViewBox } from "./layout";
import type { LiveWindow, PanelDrag } from "./live";
import type { UiNode } from "./schema";

export function mountWindow(
    key: string,
    entityId: string,
    tree: UiNode,
    order: number,
    onClose: (key: string) => void,
    onRaise: (live: LiveWindow) => void,
    dragOf: () => PanelDrag | null,
    setDrag: (drag: PanelDrag | null) => void,
    viewOf: () => ViewBox | null,
    pointerOf: () => number,
    setPointer: (id: number) => void,
): LiveWindow {
    const root = document.createElement("div");
    root.className = "lsu-win";
    root.dataset.key = cssKey(key);
    const head = document.createElement("div");
    head.className = "lsu-head";
    const title = document.createElement("div");
    title.className = "lsu-title";
    const close = document.createElement("button");
    close.type = "button";
    close.className = "lsu-x";
    close.textContent = "×";
    close.title = t("ui.close");
    const body = document.createElement("div");
    body.className = "lsu-body";
    const grip = document.createElement("div");
    grip.className = "lsu-resize";
    const style = document.createElement("style");
    document.head.append(style);
    head.append(title, close);
    root.append(head, body, grip);
    const live: LiveWindow = { key, entityId, tree, root, head, title, body, style, order, dragX: null, dragY: null, sizeW: null, sizeH: null, paintKey: "", canvases: new Map() };
    close.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        onClose(live.key);
    });
    bindDrag(live, head, onRaise, dragOf, setDrag, viewOf);
    bindResize(live, grip, onRaise, viewOf);
    bindChrome(live, onRaise, pointerOf, setPointer);
    return live;
}

function bindDrag(
    live: LiveWindow,
    head: HTMLElement,
    onRaise: (live: LiveWindow) => void,
    dragOf: () => PanelDrag | null,
    setDrag: (drag: PanelDrag | null) => void,
    viewOf: () => ViewBox | null,
): void {
    head.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        if (event.target instanceof Element && event.target.closest(".lsu-x")) return;
        event.preventDefault();
        event.stopPropagation();
        onRaise(live);
        const rect = live.root.getBoundingClientRect();
        setDrag({
            key: live.key,
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            origLeft: rect.left,
            origTop: rect.top,
        });
        head.setPointerCapture(event.pointerId);
    });
    head.addEventListener("pointermove", (event) => {
        const drag = dragOf();
        if (!drag || drag.key !== live.key || drag.pointerId !== event.pointerId) return;
        const next = clampPanel(
            drag.origLeft + event.clientX - drag.startX,
            drag.origTop + event.clientY - drag.startY,
            live.root.offsetWidth,
            live.root.offsetHeight,
            viewOf(),
        );
        live.dragX = next.x;
        live.dragY = next.y;
        live.root.style.left = `${next.x}px`;
        live.root.style.top = `${next.y}px`;
    });
    const end = (event: PointerEvent) => {
        const drag = dragOf();
        if (!drag || drag.key !== live.key || drag.pointerId !== event.pointerId) return;
        setDrag(null);
    };
    head.addEventListener("pointerup", end);
    head.addEventListener("pointercancel", end);
}

function bindResize(
    live: LiveWindow,
    grip: HTMLElement,
    onRaise: (live: LiveWindow) => void,
    viewOf: () => ViewBox | null,
): void {
    let drag: { pointerId: number; startX: number; startY: number; origW: number; origH: number } | null = null;
    grip.addEventListener("pointerdown", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        event.stopPropagation();
        onRaise(live);
        const rect = live.root.getBoundingClientRect();
        drag = {
            pointerId: event.pointerId,
            startX: event.clientX,
            startY: event.clientY,
            origW: rect.width,
            origH: rect.height,
        };
        grip.setPointerCapture(event.pointerId);
    });
    grip.addEventListener("pointermove", (event) => {
        if (!drag || drag.pointerId !== event.pointerId) return;
        const view = viewOf();
        if (!view || !(view.width > 0) || !(view.height > 0)) return;
        const rect = live.root.getBoundingClientRect();
        const minW = Math.max(160, view.width * 0.18);
        const minH = Math.max(120, view.height * 0.16);
        const maxW = Math.max(minW, view.left + view.width - rect.left);
        const maxH = Math.max(minH, view.top + view.height - rect.top);
        const width = Math.min(maxW, Math.max(minW, drag.origW + event.clientX - drag.startX));
        const height = Math.min(maxH, Math.max(minH, drag.origH + event.clientY - drag.startY));
        live.sizeW = width / view.width;
        live.sizeH = height / view.height;
        live.root.style.width = `${width}px`;
        live.root.style.height = `${height}px`;
        markNarrow(live.root, width);
    });
    const end = (event: PointerEvent) => {
        if (!drag || drag.pointerId !== event.pointerId) return;
        drag = null;
    };
    grip.addEventListener("pointerup", end);
    grip.addEventListener("pointercancel", end);
}

function bindChrome(
    live: LiveWindow,
    onRaise: (live: LiveWindow) => void,
    pointerOf: () => number,
    setPointer: (id: number) => void,
): void {
    live.root.onpointerdown = (event) => {
        event.stopPropagation();
        onRaise(live);
        if (event.pointerType !== "mouse") setPointer(event.pointerId);
    };
    live.root.onpointerup = (event) => {
        if (pointerOf() && event.pointerId !== pointerOf()) return;
        setPointer(0);
    };
}
