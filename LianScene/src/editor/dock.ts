import { t } from "../locale";
import { trustDomain } from "../sync/hostTrust";
import { askTrust, openTrustSettings } from "./trustDialog";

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
}

const DOCK_STYLE = `
.lse-dock{position:fixed;z-index:100000;display:flex;flex-direction:row;align-items:flex-end;gap:8px;color:#ece8e1;font:13px/1.4 "Segoe UI",sans-serif}
.lse-dock *{box-sizing:border-box}
.lse-icons{display:flex;flex-direction:column;gap:6px}
.lse-icon{position:relative;width:36px;height:36px;padding:0;border:1px solid rgba(255,255,255,.14);border-radius:9px;background:rgba(22,22,26,.9);color:#ece8e1;display:grid;place-items:center;cursor:pointer}
.lse-icon:hover{background:#2a2a31}
.lse-icon.on{background:#7ee0d6;color:#102422;border-color:transparent}
.lse-icon svg{width:18px;height:18px;display:block}
.lse-sheet{display:flex;flex-direction:column;width:232px;min-height:0;overflow:hidden;background:#16161a;color:#ece8e1;border:1px solid rgba(255,255,255,.1);border-radius:10px;box-shadow:0 12px 32px rgba(0,0,0,.35)}
.lse-tabs{display:flex;align-items:center;gap:4px;flex:0 0 auto;padding:6px;background:#16161a}
.lse-tab{position:relative;margin:0;padding:6px 10px;border:1px solid rgba(255,255,255,.16);border-radius:8px;background:#3a3a44;color:#ddd8d0;font:inherit;cursor:pointer;white-space:nowrap}
.lse-tab.on{background:#7ee0d6;color:#102422;font-weight:600;border-color:transparent}
.lse-tab.bad,.lse-tab.bad.on{color:#ff7a7a}
.lse-gear{margin-left:auto;width:28px;height:28px;padding:0;border:1px solid rgba(255,255,255,.18);border-radius:7px;background:transparent;color:#c8c2b8;display:grid;place-items:center;cursor:pointer}
.lse-gear:hover{background:rgba(255,255,255,.08);color:#fff;border-color:rgba(255,255,255,.28)}
.lse-gear svg{width:16px;height:16px;display:block}
.lse-dot{position:absolute;top:3px;right:3px;width:8px;height:8px;border-radius:50%;background:#e23b3b;box-shadow:0 0 0 2px #16161a;pointer-events:none}
.lse-icon .lse-dot{top:2px;right:2px}
.lse-asset{display:flex;align-items:center;gap:6px;padding:4px 2px;border-radius:7px}
.lse-asset-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lse-asset-state{flex:0 0 auto;color:#9a958c;font-size:12px}
.lse-asset.bad .lse-asset-state{color:#ff7a7a}
.lse-retry{flex:0 0 auto;padding:2px 6px;border:0;border-radius:5px;background:#c43838;color:#fff;font:12px/1.4 inherit;cursor:pointer}
.lse-trust{flex:0 0 auto;padding:2px 6px;border:0;border-radius:5px;background:#e7b15a;color:#241c10;font:12px/1.4 inherit;cursor:pointer}
.lse-roster{display:grid;grid-auto-flow:column;align-content:start;gap:0 8px;width:100%;height:312px;box-sizing:border-box;overflow:hidden;padding:6px}
.lse-assets{display:flex;flex-direction:column;gap:2px;width:100%;height:312px;box-sizing:border-box;overflow:auto;padding:6px}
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

const ICON_SCENE = icon(`<rect x="4" y="4" width="16" height="12" rx="1"/><path d="M8 20h8M12 16v4"/>`);
const ICON_CLASSIC = icon(`<path d="M5 7h14M5 12h14M5 17h14"/>`);
const ICON_EDIT = icon(`<path d="M4 20h4l11-11-4-4L4 16v4z"/><path d="M13 7l4 4"/>`);
const ICON_LIST = icon(`<path d="M9 7h11M9 12h11M9 17h11"/><path d="M5 7h.01M5 12h.01M5 17h.01"/>`);
const ICON_INFO = icon(`<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8h.01"/>`);
const ICON_CHAT = icon(`<path d="M6 17l-2 3V7a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6z"/>`);
const ICON_GEAR = icon(`<circle cx="12" cy="12" r="3"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6 17 7M7 17l-1.4 1.4"/>`);

export class PlayDock {
    readonly root = document.createElement("div");
    private readonly icons = document.createElement("div");
    private readonly sheet = document.createElement("div");
    private readonly tabs = document.createElement("div");
    private readonly roster = document.createElement("div");
    private readonly assets = document.createElement("div");
    private readonly assetTab: HTMLButtonElement;
    private readonly playerTab: HTMLButtonElement;
    private readonly gear = document.createElement("button");
    private readonly toggle = document.createElement("button");
    private readonly edit = document.createElement("button");
    private readonly expand = document.createElement("button");
    private readonly panes = new Map<string, HTMLElement>([["players", this.roster]]);
    private open = false;
    private listShown = false;
    private assetKey = "";
    private sceneIcon = "";
    private readonly rows = new Map<number, HTMLDivElement>();
    private activeTab = "players";
    private hot: number | null = null;
    private columns = 1;
    private relatch = true;
    private dockRight = "";
    private dockBottom = "";
    private dockMaxH = "";

    constructor(private readonly actions: DockActions) {
        ensureDockStyle();
        this.root.className = "lse-dock";
        this.root.style.display = "none";
        this.icons.className = "lse-icons";
        this.sheet.className = "lse-sheet";
        this.sheet.style.display = "none";
        this.tabs.className = "lse-tabs";
        this.roster.className = "lse-roster";
        this.assets.className = "lse-assets";
        this.assets.style.display = "none";
        this.toggle.className = "lse-icon";
        this.edit.className = "lse-icon";
        this.expand.className = "lse-icon";
        this.toggle.type = "button";
        this.edit.type = "button";
        this.expand.type = "button";
        this.edit.innerHTML = ICON_EDIT;
        this.expand.innerHTML = ICON_LIST;
        this.edit.title = t("ui.edit");
        this.expand.title = t("dock.playersTitle");
        this.press(this.toggle, () => this.actions.sceneButton());
        this.press(this.edit, () => this.actions.toggleEdit());
        this.press(this.expand, () => {
            this.open = !this.open;
            this.expand.classList.toggle("on", this.open);
            setDisplay(this.sheet, this.open ? "flex" : "none");
            if (this.open) this.relatch = true;
            else this.setHot(null);
        });
        this.roster.addEventListener("pointerleave", (event) => {
            const next = event.relatedTarget;
            if (next instanceof Node && this.roster.contains(next)) return;
            this.setHot(null);
        });
        this.playerTab = this.addTab("players", t("dock.players"));
        this.assetTab = this.addTab("assets", t("dock.assets"));
        this.gear.type = "button";
        this.gear.className = "lse-gear";
        this.gear.innerHTML = ICON_GEAR;
        this.gear.title = t("dock.settings");
        this.press(this.gear, () => openTrustSettings(() => this.actions.trustChanged()));
        this.tabs.append(this.gear);
        this.panes.set("assets", this.assets);
        this.sheet.append(this.tabs, this.roster, this.assets);
        this.icons.append(this.expand, this.toggle, this.edit);
        this.root.append(this.sheet, this.icons);
        document.body.append(this.root);
    }

    setState(state: DockState): void {
        const show = !state.editing && (state.admin || state.scene);
        setDisplay(this.root, show ? "flex" : "none");
        const lineup = state.classic || !state.scene;
        const sceneButton = lineup ? state.scene || state.admin : true;
        setDisplay(this.edit, !lineup && state.admin ? "" : "none");
        setDisplay(this.toggle, sceneButton ? "" : "none");
        const icon = lineup ? ICON_SCENE : ICON_CLASSIC;
        const title = lineup ? (state.scene ? t("ui.showScene") : t("ui.createScene")) : t("ui.classic");
        if (icon !== this.sceneIcon) {
            this.sceneIcon = icon;
            this.toggle.innerHTML = icon;
        }
        if (this.toggle.title !== title) this.toggle.title = title;
        this.edit.title = t("ui.edit");
        this.expand.title = t("dock.playersTitle");
        this.playerTab.textContent = t("dock.players");
        this.gear.title = t("dock.settings");
        const list = !lineup && !state.editing;
        setDisplay(this.expand, list ? "" : "none");
        if (list !== this.listShown) {
            this.listShown = list;
            if (!list) {
                this.open = false;
                this.expand.classList.remove("on");
                setDisplay(this.sheet, "none");
                this.relatch = true;
                this.setHot(null);
            }
        }
    }

    place(rect: DOMRect | null): void {
        if (!rect || this.root.style.display === "none") return;
        const right = `${Math.max(8, Math.round(window.innerWidth - (rect.left + rect.width / 2 - 10)))}px`;
        const bottom = `${Math.max(8, Math.round(window.innerHeight - (rect.bottom - 10)))}px`;
        const maxH = `${Math.round(Math.max(160, rect.height - 24))}px`;
        if (right !== this.dockRight || bottom !== this.dockBottom) {
            this.dockRight = right;
            this.dockBottom = bottom;
            this.root.style.right = right;
            this.root.style.bottom = bottom;
            this.root.style.left = "auto";
            this.root.style.top = "auto";
        }
        if (maxH !== this.dockMaxH) {
            this.dockMaxH = maxH;
            this.sheet.style.maxHeight = maxH;
        }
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
        this.markDot(this.expand, waiting);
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

    hide(): void {
        if (this.root.style.display === "none") return;
        this.root.style.display = "none";
        this.setHot(null);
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
            if (id !== "players") this.setHot(null);
        });
        this.tabs.append(tab);
        return tab;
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
