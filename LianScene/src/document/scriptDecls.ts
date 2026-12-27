import {
    MAX_SCRIPT_ARRAY,
    MAX_SCRIPT_PARAMS,
    type ScriptParam,
} from "../types";
import { SCRIPT_SAMPLES } from "./scriptSamples";
import { lineAlias, stripComments } from "./scriptText";

export type ScriptDeclKind = "number" | "text" | "numbers" | "texts";

export interface ScriptDecl {
    kind: ScriptDeclKind;
    name: string;
    label: string;
    length?: number;
    min?: number;
    max?: number;
    number?: number;
    text?: string;
    numbers?: number[];
    texts?: string[];
}

const RESERVED = new Set([
    "onNear", "onClick", "onMenu", "onTick", "onUi", "onMessage", "onBigData", "onPlayerJoin", "onPlayerLeave", "menuItems", "uiTree",
    "LSScene", "LSCharacter", "LSPlayer", "LSChatRoom", "LSUi", "LSEvent", "LSRandom", "LSCrypto",
    "Table", "Party", "Cards", "Chips", "Room", "Store", "Gate", "Rand", "TableUi",
]);
const NAME = /^[A-Za-z_][A-Za-z0-9_]*$/;
const VAR_LINE = /^\s*(?:let|var|const)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.+?)\s*;?\s*$/;
const RANGE = /\[\s*(-?(?:\d+\.?\d*|\.\d+))\s*[,，]\s*(-?(?:\d+\.?\d*|\.\d+))\s*\]/;
const LENGTH = /\[\s*(\d+)\s*\]/;

export const SCRIPT_SAMPLE = SCRIPT_SAMPLES.find((item) => item.id === "count")?.source ?? "";

/** 按代码从上往下扫顶层带 @param 注释的字面变量。函数里的变量不算。 */
export function scriptDecls(source: string): ScriptDecl[] {
    const decls: ScriptDecl[] = [];
    const seen = new Set<string>();
    const lines = source.split(/\r?\n/);
    const top = topLevelFlags(lines);
    for (let i = 0; i < lines.length; i++) {
        if (!top[i]) continue;
        const line = lines[i] ?? "";
        const label = paramLabel(line);
        if (label == null) continue;
        const { code } = lineAlias(line, true);
        const found = VAR_LINE.exec(code);
        const name = found?.[1] ?? "";
        if (!found || !NAME.test(name) || RESERVED.has(name) || seen.has(name)) continue;
        const parsed = parseLiteral(found[2] ?? "");
        if (!parsed) continue;
        seen.add(name);
        if (decls.length >= MAX_SCRIPT_PARAMS) break;
        decls.push(withComment(parsed, name, label));
    }
    return decls;
}

/** 标出每一行是否在函数或块外面。字符串和注释里的括号不算。 */
export function topLevelFlags(lines: string[]): boolean[] {
    const flags: boolean[] = [];
    let depth = 0;
    let quote: string | null = null;
    let escape = false;
    for (const line of lines) {
        flags.push(depth === 0);
        const { code } = lineAlias(line, true);
        for (let i = 0; i < code.length; i++) {
            const ch = code[i] ?? "";
            if (quote) {
                if (escape) {
                    escape = false;
                    continue;
                }
                if (ch === "\\") {
                    escape = true;
                    continue;
                }
                if (ch === quote) quote = null;
                continue;
            }
            if (ch === "\"" || ch === "'" || ch === "`") {
                quote = ch;
                continue;
            }
            if (ch === "{") depth += 1;
            else if (ch === "}") depth = Math.max(0, depth - 1);
        }
    }
    return flags;
}

export function keptScriptMaps(source: string, maps: ScriptParam[] | undefined): ScriptParam[] {
    const names = new Set(scriptDecls(source).map((decl) => decl.name));
    return (maps ?? []).filter((item) => names.has(item.name));
}

export function resolvedScriptValue(decl: ScriptDecl, saved: ScriptParam | undefined): number | string | number[] | string[] {
    if (decl.kind === "number") return typeof saved?.value === "number" && Number.isFinite(saved.value) ? saved.value : decl.number ?? 0;
    if (decl.kind === "text") return typeof saved?.text === "string" ? saved.text : decl.text ?? "";
    if (decl.kind === "numbers") {
        const length = decl.length ?? decl.numbers?.length ?? 0;
        const base = decl.numbers ?? [];
        const over = saved?.values ?? [];
        return Array.from({ length }, (_, index) => {
            const value = over[index];
            return typeof value === "number" && Number.isFinite(value) ? value : base[index] ?? 0;
        });
    }
    const length = decl.length ?? decl.texts?.length ?? 0;
    const base = decl.texts ?? [];
    const over = saved?.texts ?? [];
    return Array.from({ length }, (_, index) => typeof over[index] === "string" ? over[index] : base[index] ?? "");
}

export function nearRanges(source: string, maps: ScriptParam[] | undefined): number[] {
    const decls = scriptDecls(source);
    const named = decls.find((decl) => decl.name === "nearRange") ?? topLevelDecl(source, "nearRange");
    const decl = named ?? decls.find((item) => item.kind === "number" || item.kind === "numbers");
    if (!decl) return [];
    const saved = maps?.find((item) => item.name === decl.name);
    const value = resolvedScriptValue(decl, saved);
    const list = Array.isArray(value) ? value.filter((item): item is number => typeof item === "number") : typeof value === "number" ? [value] : [];
    return list.filter((item) => item > 0);
}

/** 光标点得到、或点开会出菜单的脚本，游玩时要描边。 */
export function scriptPointer(source: string): boolean {
    return /\bfunction\s+(?:onClick|onMenu|menuItems|onUi)\s*\(/.test(stripComments(source));
}

/** 同行注释以 @param 开头才是可改参数。普通注释不算。 */
function paramLabel(line: string): string | null {
    const { label } = lineAlias(line, true);
    const found = /^@param(?:\s+|$)(.*)$/.exec(label.trim());
    return found ? (found[1] ?? "").trim() : null;
}

function topLevelDecl(source: string, want: string): ScriptDecl | null {
    const lines = source.split(/\r?\n/);
    const top = topLevelFlags(lines);
    for (let i = 0; i < lines.length; i++) {
        if (!top[i]) continue;
        const { code, label } = lineAlias(lines[i] ?? "", true);
        const found = VAR_LINE.exec(code);
        const name = found?.[1] ?? "";
        if (!found || name !== want) continue;
        const parsed = parseLiteral(found[2] ?? "");
        return parsed ? withComment(parsed, name, label) : null;
    }
    return null;
}

function withComment(parsed: ScriptDecl, name: string, raw: string): ScriptDecl {
    const alias = splitAlias(raw, parsed.kind === "numbers" || parsed.kind === "texts");
    const decl: ScriptDecl = { ...parsed, name, label: alias.label };
    if (alias.min != null && alias.max != null && (parsed.kind === "number" || parsed.kind === "numbers")) {
        decl.min = alias.min;
        decl.max = alias.max;
    }
    if (parsed.kind === "numbers" || parsed.kind === "texts") {
        const initial = parsed.kind === "numbers" ? parsed.numbers?.length ?? 0 : parsed.texts?.length ?? 0;
        const length = clampLength(alias.length ?? initial);
        decl.length = length;
        if (parsed.kind === "numbers") decl.numbers = padNumbers(parsed.numbers ?? [], length);
        else decl.texts = padTexts(parsed.texts ?? [], length);
    }
    return decl;
}

function parseLiteral(raw: string): ScriptDecl | null {
    const text = raw.trim();
    if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(text)) {
        const number = Number(text);
        return Number.isFinite(number) ? { kind: "number", name: "", label: "", number } : null;
    }
    const quoted = parseString(text);
    if (quoted != null) return { kind: "text", name: "", label: "", text: quoted };
    if (text.startsWith("[") && text.endsWith("]")) {
        const inner = text.slice(1, -1).trim();
        if (!inner) return { kind: "texts", name: "", label: "", texts: [] };
        const parts = splitArray(inner);
        if (!parts) return null;
        const numbers: number[] = [];
        const texts: string[] = [];
        let kind: "numbers" | "texts" | null = null;
        for (const part of parts) {
            const item = part.trim();
            if (!item) continue;
            if (/^-?(?:\d+\.?\d*|\.\d+)$/.test(item)) {
                if (kind === "texts") return null;
                kind = "numbers";
                const number = Number(item);
                if (!Number.isFinite(number)) return null;
                numbers.push(number);
                continue;
            }
            const value = parseString(item);
            if (value == null || kind === "numbers") return null;
            kind = "texts";
            texts.push(value);
        }
        if (kind === "numbers") return { kind: "numbers", name: "", label: "", numbers };
        return { kind: "texts", name: "", label: "", texts };
    }
    return null;
}

function parseString(text: string): string | null {
    if (text.length < 2) return null;
    const quote = text[0];
    if ((quote !== "\"" && quote !== "'") || text[text.length - 1] !== quote) return null;
    try {
        return JSON.parse(quote === "'" ? `"${text.slice(1, -1).replace(/\\/g, "\\\\").replace(/"/g, "\\\"")}"` : text) as string;
    } catch {
        return text.slice(1, -1);
    }
}

function splitArray(inner: string): string[] | null {
    const parts: string[] = [];
    let current = "";
    let quote: string | null = null;
    for (let i = 0; i < inner.length; i++) {
        const ch = inner[i]!;
        if (quote) {
            current += ch;
            if (ch === "\\" && i + 1 < inner.length) {
                current += inner[i + 1];
                i += 1;
                continue;
            }
            if (ch === quote) quote = null;
            continue;
        }
        if (ch === "\"" || ch === "'") {
            quote = ch;
            current += ch;
            continue;
        }
        if (ch === ",") {
            parts.push(current);
            current = "";
            continue;
        }
        current += ch;
    }
    if (quote) return null;
    parts.push(current);
    return parts;
}

function splitAlias(raw: string, array: boolean): { label: string; min?: number; max?: number; length?: number } {
    let text = raw.trim();
    let min: number | undefined;
    let max: number | undefined;
    let length: number | undefined;
    const range = RANGE.exec(text);
    if (range) {
        const a = Number(range[1]);
        const b = Number(range[2]);
        if (Number.isFinite(a) && Number.isFinite(b) && a !== b) {
            min = Math.min(a, b);
            max = Math.max(a, b);
            text = `${text.slice(0, range.index)} ${text.slice(range.index + range[0].length)}`.trim();
        }
    }
    if (array) {
        const found = LENGTH.exec(text);
        if (found) {
            const value = Number(found[1]);
            if (Number.isInteger(value) && value > 0) {
                length = value;
                text = `${text.slice(0, found.index)} ${text.slice(found.index + found[0].length)}`.trim();
            }
        }
    }
    return { label: text.slice(0, 32), min, max, length };
}

function clampLength(value: number): number {
    if (!Number.isFinite(value) || value < 1) return 1;
    return Math.min(MAX_SCRIPT_ARRAY, Math.floor(value));
}

function padNumbers(values: number[], length: number): number[] {
    return Array.from({ length }, (_, index) => values[index] ?? 0);
}

function padTexts(values: string[], length: number): string[] {
    return Array.from({ length }, (_, index) => values[index] ?? "");
}
