export const MAX_UI_WINDOWS = 4;
export const MAX_UI_NODES = 320;
export const MAX_UI_DEPTH = 6;
export const MAX_UI_TEXT = 200;
export const MAX_UI_KEY = 32;
export const MAX_UI_CSS = 4000;

const KINDS = new Set(["panel", "row", "col", "grid", "text", "button", "input", "slider", "check", "image", "canvas", "spacer"]);
const DANGEROUS = new Set(["__proto__", "constructor", "prototype"]);
const FONT_OK = /^[\w\s,"'-]+$/;
const COLOR_OK = /^(#[0-9a-fA-F]{3,8}|rgba?\([\d\s.,%]+\)|[a-zA-Z]+)$/;

export interface UiNode {
    type: string;
    id?: string;
    key?: string;
    title?: string;
    text?: string;
    label?: string;
    value?: string | number | boolean;
    min?: number;
    max?: number;
    gap?: number;
    cols?: number;
    tracks?: string;
    grow?: number;
    place?: string;
    pack?: string;
    wrap?: boolean;
    fit?: string;
    clip?: string;
    wide?: number;
    high?: number;
    /** 宽高比（宽 ÷ 高）。写了它就按宽度自己算高度，窄屏上不会被压成细条。 */
    ratio?: number;
    x?: number;
    y?: number;
    w?: number;
    h?: number;
    color?: string;
    background?: string;
    font?: string;
    fontSize?: number;
    align?: string;
    css?: string;
    asset?: string;
    url?: string;
    hidden?: boolean;
    disabled?: boolean;
    draw?: boolean;
    submit?: string;
    children?: UiNode[];
}

export interface UiWindow {
    key: string;
    entityId: string;
    tree: UiNode;
    order: number;
}

export interface ScriptUiHost {
    picture(url: string): { state: "loading" | "ready" | "failed" | "blocked"; image: CanvasImageSource | null };
    remember(urls: string[]): void;
    assetUrl(id: string): string;
    onEvent(key: string, id: string, value: string | number | boolean): void;
    onTrust(): void;
    requestTrust(url: string): void;
}

export function parsePanel(raw: unknown, fallbackKey: string): UiNode | null {
    const record = plain(raw);
    if (!record) return null;
    const tree = readNode(record, 0, { count: 0 });
    if (!tree || tree.type !== "panel") return null;
    tree.key = clip(typeof record.key === "string" ? record.key : fallbackKey, MAX_UI_KEY) || fallbackKey;
    return tree;
}

export function applyPatch(node: UiNode, fields: Record<string, unknown>): void {
    if (typeof fields.label === "string") node.label = clip(fields.label, MAX_UI_TEXT);
    if (typeof fields.text === "string") node.text = clip(fields.text, MAX_UI_TEXT);
    if (typeof fields.value === "string") node.value = clip(fields.value, MAX_UI_TEXT);
    if (typeof fields.value === "number" && Number.isFinite(fields.value)) node.value = fields.value;
    if (typeof fields.value === "boolean") node.value = fields.value;
    if (typeof fields.hidden === "boolean") node.hidden = fields.hidden;
    if (typeof fields.disabled === "boolean") node.disabled = fields.disabled;
    if (typeof fields.min === "number" && Number.isFinite(fields.min)) node.min = fields.min;
    if (typeof fields.max === "number" && Number.isFinite(fields.max)) node.max = fields.max;
    if (typeof fields.color === "string" && COLOR_OK.test(fields.color.trim())) node.color = fields.color.trim();
    if (typeof fields.background === "string" && COLOR_OK.test(fields.background.trim())) node.background = fields.background.trim();
    if (typeof fields.fontSize === "number" && Number.isFinite(fields.fontSize)) node.fontSize = Math.max(12, Math.min(32, fields.fontSize));
}

export function sameShape(a: UiNode, b: UiNode): boolean {
    if (a.type !== b.type || (a.id ?? "") !== (b.id ?? "")) return false;
    const left = a.children ?? [];
    const right = b.children ?? [];
    if (left.length !== right.length) return false;
    return left.every((child, index) => sameShape(child, right[index]!));
}

export function findNode(node: UiNode, id: string): UiNode | null {
    if (node.id === id) return node;
    for (const child of node.children ?? []) {
        const found = findNode(child, id);
        if (found) return found;
    }
    return null;
}

export function walk(node: UiNode, visit: (node: UiNode) => void): void {
    visit(node);
    for (const child of node.children ?? []) walk(child, visit);
}

export function plain(value: unknown): Record<string, unknown> | null {
    if (!value || typeof value !== "object" || Array.isArray(value)) return null;
    const source = value as Record<string, unknown>;
    const next: Record<string, unknown> = {};
    for (const key of Object.keys(source)) {
        if (DANGEROUS.has(key)) continue;
        next[key] = source[key];
    }
    return next;
}

export function clip(value: string, max: number): string {
    return value.trim().slice(0, max);
}

export function clamp01(value: number): number {
    if (!Number.isFinite(value)) return 0;
    return Math.min(1, Math.max(0, value));
}

/** 网格列宽只接受固定单位，避免脚本把任意 CSS 送进排版。 */
export function cleanTracks(value: string): string {
    const text = value.trim().replace(/\s+/g, " ").replace(/minmax\(\s*0\s*,\s*1fr\s*\)/gi, "minmax(0,1fr)").slice(0, 80);
    const part = "(?:minmax\\(0,1fr\\)|\\d+(?:\\.\\d+)?(?:fr|px|%)|auto)";
    return new RegExp(`^${part}(?: ${part}){0,7}$`, "i").test(text) ? text : "";
}

function readNode(raw: unknown, depth: number, bag: { count: number }): UiNode | null {
    if (depth > MAX_UI_DEPTH || bag.count >= MAX_UI_NODES) return null;
    const record = plain(raw);
    if (!record) return null;
    const type = typeof record.type === "string" ? record.type : "";
    if (!KINDS.has(type)) return null;
    bag.count += 1;
    const node: UiNode = { type };
    if (typeof record.id === "string") node.id = clip(record.id, 32);
    if (typeof record.title === "string") node.title = clip(record.title, MAX_UI_TEXT);
    if (typeof record.text === "string") node.text = clip(record.text, MAX_UI_TEXT);
    if (typeof record.label === "string") node.label = clip(record.label, MAX_UI_TEXT);
    if (typeof record.value === "string") node.value = clip(record.value, MAX_UI_TEXT);
    if (typeof record.value === "number" && Number.isFinite(record.value)) node.value = record.value;
    if (typeof record.value === "boolean") node.value = record.value;
    if (typeof record.min === "number" && Number.isFinite(record.min)) node.min = record.min;
    if (typeof record.max === "number" && Number.isFinite(record.max)) node.max = record.max;
    if (typeof record.gap === "number" && Number.isFinite(record.gap)) node.gap = Math.max(0, Math.min(40, record.gap));
    if (typeof record.cols === "number" && Number.isFinite(record.cols)) node.cols = Math.max(1, Math.min(8, Math.floor(record.cols)));
    if (typeof record.tracks === "string") {
        const tracks = cleanTracks(record.tracks);
        if (tracks) node.tracks = tracks;
    }
    if (typeof record.grow === "number" && Number.isFinite(record.grow)) node.grow = Math.max(0, Math.min(8, record.grow));
    if (record.place === "start" || record.place === "center" || record.place === "end" || record.place === "stretch") node.place = record.place;
    if (record.pack === "start" || record.pack === "center" || record.pack === "end" || record.pack === "between") node.pack = record.pack;
    if (record.wrap === true) node.wrap = true;
    if (record.fit === "contain" || record.fit === "cover" || record.fit === "fill") node.fit = record.fit;
    if (record.clip === "hidden" || record.clip === "auto") node.clip = record.clip;
    if (typeof record.wide === "number" && Number.isFinite(record.wide)) node.wide = Math.max(8, Math.min(800, record.wide));
    if (typeof record.high === "number" && Number.isFinite(record.high)) node.high = Math.max(8, Math.min(800, record.high));
    if (typeof record.ratio === "number" && Number.isFinite(record.ratio)) node.ratio = Math.max(0.1, Math.min(10, record.ratio));
    if (typeof record.x === "number") node.x = record.x;
    if (typeof record.y === "number") node.y = record.y;
    if (typeof record.w === "number") node.w = record.w;
    if (typeof record.h === "number") node.h = record.h;
    if (typeof record.color === "string" && COLOR_OK.test(record.color.trim())) node.color = record.color.trim();
    if (typeof record.background === "string" && COLOR_OK.test(record.background.trim())) node.background = record.background.trim();
    if (typeof record.font === "string" && FONT_OK.test(record.font.trim())) node.font = record.font.trim();
    if (typeof record.fontSize === "number" && Number.isFinite(record.fontSize)) node.fontSize = Math.max(12, Math.min(32, record.fontSize));
    if (typeof record.align === "string") node.align = record.align;
    if (typeof record.css === "string") node.css = type === "panel" ? record.css.slice(0, MAX_UI_CSS) : clip(record.css, 40);
    if (typeof record.asset === "string") node.asset = clip(record.asset, 80);
    if (typeof record.url === "string") node.url = clip(record.url, 500);
    if (record.hidden === true) node.hidden = true;
    if (record.disabled === true) node.disabled = true;
    if (record.draw === true) node.draw = true;
    if (type === "input" && typeof record.submit === "string") node.submit = clip(record.submit, 32);
    if (Array.isArray(record.children) && (type === "panel" || type === "row" || type === "col" || type === "grid")) {
        node.children = [];
        for (const child of record.children) {
            const next = readNode(child, depth + 1, bag);
            if (next) node.children.push(next);
        }
    }
    if ((type === "button" || type === "input" || type === "slider" || type === "check" || type === "canvas") && !node.id) return null;
    return node;
}
