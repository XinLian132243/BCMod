import { clamp01, type UiNode } from "./schema";

export function resetLook(el: HTMLElement): void {
    el.style.color = "";
    el.style.background = "";
    el.style.fontFamily = "";
    el.style.fontSize = "";
    el.style.textAlign = "";
    el.style.flex = "";
    el.style.width = "";
    el.style.height = "";
    el.style.minWidth = "";
    el.style.maxWidth = "";
}

export function applyLook(el: HTMLElement, node: UiNode): void {
    if (node.color) el.style.color = node.color;
    if (node.background) el.style.background = node.background;
    if (node.font) el.style.fontFamily = node.font;
    if (node.fontSize) el.style.fontSize = `${node.fontSize}px`;
    if (node.align === "left" || node.align === "center" || node.align === "right") el.style.textAlign = node.align;
    if (node.css && /^[A-Za-z_][\w-]*$/.test(node.css)) el.classList.add(node.css);
    if (node.grow === 0) el.style.flex = "0 0 auto";
    else if (node.grow != null) el.style.flex = `${node.grow} 1 0`;
    if (node.x != null || node.y != null) {
        el.style.position = "absolute";
        if (node.x != null) el.style.left = `${clamp01(node.x) * 100}%`;
        if (node.y != null) el.style.top = `${clamp01(node.y) * 100}%`;
    }
    if (node.type !== "image" && node.type !== "panel") {
        if (node.w != null) el.style.width = `${clamp01(node.w) * 100}%`;
        if (node.h != null) el.style.height = `${clamp01(node.h) * 100}%`;
    }
    if (node.wide != null) {
        el.style.width = `${node.wide}px`;
        el.style.minWidth = `${node.wide}px`;
        el.style.maxWidth = `${node.wide}px`;
    }
    if (node.high != null) el.style.height = `${node.high}px`;
}
