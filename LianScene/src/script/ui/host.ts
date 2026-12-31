import { askOpen, askOwner, dismissAsk, showAsk } from "./ask";
import { clearCanvasEl, fitScriptCanvases, lineOnCanvas, linesOnCanvas } from "./canvas";
import { cssUrls, ensureStyle, scopedCss } from "./css";
import { refreshImages, sizeImages } from "./images";
import { placeWindow, type ViewBox } from "./layout";
import type { LiveWindow, PanelDrag } from "./live";
import { paintTree } from "./render";
import {
    MAX_UI_TEXT,
    MAX_UI_WINDOWS,
    applyPatch,
    clip,
    findNode,
    parsePanel,
    plain,
    walk,
    type ScriptUiHost,
    type UiNode,
} from "./schema";
import { mountWindow } from "./window";

export {
    MAX_UI_CSS,
    MAX_UI_DEPTH,
    MAX_UI_KEY,
    MAX_UI_NODES,
    MAX_UI_TEXT,
    MAX_UI_WINDOWS,
    parsePanel,
    type ScriptUiHost,
    type UiNode,
    type UiWindow,
} from "./schema";

/** 脚本界面。宿主按校验后的树画 DOM，不执行脚本交来的函数。 */
export class ScriptUi {
    private readonly layer = document.createElement("div");
    private readonly windows = new Map<string, LiveWindow>();
    private readonly drafts = new Map<string, string>();
    private order = 0;
    private pointer = 0;
    private view: ViewBox | null = null;
    private bounds: ViewBox | null = null;
    private drag: PanelDrag | null = null;
    private clickGuard = 0;

    constructor(private readonly host: ScriptUiHost) {
        ensureStyle();
        this.layer.className = "lsu-layer";
        document.body.append(this.layer);
        const mark = () => {
            this.clickGuard = performance.now();
        };
        this.layer.addEventListener("pointerdown", mark, true);
        this.layer.addEventListener("pointerup", mark, true);
    }

    setTrust(handler: () => void): void {
        this.host.onTrust = handler;
    }

    keys(): string[] {
        return [...this.windows.keys()];
    }

    has(): boolean {
        return this.windows.size > 0;
    }

    owns(node: Node): boolean {
        return this.layer.contains(node);
    }

    /** 刚点过脚本界面时，挡住随后落到场景上的那一次点击。 */
    holdsClick(): boolean {
        if (performance.now() - this.clickGuard > 400) return false;
        this.clickGuard = 0;
        return true;
    }

    shown(key?: string, entityId?: string): boolean {
        if (key && entityId) return this.windows.has(this.liveKey(entityId, key));
        if (key) return [...this.windows.values()].some((item) => item.key === key || item.key.endsWith(`\0${key}`));
        if (!entityId) return this.windows.size > 0;
        for (const item of this.windows.values()) {
            if (item.entityId === entityId) return true;
        }
        return false;
    }

    private liveKey(entityId: string, key: string): string {
        return `${entityId}\0${key}`;
    }

    hits(x: number, y: number): boolean {
        if (askOpen()) {
            const found = document.elementFromPoint(x, y);
            if (found instanceof Element && found.closest(".lsu-ask-back")) return true;
        }
        for (const live of this.windows.values()) {
            const rect = live.root.getBoundingClientRect();
            if (x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom) return true;
        }
        return false;
    }

    show(raw: unknown, entityId: string, fallbackKey: string): void {
        const tree = parsePanel(raw, fallbackKey);
        if (!tree) return;
        const key = tree.key || fallbackKey;
        tree.key = key;
        const liveId = this.liveKey(entityId, key);
        const current = this.windows.get(liveId);
        if (!current && this.windows.size >= MAX_UI_WINDOWS) {
            const oldest = [...this.windows.values()].sort((a, b) => a.order - b.order)[0];
            if (oldest) this.drop(oldest.key);
        }
        this.order += 1;
        if (current) {
            current.entityId = entityId;
            this.sync(current, tree);
            this.raise(current);
            return;
        }
        const live = this.mount(liveId, entityId, tree);
        this.windows.set(liveId, live);
        this.layer.append(live.root);
        this.sync(live, tree);
        this.raise(live);
    }

    /** 只改已经打开的界面。关掉后不会重新打开。 */
    update(raw: unknown, entityId: string, fallbackKey: string): void {
        const tree = parsePanel(raw, fallbackKey);
        if (!tree) return;
        const key = tree.key || fallbackKey;
        tree.key = key;
        const current = this.windows.get(this.liveKey(entityId, key));
        if (!current || current.entityId !== entityId) return;
        this.sync(current, tree);
    }

    close(key?: string, entityId?: string): void {
        if (key && entityId) {
            this.dropAsk(entityId);
            this.drop(this.liveKey(entityId, key));
            return;
        }
        if (key) {
            for (const item of [...this.windows.values()]) {
                if (item.key === key || item.key.endsWith(`\0${key}`)) this.drop(item.key);
            }
            return;
        }
        if (!entityId) {
            dismissAsk(false);
            for (const item of [...this.windows.keys()]) this.drop(item);
            return;
        }
        this.dropAsk(entityId);
        for (const item of [...this.windows.values()]) {
            if (item.entityId === entityId) this.drop(item.key);
        }
    }

    closeTop(): boolean {
        if (askOpen()) {
            dismissAsk(false);
            return true;
        }
        const top = [...this.windows.values()].sort((a, b) => b.order - a.order)[0];
        if (!top) return false;
        this.host.onEvent(top.key, "close", true);
        return true;
    }

    confirm(entityId: string, key: string, id: string, text: string, alert: boolean): void {
        const cleanId = clip(id, 32);
        const clean = clip(text, MAX_UI_TEXT);
        if (!entityId || !cleanId || !clean) return;
        const liveKey = this.askKey(entityId, key);
        if (!liveKey) return;
        showAsk({ entityId, key: liveKey, id: cleanId, alert }, clean, (ask, ok) => {
            this.host.onEvent(ask.key, ask.id, ok);
        });
    }

    hasCanvas(key: string, id: string): boolean {
        const live = this.windows.get(key) ?? [...this.windows.values()].find((item) => item.key === key || item.key.endsWith(`\0${key}`));
        return Boolean(live?.canvases.has(clip(id, 32)));
    }

    drawing(): boolean {
        for (const live of this.windows.values()) {
            for (const canvas of live.canvases.values()) {
                if (canvas.dataset.drawing === "1") return true;
            }
        }
        return false;
    }

    line(entityId: string, id: string, x1: number, y1: number, x2: number, y2: number, color: string, width = 3): void {
        const canvas = this.findCanvas(entityId, id);
        if (canvas) lineOnCanvas(canvas, x1, y1, x2, y2, color, width);
    }

    lines(entityId: string, id: string, points: number[], color: string, width = 3): void {
        const canvas = this.findCanvas(entityId, id);
        if (canvas) linesOnCanvas(canvas, points, color, width);
    }

    clearCanvas(entityId: string, id: string): void {
        const canvas = this.findCanvas(entityId, id);
        if (canvas) clearCanvasEl(canvas, canvas.dataset.bg || "#ffffff");
    }

    patch(id: string, fields: unknown, key: string | undefined, entityId: string): void {
        const cleanId = clip(id, 32);
        if (!cleanId) return;
        const record = plain(fields);
        if (!record) return;
        const targets = key
            ? [this.windows.get(this.liveKey(entityId, key))].filter((item): item is LiveWindow => Boolean(item && item.entityId === entityId))
            : [...this.windows.values()].filter((item) => item.entityId === entityId);
        for (const live of targets) {
            const node = findNode(live.tree, cleanId);
            if (!node) continue;
            applyPatch(node, record);
            this.sync(live, live.tree);
        }
    }

    entityOf(key: string): string {
        return this.windows.get(key)?.entityId ?? [...this.windows.values()].find((item) => item.key === key)?.entityId ?? "";
    }

    private askKey(entityId: string, key: string): string {
        if (key && this.windows.has(key)) return key;
        if (key && this.windows.has(this.liveKey(entityId, key))) return this.liveKey(entityId, key);
        return [...this.windows.values()].find((item) => item.entityId === entityId)?.key ?? "";
    }

    place(rect: DOMRect | null, visible: boolean): void {
        if (!visible || !rect) {
            this.layer.style.display = "none";
            return;
        }
        this.layer.style.display = "block";
        const left = rect.left;
        const top = rect.top;
        // 面板按整个画布算宽度。以前只算一半，手机竖屏下内容区只剩一百多像素，
        // 固定宽度的列会把旁边的内容挤没。
        const width = rect.width;
        const height = rect.height;
        this.view = { left, top, width, height };
        this.bounds = { left: rect.left, top: rect.top, width: rect.width, height: rect.height };
        for (const live of this.windows.values()) {
            placeWindow(live, this.view, this.bounds);
            sizeImages(live.root);
            fitScriptCanvases(live.root);
        }
        this.refreshImages();
        for (const live of this.windows.values()) {
            sizeImages(live.root);
            fitScriptCanvases(live.root);
        }
    }

    hide(): void {
        dismissAsk(false);
        this.close();
        this.layer.style.display = "none";
        this.drafts.clear();
    }

    private dropAsk(entityId: string): void {
        if (askOwner()?.entityId === entityId) dismissAsk(false);
    }

    private findCanvas(entityId: string, id: string): HTMLCanvasElement | null {
        const cleanId = clip(id, 32);
        if (!cleanId) return null;
        for (const live of this.windows.values()) {
            if (live.entityId !== entityId) continue;
            const canvas = live.canvases.get(cleanId);
            if (canvas) return canvas;
        }
        return null;
    }

    private drop(key: string): void {
        const live = this.windows.get(key);
        if (!live) return;
        live.root.remove();
        live.style.remove();
        this.windows.delete(key);
        if (this.drag?.key === key) this.drag = null;
        for (const draft of [...this.drafts.keys()]) {
            if (draft.startsWith(`${key}\0`)) this.drafts.delete(draft);
        }
    }

    private raise(live: LiveWindow): void {
        this.order += 1;
        live.order = this.order;
        live.root.style.zIndex = String(100000 + live.order);
    }

    private mount(key: string, entityId: string, tree: UiNode): LiveWindow {
        return mountWindow(
            key,
            entityId,
            tree,
            this.order,
            (item) => this.host.onEvent(item, "close", true),
            (live) => this.raise(live),
            () => this.drag,
            (drag) => {
                this.drag = drag;
            },
            () => this.bounds ?? this.view,
            () => this.pointer,
            (id) => {
                this.pointer = id;
            },
        );
    }

    private sync(live: LiveWindow, tree: UiNode): void {
        const painted = paintTree(live, tree, {
            host: this.host,
            drafts: this.drafts,
            commitInput: (item, node, input) => this.commitInput(item, node, input),
        });
        if (!painted) return;
        live.style.textContent = scopedCss(tree.css ?? "", live.key);
        this.collectUrls(tree);
        sizeImages(live.root);
        fitScriptCanvases(live.root);
    }

    private commitInput(live: LiveWindow, node: UiNode, input: HTMLInputElement): void {
        if (!node.id || input.disabled) return;
        const value = input.value.slice(0, MAX_UI_TEXT);
        this.drafts.delete(`${live.key}\0${node.id}`);
        node.value = value;
        this.host.onEvent(live.key, node.id, value);
    }

    private refreshImages(): void {
        for (const live of this.windows.values()) refreshImages(live.root, this.host);
    }

    private collectUrls(tree: UiNode): void {
        const urls: string[] = [];
        walk(tree, (node) => {
            if (node.url) urls.push(node.url);
            if (node.asset) {
                const url = this.host.assetUrl(node.asset);
                if (url) urls.push(url);
            }
            if (node.css) urls.push(...cssUrls(node.css));
        });
        if (tree.css) urls.push(...cssUrls(tree.css));
        this.host.remember(urls);
    }
}
