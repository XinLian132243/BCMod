import { t } from "../../locale";
import { cssUrls, ensureStyle, scopedCss } from "./css";
import { fillImage, refreshImages, sizeImages } from "./images";
import { clampPanel, placeWindow, type ViewBox } from "./layout";
import {
    MAX_UI_TEXT,
    MAX_UI_WINDOWS,
    applyPatch,
    clamp01,
    clip,
    findNode,
    parsePanel,
    plain,
    walk,
    type ScriptUiHost,
    type UiNode,
} from "./schema";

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

interface LiveWindow {
    key: string;
    entityId: string;
    tree: UiNode;
    root: HTMLDivElement;
    style: HTMLStyleElement;
    order: number;
    dragX: number | null;
    dragY: number | null;
}

interface PanelDrag {
    key: string;
    pointerId: number;
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
}

/** 脚本界面。宿主按校验后的树画 DOM，不执行脚本交来的函数。 */
export class ScriptUi {
    private readonly layer = document.createElement("div");
    private readonly windows = new Map<string, LiveWindow>();
    private readonly drafts = new Map<string, string>();
    private order = 0;
    private pointer = 0;
    private view: ViewBox | null = null;
    private drag: PanelDrag | null = null;

    constructor(private readonly host: ScriptUiHost) {
        ensureStyle();
        this.layer.className = "lsu-layer";
        document.body.append(this.layer);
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

    hits(x: number, y: number): boolean {
        const found = document.elementFromPoint(x, y);
        return Boolean(found && this.layer.contains(found));
    }

    show(raw: unknown, entityId: string, fallbackKey: string): void {
        const tree = parsePanel(raw, fallbackKey);
        if (!tree) return;
        const key = tree.key || fallbackKey;
        tree.key = key;
        const current = this.windows.get(key);
        if (!current && this.windows.size >= MAX_UI_WINDOWS) {
            const oldest = [...this.windows.values()].sort((a, b) => a.order - b.order)[0];
            if (oldest) this.close(oldest.key);
        }
        this.order += 1;
        if (current) {
            current.entityId = entityId;
            current.tree = tree;
            current.order = this.order;
            this.paint(current);
            this.raise(current);
            return;
        }
        const root = document.createElement("div");
        root.className = "lsu-win";
        root.dataset.key = key;
        const style = document.createElement("style");
        document.head.append(style);
        const live: LiveWindow = { key, entityId, tree, root, style, order: this.order, dragX: null, dragY: null };
        this.windows.set(key, live);
        this.layer.append(root);
        this.paint(live);
        this.raise(live);
        this.collectUrls(tree);
    }

    close(key?: string, entityId?: string): void {
        if (key) {
            this.drop(key);
            return;
        }
        if (!entityId) {
            for (const item of [...this.windows.keys()]) this.drop(item);
            return;
        }
        for (const item of [...this.windows.values()]) {
            if (item.entityId === entityId) this.drop(item.key);
        }
    }

    closeTop(): boolean {
        const top = [...this.windows.values()].sort((a, b) => b.order - a.order)[0];
        if (!top) return false;
        this.drop(top.key);
        return true;
    }

    patch(id: string, fields: unknown, key: string | undefined, entityId: string): void {
        const cleanId = clip(id, 32);
        if (!cleanId) return;
        const record = plain(fields);
        if (!record) return;
        const targets = key
            ? [this.windows.get(key)].filter((item): item is LiveWindow => Boolean(item))
            : [...this.windows.values()].filter((item) => item.entityId === entityId);
        for (const live of targets) {
            const node = findNode(live.tree, cleanId);
            if (!node) continue;
            applyPatch(node, record);
            this.paint(live);
        }
    }

    entityOf(key: string): string {
        return this.windows.get(key)?.entityId ?? "";
    }

    place(rect: DOMRect | null, visible: boolean): void {
        if (!visible || !rect) {
            this.layer.style.display = "none";
            return;
        }
        this.layer.style.display = "block";
        const left = rect.left;
        const top = rect.top;
        const width = rect.width / 2;
        const height = rect.height;
        this.view = { left, top, width, height };
        for (const live of this.windows.values()) {
            placeWindow(live, this.view);
            sizeImages(live.root);
        }
        this.refreshImages();
        for (const live of this.windows.values()) sizeImages(live.root);
    }

    hide(): void {
        this.close();
        this.layer.style.display = "none";
        this.drafts.clear();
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

    private paint(live: LiveWindow): void {
        const tree = live.tree;
        live.root.replaceChildren();
        live.root.dataset.key = live.key;
        const head = document.createElement("div");
        head.className = "lsu-head";
        const title = document.createElement("div");
        title.className = "lsu-title";
        title.textContent = tree.title ?? "";
        const close = document.createElement("button");
        close.type = "button";
        close.className = "lsu-x";
        close.textContent = "×";
        close.title = t("ui.close");
        close.addEventListener("pointerup", (event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            this.drop(live.key);
        });
        head.append(title, close);
        this.bindDrag(live, head);
        const body = document.createElement("div");
        body.className = "lsu-body";
        for (const child of tree.children ?? []) body.append(this.render(live, child));
        live.root.append(head, body);
        this.bindChrome(live);
        this.applyLook(live.root, tree);
        live.style.textContent = scopedCss(tree.css ?? "", live.key);
        this.collectUrls(tree);
        sizeImages(live.root);
    }

    private bindDrag(live: LiveWindow, head: HTMLElement): void {
        head.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) return;
            if (event.target instanceof Element && event.target.closest(".lsu-x")) return;
            event.preventDefault();
            event.stopPropagation();
            this.raise(live);
            const rect = live.root.getBoundingClientRect();
            this.drag = {
                key: live.key,
                pointerId: event.pointerId,
                startX: event.clientX,
                startY: event.clientY,
                origLeft: rect.left,
                origTop: rect.top,
            };
            head.setPointerCapture(event.pointerId);
        });
        head.addEventListener("pointermove", (event) => {
            const drag = this.drag;
            if (!drag || drag.key !== live.key || drag.pointerId !== event.pointerId) return;
            const next = clampPanel(
                drag.origLeft + event.clientX - drag.startX,
                drag.origTop + event.clientY - drag.startY,
                live.root.offsetWidth,
                live.root.offsetHeight,
                this.view,
            );
            live.dragX = next.x;
            live.dragY = next.y;
            live.root.style.left = `${next.x}px`;
            live.root.style.top = `${next.y}px`;
        });
        const end = (event: PointerEvent) => {
            if (!this.drag || this.drag.key !== live.key || this.drag.pointerId !== event.pointerId) return;
            this.drag = null;
        };
        head.addEventListener("pointerup", end);
        head.addEventListener("pointercancel", end);
    }

    private bindChrome(live: LiveWindow): void {
        live.root.onpointerdown = (event) => {
            event.stopPropagation();
            this.raise(live);
            if (event.pointerType !== "mouse") this.pointer = event.pointerId;
        };
        live.root.onpointerup = (event) => {
            if (this.pointer && event.pointerId !== this.pointer) return;
            this.pointer = 0;
        };
    }

    private render(live: LiveWindow, node: UiNode): HTMLElement {
        if (node.hidden) {
            const hidden = document.createElement("div");
            hidden.hidden = true;
            return hidden;
        }
        if (node.type === "row" || node.type === "col") {
            const box = document.createElement("div");
            box.className = node.type === "row" ? "lsu-row" : "lsu-col";
            if (node.gap != null) box.style.gap = `${node.gap}px`;
            for (const child of node.children ?? []) box.append(this.render(live, child));
            this.applyLook(box, node);
            return box;
        }
        if (node.type === "text") {
            const text = document.createElement("div");
            text.className = "lsu-text";
            text.dataset.id = node.id ?? "";
            text.textContent = node.text ?? "";
            this.applyLook(text, node);
            return text;
        }
        if (node.type === "button") {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "lsu-btn";
            button.dataset.id = node.id ?? "";
            button.textContent = node.label ?? node.text ?? "";
            button.addEventListener("pointerup", (event) => {
                if (event.button !== 0) return;
                event.preventDefault();
                event.stopPropagation();
                if (node.id) this.host.onEvent(live.key, node.id, true);
            });
            this.applyLook(button, node);
            return button;
        }
        if (node.type === "input") {
            const input = document.createElement("input");
            input.type = "text";
            input.className = "lsu-input";
            input.dataset.id = node.id ?? "";
            input.maxLength = MAX_UI_TEXT;
            const draft = node.id ? this.drafts.get(`${live.key}\0${node.id}`) : undefined;
            input.value = draft ?? String(node.value ?? "");
            let composing = false;
            input.addEventListener("compositionstart", () => {
                composing = true;
            });
            input.addEventListener("compositionend", () => {
                composing = false;
                this.commitInput(live, node, input);
            });
            input.addEventListener("input", () => {
                if (node.id) this.drafts.set(`${live.key}\0${node.id}`, input.value);
            });
            input.addEventListener("focus", () => {
                input.scrollIntoView({ block: "nearest", inline: "nearest" });
            });
            input.addEventListener("blur", () => {
                if (!composing) this.commitInput(live, node, input);
            });
            input.addEventListener("keydown", (event) => {
                if (event.key === "Enter" && !composing) this.commitInput(live, node, input);
            });
            this.applyLook(input, node);
            return input;
        }
        if (node.type === "slider") {
            const slider = document.createElement("input");
            slider.type = "range";
            slider.className = "lsu-slider";
            slider.dataset.id = node.id ?? "";
            slider.min = String(node.min ?? 0);
            slider.max = String(node.max ?? 1);
            slider.step = "any";
            slider.value = String(typeof node.value === "number" ? node.value : node.min ?? 0);
            slider.addEventListener("pointerup", () => {
                if (node.id) this.host.onEvent(live.key, node.id, Number(slider.value));
            });
            this.applyLook(slider, node);
            return slider;
        }
        if (node.type === "check") {
            const label = document.createElement("label");
            label.className = "lsu-check";
            const box = document.createElement("input");
            box.type = "checkbox";
            box.dataset.id = node.id ?? "";
            box.checked = node.value === true;
            const text = document.createElement("span");
            text.textContent = node.label ?? node.text ?? "";
            box.addEventListener("change", () => {
                if (node.id) this.host.onEvent(live.key, node.id, box.checked);
            });
            label.append(box, text);
            this.applyLook(label, node);
            return label;
        }
        if (node.type === "image") {
            const frame = document.createElement("div");
            frame.className = "lsu-image";
            frame.dataset.id = node.id ?? "";
            const url = node.url || (node.asset ? this.host.assetUrl(node.asset) : "");
            frame.dataset.url = url;
            fillImage(frame, url, this.host);
            this.applyLook(frame, node);
            if (node.w != null) frame.dataset.w = String(clamp01(node.w));
            if (node.h != null) frame.dataset.h = String(clamp01(node.h));
            return frame;
        }
        const spacer = document.createElement("div");
        spacer.className = "lsu-spacer";
        if (node.w != null) spacer.style.width = `${clamp01(node.w) * 100}%`;
        if (node.h != null) spacer.style.height = `${Math.max(4, clamp01(node.h) * 80)}px`;
        return spacer;
    }

    private commitInput(live: LiveWindow, node: UiNode, input: HTMLInputElement): void {
        if (!node.id) return;
        const value = input.value.slice(0, MAX_UI_TEXT);
        this.drafts.set(`${live.key}\0${node.id}`, value);
        node.value = value;
        this.host.onEvent(live.key, node.id, value);
    }

    private refreshImages(): void {
        for (const live of this.windows.values()) refreshImages(live.root, this.host);
    }

    private applyLook(el: HTMLElement, node: UiNode): void {
        if (node.color) el.style.color = node.color;
        if (node.background) el.style.background = node.background;
        if (node.font) el.style.fontFamily = node.font;
        if (node.fontSize) el.style.fontSize = `${node.fontSize}px`;
        if (node.align === "left" || node.align === "center" || node.align === "right") el.style.textAlign = node.align;
        if (node.css && /^[A-Za-z_][\w-]*$/.test(node.css)) el.classList.add(node.css);
        if (node.x != null || node.y != null) {
            el.style.position = "absolute";
            if (node.x != null) el.style.left = `${clamp01(node.x) * 100}%`;
            if (node.y != null) el.style.top = `${clamp01(node.y) * 100}%`;
        }
        if (node.type !== "image" && node.type !== "panel") {
            if (node.w != null) el.style.width = `${clamp01(node.w) * 100}%`;
            if (node.h != null) el.style.height = `${clamp01(node.h) * 100}%`;
        }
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
