import { t } from "../locale";
import {
    addAllowedRoom,
    addTrustedHost,
    allowedRooms,
    autoAllowStaffRooms,
    ensureTrustStore,
    onTrustChange,
    parseHostInput,
    parseRoomInput,
    removeAllowedRoom,
    removeTrustedHost,
    setAutoAllowStaffRooms,
    trustedHosts,
} from "../sync/hostTrust";
import { currentRoomName } from "../sync/roomAllow";

declare function PreferenceRegisterExtensionSetting(setting: {
    Identifier: string;
    Image?: string;
    ButtonText: string | (() => string);
    load: () => void;
    run: () => void;
    click: () => boolean | void;
    unload?: () => void;
    exit: () => boolean | void;
}): void;
declare function PreferenceSubscreenExtensionsClear(): void;
declare const MainCanvas: CanvasRenderingContext2D;

const STYLE = `
.lsp-back{position:fixed;inset:0;z-index:110000;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.55);font:13px/1.45 "Segoe UI",sans-serif;color:#ece8e1}
.lsp-back *{box-sizing:border-box;font-family:inherit}
.lsp{width:min(760px,100%);max-height:min(720px,calc(100vh - 32px));display:flex;flex-direction:column;background:#16161a;border:1px solid rgba(255,255,255,.08);border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.35);overflow:hidden;font-size:13px;line-height:1.45}
.lsp-head{height:40px;flex:0 0 40px;display:flex;align-items:center;gap:8px;padding:0 8px 0 12px;background:#1d1d22;border-bottom:1px solid rgba(255,255,255,.06)}
.lsp-title{flex:1;min-width:0;font-size:12px;font-weight:650;letter-spacing:.08em;color:#a8a39a}
.lsp-tabs{display:flex;gap:4px;padding:8px 12px 0;background:#16161a}
.lsp-tab{margin:0;padding:6px 10px;border:1px solid rgba(255,255,255,.16);border-radius:8px;background:#3a3a44;color:#ddd8d0;font:inherit;cursor:pointer;white-space:nowrap}
.lsp-tab.on{background:#7ee0d6;color:#102422;font-weight:600;border-color:transparent}
.lsp-body{display:flex;flex-direction:column;gap:12px;padding:12px;overflow:auto;min-height:0}
.lsp-pane{display:flex;flex-direction:column;gap:12px}
.lsp-pane[hidden]{display:none}
.lsp-check{display:flex;align-items:flex-start;gap:8px;color:#c8c2b8}
.lsp-check input{margin:3px 0 0;width:auto;accent-color:#e7b15a}
.lsp-check span{display:flex;flex-direction:column;gap:2px}
.lsp-check small{color:#a8a39a;font-size:12px}
.lsp-card{display:flex;flex-direction:column;gap:8px;min-width:0;padding:10px;border:1px solid rgba(255,255,255,.12);border-radius:8px;background:#121216}
.lsp-kicker{font-size:11px;font-weight:650;letter-spacing:.08em;color:#a8a39a}
.lsp-hint{color:#a8a39a;font-size:12px}
.lsp-list{display:flex;flex-direction:column;gap:4px;min-height:148px;max-height:220px;overflow:auto}
.lsp-row{display:flex;align-items:center;gap:8px;min-height:30px;padding:2px 2px 2px 6px;border-radius:7px}
.lsp-row:hover{background:rgba(255,255,255,.04)}
.lsp-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lsp-empty{padding:8px 4px;color:#a8a39a}
.lsp-add{display:flex;gap:6px}
.lsp-add input{flex:1;min-width:0;border:1px solid rgba(255,255,255,.16);border-radius:7px;padding:5px 8px;background:#070709;color:#f7f4ee;caret-color:#f7f4ee;font:inherit}
.lsp-add input:focus{outline:2px solid rgba(231,177,90,.45);border-color:transparent}
.lsp-btn{border:1px solid rgba(255,255,255,.18);border-radius:7px;padding:5px 10px;background:transparent;color:inherit;font:13px/1.4 "Segoe UI",sans-serif;cursor:pointer}
.lsp-btn:hover{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.28)}
.lsp-btn-primary{background:#e7b15a;color:#241c10;font-weight:650;border-color:transparent}
.lsp-btn-primary:hover{background:#f0c27a;border-color:transparent}
.lsp-btn-danger{color:#f0b4ae;border-color:rgba(240,180,174,.35)}
.lsp-btn-danger:hover{background:rgba(220,80,70,.18);border-color:rgba(240,180,174,.55)}
.lsp-note{min-height:18px;color:#ff7a7a;font-size:12px}
.lsp-note:empty{display:none}
`;

let back: HTMLDivElement | null = null;
let fromPreference = false;
let note = "";
let hostField: HTMLInputElement | null = null;
let roomField: HTMLInputElement | null = null;
let listening = false;
let activeTab: "scripts" | "hosts" = "scripts";

function ensureStyle(): void {
    if (document.getElementById("lian-scene-pref-style")) return;
    const style = document.createElement("style");
    style.id = "lian-scene-pref-style";
    style.textContent = STYLE;
    document.head.append(style);
}

function button(label: string, className: string, onClick: () => void): HTMLButtonElement {
    const el = document.createElement("button");
    el.type = "button";
    el.className = className;
    el.textContent = label;
    el.addEventListener("click", (event) => {
        event.preventDefault();
        event.stopPropagation();
        onClick();
    });
    return el;
}

function fillList(list: HTMLElement, items: string[], empty: string, remove: (name: string) => void): void {
    list.replaceChildren();
    if (items.length === 0) {
        const blank = document.createElement("div");
        blank.className = "lsp-empty";
        blank.textContent = empty;
        list.append(blank);
        return;
    }
    for (const item of items) {
        const row = document.createElement("div");
        row.className = "lsp-row";
        const name = document.createElement("div");
        name.className = "lsp-name";
        name.textContent = item;
        row.append(name, button(t("ui.delete"), "lsp-btn lsp-btn-danger", () => {
            remove(item);
            paint();
        }));
        list.append(row);
    }
}

function addHost(): void {
    const host = parseHostInput(hostField?.value ?? "");
    if (!host) {
        note = t("dock.hostInvalid");
        paint();
        return;
    }
    if (trustedHosts().includes(host)) {
        note = t("dock.hostExists");
        paint();
        return;
    }
    if (!addTrustedHost(host)) {
        note = t("dock.hostInvalid");
        paint();
        return;
    }
    if (hostField) hostField.value = "";
    note = "";
    paint();
}

function addRoom(name = ""): void {
    const room = parseRoomInput(name || roomField?.value || "");
    if (!room) {
        note = t("pref.roomInvalid");
        paint();
        return;
    }
    if (allowedRooms().includes(room)) {
        note = t("pref.roomExists");
        paint();
        return;
    }
    if (!addAllowedRoom(room)) {
        note = t("pref.roomInvalid");
        paint();
        return;
    }
    if (!name && roomField) roomField.value = "";
    note = "";
    paint();
}

function paint(): void {
    if (!back) return;
    ensureTrustStore();
    const title = back.querySelector(".lsp-title");
    if (title) title.textContent = t("pref.title");
    const scriptTab = back.querySelector(".lsp-tab-scripts");
    if (scriptTab) {
        scriptTab.textContent = t("pref.tabScripts");
        scriptTab.classList.toggle("on", activeTab === "scripts");
    }
    const hostTab = back.querySelector(".lsp-tab-hosts");
    if (hostTab) {
        hostTab.textContent = t("pref.tabHosts");
        hostTab.classList.toggle("on", activeTab === "hosts");
    }
    const scriptPane = back.querySelector(".lsp-pane-scripts");
    const hostPane = back.querySelector(".lsp-pane-hosts");
    if (scriptPane instanceof HTMLElement) scriptPane.hidden = activeTab !== "scripts";
    if (hostPane instanceof HTMLElement) hostPane.hidden = activeTab !== "hosts";
    const auto = back.querySelector<HTMLInputElement>(".lsp-auto");
    if (auto) auto.checked = autoAllowStaffRooms();
    const autoLabel = back.querySelector(".lsp-auto-label");
    if (autoLabel) autoLabel.textContent = t("pref.autoStaff");
    const autoHint = back.querySelector(".lsp-auto-hint");
    if (autoHint) autoHint.textContent = t("pref.autoStaffHint");
    const hostTitle = back.querySelector(".lsp-host-title");
    if (hostTitle) hostTitle.textContent = t("dock.whitelist");
    const hostHint = back.querySelector(".lsp-host-hint");
    if (hostHint) hostHint.textContent = t("dock.whitelistHint");
    const roomTitle = back.querySelector(".lsp-room-title");
    if (roomTitle) roomTitle.textContent = t("pref.rooms");
    const roomHint = back.querySelector(".lsp-room-hint");
    if (roomHint) roomHint.textContent = t("pref.hint");
    const hostList = back.querySelector(".lsp-host-list");
    const roomList = back.querySelector(".lsp-room-list");
    if (hostList instanceof HTMLElement) fillList(hostList, trustedHosts(), t("dock.whitelistEmpty"), removeTrustedHost);
    if (roomList instanceof HTMLElement) fillList(roomList, allowedRooms(), t("pref.roomsEmpty"), removeAllowedRoom);
    if (hostField) hostField.placeholder = t("dock.hostPlaceholder");
    if (roomField) roomField.placeholder = t("pref.roomPlaceholder");
    const hostAdd = back.querySelector(".lsp-host-add");
    if (hostAdd) hostAdd.textContent = t("dock.addHost");
    const roomAdd = back.querySelector(".lsp-room-add");
    if (roomAdd) roomAdd.textContent = t("dock.addHost");
    const current = back.querySelector<HTMLButtonElement>(".lsp-current");
    const here = currentRoomName();
    if (current) {
        current.textContent = t("pref.addCurrent");
        current.hidden = !here;
    }
    const close = back.querySelector(".lsp-close");
    if (close) close.textContent = t("ui.close");
    const noteEl = back.querySelector(".lsp-note");
    if (noteEl) noteEl.textContent = note;
}

function onKey(event: KeyboardEvent): void {
    if (event.key !== "Escape" || !back) return;
    event.preventDefault();
    event.stopPropagation();
    closeSettingsPanel();
}

function build(): HTMLDivElement {
    const root = document.createElement("div");
    root.className = "lsp-back";
    const panel = document.createElement("div");
    panel.className = "lsp";
    panel.setAttribute("role", "dialog");
    panel.setAttribute("aria-modal", "true");

    const head = document.createElement("div");
    head.className = "lsp-head";
    const title = document.createElement("div");
    title.className = "lsp-title";
    const close = button(t("ui.close"), "lsp-btn lsp-close", () => closeSettingsPanel());
    head.append(title, close);

    const body = document.createElement("div");
    body.className = "lsp-body";

    const check = document.createElement("label");
    check.className = "lsp-check";
    const auto = document.createElement("input");
    auto.type = "checkbox";
    auto.className = "lsp-auto";
    auto.addEventListener("change", () => {
        setAutoAllowStaffRooms(auto.checked);
        paint();
    });
    const autoText = document.createElement("span");
    const autoLabel = document.createElement("b");
    autoLabel.className = "lsp-auto-label";
    const autoHint = document.createElement("small");
    autoHint.className = "lsp-auto-hint";
    autoText.append(autoLabel, autoHint);
    check.append(auto, autoText);

    const tabs = document.createElement("div");
    tabs.className = "lsp-tabs";
    const scriptTab = button(t("pref.tabScripts"), "lsp-tab lsp-tab-scripts", () => {
        activeTab = "scripts";
        paint();
    });
    const hostTab = button(t("pref.tabHosts"), "lsp-tab lsp-tab-hosts", () => {
        activeTab = "hosts";
        paint();
    });
    tabs.append(scriptTab, hostTab);

    const scriptPane = document.createElement("div");
    scriptPane.className = "lsp-pane lsp-pane-scripts";
    const hostPane = document.createElement("div");
    hostPane.className = "lsp-pane lsp-pane-hosts";

    const hostCard = document.createElement("section");
    hostCard.className = "lsp-card";
    const hostTitle = document.createElement("div");
    hostTitle.className = "lsp-kicker lsp-host-title";
    const hostHint = document.createElement("div");
    hostHint.className = "lsp-hint lsp-host-hint";
    const hostList = document.createElement("div");
    hostList.className = "lsp-list lsp-host-list";
    const hostAdd = document.createElement("div");
    hostAdd.className = "lsp-add";
    hostField = document.createElement("input");
    hostField.type = "text";
    hostField.autocomplete = "off";
    hostField.spellcheck = false;
    hostField.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            addHost();
        }
    });
    const hostBtn = button(t("dock.addHost"), "lsp-btn lsp-btn-primary lsp-host-add", addHost);
    hostAdd.append(hostField, hostBtn);
    hostCard.append(hostTitle, hostHint, hostList, hostAdd);

    const roomCard = document.createElement("section");
    roomCard.className = "lsp-card";
    const roomTitle = document.createElement("div");
    roomTitle.className = "lsp-kicker lsp-room-title";
    const roomHint = document.createElement("div");
    roomHint.className = "lsp-hint lsp-room-hint";
    const roomList = document.createElement("div");
    roomList.className = "lsp-list lsp-room-list";
    const roomAdd = document.createElement("div");
    roomAdd.className = "lsp-add";
    roomField = document.createElement("input");
    roomField.type = "text";
    roomField.autocomplete = "off";
    roomField.spellcheck = false;
    roomField.addEventListener("keydown", (event) => {
        if (event.key === "Enter") {
            event.preventDefault();
            addRoom();
        }
    });
    const roomBtn = button(t("dock.addHost"), "lsp-btn lsp-btn-primary lsp-room-add", () => addRoom());
    roomAdd.append(roomField, roomBtn);
    const current = button(t("pref.addCurrent"), "lsp-btn lsp-current", () => addRoom(currentRoomName()));
    roomCard.append(roomTitle, roomHint, roomList, roomAdd, current);

    scriptPane.append(check, roomCard);
    hostPane.append(hostCard);
    const noteEl = document.createElement("div");
    noteEl.className = "lsp-note";
    body.append(scriptPane, hostPane, noteEl);
    panel.append(head, tabs, body);
    root.append(panel);
    root.addEventListener("pointerdown", (event) => {
        if (event.target === root) closeSettingsPanel();
    });
    return root;
}

function showPanel(preference: boolean): void {
    ensureStyle();
    ensureTrustStore();
    fromPreference = preference;
    note = "";
    if (!back) {
        back = build();
        document.body.append(back);
        document.addEventListener("keydown", onKey, true);
    }
    if (!listening) {
        listening = true;
        onTrustChange(() => paint());
    }
    paint();
}

/** 打开扩展场景设置。列表右上角直接打开这一层。 */
export function openSettingsPanel(): void {
    showPanel(false);
}

/** 从游戏设置菜单打开时，离开聊天室画面也不能把这一层关掉。 */
export function settingsHeldByPreference(): boolean {
    return fromPreference && back != null;
}

/** 关掉设置。从游戏设置进来时，同时退回扩展组件列表。 */
export function closeSettingsPanel(): void {
    if (!back) return;
    back.remove();
    back = null;
    hostField = null;
    roomField = null;
    document.removeEventListener("keydown", onKey, true);
    const leavePreference = fromPreference;
    fromPreference = false;
    if (leavePreference && typeof PreferenceSubscreenExtensionsClear === "function") {
        void PreferenceSubscreenExtensionsClear();
    }
}

function load(): void {
    showPanel(true);
}

function run(): void {
    if (typeof MainCanvas !== "undefined") {
        MainCanvas.fillStyle = "#111114";
        MainCanvas.fillRect(0, 0, 2000, 1000);
    }
    if (!back) showPanel(true);
}

function click(): boolean {
    return false;
}

function unload(): void {
    if (!back) return;
    back.remove();
    back = null;
    hostField = null;
    roomField = null;
    fromPreference = false;
    document.removeEventListener("keydown", onKey, true);
}

function exit(): boolean {
    unload();
    return true;
}

/** 注册到游戏设置的扩展组件列表，点进去打开同一套界面。 */
export function registerPreferenceScreen(): void {
    if (typeof PreferenceRegisterExtensionSetting !== "function") return;
    PreferenceRegisterExtensionSetting({
        Identifier: "LianScene",
        Image: "Icons/Preference.png",
        ButtonText: () => t("pref.button"),
        load,
        run,
        click,
        unload,
        exit,
    });
}
