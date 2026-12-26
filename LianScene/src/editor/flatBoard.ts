import { t } from "../locale";
import type { SceneData, SceneNode } from "../types";
import { flatToLocal, flatWorld } from "../document/transform";

const HANDLES = [
    { id: "nw", sx: -1, sy: -1 },
    { id: "n", sx: 0, sy: -1 },
    { id: "ne", sx: 1, sy: -1 },
    { id: "e", sx: 1, sy: 0 },
    { id: "se", sx: 1, sy: 1 },
    { id: "s", sx: 0, sy: 1 },
    { id: "sw", sx: -1, sy: 1 },
    { id: "w", sx: -1, sy: 0 },
] as const;

type ScaleHandle = (typeof HANDLES)[number]["id"];
type DragHandle = ScaleHandle | "rotate" | "move";

interface Place {
    x: number;
    y: number;
    w: number;
    h: number;
    rotation: number;
}

interface Drag {
    id: string;
    handle: DragHandle;
    pointerX: number;
    pointerY: number;
    place: Place;
    grab: number;
}

interface Fit {
    x: number;
    y: number;
    w: number;
    h: number;
}

/** 编辑 2D 时盖住左侧，整张背景都看得见，不跟房间人数裁切。 */
export class FlatBoard {
    private readonly root = document.createElement("div");
    private readonly canvas = document.createElement("canvas");
    private readonly ctx = this.canvas.getContext("2d");
    private drag: Drag | null = null;
    private fit: Fit = { x: 0, y: 0, w: 1, h: 1 };
    private locked = false;

    constructor(private readonly actions: {
        select(id: string | null): void;
        apply(id: string, place: Place): void;
        begin?(): void;
        end?(): void;
        refuse?(): void;
        /** 返回假的节点点不中，也拖不动。个人编辑时只放行自己的节点。 */
        pickable?(id: string): boolean;
    }) {
        this.root.className = "lse-flat";
        this.canvas.className = "lse-flat-canvas";
        this.root.append(this.canvas);
        document.body.append(this.root);
        ensureFlatStyle();
        this.canvas.addEventListener("pointerdown", (event) => this.onDown(event));
        this.canvas.addEventListener("pointermove", (event) => this.onMove(event));
        this.canvas.addEventListener("pointerup", (event) => this.onUp(event));
        this.canvas.addEventListener("pointercancel", (event) => this.onUp(event));
    }

    setLocked(locked: boolean): void {
        this.locked = locked;
        if (locked) this.drag = null;
    }

    show(open: boolean, rect: DOMRect | null): void {
        if (!open || !rect) {
            this.root.style.display = "none";
            if (this.drag) this.actions.end?.();
            this.drag = null;
            return;
        }
        this.root.style.display = "block";
        this.root.style.left = `${rect.left}px`;
        this.root.style.top = `${rect.top}px`;
        this.root.style.width = `${rect.width / 2}px`;
        this.root.style.height = `${rect.height}px`;
    }

    paint(scene: SceneData, selected: string | null, picture: CanvasImageSource | null): void {
        this.scene = scene;
        this.selectedId = selected;
        const ctx = this.ctx;
        if (!ctx || this.root.style.display === "none") return;
        const cssW = this.root.clientWidth;
        const cssH = this.root.clientHeight;
        if (cssW < 2 || cssH < 2) return;
        const ratio = window.devicePixelRatio || 1;
        const pixelW = Math.round(cssW * ratio);
        const pixelH = Math.round(cssH * ratio);
        if (this.canvas.width !== pixelW || this.canvas.height !== pixelH) {
            this.canvas.width = pixelW;
            this.canvas.height = pixelH;
        }
        ctx.setTransform(ratio, 0, 0, ratio, 0, 0);
        ctx.clearRect(0, 0, cssW, cssH);
        ctx.fillStyle = "#000";
        ctx.fillRect(0, 0, cssW, cssH);
        const size = sourceSize(picture);
        if (!picture || !size) {
            this.ready = false;
            ctx.fillStyle = "#ece8e1";
            ctx.font = "14px sans-serif";
            ctx.fillText(t("ui.backdropPending"), 24, 36);
            return;
        }
        this.ready = true;
        const scale = Math.min(cssW / size.w, cssH / size.h);
        const dw = size.w * scale;
        const dh = size.h * scale;
        const fit = { x: (cssW - dw) / 2, y: (cssH - dh) / 2, w: dw, h: dh };
        this.fit = fit;
        ctx.drawImage(picture, fit.x, fit.y, fit.w, fit.h);
        const node = scene.nodes.find((item) => item.id === selected && isPlaced(item));
        if (!node) return;
        this.drawHandles(ctx, this.screenPlace(node, fit));
    }

    private onDown(event: PointerEvent): void {
        if (event.button !== 0 || !this.ready) return;
        const point = this.point(event);
        const scene = this.scene;
        if (!scene) return;
        const selected = scene.nodes.find((node) => node.id === this.selectedId && isPlaced(node));
        if (selected) {
            const place = this.screenPlace(selected, this.fit);
            const handle = hitHandle(point.x, point.y, place);
            if (handle) {
                if (this.locked) {
                    this.actions.refuse?.();
                    return;
                }
                this.actions.begin?.();
                this.begin(selected, handle, point.x, point.y, place);
                event.preventDefault();
                this.canvas.setPointerCapture(event.pointerId);
                return;
            }
        }
        const hit = this.hitImage(point.x, point.y, scene);
        this.actions.select(hit?.id ?? null);
        this.selectedId = hit?.id ?? null;
        if (!hit) return;
        if (this.locked) {
            this.actions.refuse?.();
            return;
        }
        const place = this.screenPlace(hit, this.fit);
        this.actions.begin?.();
        this.begin(hit, "move", point.x, point.y, place);
        this.canvas.setPointerCapture(event.pointerId);
    }

    private onMove(event: PointerEvent): void {
        const point = this.point(event);
        if (!this.drag || (event.buttons & 1) === 0) {
            this.canvas.style.cursor = this.cursorAt(point.x, point.y);
            return;
        }
        const drag = this.drag;
        const next = gesture(drag, point.x, point.y, this.fit);
        // 拖动按画面上的实际摆放算，写回节点时换成相对父节点的值。
        const nodes = this.scene?.nodes ?? [];
        const parent = nodes.find((node) => node.id === drag.id)?.parent;
        this.actions.apply(drag.id, flatToLocal(nodes, parent, next, this.aspect()));
        event.preventDefault();
    }

    private onUp(event: PointerEvent): void {
        if (!this.drag) return;
        this.drag = null;
        this.actions.end?.();
        if (this.canvas.hasPointerCapture(event.pointerId)) this.canvas.releasePointerCapture(event.pointerId);
    }

    private begin(node: SceneNode, handle: DragHandle, x: number, y: number, place: ScreenPlace): void {
        const grab = handle === "rotate" ? Math.atan2(y - place.y, x - place.x) - place.rotation : 0;
        this.drag = {
            id: node.id,
            handle,
            pointerX: x,
            pointerY: y,
            place: this.worldPlace(node),
            grab,
        };
    }

    /** 背景图宽高比。fit 按背景图等比放进画框，所以就是 fit 的宽高比。 */
    private aspect(): number {
        return this.fit.h > 0 ? this.fit.w / this.fit.h : 1;
    }

    /** 节点在背景图上的实际摆放，已经乘上全部父节点。 */
    private worldPlace(node: SceneNode): Place {
        return flatWorld(this.scene?.nodes ?? [node], node.id, this.aspect());
    }

    private cursorAt(x: number, y: number): string {
        const scene = this.scene;
        if (!scene) return "default";
        const selected = scene.nodes.find((node) => node.id === this.selectedId && isPlaced(node));
        if (selected) {
            const handle = hitHandle(x, y, this.screenPlace(selected, this.fit));
            if (handle === "rotate") return "crosshair";
            if (handle === "n" || handle === "s") return "ns-resize";
            if (handle === "e" || handle === "w") return "ew-resize";
            if (handle === "nw" || handle === "se") return "nwse-resize";
            if (handle === "ne" || handle === "sw") return "nesw-resize";
        }
        return this.hitImage(x, y, scene) ? "move" : "default";
    }

    private hitImage(x: number, y: number, scene: SceneData): SceneNode | null {
        for (let i = scene.nodes.length - 1; i >= 0; i--) {
            const node = scene.nodes[i];
            if (!node || !isPlaced(node)) continue;
            if (this.actions.pickable && !this.actions.pickable(node.id)) continue;
            const place = this.screenPlace(node, this.fit);
            const local = toLocal(x, y, place);
            if (Math.abs(local.x) <= place.w / 2 && Math.abs(local.y) <= place.h / 2) return node;
        }
        return null;
    }

    private screenPlace(node: SceneNode, fit: Fit): ScreenPlace {
        const place = this.worldPlace(node);
        return {
            x: fit.x + place.x * fit.w,
            y: fit.y + place.y * fit.h,
            w: Math.max(1, Math.abs(place.w) * fit.w),
            h: Math.max(1, Math.abs(place.h) * fit.h),
            rotation: place.rotation || 0,
        };
    }

    private point(event: PointerEvent): { x: number; y: number } {
        const rect = this.canvas.getBoundingClientRect();
        return { x: event.clientX - rect.left, y: event.clientY - rect.top };
    }

    private drawHandles(ctx: CanvasRenderingContext2D, place: ScreenPlace): void {
        ctx.save();
        ctx.translate(place.x, place.y);
        ctx.rotate(place.rotation);
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5;
        ctx.strokeRect(-place.w / 2, -place.h / 2, place.w, place.h);
        ctx.beginPath();
        ctx.moveTo(0, -place.h / 2);
        ctx.lineTo(0, -place.h / 2 - 28);
        ctx.stroke();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(0, -place.h / 2 - 28, 6, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = "#16161a";
        ctx.stroke();
        for (const handle of HANDLES) {
            const x = handle.sx * place.w / 2;
            const y = handle.sy * place.h / 2;
            ctx.fillStyle = "#ffffff";
            ctx.fillRect(x - 5, y - 5, 10, 10);
            ctx.strokeRect(x - 5, y - 5, 10, 10);
        }
        ctx.restore();
    }

    scene: SceneData | null = null;
    selectedId: string | null = null;
    private ready = false;
}

function isPlaced(node: SceneNode): boolean {
    return node.kind === "image" || node.kind === "text";
}

function ensureFlatStyle(): void {
    if (document.getElementById("lian-scene-flat-style")) return;
    const style = document.createElement("style");
    style.id = "lian-scene-flat-style";
    style.textContent = ".lse-flat{position:fixed;z-index:30;display:none;box-sizing:border-box;background:#000}.lse-flat-canvas{width:100%;height:100%;display:block;touch-action:none}";
    document.head.append(style);
}

interface ScreenPlace {
    x: number;
    y: number;
    w: number;
    h: number;
    rotation: number;
}

function gesture(drag: Drag, x: number, y: number, fit: Fit): Place {
    const start = drag.place;
    const center = { x: fit.x + start.x * fit.w, y: fit.y + start.y * fit.h };
    const size = { w: start.w * fit.w, h: start.h * fit.h };
    if (drag.handle === "move") {
        return {
            x: start.x + (x - drag.pointerX) / fit.w,
            y: start.y + (y - drag.pointerY) / fit.h,
            w: start.w,
            h: start.h,
            rotation: start.rotation,
        };
    }
    if (drag.handle === "rotate") {
        return {
            ...start,
            rotation: Math.atan2(y - center.y, x - center.x) - drag.grab,
        };
    }
    const handle = HANDLES.find((item) => item.id === drag.handle);
    if (!handle) return start;
    const screen = { x: center.x, y: center.y, w: size.w, h: size.h, rotation: start.rotation };
    const opposite = toWorld({ x: -handle.sx * size.w / 2, y: -handle.sy * size.h / 2 }, screen);
    const local = toLocal(x, y, { ...screen, x: opposite.x, y: opposite.y, w: 0, h: 0 });
    let nextW = size.w;
    let nextH = size.h;
    if (handle.sx !== 0) nextW = Math.max(12, local.x * handle.sx);
    if (handle.sy !== 0) nextH = Math.max(12, local.y * handle.sy);
    const nextCenter = toWorld({ x: handle.sx * nextW / 2, y: handle.sy * nextH / 2 }, { ...screen, x: opposite.x, y: opposite.y });
    return {
        x: (nextCenter.x - fit.x) / fit.w,
        y: (nextCenter.y - fit.y) / fit.h,
        w: nextW / fit.w,
        h: nextH / fit.h,
        rotation: start.rotation,
    };
}

function hitHandle(x: number, y: number, place: ScreenPlace): DragHandle | null {
    const spin = toWorld({ x: 0, y: -place.h / 2 - 28 }, place);
    if (Math.hypot(x - spin.x, y - spin.y) <= 10) return "rotate";
    for (const handle of HANDLES) {
        const at = toWorld({ x: handle.sx * place.w / 2, y: handle.sy * place.h / 2 }, place);
        if (Math.abs(x - at.x) <= 8 && Math.abs(y - at.y) <= 8) return handle.id;
    }
    return null;
}

function toLocal(x: number, y: number, place: ScreenPlace): { x: number; y: number } {
    const dx = x - place.x;
    const dy = y - place.y;
    const c = Math.cos(place.rotation);
    const s = Math.sin(place.rotation);
    return { x: dx * c + dy * s, y: -dx * s + dy * c };
}

function toWorld(local: { x: number; y: number }, place: ScreenPlace): { x: number; y: number } {
    const c = Math.cos(place.rotation);
    const s = Math.sin(place.rotation);
    return {
        x: place.x + local.x * c - local.y * s,
        y: place.y + local.x * s + local.y * c,
    };
}

function sourceSize(picture: CanvasImageSource | null): { w: number; h: number } | null {
    if (!picture) return null;
    if (picture instanceof HTMLCanvasElement) return picture.width > 1 ? { w: picture.width, h: picture.height } : null;
    if (picture instanceof HTMLImageElement) {
        const w = picture.naturalWidth || picture.width;
        const h = picture.naturalHeight || picture.height;
        return w > 1 && h > 1 ? { w, h } : null;
    }
    return null;
}
