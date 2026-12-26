import { t } from "../../locale";

export interface ScriptAsk {
    entityId: string;
    key: string;
    id: string;
    alert: boolean;
}

let open: { close: (ok: boolean) => void } | null = null;
let current: ScriptAsk | null = null;

function ensureStyle(): void {
    if (document.getElementById("lian-scene-script-ask")) return;
    const style = document.createElement("style");
    style.id = "lian-scene-script-ask";
    style.textContent = `
.lsu-ask-back{position:fixed;inset:0;z-index:120000;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.55);font:13px/1.45 "Segoe UI",sans-serif;color:#ece8e1;pointer-events:auto}
.lsu-ask-back *{box-sizing:border-box;font-family:inherit}
.lsu-ask{width:min(420px,100%);display:flex;flex-direction:column;gap:12px;padding:16px;background:#16161a;border:1px solid rgba(255,255,255,.12);border-radius:14px;box-shadow:0 24px 64px rgba(0,0,0,.45)}
.lsu-ask p{margin:0;color:#ece8e1;white-space:pre-wrap;word-break:break-word}
.lsu-ask-row{display:flex;justify-content:flex-end;gap:8px}
.lsu-ask-btn{min-height:28px;border:1px solid rgba(255,255,255,.18);border-radius:7px;padding:5px 10px;background:transparent;color:inherit;font:13px/1.4 "Segoe UI",sans-serif;cursor:pointer}
.lsu-ask-btn:hover{background:rgba(255,255,255,.06)}
.lsu-ask-ok{background:#e7b15a;color:#241c10;font-weight:650;border-color:transparent}
.lsu-ask-ok:hover{background:#f0c27a;border-color:transparent}
`;
    document.head.append(style);
}

export function askOpen(): boolean {
    return Boolean(open);
}

export function askOwner(): ScriptAsk | null {
    return current;
}

/** 关掉当前提示。没有打开时什么也不做。 */
export function dismissAsk(ok = false): void {
    open?.close(ok);
}

/**
 * 脚本用的提示弹窗。确定或取消后由调用方把结果交回 onUi。
 * 脚本每次回调都会丢掉虚拟机，所以这里不能做成等待中的返回值。
 */
export function showAsk(
    ask: ScriptAsk,
    text: string,
    done: (ask: ScriptAsk, ok: boolean) => void,
): void {
    dismissAsk(false);
    ensureStyle();
    const back = document.createElement("div");
    back.className = "lsu-ask-back";
    const box = document.createElement("div");
    box.className = "lsu-ask";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    const note = document.createElement("p");
    note.textContent = text;
    const row = document.createElement("div");
    row.className = "lsu-ask-row";
    const finish = (ok: boolean): void => {
        if (open?.close !== finish) return;
        open = null;
        current = null;
        back.remove();
        document.removeEventListener("keydown", onKey, true);
        done(ask, ok);
    };
    const onKey = (event: KeyboardEvent): void => {
        if (event.key !== "Escape") return;
        event.preventDefault();
        event.stopPropagation();
        finish(ask.alert);
    };
    if (!ask.alert) {
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "lsu-ask-btn";
        cancel.textContent = t("ui.cancel");
        cancel.addEventListener("pointerup", (event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            finish(false);
        });
        row.append(cancel);
    }
    const ok = document.createElement("button");
    ok.type = "button";
    ok.className = "lsu-ask-btn lsu-ask-ok";
    ok.textContent = t("ui.ok");
    ok.addEventListener("pointerup", (event) => {
        if (event.button !== 0) return;
        event.preventDefault();
        finish(true);
    });
    row.append(ok);
    box.append(note, row);
    back.append(box);
    back.addEventListener("pointerdown", (event) => {
        if (event.target === back) finish(ask.alert);
    });
    current = ask;
    open = { close: finish };
    document.addEventListener("keydown", onKey, true);
    document.body.append(back);
}
