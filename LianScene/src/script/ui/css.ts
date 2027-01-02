import { mayDownload } from "../../sync/hostTrust";
import { MAX_UI_CSS } from "./schema";

export function cssUrls(css: string): string[] {
    const urls: string[] = [];
    const pattern = /url\(\s*(['"]?)(.*?)\1\s*\)/gi;
    let found = pattern.exec(css);
    while (found) {
        const url = (found[2] ?? "").trim();
        if (url) urls.push(url);
        found = pattern.exec(css);
    }
    return urls;
}

/**
 * 窗口标识里有实体名和面板名，中间用 \0 隔开。CSS 解析会把 U+0000 换成 U+FFFD，
 * 直接写进选择器就永远匹配不上属性值，脚本样式一条都不生效。这里统一换成安全字符，
 * data-key 和选择器都用它。
 */
export function cssKey(key: string): string {
    return key.replace(/[^\w-]/g, "_");
}

export function scopedCss(css: string, key: string): string {
    const clean = sanitizeCss(css);
    if (!clean) return "";
    const scope = `.lsu-win[data-key="${cssEscape(cssKey(key))}"]`;
    return `@scope (${scope}) {\n${clean}\n}`;
}

export function ensureStyle(): void {
    const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    const tap = coarse ? 40 : 28;
    const font = coarse ? 14 : 13;
    const current = document.getElementById("lian-scene-script-ui");
    const style = current instanceof HTMLStyleElement ? current : document.createElement("style");
    style.id = "lian-scene-script-ui";
    style.textContent = `
.lsu-layer{position:fixed;inset:0;z-index:100000;pointer-events:none;display:none}
.lsu-win{position:fixed;display:flex;flex-direction:column;pointer-events:auto;box-sizing:border-box;overflow:hidden;color:#ece8e1;background:#16161a;border:1px solid rgba(255,255,255,.12);border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.4);font:${font}px/1.4 "Segoe UI",sans-serif;touch-action:pan-y}
.lsu-win *{box-sizing:border-box}
.lsu-head{display:flex;align-items:center;gap:8px;min-height:${tap}px;padding:4px 6px 4px 10px;background:#1d1d22;border-bottom:1px solid rgba(255,255,255,.06);cursor:grab;touch-action:none;user-select:none}
.lsu-head:active{cursor:grabbing}
.lsu-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:650}
.lsu-x{width:${tap}px;height:${tap}px;border:1px solid rgba(255,255,255,.18);border-radius:7px;background:transparent;color:inherit;font:18px/1 inherit;cursor:pointer}
.lsu-resize{position:absolute;right:0;bottom:0;width:${coarse ? 28 : 16}px;height:${coarse ? 28 : 16}px;cursor:nwse-resize;z-index:4;touch-action:none}
.lsu-resize::after{content:"";position:absolute;right:4px;bottom:4px;width:8px;height:8px;border-right:2px solid rgba(255,255,255,.38);border-bottom:2px solid rgba(255,255,255,.38)}
.lsu-body{position:relative;flex:1;min-height:0;overflow:auto;padding:10px;display:flex;flex-direction:column;gap:8px}
.lsu-row{display:flex;flex-direction:row;flex-wrap:nowrap;align-items:stretch;gap:8px;min-width:0;min-height:min-content;flex-shrink:0}
.lsu-col{display:flex;flex-direction:column;gap:8px;min-width:0;min-height:0;flex:1}
.lsu-grid{display:grid;gap:8px;min-width:0;min-height:0;justify-items:stretch;align-items:stretch}
.lsu-row[data-wrap="1"],.lsu-col[data-wrap="1"]{flex-wrap:wrap}
.lsu-win[data-narrow="1"] .lsu-grid[data-fixed="1"]{grid-template-columns:minmax(0,1fr) !important}
.lsu-win[data-narrow="1"] .lsu-row{flex-wrap:wrap}
.lsu-win[data-narrow="1"] .lsu-body{padding:6px;gap:6px}
.lsu-row[hidden],.lsu-col[hidden],.lsu-grid[hidden],.lsu-check[hidden],.lsu-image[hidden],.lsu-canvas-frame[hidden]{display:none}
.lsu-row[data-pack="center"],.lsu-col[data-pack="center"],.lsu-grid[data-pack="center"]{justify-content:center}
.lsu-row[data-pack="end"],.lsu-col[data-pack="end"],.lsu-grid[data-pack="end"]{justify-content:flex-end}
.lsu-row[data-pack="between"],.lsu-col[data-pack="between"],.lsu-grid[data-pack="between"]{justify-content:space-between}
.lsu-row[data-place="start"],.lsu-col[data-place="start"],.lsu-grid[data-place="start"]{align-items:flex-start}
.lsu-row[data-place="center"],.lsu-col[data-place="center"],.lsu-grid[data-place="center"]{align-items:center}
.lsu-row[data-place="end"],.lsu-col[data-place="end"],.lsu-grid[data-place="end"]{align-items:flex-end}
.lsu-row[data-place="stretch"],.lsu-col[data-place="stretch"],.lsu-grid[data-place="stretch"]{align-items:stretch}
[data-place="start"]:not(.lsu-canvas-frame){align-self:flex-start}
[data-place="center"]:not(.lsu-canvas-frame){align-self:center}
[data-place="end"]:not(.lsu-canvas-frame){align-self:flex-end}
[data-place="stretch"]:not(.lsu-canvas-frame){align-self:stretch}
[data-clip="hidden"]{overflow:hidden}
[data-clip="auto"]{overflow:auto;min-height:0}
.lsu-col[data-clip="auto"]{flex:1 1 auto;overflow:auto}
.lsu-text{white-space:pre-wrap;word-break:break-word}
.lsu-btn{min-height:${tap}px;font:inherit;cursor:pointer;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none}
:where(.lsu-btn){padding:6px 10px;border:1px solid rgba(255,255,255,.18);border-radius:7px;background:transparent;color:inherit}
@media (hover:hover){:where(.lsu-btn:hover){background:rgba(255,255,255,.06)}}
.lsu-btn:disabled{opacity:.4;cursor:default;color:#9a958c;pointer-events:none}
.lsu-input,.lsu-slider{width:100%;min-height:${tap}px}
.lsu-row>.lsu-input{width:auto;flex:1 1 120px;min-width:0}
.lsu-input{border:1px solid rgba(255,255,255,.16);border-radius:7px;padding:6px 8px;background:#070709;color:#f7f4ee;font:inherit}
.lsu-input:focus{outline:2px solid rgba(231,177,90,.45);border-color:transparent}
.lsu-input:disabled,.lsu-slider:disabled{opacity:.7;cursor:default;color:#9a958c;background:#1c1c20}
.lsu-check{display:flex;align-items:center;gap:8px;min-height:${tap}px}
.lsu-image{position:relative;flex:0 0 auto;align-self:flex-start;min-width:0;min-height:0;max-width:100%;border-radius:8px;background:#0c0c10;overflow:hidden;display:flex;align-items:center;justify-content:center}
.lsu-image canvas{position:static;inset:auto;margin:0;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;display:block}
.lsu-image[data-fit="cover"] canvas{object-fit:cover;width:100%;height:100%}
.lsu-image[data-fit="fill"] canvas{object-fit:fill;width:100%;height:100%}
.lsu-canvas-frame{position:relative!important;flex:0 0 auto;align-self:center;width:100%;min-width:0;min-height:80px;max-width:100%;max-height:100%;overflow:hidden!important;isolation:isolate;background:#ffffff}
.lsu-layer canvas.lsu-canvas{position:absolute!important;inset:0!important;left:0!important;top:0!important;right:0!important;bottom:0!important;display:block!important;width:100%!important;height:100%!important;max-width:none!important;max-height:none!important;margin:0!important;border:0!important;border-radius:8px;background:#ffffff;touch-action:none;cursor:crosshair;box-sizing:border-box}
.lsu-layer canvas.lsu-canvas[data-draw="0"]{cursor:default}
@media (min-aspect-ratio: 2/1){.lsu-layer canvas.lsu-canvas{width:100%!important;height:100%!important}}
.lsu-wait{cursor:pointer}
.lsu-spacer{flex:0 0 auto;min-height:8px}
`;
    if (!current) document.head.append(style);
}

function sanitizeCss(css: string): string {
    let text = css.slice(0, MAX_UI_CSS);
    text = text.replace(/@import[\s\S]*?;/gi, "");
    text = text.replace(/expression\s*\(/gi, "invalid(");
    text = text.replace(/javascript\s*:/gi, "");
    text = text.replace(/behavior\s*:/gi, "invalid:");
    text = text.replace(/-moz-binding\s*:/gi, "invalid:");
    text = text.replace(/[^{}]*\.lsu-[\w-]*[^{]*\{[^}]*\}/g, "");
    text = text.replace(/(^|[;{\s])(?:position|top|right|bottom|left|inset|width|height|min-width|max-width|min-height|max-height|margin(?:-[a-z]+)?|flex(?:-[a-z]+)?|align-(?:items|self|content)|justify-(?:content|items|self)|place-(?:items|content|self)|gap|row-gap|column-gap|grid(?:-[a-z]+)?|overflow(?:-[a-z]+)?|z-index|display|float|clear|transform|object-fit|aspect-ratio|container(?:-type|-name)?)\s*:[^;}]*/gi, "$1");
    text = text.replace(/position\s*:\s*(fixed|sticky)/gi, "position:relative");
    text = text.replace(/url\(\s*(['"]?)(.*?)\1\s*\)/gi, (_all, _q, url: string) => {
        const clean = String(url ?? "").trim();
        if (!clean || !mayDownload(clean)) return "none";
        return `url("${clean.replace(/"/g, "")}")`;
    });
    return text;
}

function cssEscape(value: string): string {
    return value.replace(/\\/g, "\\\\").replace(/"/g, "\\\"");
}
