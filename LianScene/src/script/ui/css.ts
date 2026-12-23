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

export function scopedCss(css: string, key: string): string {
    const clean = sanitizeCss(css);
    if (!clean) return "";
    const scope = `.lsu-win[data-key="${cssEscape(key)}"]`;
    return `@scope (${scope}) {\n${clean}\n}`;
}

export function ensureStyle(): void {
    if (document.getElementById("lian-scene-script-ui")) return;
    const style = document.createElement("style");
    style.id = "lian-scene-script-ui";
    const coarse = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
    const tap = coarse ? 40 : 28;
    const font = coarse ? 14 : 13;
    style.textContent = `
.lsu-layer{position:fixed;inset:0;z-index:100000;pointer-events:none;display:none}
.lsu-win{position:fixed;display:flex;flex-direction:column;pointer-events:auto;box-sizing:border-box;overflow:hidden;color:#ece8e1;background:#16161a;border:1px solid rgba(255,255,255,.12);border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.4);font:${font}px/1.4 "Segoe UI",sans-serif;touch-action:pan-y}
.lsu-win *{box-sizing:border-box}
.lsu-head{display:flex;align-items:center;gap:8px;min-height:${tap}px;padding:4px 6px 4px 10px;background:#1d1d22;border-bottom:1px solid rgba(255,255,255,.06);cursor:grab;touch-action:none;user-select:none}
.lsu-head:active{cursor:grabbing}
.lsu-title{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-weight:650}
.lsu-x{width:${tap}px;height:${tap}px;border:1px solid rgba(255,255,255,.18);border-radius:7px;background:transparent;color:inherit;font:18px/1 inherit;cursor:pointer}
.lsu-body{position:relative;flex:1;min-height:0;overflow:auto;padding:10px;display:flex;flex-direction:column;gap:8px}
.lsu-row{display:flex;flex-direction:row;align-items:flex-start;gap:8px;min-width:0}
.lsu-col{display:flex;flex-direction:column;gap:8px;min-width:0;flex:1}
.lsu-grid{display:grid;gap:8px;min-width:0;justify-items:stretch;align-items:stretch}
.lsu-text{white-space:pre-wrap;word-break:break-word}
.lsu-btn{min-height:${tap}px;padding:6px 10px;border:1px solid rgba(255,255,255,.18);border-radius:7px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.lsu-btn:hover{background:rgba(255,255,255,.06)}
.lsu-input,.lsu-slider{width:100%;min-height:${tap}px}
.lsu-input{border:1px solid rgba(255,255,255,.16);border-radius:7px;padding:6px 8px;background:#070709;color:#f7f4ee;font:inherit}
.lsu-input:focus{outline:2px solid rgba(231,177,90,.45);border-color:transparent}
.lsu-check{display:flex;align-items:center;gap:8px;min-height:${tap}px}
.lsu-image{position:relative;flex:0 0 auto;align-self:flex-start;min-width:0;min-height:0;max-width:100%;border-radius:8px;background:#0c0c10;overflow:hidden;display:flex;align-items:center;justify-content:center}
.lsu-image canvas{position:static;inset:auto;margin:0;max-width:100%;max-height:100%;width:auto;height:auto;object-fit:contain;display:block}
.lsu-wait{cursor:pointer}
.lsu-spacer{flex:0 0 auto;min-height:8px}
`;
    document.head.append(style);
}

function sanitizeCss(css: string): string {
    let text = css.slice(0, MAX_UI_CSS);
    text = text.replace(/@import[\s\S]*?;/gi, "");
    text = text.replace(/expression\s*\(/gi, "invalid(");
    text = text.replace(/javascript\s*:/gi, "");
    text = text.replace(/behavior\s*:/gi, "invalid:");
    text = text.replace(/-moz-binding\s*:/gi, "invalid:");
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
