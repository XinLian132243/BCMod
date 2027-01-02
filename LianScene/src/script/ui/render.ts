import { canvasFrame, syncCanvas } from "./canvas";
import { fillImage } from "./images";
import { applyLook, resetLook } from "./look";
import type { LiveWindow } from "./live";
import {
    MAX_UI_TEXT,
    clamp01,
    findNode,
    sameShape,
    type ScriptUiHost,
    type UiNode,
} from "./schema";

export interface UiPaint {
    host: ScriptUiHost;
    drafts: Map<string, string>;
    commitInput(live: LiveWindow, node: UiNode, input: HTMLInputElement): void;
}

export function paintTree(live: LiveWindow, tree: UiNode, paint: UiPaint): boolean {
    const nextKey = JSON.stringify(tree);
    if (live.paintKey === nextKey) return false;
    const previous = live.tree;
    live.tree = tree;
    live.title.textContent = tree.title ?? "";
    resetLook(live.root);
    applyLook(live.root, tree);
    const kids = tree.children ?? [];
    if (live.paintKey && sameShape(previous, tree) && live.body.childElementCount === kids.length) {
        kids.forEach((child, index) => reconcile(live, live.body.children[index] as HTMLElement, child, paint));
    } else {
        live.body.replaceChildren();
        for (const child of kids) live.body.append(renderNode(live, child, paint));
    }
    live.paintKey = nextKey;
    return true;
}

export function renderNode(live: LiveWindow, node: UiNode, paint: UiPaint): HTMLElement {
    const el = buildNode(live, node, paint);
    el.hidden = node.hidden === true;
    setDisabled(el, node);
    return el;
}

function reconcile(live: LiveWindow, el: HTMLElement, node: UiNode, paint: UiPaint): void {
    if (!matches(el, node)) {
        el.replaceWith(renderNode(live, node, paint));
        return;
    }
    el.hidden = node.hidden === true;
    setDisabled(el, node);
    if (node.type === "row" || node.type === "col" || node.type === "grid") {
        resetLook(el);
        applyLook(el, node);
        const kids = node.children ?? [];
        if (el.childElementCount !== kids.length) {
            el.replaceChildren();
            for (const child of kids) el.append(renderNode(live, child, paint));
            return;
        }
        kids.forEach((child, index) => reconcile(live, el.children[index] as HTMLElement, child, paint));
        return;
    }
    if (node.type === "text") {
        el.textContent = node.text ?? "";
    } else if (node.type === "button") {
        el.textContent = node.label ?? node.text ?? "";
    } else if (node.type === "input" && el instanceof HTMLInputElement) {
        syncInput(live, el, node, paint);
    } else if (node.type === "slider" && el instanceof HTMLInputElement) {
        el.min = String(node.min ?? 0);
        el.max = String(node.max ?? 1);
        if (document.activeElement !== el) el.value = String(typeof node.value === "number" ? node.value : node.min ?? 0);
    } else if (node.type === "check") {
        const box = el.querySelector("input");
        const text = el.querySelector("span");
        if (box) box.checked = node.value === true;
        if (text) text.textContent = node.label ?? node.text ?? "";
    } else if (node.type === "image") {
        const url = node.url || (node.asset ? paint.host.assetUrl(node.asset) : "");
        if (el.dataset.url !== url) {
            el.dataset.url = url;
            fillImage(el, url, paint.host);
        }
        if (node.w != null) el.dataset.w = String(clamp01(node.w));
        else delete el.dataset.w;
        if (node.h != null) el.dataset.h = String(clamp01(node.h));
        else delete el.dataset.h;
    }
    resetLook(el);
    applyLook(el, node);
    if (node.type === "canvas") {
        const canvas = el.querySelector("canvas");
        if (canvas instanceof HTMLCanvasElement) syncCanvas(canvas, node);
    }
}

function matches(el: HTMLElement, node: UiNode): boolean {
    if (node.type === "row") return el.classList.contains("lsu-row");
    if (node.type === "col") return el.classList.contains("lsu-col");
    if (node.type === "grid") return el.classList.contains("lsu-grid");
    if (node.type === "text") return el.classList.contains("lsu-text");
    if (node.type === "button") return el.classList.contains("lsu-btn") && el.dataset.id === (node.id ?? "");
    if (node.type === "input") return el.classList.contains("lsu-input") && el.dataset.id === (node.id ?? "");
    if (node.type === "slider") return el.classList.contains("lsu-slider") && el.dataset.id === (node.id ?? "");
    if (node.type === "check") return el.classList.contains("lsu-check");
    if (node.type === "image") return el.classList.contains("lsu-image");
    if (node.type === "canvas") return el.classList.contains("lsu-canvas-frame") && el.dataset.id === (node.id ?? "");
    if (node.type === "spacer") return el.classList.contains("lsu-spacer");
    return false;
}

function buildNode(live: LiveWindow, node: UiNode, paint: UiPaint): HTMLElement {
    if (node.type === "row" || node.type === "col" || node.type === "grid") {
        const box = document.createElement("div");
        box.className = node.type === "row" ? "lsu-row" : node.type === "col" ? "lsu-col" : "lsu-grid";
        for (const child of node.children ?? []) box.append(renderNode(live, child, paint));
        applyLook(box, node);
        return box;
    }
    if (node.type === "text") {
        const text = document.createElement("div");
        text.className = "lsu-text";
        text.dataset.id = node.id ?? "";
        text.textContent = node.text ?? "";
        applyLook(text, node);
        return text;
    }
    if (node.type === "button") {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "lsu-btn";
        button.dataset.id = node.id ?? "";
        button.textContent = node.label ?? node.text ?? "";
        button.addEventListener("pointerup", (event) => {
            if (event.button !== 0 || button.disabled) return;
            event.preventDefault();
            event.stopPropagation();
            commitFocusedInput(live, paint);
            if (node.id) paint.host.onEvent(live.key, node.id, true);
        });
        applyLook(button, node);
        return button;
    }
    if (node.type === "input") {
        const input = document.createElement("input");
        input.type = "text";
        input.className = "lsu-input";
        input.dataset.id = node.id ?? "";
        input.maxLength = MAX_UI_TEXT;
        const draft = node.id ? paint.drafts.get(`${live.key}\0${node.id}`) : undefined;
        input.value = draft ?? String(node.value ?? "");
        input.dataset.scriptValue = String(node.value ?? "");
        let composing = false;
        input.addEventListener("compositionstart", () => {
            composing = true;
        });
        input.addEventListener("compositionend", () => {
            composing = false;
            if (node.id) paint.drafts.set(`${live.key}\0${node.id}`, input.value);
        });
        input.addEventListener("input", () => {
            if (node.id) paint.drafts.set(`${live.key}\0${node.id}`, input.value);
        });
        input.addEventListener("focus", () => {
            input.scrollIntoView({ block: "nearest", inline: "nearest" });
        });
        input.addEventListener("blur", () => {
            if (!composing) paint.commitInput(live, node, input);
        });
        input.addEventListener("keydown", (event) => {
            if (event.key !== "Enter" || composing) return;
            event.preventDefault();
            paint.commitInput(live, node, input);
            if (node.submit) paint.host.onEvent(live.key, node.submit, true);
        });
        applyLook(input, node);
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
            if (node.id) paint.host.onEvent(live.key, node.id, Number(slider.value));
        });
        applyLook(slider, node);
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
            if (node.id) paint.host.onEvent(live.key, node.id, box.checked);
        });
        label.append(box, text);
        applyLook(label, node);
        return label;
    }
    if (node.type === "image") {
        const frame = document.createElement("div");
        frame.className = "lsu-image";
        frame.dataset.id = node.id ?? "";
        const url = node.url || (node.asset ? paint.host.assetUrl(node.asset) : "");
        frame.dataset.url = url;
        fillImage(frame, url, paint.host);
        applyLook(frame, node);
        if (node.w != null) frame.dataset.w = String(clamp01(node.w));
        if (node.h != null) frame.dataset.h = String(clamp01(node.h));
        return frame;
    }
    if (node.type === "canvas") {
        const frame = canvasFrame(live, node, paint.host);
        applyLook(frame, node);
        const canvas = frame.querySelector("canvas");
        if (canvas instanceof HTMLCanvasElement) syncCanvas(canvas, node);
        return frame;
    }
    const spacer = document.createElement("div");
    spacer.className = "lsu-spacer";
    applyLook(spacer, node);
    if (node.h != null) spacer.style.height = `${Math.max(4, clamp01(node.h) * 80)}px`;
    return spacer;
}

function setDisabled(el: HTMLElement, node: UiNode): void {
    const disabled = node.disabled === true;
    if (el instanceof HTMLButtonElement || el instanceof HTMLInputElement) {
        el.disabled = disabled;
        return;
    }
    const inner = el.querySelector("button, input");
    if (inner instanceof HTMLButtonElement || inner instanceof HTMLInputElement) inner.disabled = disabled;
}

/** 脚本改了输入值时立刻写回，包括清空。正在打字且脚本值没变时，才保住当前草稿。 */
function syncInput(live: LiveWindow, el: HTMLInputElement, node: UiNode, paint: UiPaint): void {
    const scriptValue = String(node.value ?? "");
    const key = node.id ? `${live.key}\0${node.id}` : "";
    if (el.dataset.scriptValue !== scriptValue) {
        if (key) paint.drafts.delete(key);
        el.value = scriptValue;
        el.dataset.scriptValue = scriptValue;
        return;
    }
    const draft = key ? paint.drafts.get(key) : undefined;
    if (document.activeElement !== el) {
        el.value = draft ?? scriptValue;
        return;
    }
    if (draft == null && el.value !== scriptValue) el.value = scriptValue;
}

function commitFocusedInput(live: LiveWindow, paint: UiPaint): void {
    const active = document.activeElement;
    if (!(active instanceof HTMLInputElement) || !live.root.contains(active) || !active.dataset.id) return;
    const node = findNode(live.tree, active.dataset.id);
    if (node?.type === "input") paint.commitInput(live, node, active);
}
