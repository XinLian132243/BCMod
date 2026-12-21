import { t } from "../locale";
import { addTrustedHost, parseHostInput, removeTrustedHost, trustedHosts } from "../sync/hostTrust";

const STYLE = `
.lse-trust-back{position:fixed;inset:0;z-index:120000;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.55);font:13px/1.45 "Segoe UI",sans-serif;color:#ece8e1}
.lse-trust-back *{box-sizing:border-box}
.lse-trust{width:min(420px,100%);display:flex;flex-direction:column;gap:12px;padding:16px;background:#16161a;border:1px solid rgba(255,255,255,.08);border-radius:14px;box-shadow:0 24px 64px rgba(0,0,0,.45)}
.lse-trust h2{margin:0;font-size:14px;font-weight:650}
.lse-trust p{margin:0;color:#c8c2b8}
.lse-trust-row{display:flex;justify-content:flex-end;gap:8px}
.lse-trust-btn{border:1px solid rgba(255,255,255,.18);border-radius:7px;padding:5px 10px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.lse-trust-btn:hover{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.28)}
.lse-trust-ok{background:#e7b15a;color:#241c10;font-weight:650;border-color:transparent}
.lse-trust-ok:hover{background:#f0c27a;border-color:transparent}
.lse-trust-list{display:flex;flex-direction:column;gap:4px;max-height:240px;overflow:auto;padding:4px 0}
.lse-trust-item{display:flex;align-items:center;gap:8px;padding:4px 2px}
.lse-trust-item span{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lse-trust-del{border:1px solid rgba(240,180,174,.35);border-radius:5px;padding:2px 7px;background:transparent;color:#f0b4ae;font:inherit;cursor:pointer}
.lse-trust-del:hover{background:rgba(220,80,70,.18);border-color:rgba(240,180,174,.55)}
.lse-trust-add{display:flex;gap:6px}
.lse-trust-add input{flex:1;min-width:0;padding:6px 8px;border:1px solid rgba(255,255,255,.12);border-radius:7px;background:#101014;color:inherit;font:inherit}
.lse-trust-note{min-height:1.2em;color:#ff7a7a;font-size:12px}
`;

function ensureStyle(): void {
    if (document.getElementById("lian-scene-trust-style")) return;
    const style = document.createElement("style");
    style.id = "lian-scene-trust-style";
    style.textContent = STYLE;
    document.head.append(style);
}

function button(text: string, onClick: () => void, primary = false): HTMLButtonElement {
    const el = document.createElement("button");
    el.type = "button";
    el.className = primary ? "lse-trust-btn lse-trust-ok" : "lse-trust-btn";
    el.textContent = text;
    el.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
    });
    return el;
}

function openShell(titleText: string, body: HTMLElement, actions: HTMLElement[]): { close: () => void } {
    ensureStyle();
    const back = document.createElement("div");
    back.className = "lse-trust-back";
    const box = document.createElement("div");
    box.className = "lse-trust";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    const title = document.createElement("h2");
    title.textContent = titleText;
    const row = document.createElement("div");
    row.className = "lse-trust-row";
    row.append(...actions);
    box.append(title, body, row);
    back.append(box);
    const close = (): void => {
        back.remove();
        document.removeEventListener("keydown", onKey);
    };
    const onKey = (event: KeyboardEvent): void => {
        if (event.key === "Escape") close();
    };
    back.addEventListener("pointerdown", (event) => {
        if (event.target === back) close();
    });
    document.addEventListener("keydown", onKey);
    document.body.append(back);
    return { close };
}

/** 点信任前先警告。确认后才把这个一级域名写进白名单。 */
export function askTrust(domain: string, onConfirm: () => void): void {
    const note = document.createElement("p");
    note.textContent = t("dock.trustBody", { domain });
    let shell: { close: () => void } | null = null;
    const cancel = button(t("ui.cancel"), () => shell?.close());
    const ok = button(t("dock.trust"), () => {
        shell?.close();
        onConfirm();
    }, true);
    shell = openShell(t("dock.trustTitle"), note, [cancel, ok]);
}

/** 小列表右上角的设置。可以查看、添加、删除白名单。 */
export function openTrustSettings(onChange: () => void): void {
    const body = document.createElement("div");
    const hint = document.createElement("p");
    hint.textContent = t("dock.whitelistHint");
    const list = document.createElement("div");
    list.className = "lse-trust-list";
    const addRow = document.createElement("div");
    addRow.className = "lse-trust-add";
    const input = document.createElement("input");
    input.type = "text";
    input.placeholder = t("dock.hostPlaceholder");
    input.autocomplete = "off";
    input.spellcheck = false;
    const note = document.createElement("div");
    note.className = "lse-trust-note";
    const paint = (): void => {
        list.replaceChildren();
        const hosts = trustedHosts();
        if (hosts.length === 0) {
            const empty = document.createElement("div");
            empty.textContent = t("dock.whitelistEmpty");
            list.append(empty);
            return;
        }
        for (const host of hosts) {
            const item = document.createElement("div");
            item.className = "lse-trust-item";
            const name = document.createElement("span");
            name.textContent = host;
            name.title = host;
            const del = document.createElement("button");
            del.type = "button";
            del.className = "lse-trust-del";
            del.textContent = t("ui.delete");
            del.addEventListener("click", (event) => {
                event.preventDefault();
                event.stopPropagation();
                removeTrustedHost(host);
                paint();
                onChange();
            });
            item.append(name, del);
            list.append(item);
        }
    };
    const add = (): void => {
        const host = parseHostInput(input.value);
        if (!host) {
            note.textContent = t("dock.hostInvalid");
            return;
        }
        if (trustedHosts().includes(host)) {
            note.textContent = t("dock.hostExists");
            return;
        }
        if (!addTrustedHost(host)) {
            note.textContent = t("dock.hostInvalid");
            return;
        }
        input.value = "";
        note.textContent = "";
        paint();
        onChange();
    };
    const addBtn = button(t("dock.addHost"), add, true);
    input.addEventListener("keydown", (event) => {
        if (event.key !== "Enter") return;
        event.preventDefault();
        add();
    });
    addRow.append(input, addBtn);
    body.append(hint, list, addRow, note);
    paint();
    let shell: { close: () => void } | null = null;
    const close = button(t("ui.close"), () => shell?.close(), true);
    shell = openShell(t("dock.whitelist"), body, [close]);
    input.focus();
}
