import { t } from "../locale";
import { TEXT_FONT_IDS, type TextAlign, type TextFont, type TextLook } from "../types";

/** 一段文字最多这么多个字。 */
export const MAX_TEXT = 240;

/**
 * 原作 CommonFontStacks。名字和图形设置里的选项一致，后面是浏览器能找到的后备字体。
 */
const FONT_STACK: Record<TextFont, string> = {
    Arial: '"Arial", sans-serif',
    TimesNewRoman: '"Times New Roman", "Times", serif',
    Papyrus: '"Papyrus", "Ink Free", "Segoe Script", "Gabriola", fantasy',
    ComicSans: '"Comic Sans MS", "Comic Sans", "Brush Script MT", "Segoe Print", cursive',
    Impact: '"Impact", "Arial Black", "Franklin Gothic", "Arial", sans-serif',
    HelveticaNeue: '"Helvetica Neue", "Helvetica", "Arial", sans-serif',
    Verdana: '"Verdana", "Helvetica Neue", "Arial", sans-serif',
    CenturyGothic: '"Century Gothic", "Apple Gothic", "AppleGothic", "Futura", sans-serif',
    Georgia: '"Georgia", "Times", serif',
    CourierNew: '"Courier New", "Courier", monospace',
    Copperplate: '"Copperplate", "Copperplate Gothic Light", fantasy',
};

export const TEXT_FONT_LABEL: Record<TextFont, string> = {
    Arial: "Arial",
    TimesNewRoman: "Times New Roman",
    Papyrus: "Papyrus",
    ComicSans: "Comic Sans",
    Impact: "Impact",
    HelveticaNeue: "Helvetica Neue",
    Verdana: "Verdana",
    CenturyGothic: "Century Gothic",
    Georgia: "Georgia",
    CourierNew: "Courier New",
    Copperplate: "Copperplate",
};

const ALIGN: TextAlign[] = ["left", "center", "right"];

export function defaultTextLook(): TextLook {
    return {
        text: "文字",
        font: "Arial",
        color: "#ffffff",
        align: "center",
        bold: false,
        italic: false,
        stroke: "#000000",
    };
}

/** 去掉原作动态文字也不收的控制符，保留换行。 */
export function cleanText(text: string): string {
    const cleaned = text.replace(/[^\p{L}\p{N}\p{P}\p{Zs}\n]/gu, "").replace(/\n{3,}/g, "\n\n");
    return Array.from(cleaned).slice(0, MAX_TEXT).join("");
}

export function normalizeTextLook(value: unknown): TextLook {
    const base = defaultTextLook();
    const record = value && typeof value === "object" ? value as Record<string, unknown> : {};
    const font = TEXT_FONT_IDS.includes(record.font as TextFont) ? record.font as TextFont : base.font;
    const align = ALIGN.includes(record.align as TextAlign) ? record.align as TextAlign : base.align;
    return {
        text: typeof record.text === "string" ? cleanText(record.text) : base.text,
        font,
        color: hex(record.color, base.color),
        align,
        bold: record.bold === true,
        italic: record.italic === true,
        stroke: record.stroke === "" ? "" : hex(record.stroke, base.stroke),
    };
}

/** 文字框的宽高比。画布按这个比例排字，避免被缩放拉变形。 */
export function plateAspect(width: number, height: number): number {
    const w = Number.isFinite(width) && width > 0.02 ? width : 0.02;
    const h = Number.isFinite(height) && height > 0.02 ? height : 0.02;
    return Math.min(8, Math.max(0.15, w / h));
}

export function textKey(look: TextLook, aspect: number): string {
    return [look.text, look.font, look.color, look.align, look.bold ? "b" : "", look.italic ? "i" : "", look.stroke, aspect.toFixed(3)].join("\u0001");
}

/** 按文字框把字画到画布上。框变了就缩小并换行，和原作 DrawTextFit、DrawTextWrap 同一思路。 */
export function drawTextPlate(canvas: HTMLCanvasElement, look: TextLook, aspect: number): void {
    const ratio = plateAspect(aspect, 1);
    const maxEdge = 512;
    const width = ratio >= 1 ? maxEdge : Math.max(32, Math.round(maxEdge * ratio));
    const height = ratio >= 1 ? Math.max(32, Math.round(maxEdge / ratio)) : maxEdge;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, width, height);
    const text = look.text;
    if (!text.trim()) return;
    const pad = Math.round(Math.min(width, height) * 0.08);
    const innerW = Math.max(8, width - pad * 2);
    const innerH = Math.max(8, height - pad * 2);
    const stack = FONT_STACK[look.font] ?? FONT_STACK.Arial;
    const style = `${look.italic ? "italic " : ""}${look.bold ? "bold " : ""}`;
    let size = Math.max(10, Math.floor(innerH * 0.82));
    let lines = wrapText(ctx, text, `${style}${size}px ${stack}`, innerW);
    while (size > 10 && lines.length * size * 1.25 > innerH) {
        size -= 2;
        lines = wrapText(ctx, text, `${style}${size}px ${stack}`, innerW);
    }
    const lineH = size * 1.25;
    const fitted = lines.slice(0, Math.max(1, Math.floor(innerH / lineH)));
    const block = fitted.length * lineH;
    ctx.font = `${style}${size}px ${stack}`;
    ctx.textAlign = look.align;
    ctx.textBaseline = "middle";
    ctx.lineJoin = "round";
    const x = look.align === "left" ? pad : look.align === "right" ? width - pad : width / 2;
    let y = (height - block) / 2 + lineH / 2;
    for (const line of fitted) {
        ctx.fillStyle = look.color;
        ctx.fillText(line, x, y);
        if (look.stroke) {
            ctx.lineWidth = Math.max(2, size / 14);
            ctx.strokeStyle = look.stroke;
            ctx.strokeText(line, x, y);
        }
        y += lineH;
    }
}

function wrapText(ctx: CanvasRenderingContext2D, text: string, font: string, width: number): string[] {
    ctx.font = font;
    const lines: string[] = [];
    for (const paragraph of text.split("\n")) {
        if (!paragraph) {
            lines.push("");
            continue;
        }
        let line = "";
        for (const part of paragraph.split(/(\s+)/)) {
            if (!part) continue;
            if (/^\s+$/.test(part)) {
                if (line && ctx.measureText(line + part).width <= width) line += part;
                continue;
            }
            if (ctx.measureText(line + part).width <= width) {
                line += part;
                continue;
            }
            if (line) {
                lines.push(line.trimEnd());
                line = "";
            }
            for (const ch of part) {
                if (line && ctx.measureText(line + ch).width > width) {
                    lines.push(line);
                    line = ch;
                } else line += ch;
            }
        }
        lines.push(line.trimEnd());
    }
    return lines.length ? lines : [""];
}

function hex(value: unknown, fallback: string): string {
    return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : fallback;
}
