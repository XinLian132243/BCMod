import type { LiveWindow } from "./live";
import type { ScriptUiHost, UiNode } from "./schema";

const GRID = 511;
const COLOR_OK = /^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]+\)|[a-zA-Z]+)$/;

interface PointerBatch {
    parts: string[];
    drawing: boolean;
    lastX: number;
    lastY: number;
    frame: number;
}

const batches = new WeakMap<HTMLCanvasElement, PointerBatch>();

/** 画布只负责像素。外层框参加排版，框的尺寸不跟 640 像素走。 */
export function canvasFrame(live: LiveWindow, node: UiNode, host: ScriptUiHost): HTMLElement {
    const canvas = canvasOf(live, node, host);
    const parent = canvas.parentElement;
    const frame = parent?.classList.contains("lsu-canvas-frame") ? parent : document.createElement("div");
    frame.className = "lsu-canvas-frame";
    frame.dataset.id = node.id ?? "";
    if (canvas.parentElement !== frame) frame.append(canvas);
    paintCanvasNode(canvas, node);
    return frame;
}

function canvasOf(live: LiveWindow, node: UiNode, host: ScriptUiHost): HTMLCanvasElement {
    const id = node.id ?? "";
    const current = live.canvases.get(id);
    if (current) return current;
    const canvas = document.createElement("canvas");
    canvas.className = "lsu-canvas";
    canvas.dataset.id = id;
    canvas.width = 640;
    canvas.height = 640;
    live.canvases.set(id, canvas);
    bindCanvas(live, canvas, host);
    clearCanvasEl(canvas, node.background || "#ffffff");
    return canvas;
}

export function syncCanvas(canvas: HTMLCanvasElement, node: UiNode): void {
    paintCanvasNode(canvas, node);
}

/** 白布框就是画板。框收成方块后，画布铺满这块框，落点和看到的边是同一范围。 */
export function fitScriptCanvases(root: HTMLElement): void {
    for (const frame of Array.from(root.querySelectorAll(".lsu-canvas-frame"))) {
        if (!(frame instanceof HTMLElement)) continue;
        const canvas = frame.querySelector("canvas.lsu-canvas");
        if (!(canvas instanceof HTMLCanvasElement)) continue;
        const avail = frameAvail(frame);
        if (avail.w < 2 || avail.h < 2) continue;
        const fill = frame.dataset.fit === "fill";
        const cover = frame.dataset.fit === "cover";
        const size = cover ? Math.max(avail.w, avail.h) : Math.min(avail.w, avail.h);
        const boxW = Math.max(1, Math.round(fill ? avail.w : size));
        const boxH = Math.max(1, Math.round(fill ? avail.h : size));
        frame.style.boxSizing = "border-box";
        frame.style.width = `${boxW}px`;
        frame.style.height = `${boxH}px`;
        frame.style.flex = "0 0 auto";
        frame.style.alignSelf = frame.dataset.place === "end" ? "flex-end" : frame.dataset.place === "start" ? "flex-start" : "center";
        if (canvas.dataset.bg) frame.style.background = canvas.dataset.bg;
        const wide = Math.max(1, frame.clientWidth);
        const high = Math.max(1, frame.clientHeight);
        pinCanvas(canvas, "position", "absolute");
        pinCanvas(canvas, "inset", "0");
        pinCanvas(canvas, "left", "0");
        pinCanvas(canvas, "top", "0");
        pinCanvas(canvas, "right", "0");
        pinCanvas(canvas, "bottom", "0");
        pinCanvas(canvas, "margin", "0");
        pinCanvas(canvas, "max-width", "none");
        pinCanvas(canvas, "max-height", "none");
        pinCanvas(canvas, "width", `${wide}px`);
        pinCanvas(canvas, "height", `${high}px`);
        canvas.style.transform = "";
    }
}

function frameAvail(frame: HTMLElement): { w: number; h: number } {
    const host = frame.parentElement;
    if (!host) {
        return { w: frame.clientWidth, h: frame.clientHeight };
    }
    const style = getComputedStyle(host);
    if (style.display === "grid") return gridCell(frame);
    const row = style.display === "flex" && style.flexDirection.startsWith("row");
    const gap = parseFloat((row ? style.columnGap : style.rowGap) || style.gap || "0") || 0;
    let used = 0;
    let visible = 0;
    for (const child of Array.from(host.children)) {
        if (!(child instanceof HTMLElement) || child.hidden) continue;
        visible += 1;
        if (child === frame) continue;
        // 换行后的工具条如果被挤矮，offsetHeight 会小于内容高度，画布就会按偏大的剩余空间去铺，底下的按钮叠到下一行。
        used += row ? Math.max(child.offsetWidth, child.scrollWidth) : Math.max(child.offsetHeight, child.scrollHeight);
    }
    const gaps = Math.max(0, visible - 1) * gap;
    return row
        ? { w: Math.max(0, host.clientWidth - used - gaps), h: Math.max(0, host.clientHeight) }
        : { w: Math.max(0, host.clientWidth), h: Math.max(0, host.clientHeight - used - gaps) };
}

function gridCell(frame: HTMLElement): { w: number; h: number } {
    const width = frame.style.width;
    const height = frame.style.height;
    const align = frame.style.alignSelf;
    const justify = frame.style.justifySelf;
    frame.style.width = "auto";
    frame.style.height = "auto";
    frame.style.alignSelf = "stretch";
    frame.style.justifySelf = "stretch";
    const cell = { w: Math.max(0, frame.clientWidth), h: Math.max(0, frame.clientHeight) };
    frame.style.width = width;
    frame.style.height = height;
    frame.style.alignSelf = align;
    frame.style.justifySelf = justify;
    return cell;
}

export function lineOnCanvas(canvas: HTMLCanvasElement, x1: number, y1: number, x2: number, y2: number, color: string, width = 3): void {
    strokePixels(canvas, gridToPixel(x1, canvas.width), gridToPixel(y1, canvas.height), gridToPixel(x2, canvas.width), gridToPixel(y2, canvas.height), color, width);
}

/** 最多 4096 个点。points 为 [x1, y1, x2, y2, ...]，一次画成一条折线；只有一个点时画圆点。 */
export const MAX_CANVAS_POINTS = 4096;

export function linesOnCanvas(canvas: HTMLCanvasElement, points: number[], color: string, width = 3): void {
    if (!Array.isArray(points) || points.length < 2) return;
    const count = Math.min(MAX_CANVAS_POINTS, Math.floor(points.length / 2));
    const x0 = gridToPixel(points[0], canvas.width);
    const y0 = gridToPixel(points[1], canvas.height);
    if (count === 1) {
        strokePixels(canvas, x0, y0, x0, y0, color, width);
        return;
    }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    setPen(ctx, inkOf(canvas, color), width);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    for (let i = 1; i < count; i += 1) ctx.lineTo(gridToPixel(points[i * 2], canvas.width), gridToPixel(points[i * 2 + 1], canvas.height));
    ctx.stroke();
}

function setPen(ctx: CanvasRenderingContext2D, ink: string, width: number): number {
    const pen = Math.max(1, Math.min(24, Number(width) || 3));
    ctx.strokeStyle = ink;
    ctx.fillStyle = ink;
    ctx.lineWidth = pen;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    return pen;
}

function inkOf(canvas: HTMLCanvasElement, color: string): string {
    const ink = COLOR_OK.test(color.trim()) ? color.trim() : "#111111";
    canvas.dataset.ink = ink;
    return ink;
}

function strokePixels(canvas: HTMLCanvasElement, x1: number, y1: number, x2: number, y2: number, color: string, width = 3): void {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const pen = setPen(ctx, inkOf(canvas, color), width);
    if (Math.hypot(x2 - x1, y2 - y1) < 0.5) {
        ctx.beginPath();
        ctx.arc(x2, y2, pen / 2, 0, Math.PI * 2);
        ctx.fill();
        return;
    }
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
}

export function clearCanvasEl(canvas: HTMLCanvasElement, background = "#ffffff"): void {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    const state = batches.get(canvas);
    if (!state) return;
    state.lastX = -1;
    state.lastY = -1;
    state.parts = [];
}

function paintCanvasNode(canvas: HTMLCanvasElement, node: UiNode): void {
    if (canvas.width !== 640 || canvas.height !== 640) {
        canvas.width = 640;
        canvas.height = 640;
        clearCanvasEl(canvas, node.background || "#ffffff");
    }
    canvas.dataset.draw = node.draw === true ? "1" : "0";
    canvas.dataset.bg = node.background || "#ffffff";
    if (node.color) canvas.dataset.ink = node.color;
}

function bindCanvas(live: LiveWindow, canvas: HTMLCanvasElement, host: ScriptUiHost): void {
    const batch = (): PointerBatch => {
        const current = batches.get(canvas);
        if (current) return current;
        const next = { parts: [], drawing: false, lastX: 0, lastY: 0, frame: 0 };
        batches.set(canvas, next);
        return next;
    };
    const pixel = (event: PointerEvent) => {
        const rect = canvas.getBoundingClientRect();
        const x = rect.width > 0 ? ((event.clientX - rect.left) / rect.width) * canvas.width : 0;
        const y = rect.height > 0 ? ((event.clientY - rect.top) / rect.height) * canvas.height : 0;
        return {
            x: Math.max(0, Math.min(canvas.width, x)),
            y: Math.max(0, Math.min(canvas.height, y)),
        };
    };
    const point = (spot: { x: number; y: number }) => ({
        x: gridFromPixel(spot.x, canvas.width),
        y: gridFromPixel(spot.y, canvas.height),
    });
    const flush = () => {
        const state = batch();
        if (state.frame) {
            window.cancelAnimationFrame(state.frame);
            state.frame = 0;
        }
        if (!state.parts.length || !canvas.dataset.id) return;
        host.onEvent(live.key, canvas.dataset.id, state.parts.join("|"));
        state.parts = [];
    };
    const flushSoon = () => {
        const state = batch();
        if (state.frame) return;
        state.frame = window.requestAnimationFrame(() => {
            state.frame = 0;
            flush();
        });
    };
    const push = (phase: string, event: PointerEvent) => {
        if (canvas.dataset.draw !== "1") return;
        const spot = point(pixel(event));
        const state = batch();
        if (phase === "d") {
            state.lastX = spot.x;
            state.lastY = spot.y;
            state.parts.push(`d:${spot.x},${spot.y}`);
            flush();
            return;
        }
        if (spot.x === state.lastX && spot.y === state.lastY) {
            if (phase === "u") {
                state.parts.push(`u:${spot.x},${spot.y}`);
                flush();
            }
            return;
        }
        state.lastX = spot.x;
        state.lastY = spot.y;
        state.parts.push(`${phase}:${spot.x},${spot.y}`);
        if (phase === "u") flush();
        else flushSoon();
    };
    const move = (event: PointerEvent) => {
        if (!batch().drawing) return;
        event.preventDefault();
        const extra = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [];
        const list = extra.length ? extra : [event];
        for (const item of list) push("m", item);
    };
    canvas.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || canvas.dataset.draw !== "1") return;
        event.preventDefault();
        event.stopPropagation();
        canvas.setPointerCapture(event.pointerId);
        canvas.dataset.drawing = "1";
        const state = batch();
        state.drawing = true;
        push("d", event);
    });
    canvas.addEventListener("pointermove", move);
    const end = (event: PointerEvent) => {
        const state = batch();
        if (!state.drawing) return;
        event.preventDefault();
        push("u", event);
        state.drawing = false;
        canvas.dataset.drawing = "0";
        flush();
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
}

function pinCanvas(canvas: HTMLCanvasElement, name: string, value: string): void {
    canvas.style.setProperty(name, value, "important");
}

function gridFromPixel(pixel: number, size: number): number {
    if (!(size > 0)) return 0;
    return Math.max(0, Math.min(GRID, Math.round((pixel / size) * GRID)));
}

function gridToPixel(value: number, size: number): number {
    const grid = Math.max(0, Math.min(GRID, Number(value) || 0));
    return (grid / GRID) * size;
}
