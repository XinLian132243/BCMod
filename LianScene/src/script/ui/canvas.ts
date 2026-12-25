import type { LiveWindow } from "./live";
import type { ScriptUiHost, UiNode } from "./schema";

const GRID = 255;
const FLUSH_MS = 40;
const FLUSH_MAX = 48;
const SAMPLE_PX = 2.5;
const SAMPLE_GRID = 2;
const COLOR_OK = /^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]+\)|[a-zA-Z]+)$/;

interface PointerBatch {
    parts: string[];
    drawing: boolean;
    lastX: number;
    lastY: number;
    lastPx: number;
    lastPy: number;
    midPx: number;
    midPy: number;
    started: boolean;
    timer: number;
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
    clearCanvasEl(canvas, node.background || "#f4f1ea");
    return canvas;
}

export function syncCanvas(canvas: HTMLCanvasElement, node: UiNode): void {
    paintCanvasNode(canvas, node);
}

/** 游戏全局 canvas 会拉满定位。按外框把画布收成可画的方块，白布和落笔范围一致。 */
export function fitScriptCanvases(root: HTMLElement): void {
    for (const frame of Array.from(root.querySelectorAll(".lsu-canvas-frame"))) {
        if (!(frame instanceof HTMLElement)) continue;
        const canvas = frame.querySelector("canvas.lsu-canvas");
        if (!(canvas instanceof HTMLCanvasElement)) continue;
        const width = frame.clientWidth;
        const height = frame.clientHeight;
        if (width < 2 || height < 2) continue;
        const fill = frame.dataset.fit === "fill";
        const cover = frame.dataset.fit === "cover";
        const size = cover ? Math.max(width, height) : Math.min(width, height);
        const boxW = fill ? width : size;
        const boxH = fill ? height : size;
        canvas.style.position = "absolute";
        canvas.style.margin = "0";
        canvas.style.right = "auto";
        canvas.style.bottom = "auto";
        canvas.style.maxWidth = "none";
        canvas.style.maxHeight = "none";
        canvas.style.width = `${boxW}px`;
        canvas.style.height = `${boxH}px`;
        if (frame.dataset.place === "center") {
            canvas.style.left = "50%";
            canvas.style.top = "50%";
            canvas.style.transform = "translate(-50%, -50%)";
        } else if (frame.dataset.place === "end") {
            canvas.style.left = "auto";
            canvas.style.top = "auto";
            canvas.style.right = "0";
            canvas.style.bottom = "0";
            canvas.style.transform = "";
        } else {
            canvas.style.left = "0";
            canvas.style.top = "0";
            canvas.style.transform = "";
        }
    }
}

export function lineOnCanvas(canvas: HTMLCanvasElement, x1: number, y1: number, x2: number, y2: number, color: string): void {
    strokePixels(canvas, gridToPixel(x1, canvas.width), gridToPixel(y1, canvas.height), gridToPixel(x2, canvas.width), gridToPixel(y2, canvas.height), color);
}

function inkOf(canvas: HTMLCanvasElement, color: string): string {
    const ink = COLOR_OK.test(color.trim()) ? color.trim() : "#111111";
    canvas.dataset.ink = ink;
    return ink;
}

function strokePixels(canvas: HTMLCanvasElement, x1: number, y1: number, x2: number, y2: number, color: string): void {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.strokeStyle = inkOf(canvas, color);
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
}

function previewStroke(canvas: HTMLCanvasElement, state: PointerBatch, x: number, y: number, start: boolean): void {
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const ink = canvas.dataset.ink || "#111111";
    ctx.strokeStyle = inkOf(canvas, ink);
    ctx.fillStyle = ink;
    ctx.lineWidth = 3;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    if (start || !state.started) {
        ctx.beginPath();
        ctx.arc(x, y, 1.5, 0, Math.PI * 2);
        ctx.fill();
        state.lastPx = x;
        state.lastPy = y;
        state.midPx = x;
        state.midPy = y;
        state.started = true;
        return;
    }
    const midX = (state.lastPx + x) / 2;
    const midY = (state.lastPy + y) / 2;
    ctx.beginPath();
    ctx.moveTo(state.midPx, state.midPy);
    ctx.quadraticCurveTo(state.lastPx, state.lastPy, midX, midY);
    ctx.stroke();
    state.lastPx = x;
    state.lastPy = y;
    state.midPx = midX;
    state.midPy = midY;
}

export function clearCanvasEl(canvas: HTMLCanvasElement, background = "#f4f1ea"): void {
    if (canvas.dataset.drawing === "1") return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = background;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
}

function paintCanvasNode(canvas: HTMLCanvasElement, node: UiNode): void {
    if (canvas.width !== 640 || canvas.height !== 640) {
        canvas.width = 640;
        canvas.height = 640;
        clearCanvasEl(canvas, node.background || "#f4f1ea");
    }
    canvas.dataset.draw = node.draw === true ? "1" : "0";
    canvas.dataset.bg = node.background || "#f4f1ea";
    if (node.color) canvas.dataset.ink = node.color;
}

function bindCanvas(live: LiveWindow, canvas: HTMLCanvasElement, host: ScriptUiHost): void {
    const batch = (): PointerBatch => {
        const current = batches.get(canvas);
        if (current) return current;
        const next = { parts: [], drawing: false, lastX: 0, lastY: 0, lastPx: 0, lastPy: 0, midPx: 0, midPy: 0, started: false, timer: 0 };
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
        x: Math.max(0, Math.min(GRID, Math.round((spot.x / canvas.width) * GRID))),
        y: Math.max(0, Math.min(GRID, Math.round((spot.y / canvas.height) * GRID))),
    });
    const flush = () => {
        const state = batch();
        if (!state.parts.length || !canvas.dataset.id) return;
        host.onEvent(live.key, canvas.dataset.id, state.parts.join("|"));
        state.parts = [];
    };
    const push = (phase: string, event: PointerEvent) => {
        if (canvas.dataset.draw !== "1") return;
        const raw = pixel(event);
        const spot = point(raw);
        const state = batch();
        const movedPx = Math.abs(raw.x - state.lastPx);
        const movedPy = Math.abs(raw.y - state.lastPy);
        if (phase !== "m" || movedPx >= 0.4 || movedPy >= 0.4) {
            previewStroke(canvas, state, raw.x, raw.y, phase === "d");
            if (phase === "u") strokePixels(canvas, state.midPx, state.midPy, raw.x, raw.y, canvas.dataset.ink || "#111111");
        }
        if (phase === "m") {
            const dx = spot.x - state.lastX;
            const dy = spot.y - state.lastY;
            if (movedPx < SAMPLE_PX && movedPy < SAMPLE_PX) return;
            if (dx * dx + dy * dy < SAMPLE_GRID * SAMPLE_GRID) return;
        }
        state.lastX = spot.x;
        state.lastY = spot.y;
        if (phase === "m" && state.parts.length) {
            const last = state.parts[state.parts.length - 1];
            if (last === `m:${spot.x},${spot.y}`) return;
        }
        state.parts.push(`${phase}:${spot.x},${spot.y}`);
        if (phase === "d" || phase === "u" || state.parts.length >= FLUSH_MAX) flush();
    };
    const move = (event: PointerEvent) => {
        if (!batch().drawing) return;
        event.preventDefault();
        const extra = typeof event.getCoalescedEvents === "function" ? event.getCoalescedEvents() : [];
        const list = extra.length ? extra : [event];
        for (const item of list) push("m", item);
    };
    const stopTimer = () => {
        const state = batch();
        if (!state.timer) return;
        window.clearInterval(state.timer);
        state.timer = 0;
    };
    canvas.addEventListener("pointerdown", (event) => {
        if (event.button !== 0 || canvas.dataset.draw !== "1") return;
        event.preventDefault();
        event.stopPropagation();
        canvas.setPointerCapture(event.pointerId);
        canvas.dataset.drawing = "1";
        const state = batch();
        state.drawing = true;
        state.started = false;
        push("d", event);
        stopTimer();
        state.timer = window.setInterval(() => {
            if (!batch().drawing) {
                stopTimer();
                return;
            }
            flush();
        }, FLUSH_MS);
    });
    canvas.addEventListener("pointermove", move);
    const end = (event: PointerEvent) => {
        if (!batch().drawing) return;
        event.preventDefault();
        batch().drawing = false;
        canvas.dataset.drawing = "0";
        stopTimer();
        push("u", event);
        flush();
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
}

function gridToPixel(value: number, size: number): number {
    const grid = Math.max(0, Math.min(GRID, Number(value) || 0));
    return (grid / GRID) * size;
}
