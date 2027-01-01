import { t } from "../locale";
import { trustDomain } from "../sync/hostTrust";
import { askTrust } from "./trustDialog";
import { openSettingsPanel } from "./preferenceScreen";

export interface DockPerson {
    member: number;
    name: string;
}

export interface DockActions {
    sceneButton(): void;
    toggleEdit(): void;
    focus(member: number | null): void;
    open(member: number): void;
    profile(member: number): void;
    whisper(member: number): void;
    retryAsset(url: string): void;
    trustAsset(url: string): void;
    trustChanged(): void;
    togglePersonal(): void;
    removeShare(id: string): void;
    adminDropShare(member: number, id: string): void;
    /** 点物品：自己的进入个人编辑并选中，镜头对准该物体。 */
    openShare(member: number, id: string, mine: boolean): void;
    /** 悬浮物品时镜头对准它。离开时传 null。 */
    focusShare(member: number | null, id: string | null): void;
}

export interface DockShare {
    id: string;
    name: string;
    detail: string;
    member: number;
    mine: boolean;
}

export interface DockAsset {
    url: string;
    label: string;
    state: "loading" | "ready" | "failed" | "blocked";
}

export interface DockState {
    admin: boolean;
    classic: boolean;
    scene: boolean;
    editing: boolean;
    personal: boolean;
}

const DOCK_STYLE = `
.lse-dock{position:fixed;z-index:35;display:flex;flex-direction:row;align-items:flex-start;gap:6px;color:#ece8e1;font:13px/1.4 "Segoe UI",sans-serif}
.lse-dock *{box-sizing:border-box}
.lse-rail{position:relative;display:flex;flex-direction:column;align-items:flex-end}
.lse-handle{position:relative;width:14px;height:32px;padding:0;border:1px solid rgba(255,255,255,.16);border-right:0;border-radius:7px 0 0 7px;background:rgba(22,22,26,.92);display:grid;place-items:center;cursor:grab;touch-action:none}
.lse-handle.drag{cursor:grabbing}
.lse-handle:hover{background:#2a2a31}
.lse-handle.on{background:#7ee0d6;border-color:transparent}
.lse-handle.swap{background:rgba(126,224,214,.32);border-color:#7ee0d6}
.lse-handle.swap:hover{background:rgba(126,224,214,.48)}
.lse-handle svg{width:8px;height:11px;display:block;fill:#ece8e1}
.lse-handle.on svg{fill:#102422}
.lse-handle.swap svg{fill:#e8fffb}
.lse-act{flex:1;min-width:0;min-height:30px;padding:4px 6px;border:1px solid rgba(255,255,255,.16);border-radius:8px;background:rgba(22,22,26,.94);color:#ece8e1;font:12px/1.3 inherit;cursor:pointer;display:flex;align-items:center;justify-content:center;gap:4px;white-space:nowrap}
.lse-act:hover{background:#2a2a31;border-color:rgba(255,255,255,.28)}
.lse-act svg{width:14px;height:14px;flex:0 0 auto;display:block}
.lse-sheet{display:flex;flex-direction:column;width:232px;min-height:0;overflow:hidden;background:#16161a;color:#ece8e1;border:1px solid rgba(255,255,255,.1);border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.35)}
.lse-tabs{display:flex;align-items:center;gap:4px;flex:0 0 auto;padding:6px;background:#16161a}
.lse-tab{position:relative;margin:0;padding:6px 10px;border:1px solid rgba(255,255,255,.16);border-radius:8px;background:#3a3a44;color:#ddd8d0;font:inherit;cursor:pointer;white-space:nowrap}
.lse-tab.on{background:#7ee0d6;color:#102422;font-weight:600;border-color:transparent}
.lse-tab.bad,.lse-tab.bad.on{color:#ff7a7a}
.lse-gear,.lse-close{width:28px;height:28px;padding:0;border:1px solid rgba(255,255,255,.18);border-radius:7px;background:transparent;color:#c8c2b8;display:grid;place-items:center;cursor:pointer}
.lse-gear{flex:0 0 auto;width:30px;height:30px}
.lse-close{margin-left:auto}
.lse-gear:hover,.lse-close:hover{background:rgba(255,255,255,.08);color:#fff;border-color:rgba(255,255,255,.28)}
.lse-gear svg,.lse-close svg{width:16px;height:16px;display:block}
.lse-dot{position:absolute;top:3px;right:3px;width:8px;height:8px;border-radius:50%;background:#e23b3b;box-shadow:0 0 0 2px #16161a;pointer-events:none}
.lse-handle .lse-dot{top:4px;right:2px}
.lse-asset{display:flex;align-items:center;gap:6px;padding:4px 2px;border-radius:7px}
.lse-asset-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;padding:0;border:0;background:transparent;color:inherit;font:inherit;text-align:left}
.lse-asset:hover{background:rgba(255,255,255,.08)}
button.lse-asset-name{cursor:pointer}
.lse-asset-state{flex:0 0 auto;color:#9a958c;font-size:12px}
.lse-asset.bad .lse-asset-state{color:#ff7a7a}
.lse-retry{flex:0 0 auto;padding:2px 6px;border:0;border-radius:5px;background:#c43838;color:#fff;font:12px/1.4 inherit;cursor:pointer}
.lse-add-item{display:flex;align-items:center;width:100%;min-height:28px;margin:0 0 4px;padding:4px 8px;border:1px dashed rgba(255,255,255,.22);border-radius:7px;background:transparent;color:#ece8e1;font:12px/1.3 inherit;cursor:pointer;text-align:left}
.lse-add-item:hover{background:rgba(255,255,255,.06);border-color:rgba(126,224,214,.55)}
.lse-drop{flex:0 0 auto;width:22px;height:22px;padding:0;border:0;border-radius:5px;background:transparent;color:#f0b4ae;font:16px/1 inherit;cursor:pointer}
.lse-drop:hover{background:rgba(220,80,70,.18);color:#fff}
.lse-trust{flex:0 0 auto;padding:2px 6px;border:0;border-radius:5px;background:#e7b15a;color:#241c10;font:12px/1.4 inherit;cursor:pointer}
.lse-dock .lse-panes{flex:0 0 312px;height:312px;min-height:312px;max-height:312px;overflow:hidden}
.lse-dock .lse-roster{display:grid;grid-auto-flow:column;align-content:start;gap:0 8px;width:100%;height:312px;min-height:312px;max-height:312px;box-sizing:border-box;overflow:hidden;padding:6px}
.lse-dock .lse-asset-list{display:flex;flex-direction:column;gap:2px;width:100%;height:312px;min-height:312px;max-height:312px;box-sizing:border-box;overflow:auto;padding:6px}
.lse-foot{display:flex;flex-direction:row;gap:6px;padding:6px;border-top:1px solid rgba(255,255,255,.06)}
.lse-person{display:flex;align-items:center;gap:4px;height:30px;min-width:0;border-radius:7px}
.lse-person.lse-hot{background:rgba(255,255,255,.1)}
.lse-person-name{flex:1;min-width:0;padding:5px 6px;border:0;background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-mini{width:22px;height:22px;flex:0 0 auto;padding:0;border:1px solid rgba(255,255,255,.16);border-radius:5px;background:transparent;color:#c8c2b8;display:grid;place-items:center;cursor:pointer}
.lse-mini:hover{background:rgba(255,255,255,.08);color:#fff;border-color:rgba(255,255,255,.28)}
.lse-mini.on{background:#7ee0d6;color:#102422;border-color:transparent}
.lse-mini svg{width:14px;height:14px;display:block}
`;

function icon(path: string): string {
    return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${path}</svg>`;
}

const ICON_INFO = icon(`<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8h.01"/>`);
const ICON_CHAT = icon(`<path d="M6 17l-2 3V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6z"/>`);
const ICON_GEAR = icon(`<circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>`);
const ICON_CLOSE = icon(`<path d="M6 6l12 12M18 6 6 18"/>`);
const ICON_CLASSIC = icon(`<path d="M5 7h14M5 12h14M5 17h14"/>`);
const ICON_EDIT = icon(`<path d="M4 20h4l11-11-4-4L4 16v4z"/><path d="M13 7l4 4"/>`);
const ICON_HANDLE = `<svg viewBox="0 0 12 16" aria-hidden="true"><path d="M9.2 2.4 2.8 8l6.4 5.6z"/></svg>`;

export const DOCK_HANDLE_KEY = "LianScene.dockHandleY";
export const DOCK_HANDLE_H = 32;
const DRAG_THRESHOLD = 4;

/** 把手中心限制在 Canvas 高度内。 */
export function clampHandleCenter(centerY: number, canvasTop: number, canvasH: number, handleH = DOCK_HANDLE_H): number {
    if (!(canvasH > 0)) return canvasTop;
    const half = Math.min(handleH, canvasH) / 2;
    return Math.min(canvasTop + canvasH - half, Math.max(canvasTop + half, centerY));
}

/** 弹列表跟着把手，超出 Canvas 高度时贴边。 */
export function clampSheetTop(handleCenter: number, sheetH: number, canvasTop: number, canvasH: number): number {
    if (!(canvasH > 0) || !(sheetH > 0)) return canvasTop;
    if (sheetH >= canvasH) return canvasTop;
    const top = handleCenter - sheetH / 2;
    return Math.min(canvasTop + canvasH - sheetH, Math.max(canvasTop, top));
}

function readDockHandleY(): number | null {
    try {
        const raw = globalThis.localStorage?.getItem(DOCK_HANDLE_KEY);
        if (raw == null || raw === "") return null;
        const value = Number(raw);
        if (!Number.isFinite(value)) return null;
        return Math.min(1, Math.max(0, value));
    } catch {
        return null;
    }
}

function writeDockHandleY(ratio: number): void {
    try {
        globalThis.localStorage?.setItem(DOCK_HANDLE_KEY, String(Math.min(1, Math.max(0, ratio))));
    } catch {
        /* 隐私模式写不进去时，本次会话仍可拖动。 */
    }
}

export class PlayDock {
    readonly root = document.createElement("div");
    private readonly sheet = document.createElement("div");
    private readonly tabs = document.createElement("div");
    private readonly body = document.createElement("div");
    private readonly roster = document.createElement("div");
    private readonly assets = document.createElement("div");
    private readonly personal = document.createElement("div");
    private readonly foot = document.createElement("div");
    private readonly rail = document.createElement("div");
    private readonly assetTab: HTMLButtonElement;
    private readonly playerTab: HTMLButtonElement;
    private personalTab: HTMLButtonElement | null = null;
    private readonly gear = document.createElement("button");
    private readonly close = document.createElement("button");
    private readonly handle = document.createElement("button");
    private readonly back = document.createElement("button");
    private readonly edit = document.createElement("button");
    private readonly panes = new Map<string, HTMLElement>([["players", this.roster]]);
    private open = false;
    private listShown = false;
    private lineup = true;
    private admin = false;
    private assetKey = "";
    private shareKey = "";
    private readonly rows = new Map<number, HTMLDivElement>();
    private activeTab = "players";
    private hot: number | null = null;
    private columns = 1;
    private relatch = true;
    private dockRight = "";
    private dockTop = "";
    private dockMaxH = "";
    private dockSheetShift = "";
    private lastRect: DOMRect | null = null;
    private handleRatio = readDockHandleY();
    private drag: { id: number; startY: number; startCenter: number; moved: boolean } | null = null;

    constructor(private readonly actions: DockActions) {
        ensureDockStyle();
        this.root.className = "lse-dock";
        this.root.style.display = "none";
        this.sheet.className = "lse-sheet";
        this.sheet.style.display = "none";
        this.tabs.className = "lse-tabs";
        this.body.className = "lse-panes";
        this.roster.className = "lse-roster";
        this.assets.className = "lse-asset-list";
        this.assets.style.display = "none";
        this.personal.className = "lse-asset-list";
        this.personal.style.display = "none";
        this.foot.className = "lse-foot";
        this.rail.className = "lse-rail";
        this.handle.className = "lse-handle";
        this.handle.type = "button";
        this.handle.innerHTML = ICON_HANDLE;
        this.handle.title = t("dock.expand");
        this.back.type = "button";
        this.back.className = "lse-act";
        this.edit.type = "button";
        this.edit.className = "lse-act";
        this.bindHandle();
        this.press(this.back, () => this.actions.sceneButton());
        this.press(this.edit, () => this.actions.toggleEdit());
        this.roster.addEventListener("pointerleave", (event) => {
            const next = event.relatedTarget;
            if (next instanceof Node && this.roster.contains(next)) return;
            this.setHot(null);
        });
        this.personal.addEventListener("pointerleave", (event) => {
            const next = event.relatedTarget;
            if (next instanceof Node && this.personal.contains(next)) return;
            this.actions.focusShare(null, null);
        });
        this.playerTab = this.addTab("players", t("dock.players"));
        this.assetTab = this.addTab("assets", t("dock.assets"));
        this.personalTab = this.addTab("personal", t("dock.personal"));
        this.gear.type = "button";
        this.gear.className = "lse-gear";
        this.gear.innerHTML = ICON_GEAR;
        this.gear.title = t("dock.settings");
        this.press(this.gear, () => openSettingsPanel());
        this.close.type = "button";
        this.close.className = "lse-close";
        this.close.innerHTML = ICON_CLOSE;
        this.close.title = t("ui.close");
        this.close.setAttribute("aria-label", t("ui.close"));
        this.press(this.close, () => this.setOpen(false));
        this.tabs.append(this.close);
        this.panes.set("assets", this.assets);
        this.panes.set("personal", this.personal);
        this.foot.append(this.gear, this.back, this.edit);
        this.body.append(this.roster, this.assets, this.personal);
        this.sheet.append(this.tabs, this.body, this.foot);
        this.rail.append(this.handle);
        this.root.append(this.sheet, this.rail);
        document.body.append(this.root);
    }

    setState(state: DockState): void {
        const show = !state.editing && state.scene;
        setDisplay(this.root, show ? "flex" : "none");
        this.admin = state.admin;
        this.lineup = state.classic || !state.scene;
        this.paintAct(this.back, ICON_CLASSIC, t("dock.backClassic"));
        this.paintAct(this.edit, ICON_EDIT, t("dock.editScene"));
        this.playerTab.textContent = t("dock.players");
        if (this.personalTab) {
            this.personalTab.textContent = t("dock.personal");
            setDisplay(this.personalTab, state.personal ? "" : "none");
        }
        this.gear.title = t("dock.settings");
        setDisplay(this.edit, this.admin ? "" : "none");
        const list = !this.lineup && !state.editing;
        if (list !== this.listShown) {
            this.listShown = list;
            this.relatch = true;
            if (!list) this.setHot(null);
        }
        this.paintOpen();
        this.close.title = t("ui.close");
        this.close.setAttribute("aria-label", t("ui.close"));
    }

    place(rect: DOMRect | null): void {
        if (!rect || this.root.style.display === "none") return;
        this.lastRect = rect;
        const viewRight = rect.left + rect.width / 2;
        const right = `${Math.max(0, Math.round(window.innerWidth - viewRight))}px`;
        const center = this.handleCenter(rect);
        const handleTop = Math.round(center - DOCK_HANDLE_H / 2);
        const top = `${handleTop}px`;
        const maxH = `${Math.round(Math.max(160, rect.height - 24))}px`;
        if (right !== this.dockRight || top !== this.dockTop) {
            this.dockRight = right;
            this.dockTop = top;
            this.root.style.right = right;
            this.root.style.top = top;
            this.root.style.left = "auto";
            this.root.style.bottom = "auto";
            this.root.style.transform = "none";
        }
        if (maxH !== this.dockMaxH) {
            this.dockMaxH = maxH;
            this.sheet.style.maxHeight = maxH;
        }
        this.placeSheet(center, handleTop, rect);
    }

    syncPeople(people: DockPerson[], whisper: number): void {
        if (this.sheet.style.display === "none" || this.activeTab !== "players") return;
        this.layoutColumns(people.length);
        const seen = new Set<number>();
        people.forEach((person, index) => {
            seen.add(person.member);
            let row = this.rows.get(person.member);
            if (!row) {
                row = this.buildRow(person);
                this.rows.set(person.member, row);
            }
            this.paintRow(row, person, whisper);
            const current = this.roster.children[index];
            if (current !== row) this.roster.insertBefore(row, current ?? null);
        });
        for (const [member, row] of this.rows) {
            if (seen.has(member)) continue;
            row.remove();
            this.rows.delete(member);
            if (this.hot === member) this.setHot(null);
        }
    }

    syncAssets(items: DockAsset[]): void {
        const total = items.length;
        const done = items.filter((item) => item.state === "ready").length;
        const failed = items.some((item) => item.state === "failed");
        const waiting = items.some((item) => item.state === "failed" || item.state === "blocked");
        const label = total > 0 && (waiting || done < total) ? t("dock.assetsProgress", { done, total }) : t("dock.assets");
        if (this.assetTab.textContent !== label) this.assetTab.textContent = label;
        this.assetTab.classList.toggle("bad", failed);
        this.markDot(this.assetTab, waiting);
        this.markDot(this.handle, waiting);
        const key = items.map((item) => `${item.state}|${item.label}|${item.url}`).join(";");
        if (key === this.assetKey) return;
        this.assetKey = key;
        this.assets.replaceChildren();
        if (items.length === 0) {
            const empty = document.createElement("div");
            empty.className = "lse-asset-state";
            empty.textContent = t("dock.noAssets");
            this.assets.append(empty);
            return;
        }
        for (const item of items) {
            const row = document.createElement("div");
            row.className = item.state === "failed" || item.state === "blocked" ? "lse-asset bad" : "lse-asset";
            const name = document.createElement("span");
            name.className = "lse-asset-name";
            name.textContent = item.label;
            name.title = item.url;
            const state = document.createElement("span");
            state.className = "lse-asset-state";
            state.textContent = item.state === "ready" ? t("dock.ready")
                : item.state === "failed" ? t("dock.failed")
                : item.state === "blocked" ? t("dock.untrusted")
                : t("dock.loading");
            row.append(name, state);
            if (item.state === "failed") {
                const retry = document.createElement("button");
                retry.type = "button";
                retry.className = "lse-retry";
                retry.textContent = t("dock.retry");
                this.press(retry, () => this.actions.retryAsset(item.url));
                row.append(retry);
            } else if (item.state === "blocked") {
                const trust = document.createElement("button");
                trust.type = "button";
                trust.className = "lse-trust";
                trust.textContent = t("dock.trust");
                this.press(trust, () => {
                    const domain = trustDomain(item.url);
                    if (!domain) return;
                    askTrust(domain, () => this.actions.trustAsset(item.url));
                });
                row.append(trust);
            }
            this.assets.append(row);
        }
    }

    syncPersonal(items: DockShare[], admin: boolean): void {
        if (this.sheet.style.display === "none" || this.activeTab !== "personal") return;
        const key = `${admin ? 1 : 0}|${items.map((item) => `${item.member}|${item.id}|${item.mine ? 1 : 0}|${item.name}|${item.detail}`).join(";")}`;
        if (key === this.shareKey) return;
        this.shareKey = key;
        this.actions.focusShare(null, null);
        this.personal.replaceChildren();
        const add = document.createElement("button");
        add.type = "button";
        add.className = "lse-add-item";
        add.textContent = t("dock.personalEdit");
        this.press(add, () => this.actions.togglePersonal());
        this.personal.append(add);
        const mine = items.filter((item) => item.mine);
        if (mine.length === 0) {
            const empty = document.createElement("div");
            empty.className = "lse-asset-state";
            empty.textContent = t("dock.personalEmpty");
            this.personal.append(empty);
        }
        for (const item of mine) this.personal.append(this.shareRow(item, false));
        if (!admin) return;
        const others = items.filter((item) => !item.mine);
        if (!others.length) return;
        const head = document.createElement("div");
        head.className = "lse-asset-state";
        head.textContent = t("dock.otherShare");
        this.personal.append(head);
        for (const item of others) this.personal.append(this.shareRow(item, true));
    }

    private shareRow(item: DockShare, adminDrop: boolean): HTMLElement {
        const row = document.createElement("div");
        row.className = "lse-asset";
        const name = document.createElement("button");
        name.type = "button";
        name.className = "lse-asset-name";
        name.textContent = item.name;
        name.title = `${item.detail} · ${t("dock.openShare")}`;
        this.press(name, () => this.actions.openShare(item.member, item.id, item.mine));
        row.addEventListener("pointerenter", () => this.actions.focusShare(item.member, item.id));
        row.addEventListener("pointerleave", (event) => {
            const next = event.relatedTarget;
            if (next instanceof Node && row.contains(next)) return;
            this.actions.focusShare(null, null);
        });
        row.append(name);
        const drop = document.createElement("button");
        drop.type = "button";
        drop.className = "lse-drop";
        drop.textContent = "×";
        drop.title = t("ui.delete");
        drop.setAttribute("aria-label", t("ui.delete"));
        this.press(drop, () => {
            if (adminDrop) this.actions.adminDropShare(item.member, item.id);
            else this.actions.removeShare(item.id);
        });
        row.append(drop);
        return row;
    }

    hide(): void {
        if (this.root.style.display === "none") return;
        this.root.style.display = "none";
        this.setHot(null);
        this.actions.focusShare(null, null);
    }

    /** 10 人一列。人变多立刻加列，变少要等下次点开才收回。 */
    private layoutColumns(count: number): void {
        const need = Math.max(1, Math.ceil(count / 10));
        if (this.relatch || need > this.columns) {
            this.columns = need;
            this.relatch = false;
        }
        const cols = `repeat(${this.columns}, minmax(0, 1fr))`;
        if (this.roster.style.gridTemplateColumns !== cols) this.roster.style.gridTemplateColumns = cols;
        const rows = "repeat(10, 30px)";
        if (this.roster.style.gridTemplateRows !== rows) this.roster.style.gridTemplateRows = rows;
        const width = `${this.columns * 232}px`;
        if (this.sheet.style.width !== width) this.sheet.style.width = width;
    }

    private buildRow(person: DockPerson): HTMLDivElement {
        const row = document.createElement("div");
        row.className = "lse-person";
        const name = document.createElement("button");
        name.type = "button";
        name.className = "lse-person-name";
        this.press(name, () => this.actions.open(person.member));
        const info = document.createElement("button");
        info.type = "button";
        info.className = "lse-mini";
        info.innerHTML = ICON_INFO;
        info.title = t("dock.profile");
        this.press(info, () => this.actions.profile(person.member));
        const chat = document.createElement("button");
        chat.type = "button";
        chat.className = "lse-mini lse-whisper";
        chat.innerHTML = ICON_CHAT;
        this.press(chat, () => this.actions.whisper(person.member));
        row.addEventListener("pointerenter", () => this.setHot(person.member));
        row.append(name, info, chat);
        return row;
    }

    private paintRow(row: HTMLDivElement, person: DockPerson, whisper: number): void {
        const hot = this.hot === person.member;
        if (row.classList.contains("lse-hot") !== hot) row.classList.toggle("lse-hot", hot);
        const name = row.querySelector(".lse-person-name");
        if (name && name.textContent !== person.name) {
            name.textContent = person.name;
            if (name instanceof HTMLElement) name.title = person.name;
        }
        const chat = row.querySelector(".lse-whisper");
        if (chat) {
            const on = whisper === person.member;
            if (chat.classList.contains("on") !== on) chat.classList.toggle("on", on);
            const title = on ? t("dock.whisperOff") : t("dock.whisper");
            if (chat instanceof HTMLElement && chat.title !== title) chat.title = title;
        }
    }

    /** 高亮记在名单上，不跟浏览器的悬浮命中走，避免光标不动时闪。 */
    private setHot(member: number | null): void {
        if (this.hot === member) return;
        this.hot = member;
        for (const [id, row] of this.rows) {
            const hot = id === member;
            if (row.classList.contains("lse-hot") !== hot) row.classList.toggle("lse-hot", hot);
        }
        this.actions.focus(member);
    }

    private markDot(host: HTMLElement, on: boolean): void {
        const current = host.querySelector(".lse-dot");
        if (on && !current) {
            const dot = document.createElement("span");
            dot.className = "lse-dot";
            host.append(dot);
        } else if (!on && current) current.remove();
    }

    private press(button: HTMLButtonElement, action: () => void): void {
        button.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            action();
        });
    }

    private addTab(id: string, label: string): HTMLButtonElement {
        const tab = document.createElement("button");
        tab.type = "button";
        tab.className = "lse-tab";
        tab.textContent = label;
        tab.classList.toggle("on", id === this.activeTab);
        this.press(tab, () => {
            this.activeTab = id;
            for (let index = 0; index < this.tabs.children.length; index += 1) {
                this.tabs.children[index].classList.toggle("on", this.tabs.children[index] === tab);
            }
            for (const [paneId, pane] of this.panes) setDisplay(pane, paneId === id ? "" : "none");
            if (id !== "players") {
                this.setHot(null);
                if (this.sheet.style.width !== "232px") this.sheet.style.width = "232px";
            }
            if (id !== "personal") this.actions.focusShare(null, null);
        });
        this.tabs.append(tab);
        return tab;
    }

    private setOpen(open: boolean): void {
        this.open = open;
        if (this.open) this.relatch = true;
        else {
            this.setHot(null);
            this.actions.focusShare(null, null);
        }
        this.paintOpen();
        this.place(this.lastRect);
    }

    /** 场景里点三角展开名单。原版点三角直接回到扩展场景。 */
    private paintOpen(): void {
        const list = this.listShown;
        if (!list && this.open) {
            this.open = false;
            this.setHot(null);
        }
        setDisplay(this.sheet, this.open && list ? "flex" : "none");
        this.handle.classList.toggle("on", this.open && list);
        this.handle.classList.toggle("swap", this.lineup);
        const title = this.lineup ? t("dock.openScene") : this.open ? t("dock.collapse") : t("dock.expand");
        if (this.handle.title !== title) this.handle.title = title;
    }

    private bindHandle(): void {
        this.handle.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            const rect = this.lastRect;
            const startCenter = rect
                ? this.handleCenter(rect)
                : clampHandleCenter(window.innerHeight / 2, 0, window.innerHeight);
            this.drag = { id: event.pointerId, startY: event.clientY, startCenter, moved: false };
            this.handle.setPointerCapture(event.pointerId);
        });
        this.handle.addEventListener("pointermove", (event) => {
            if (!this.drag || event.pointerId !== this.drag.id) return;
            const dy = event.clientY - this.drag.startY;
            if (!this.drag.moved && Math.abs(dy) < DRAG_THRESHOLD) return;
            this.drag.moved = true;
            this.handle.classList.add("drag");
            const rect = this.lastRect;
            if (!rect) return;
            const next = clampHandleCenter(this.drag.startCenter + dy, rect.top, rect.height);
            this.handleRatio = rect.height > 0 ? (next - rect.top) / rect.height : 0.5;
            this.place(rect);
        });
        const endDrag = (event: PointerEvent) => {
            if (!this.drag || event.pointerId !== this.drag.id) return;
            const moved = this.drag.moved;
            this.drag = null;
            this.handle.classList.remove("drag");
            if (moved) {
                if (this.handleRatio != null) writeDockHandleY(this.handleRatio);
                return;
            }
            if (event.type === "pointercancel") return;
            if (this.lineup) this.actions.sceneButton();
            else this.setOpen(!this.open);
        };
        this.handle.addEventListener("pointerup", endDrag);
        this.handle.addEventListener("pointercancel", endDrag);
    }

    private handleCenter(rect: DOMRect): number {
        const raw = this.handleRatio == null
            ? rect.top + rect.height / 2
            : rect.top + this.handleRatio * rect.height;
        return clampHandleCenter(raw, rect.top, rect.height);
    }

    private placeSheet(center: number, handleTop: number, rect: DOMRect): void {
        if (this.sheet.style.display === "none") {
            if (this.dockSheetShift !== "") {
                this.dockSheetShift = "";
                this.sheet.style.marginTop = "";
            }
            return;
        }
        const sheetH = this.sheet.offsetHeight;
        if (sheetH <= 0) return;
        const shift = `${Math.round(clampSheetTop(center, sheetH, rect.top, rect.height) - handleTop)}px`;
        if (shift === this.dockSheetShift) return;
        this.dockSheetShift = shift;
        this.sheet.style.marginTop = shift;
    }

    private paintAct(button: HTMLButtonElement, mark: string, label: string): void {
        if (button.dataset.label === label) return;
        button.dataset.label = label;
        button.replaceChildren();
        button.insertAdjacentHTML("beforeend", mark);
        const text = document.createElement("span");
        text.textContent = label;
        button.append(text);
        button.title = label;
    }
}

function setDisplay(el: HTMLElement, value: string): void {
    if (el.style.display !== value) el.style.display = value;
}

function ensureDockStyle(): void {
    if (document.getElementById("lian-scene-dock-style")) return;
    const style = document.createElement("style");
    style.id = "lian-scene-dock-style";
    style.textContent = DOCK_STYLE;
    document.head.append(style);
}
