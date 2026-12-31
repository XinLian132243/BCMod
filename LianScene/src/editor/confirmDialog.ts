import { t } from "../locale";

const STYLE = `
.lse-ask-back{position:fixed;inset:0;z-index:120000;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.55);font:13px/1.45 "Segoe UI",sans-serif;color:#ece8e1}
.lse-ask-back *{box-sizing:border-box;font-family:inherit}
.lse-ask{width:min(420px,100%);display:flex;flex-direction:column;gap:12px;padding:16px;background:#16161a;border:1px solid rgba(255,255,255,.08);border-radius:14px;box-shadow:0 24px 64px rgba(0,0,0,.45);font-size:13px;line-height:1.45}
.lse-ask-wide{width:min(560px,100%)}
.lse-ask-log{margin:0;max-height:240px;overflow:auto;padding:8px;background:#0e0e11;border-radius:7px;color:#ffb4b4;font:11px/1.4 ui-monospace,Consolas,monospace;white-space:pre-wrap;word-break:break-word}
.lse-ask h2{margin:0;font-size:14px;font-weight:650;line-height:1.4}
.lse-ask p{margin:0;color:#c8c2b8;font-size:13px;line-height:1.45}
.lse-ask-list{margin:0;padding:0 0 0 18px;max-height:220px;overflow:auto;color:#c8c2b8;font-size:13px;line-height:1.45}
.lse-ask-row{display:flex;justify-content:flex-end;gap:8px}
.lse-ask-btn{border:1px solid rgba(255,255,255,.18);border-radius:7px;padding:5px 10px;background:transparent;color:inherit;font:13px/1.4 "Segoe UI",sans-serif;cursor:pointer}
.lse-ask-btn:hover{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.28)}
.lse-ask-ok{background:#e7b15a;color:#241c10;font-weight:650;border-color:transparent}
.lse-ask-ok:hover{background:#f0c27a;border-color:transparent}
.lse-ask-danger{color:#ff7a7a;font-weight:650}
.lse-ask-input{width:100%;border:1px solid rgba(255,255,255,.18);border-radius:7px;padding:6px 8px;background:#0e0e11;color:inherit;font:13px/1.4 "Segoe UI",sans-serif;outline:none}
.lse-ask-input:focus{border-color:#e7b15a}
.lse-ask-area{height:180px;resize:vertical;font:11px/1.4 ui-monospace,Consolas,monospace;white-space:pre-wrap;word-break:break-all}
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

/** 背板、对话框、标题和说明。 */
function frame(titleText: string, bodyText: string): { back: HTMLDivElement; box: HTMLDivElement; title: HTMLHeadingElement; note: HTMLParagraphElement } {
    const back = document.createElement("div");
    back.className = "lse-ask-back";
    const box = document.createElement("div");
    box.className = "lse-ask";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    const title = document.createElement("h2");
    title.textContent = titleText;
    const note = document.createElement("p");
    note.textContent = bodyText;
    back.append(box);
    return { back, box, title, note };
}

function askButton(label: string, kind: "ok" | "danger" | "plain", onClick: () => void): HTMLButtonElement {
    const item = document.createElement("button");
    item.type = "button";
    item.className = kind === "danger" ? "lse-ask-btn lse-ask-danger" : kind === "plain" ? "lse-ask-btn" : "lse-ask-btn lse-ask-ok";
    item.textContent = label;
    item.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
    });
    return item;
}

export interface ChoiceOption {
    id: string;
    label: string;
    kind?: "primary" | "danger" | "plain";
}

/** 多个选项的提示。返回选中的 id；取消、点空白或按 Escape 返回 null。 */
export function askChoice(options: { title: string; body: string; choices: ChoiceOption[]; lines?: string[] }): Promise<string | null> {
    dismissConfirm();
    ensureStyle();
    return new Promise((resolve) => {
        const { back, box, title, note } = frame(options.title, options.body);
        const list = document.createElement("ul");
        list.className = "lse-ask-list";
        for (const line of options.lines ?? []) {
            const item = document.createElement("li");
            item.textContent = line;
            list.append(item);
        }
        const row = document.createElement("div");
        row.className = "lse-ask-row";
        const finish = (id: string | null): void => {
            if (open?.close !== close) return;
            open = null;
            back.remove();
            document.removeEventListener("keydown", onKey);
            resolve(id);
        };
        const close = (): void => finish(null);
        const onKey = (event: KeyboardEvent): void => {
            if (event.key === "Escape") finish(null);
        };
        row.append(askButton(t("ui.cancel"), "plain", () => finish(null)));
        let first: HTMLButtonElement | null = null;
        for (const choice of options.choices) {
            const kind = choice.kind === "danger" ? "danger" : choice.kind === "plain" ? "plain" : "ok";
            const item = askButton(choice.label, kind, () => finish(choice.id));
            row.append(item);
            if (kind === "ok") first = item;
        }
        box.append(title, note);
        if ((options.lines?.length ?? 0) > 0) box.append(list);
        box.append(row);
        back.addEventListener("pointerdown", (event) => {
            if (event.target === back) finish(null);
        });
        document.addEventListener("keydown", onKey);
        document.body.append(back);
        open = { close };
        first?.focus();
    });
}

/** 只提醒、不分支。点确定、空白或 Escape 都关掉。 */
export function askNotice(options: { title: string; body: string; detail?: string }): Promise<void> {
    dismissConfirm();
    ensureStyle();
    return new Promise((resolve) => {
        const { back, box, title, note } = frame(options.title, options.body);
        box.classList.add("lse-ask-wide");
        const log = document.createElement("pre");
        log.className = "lse-ask-log";
        log.textContent = options.detail ?? "";
        const row = document.createElement("div");
        row.className = "lse-ask-row";
        const finish = (): void => {
            if (open?.close !== close) return;
            open = null;
            back.remove();
            document.removeEventListener("keydown", onKey);
            resolve();
        };
        const close = (): void => finish();
        const onKey = (event: KeyboardEvent): void => {
            if (event.key === "Escape") finish();
        };
        const ok = askButton(t("ui.ok"), "ok", finish);
        row.append(ok);
        box.append(title, note);
        if (options.detail?.trim()) box.append(log);
        box.append(row);
        back.addEventListener("pointerdown", (event) => {
            if (event.target === back) finish();
        });
        document.addEventListener("keydown", onKey);
        document.body.append(back);
        open = { close };
        ok.focus();
    });
}

/**
 * 通用确认提示。字号写死，不跟游戏页面的 html 字号走。
 * 点确定返回 true，取消、点空白或按 Escape 返回 false。
 */
export function askConfirm(options: ConfirmOptions): Promise<boolean> {
    dismissConfirm();
    ensureStyle();
    return new Promise((resolve) => {
        const { back, box, title, note } = frame(options.title, options.body);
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
        const cancel = askButton(options.cancelText ?? t("ui.cancel"), "plain", () => finish(false));
        const ok = askButton(options.okText, options.danger ? "danger" : options.primary === false ? "plain" : "ok", () => finish(true));
        row.append(cancel, ok);
        box.append(title, note);
        if ((options.lines?.length ?? 0) > 0) box.append(list);
        box.append(row);
        back.addEventListener("pointerdown", (event) => {
            if (event.target === back) finish(false);
        });
        document.addEventListener("keydown", onKey);
        document.body.append(back);
        open = { close: finish };
        ok.focus();
    });
}

/**
 * 让用户填一行字。回车或点确定返回填的内容（去掉两头空白），取消、点空白或按 Escape 返回 null。
 */
export function askText(options: { title: string; body: string; okText: string; value?: string; placeholder?: string; maxLength?: number; multiline?: boolean }): Promise<string | null> {
    dismissConfirm();
    ensureStyle();
    return new Promise((resolve) => {
        const { back, box, title, note } = frame(options.title, options.body);
        // 多行时回车换行，Ctrl+回车确定。
        const field = options.multiline ? document.createElement("textarea") : document.createElement("input");
        field.className = options.multiline ? "lse-ask-input lse-ask-area" : "lse-ask-input";
        field.spellcheck = false;
        field.value = options.value ?? "";
        field.placeholder = options.placeholder ?? "";
        field.maxLength = options.maxLength ?? 120;
        const row = document.createElement("div");
        row.className = "lse-ask-row";
        const finish = (value: string | null): void => {
            if (open?.close !== close) return;
            open = null;
            back.remove();
            document.removeEventListener("keydown", onKey, true);
            resolve(value);
        };
        const close = (): void => finish(null);
        const submit = (): void => finish(field.value.trim());
        // 捕获阶段拦下，免得游戏把按键当成聊天或快捷键。
        const onKey = (event: KeyboardEvent): void => {
            if (event.key === "Escape") finish(null);
            else if (event.key === "Enter" && (!options.multiline || event.ctrlKey || event.metaKey)) submit();
            else {
                // 别的键留给输入框，但不让游戏收到。
                if (event.target === field) event.stopPropagation();
                return;
            }
            event.preventDefault();
            event.stopPropagation();
        };
        row.append(askButton(t("ui.cancel"), "plain", () => finish(null)), askButton(options.okText, "ok", submit));
        box.append(title, note, field, row);
        back.addEventListener("pointerdown", (event) => {
            if (event.target === back) finish(null);
        });
        document.addEventListener("keydown", onKey, true);
        document.body.append(back);
        open = { close };
        field.focus();
        field.select();
    });
}
