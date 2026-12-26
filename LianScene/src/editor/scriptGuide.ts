import guideEn from "../../docs/script-guide.en.md";
import guideZh from "../../docs/script-guide.md";
import { t, useEnglish } from "../locale";

const WINDOW_NAME = "LianSceneScriptGuide";

/** 弹出脚本编写指南。文档在 docs/script-guide.md，这里只负责打开和复制。 */
export function openScriptGuide(): boolean {
    const guide = useEnglish() ? guideEn : guideZh;
    const popup = window.open("", WINDOW_NAME, "popup,width=760,height=900");
    if (!popup) return false;
    const doc = popup.document;
    doc.open();
    doc.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>${t("guide.scriptTitle")}</title></head><body></body></html>`);
    doc.close();
    const style = doc.createElement("style");
    style.textContent = `
        body{margin:0;background:#f6f3ec;color:#241c10;font:16px/1.6 "Segoe UI",sans-serif}
        header{position:sticky;top:0;display:flex;align-items:center;gap:12px;padding:12px 20px;background:#f6f3ec;border-bottom:1px solid #e4ddd0}
        header b{font-size:15px}
        button{border:1px solid #241c10;border-radius:8px;padding:6px 14px;background:#241c10;color:#f6f3ec;font:inherit;cursor:pointer}
        main{max-width:68ch;padding:8px 20px 40px}
        h1{font-size:22px;margin:20px 0 8px}
        h2{font-size:17px;margin:22px 0 8px}
        p{margin:8px 0}
        ul{margin:8px 0;padding-left:22px}
        li{margin:3px 0}
        pre{margin:8px 0;padding:10px 12px;overflow:auto;background:#fff;border:1px solid #e4ddd0;border-radius:8px;font:13px/1.45 ui-monospace,monospace}
    `;
    const header = doc.createElement("header");
    const title = doc.createElement("b");
    title.textContent = t("guide.scriptTitle");
    const copy = doc.createElement("button");
    copy.type = "button";
    copy.textContent = t("guide.copy");
    copy.onclick = () => {
        const done = (): void => {
            copy.textContent = t("guide.copied");
        };
        const fallback = (): void => {
            const box = doc.createElement("textarea");
            box.value = guide;
            doc.body.append(box);
            box.select();
            doc.execCommand("copy");
            box.remove();
            done();
        };
        const clip = popup.navigator.clipboard;
        if (!clip) {
            fallback();
            return;
        }
        void clip.writeText(guide).then(done, fallback);
    };
    header.append(title, copy);
    const main = doc.createElement("main");
    renderGuide(doc, main, guide);
    doc.head.append(style);
    doc.body.append(header, main);
    popup.focus();
    return true;
}

function renderGuide(doc: Document, main: HTMLElement, source: string): void {
    const lines = source.replace(/^\uFEFF/, "").split(/\r?\n/);
    let index = 0;
    const paragraph: string[] = [];
    const flush = (): void => {
        if (!paragraph.length) return;
        const p = doc.createElement("p");
        p.textContent = paragraph.join(" ");
        main.append(p);
        paragraph.length = 0;
    };
    while (index < lines.length) {
        const line = lines[index];
        if (line.startsWith("```")) {
            flush();
            const code: string[] = [];
            index += 1;
            while (index < lines.length && !lines[index].startsWith("```")) {
                code.push(lines[index]);
                index += 1;
            }
            const pre = doc.createElement("pre");
            pre.textContent = code.join("\n");
            main.append(pre);
            index += 1;
            continue;
        }
        if (!line.trim()) {
            flush();
            index += 1;
            continue;
        }
        const heading = /^(#{1,3})\s+(.*)$/.exec(line);
        if (heading) {
            flush();
            const level = heading[1].length;
            const el = doc.createElement(level === 1 ? "h1" : "h2");
            el.textContent = heading[2];
            main.append(el);
            index += 1;
            continue;
        }
        if (/^\s*[-*]\s+/.test(line)) {
            flush();
            const list = doc.createElement("ul");
            while (index < lines.length && /^\s*[-*]\s+/.test(lines[index])) {
                const item = doc.createElement("li");
                item.textContent = lines[index].replace(/^\s*[-*]\s+/, "");
                list.append(item);
                index += 1;
            }
            main.append(list);
            continue;
        }
        paragraph.push(line.trim());
        index += 1;
    }
    flush();
}
