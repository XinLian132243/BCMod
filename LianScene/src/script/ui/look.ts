import { clamp01, type UiNode } from "./schema";

export function resetLook(el: HTMLElement): void {
    el.style.color = "";
    el.style.background = "";
    el.style.fontFamily = "";
    el.style.fontSize = "";
    el.style.textAlign = "";
    delete el.dataset.place;
    delete el.dataset.pack;
    delete el.dataset.wrap;
    delete el.dataset.fit;
    delete el.dataset.clip;
    for (const name of Array.from(el.classList)) {
        if (!name.startsWith("lsu-")) el.classList.remove(name);
    }
    if (el.classList.contains("lsu-win")) return;
    el.style.flex = "";
    if (!el.classList.contains("lsu-canvas-frame")) {
        el.style.width = "";
        el.style.height = "";
        el.style.position = "";
        el.style.left = "";
        el.style.top = "";
    } else {
        el.style.position = "relative";
        el.style.left = "";
        el.style.top = "";
    }
    el.style.minWidth = "";
    el.style.maxWidth = "";
    el.style.gap = "";
    el.style.gridTemplateColumns = "";
}

/** 排版只认节点字段。脚本 CSS 不能再改这些属性。 */
export function applyLook(el: HTMLElement, node: UiNode): void {
    if (node.color) el.style.color = node.color;
    if (node.background) el.style.background = node.background;
    if (node.font) el.style.fontFamily = node.font;
    if (node.fontSize) el.style.fontSize = `${node.fontSize}px`;
    if (node.align === "left" || node.align === "center" || node.align === "right") el.style.textAlign = node.align;
    // css 字段是类名，可以写多个用空格隔开。只认字母开头的名字，挡住选择器注入。
    if (node.css) {
        for (const name of node.css.split(/\s+/)) {
            if (/^[A-Za-z_][\w-]*$/.test(name) && !name.startsWith("lsu-")) el.classList.add(name);
        }
    }
    if (node.type === "panel") return;
    if (node.gap != null) el.style.gap = `${node.gap}px`;
    if (node.type === "grid") {
        el.style.gridTemplateColumns = node.tracks || `repeat(${node.cols ?? 2}, minmax(0, 1fr))`;
    }
    if (node.place) el.dataset.place = node.place;
    if (node.pack) el.dataset.pack = node.pack;
    if (node.wrap) el.dataset.wrap = "1";
    if (node.fit) el.dataset.fit = node.fit;
    if (node.clip) el.dataset.clip = node.clip;
    if (node.grow === 0) el.style.flex = "0 0 auto";
    else if (node.grow != null) el.style.flex = `${node.grow} 1 0`;
    if (node.x != null || node.y != null) {
        el.style.position = "absolute";
        if (node.x != null) el.style.left = `${clamp01(node.x) * 100}%`;
        if (node.y != null) el.style.top = `${clamp01(node.y) * 100}%`;
    }
    if (node.type !== "image" && node.type !== "canvas") {
        if (node.w != null) el.style.width = `${clamp01(node.w) * 100}%`;
        if (node.h != null) el.style.height = `${clamp01(node.h) * 100}%`;
    }
    if (node.wide != null) {
        el.style.width = `${node.wide}px`;
        el.style.minWidth = `${node.wide}px`;
        el.style.maxWidth = `${node.wide}px`;
    }
    if (node.high != null && node.type !== "canvas") el.style.height = `${node.high}px`;
}
