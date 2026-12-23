import { t } from "../locale";
import { readRoomBook } from "../sync/roomStore";

const STYLE = `
#lian-scene-create-room{display:inline-flex;align-items:center;justify-content:center;gap:6px;margin:0;padding:6px 12px;border:1px solid rgba(255,255,255,.16);border-radius:8px;background:#16161a;color:#ece8e1;font:13px/1.3 "Segoe UI",sans-serif;cursor:pointer;white-space:nowrap}
#lian-scene-create-room:hover{background:#2a2a31;border-color:rgba(255,255,255,.28)}
#lian-scene-create-room svg{width:14px;height:14px;flex:0 0 auto;display:block}
#chat-admin-screen-hgroup.lse-create-host{flex-direction:column;gap:6px}
`;

const ICON = `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 5v14M5 12h14"/></svg>`;

let onCreate: (() => void) | null = null;

function ensureStyle(): void {
    if (document.getElementById("lian-scene-admin-create-style")) return;
    const style = document.createElement("style");
    style.id = "lian-scene-admin-create-style";
    style.textContent = STYLE;
    document.head.append(style);
}

function canCreateHere(): boolean {
    if (typeof CurrentScreen === "undefined" || CurrentScreen !== "ChatAdmin") return false;
    if (typeof ChatAdminMode !== "undefined" && ChatAdminMode !== "update") return false;
    if (typeof ChatRoomPlayerIsAdmin !== "function" || !ChatRoomPlayerIsAdmin()) return false;
    return readRoomBook() === null;
}

/** 房间设置页打开时，按当前房间有没有场景决定是否画出创建按钮。 */
export function syncRoomCreateButton(create: () => void): void {
    onCreate = create;
    const host = document.getElementById("chat-admin-screen-hgroup");
    const existing = document.getElementById("lian-scene-create-room");
    if (!canCreateHere() || !host) {
        existing?.remove();
        host?.classList.remove("lse-create-host");
        return;
    }
    ensureStyle();
    host.classList.add("lse-create-host");
    if (existing) return;
    const button = document.createElement("button");
    button.id = "lian-scene-create-room";
    button.type = "button";
    button.innerHTML = ICON;
    const label = document.createElement("span");
    label.textContent = t("dock.createScene");
    button.append(label);
    button.title = t("dock.createScene");
    button.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        onCreate?.();
    });
    host.append(button);
}

export function hideRoomCreateButton(): void {
    document.getElementById("lian-scene-create-room")?.remove();
    document.getElementById("chat-admin-screen-hgroup")?.classList.remove("lse-create-host");
}
