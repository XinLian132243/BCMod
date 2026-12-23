import { t } from "../locale";

const STYLE = `
.lse-ask-back{position:fixed;inset:0;z-index:120000;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.55);font:13px/1.45 "Segoe UI",sans-serif;color:#ece8e1}
.lse-ask-back *{box-sizing:border-box;font-family:inherit}
.lse-ask{width:min(420px,100%);display:flex;flex-direction:column;gap:12px;padding:16px;background:#16161a;border:1px solid rgba(255,255,255,.08);border-radius:14px;box-shadow:0 24px 64px rgba(0,0,0,.45);font-size:13px;line-height:1.45}
.lse-ask h2{margin:0;font-size:14px;font-weight:650;line-height:1.4}
.lse-ask p{margin:0;color:#c8c2b8;font-size:13px;line-height:1.45}
.lse-ask-list{margin:0;padding:0 0 0 18px;max-height:220px;overflow:auto;color:#c8c2b8;font-size:13px;line-height:1.45}
.lse-ask-row{display:flex;justify-content:flex-end;gap:8px}
.lse-ask-btn{border:1px solid rgba(255,255,255,.18);border-radius:7px;padding:5px 10px;background:transparent;color:inherit;font:13px/1.4 "Segoe UI",sans-serif;cursor:pointer}
.lse-ask-btn:hover{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.28)}
.lse-ask-ok{background:#e7b15a;color:#241c10;font-weight:650;border-color:transparent}
.lse-ask-ok:hover{background:#f0c27a;border-color:transparent}
.lse-ask-danger{color:#ff7a7a;font-weight:650}
`;

export interface ConfirmOptions {
    title: string;
    body: string;
    okText: string;
    cancelText?: string;
    lines?: string[];
    danger?: boolean;
    primary?: boolean;
}

let open: { close: (ok: boolean) => void } | null = null;

function ensureStyle(): void {
    if (document.getElementById("lian-scene-ask-style")) return;
    const style = document.createElement("style");
    style.id = "lian-scene-ask-style";
    style.textContent = STYLE;
    document.head.append(style);
}

/** 关掉当前确认框。没有打开时什么也不做。 */
export function dismissConfirm(): void {
    open?.close(false);
}

/**
 * 通用确认提示。字号写死，不跟游戏页面的 html 字号走。
 * 点确定返回 true，取消、点空白或按 Escape 返回 false。
 */
export function askConfirm(options: ConfirmOptions): Promise<boolean> {
    dismissConfirm();
    ensureStyle();
    return new Promise((resolve) => {
        const back = document.createElement("div");
        back.className = "lse-ask-back";
        const box = document.createElement("div");
        box.className = "lse-ask";
        box.setAttribute("role", "dialog");
        box.setAttribute("aria-modal", "true");
        const title = document.createElement("h2");
        title.textContent = options.title;
        const note = document.createElement("p");
        note.textContent = options.body;
        const list = document.createElement("ul");
        list.className = "lse-ask-list";
        for (const line of options.lines ?? []) {
            const item = document.createElement("li");
            item.textContent = line;
            list.append(item);
        }
        const row = document.createElement("div");
        row.className = "lse-ask-row";
        const finish = (ok: boolean): void => {
            if (open?.close !== finish) return;
            open = null;
            back.remove();
            document.removeEventListener("keydown", onKey);
            resolve(ok);
        };
        const onKey = (event: KeyboardEvent): void => {
            if (event.key === "Escape") finish(false);
        };
        const cancel = document.createElement("button");
        cancel.type = "button";
        cancel.className = "lse-ask-btn";
        cancel.textContent = options.cancelText ?? t("ui.cancel");
        cancel.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            finish(false);
        });
        const ok = document.createElement("button");
        ok.type = "button";
        ok.className = options.danger ? "lse-ask-btn lse-ask-danger" : options.primary === false ? "lse-ask-btn" : "lse-ask-btn lse-ask-ok";
        ok.textContent = options.okText;
        ok.addEventListener("click", (event) => {
            event.preventDefault();
            event.stopPropagation();
            finish(true);
        });
        row.append(cancel, ok);
        box.append(title, note);
        if ((options.lines?.length ?? 0) > 0) box.append(list);
        box.append(row);
        back.append(box);
        back.addEventListener("pointerdown", (event) => {
            if (event.target === back) finish(false);
        });
        document.addEventListener("keydown", onKey);
        document.body.append(back);
        open = { close: finish };
        ok.focus();
    });
}
