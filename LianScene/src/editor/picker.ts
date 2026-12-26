/** 选择图片。房间里已有的图、BC 资源，或一条新地址。选中时带上这张图的包裹方式。 */

import { onlineAsset, sameAsset } from "../assetUrl";
import { t, textOf, uiLocale } from "../locale";
import { addTrustedHost, previewUrl, trustDomain } from "../sync/hostTrust";
import { askTrust } from "./trustDialog";
import type { SceneTexture, WrapMode } from "../types";

export interface PickedImage {
    url: string;
    wrap: WrapMode;
    name?: string;
    created: boolean;
}

export interface ImageRef {
    id?: string;
    url: string;
    label: string;
}

interface ImageChoice extends ImageRef {
    search: string;
    group: string;
    groupLabel: string;
}

interface BcGroup {
    Family?: string;
    Name: string;
    Description?: string;
    Clothing?: boolean;
    Category?: string;
    HasPreviewImages?: boolean;
    IsItem?: () => boolean;
}

interface BcAsset {
    Name: string;
    Description?: string;
    DynamicGroupName?: string;
    Group: BcGroup;
}

interface MapPiece {
    Type?: string;
    Style?: string;
    Name?: string;
    PaletteImage?: string;
    DeprecatedID?: number;
}

interface BcGlobals {
    BackgroundsList?: { Name: string }[];
    BackgroundsTextGet?: (name: string) => string;
    Asset?: BcAsset[];
    AssetGetPreviewPath?: (asset: BcAsset) => string;
    AssetGroup?: { Name: string; AllowExpression?: readonly string[] }[];
    AssetsMapDataObjects?: MapPiece[];
    AssetsMapDataTiles?: MapPiece[];
    MapGetAssetUrl?: (kind: "Object" | "Tile", type?: string, style?: string) => string;
    ChatRoomMapViewGetObjectDisplayName?: (object: MapPiece) => string;
    TextGetInScope?: (file: string, key: string) => string;
    ActivityFemale3DCG?: { Name: string }[];
    ActivityDictionaryText?: (key: string) => string;
    /** 游戏里的函数，闭包里能读到 const 名单。 */
    BackgroundsGenerateList?: (tags: string[]) => string[];
}

type Tab = "room" | "game" | "url";
type GameKind = "background" | "wardrobe" | "map" | "icons";

const EMOTICON_IDS = [
    "Afk", "Brb", "SOS", "Whisper", "Sleep", "Hearts", "Tear", "Hearing", "Confusion", "Exclamation", "Annoyed",
    "Read", "RaisedHand", "Spectator", "ThumbsDown", "ThumbsUp", "LoveRope", "LoveGag", "LoveLock", "Wardrobe", "Gaming",
    "Work", "Shopping", "Coffee", "Fork", "Music", "Car", "Hanger", "Call", "Lightbulb", "Warning", "BrokenHeart",
    "Drawing", "Coding", "TV", "Bathing",
];

const PAGE = 36;
const recent: ImageRef[] = [];
let backgroundCache: ImageChoice[] | null = null;
let wardrobeCache: ImageChoice[] | null = null;
let mapCache: ImageChoice[] | null = null;
let iconCache: ImageChoice[] | null = null;
let open: { close: (picked: PickedImage | null) => void } | null = null;
let closeSibling: (() => void) | null = null;

export function watchPicker(closeOther: () => void): void {
    closeSibling = closeOther;
}

function globals(): BcGlobals {
    return globalThis as unknown as BcGlobals;
}

/**
 * 背景和地图名单是页面脚本里的 const，不会挂到 window 上。
 * 模块读不到，所以借页面自己的 eval 去读。
 */
function pageValue<T>(expression: string): T | undefined {
    try {
        return (globalThis.eval as (code: string) => T)(`(${expression})`);
    } catch {
        /* 页面若禁止 eval，再试一次内联脚本 */
    }
    const key = "__lianScenePageValue";
    const script = document.createElement("script");
    script.textContent = `window.${key} = (${expression});`;
    document.documentElement.appendChild(script);
    script.remove();
    const box = globalThis as unknown as Record<string, T | undefined>;
    const value = box[key];
    delete box[key];
    return value;
}

function backgroundEntries(): { Name: string }[] {
    const listed = globals().BackgroundsList ?? pageValue<{ Name: string }[]>("typeof BackgroundsList === 'undefined' ? [] : BackgroundsList");
    if (listed?.length) return listed;
    const names = globals().BackgroundsGenerateList?.(["Filter by tag"]);
    return names?.map((Name) => ({ Name })) ?? [];
}

function mapEntries(): { tiles: MapPiece[]; objects: MapPiece[] } {
    const tiles = globals().AssetsMapDataTiles ?? pageValue<MapPiece[]>("typeof AssetsMapDataTiles === 'undefined' ? [] : AssetsMapDataTiles") ?? [];
    const objects = globals().AssetsMapDataObjects ?? pageValue<MapPiece[]>("typeof AssetsMapDataObjects === 'undefined' ? [] : AssetsMapDataObjects") ?? [];
    return { tiles, objects };
}

function fileTail(url: string): string {
    const clean = url.split(/[?#]/)[0] ?? url;
    const tail = clean.split("/").pop() || url;
    try {
        return decodeURIComponent(tail);
    } catch {
        return tail;
    }
}

function backgrounds(): ImageChoice[] {
    if (backgroundCache) return backgroundCache;
    const list = backgroundEntries();
    if (!list.length) return [];
    const text = globals().BackgroundsTextGet;
    const items = list.map((item) => {
        const raw = text?.(item.Name) ?? item.Name;
        const label = raw.startsWith("MISSING ") ? item.Name : raw;
        const url = onlineAsset(`Backgrounds/${item.Name}.jpg`);
        return { url, label, group: "", groupLabel: "", search: `${label} ${item.Name} ${url}`.toLowerCase() };
    });
    items.sort((a, b) => a.label.localeCompare(b.label, uiLocale()));
    backgroundCache = items;
    return items;
}

function wardrobe(): ImageChoice[] {
    if (wardrobeCache) return wardrobeCache;
    const assets = globals().Asset;
    if (!assets?.length) return [];
    const preview = globals().AssetGetPreviewPath;
    const items: ImageChoice[] = [];
    for (const asset of assets) {
        const group = asset.Group;
        if (!group || (group.Family && group.Family !== "Female3DCG")) continue;
        if (group.HasPreviewImages === false) continue;
        const item = group.IsItem?.() === true || group.Category === "Item";
        if (group.Clothing !== true && !item) continue;
        if (!asset.Name || asset.Name === "None") continue;
        const path = preview?.(asset) ?? `Assets/${group.Family ?? "Female3DCG"}/${asset.DynamicGroupName || group.Name}/Preview`;
        const url = onlineAsset(`${path}/${asset.Name}.png`);
        const groupLabel = group.Description || group.Name;
        const name = asset.Description || asset.Name;
        const label = `${groupLabel} · ${name}`;
        items.push({
            url,
            label,
            group: group.Name,
            groupLabel,
            search: `${label} ${group.Name} ${asset.Name} ${url}`.toLowerCase(),
        });
    }
    items.sort((a, b) => a.label.localeCompare(b.label, uiLocale()));
    wardrobeCache = items;
    return items;
}

function choice(url: string, label: string, group: string, groupLabel: string, extra = ""): ImageChoice {
    return { url, label, group, groupLabel, search: `${label} ${groupLabel} ${group} ${extra} ${url}`.toLowerCase() };
}

function mapUrl(kind: "Object" | "Tile", type: string, style: string): string {
    const built = globals().MapGetAssetUrl?.(kind, type, style) ?? `Assets/Map/${kind === "Object" ? "Objects" : "Tiles"}/${type}/${style}.png`;
    return onlineAsset(built);
}

function mapTypeLabel(kind: "Object" | "Tile", type: string): string {
    const mapped = textOf("map", type);
    if (mapped) return mapped;
    const key = kind === "Tile" ? `TileTypeName${type}` : `ObjectTypeName${type}`;
    const text = globals().TextGetInScope?.("Screens/Online/ChatRoom/Text_ChatRoom.csv", key) ?? "";
    if (text && !text.startsWith("MISSING")) return text;
    return type.replace(/([a-z])([A-Z])/g, "$1 $2");
}

function pieceName(piece: MapPiece): string {
    try {
        const named = globals().ChatRoomMapViewGetObjectDisplayName?.(piece);
        if (named) return named;
    } catch {
        /* 名字函数读不了这件东西时，用样式名 */
    }
    return piece.Name || (piece.Style ?? "").replace(/([a-z])([A-Z])/g, "$1 $2");
}

function mapPieces(): ImageChoice[] {
    if (mapCache) return mapCache;
    const { objects, tiles } = mapEntries();
    if (!objects.length && !tiles.length) return [];
    const items: ImageChoice[] = [];
    const seen = new Set<string>();
    const push = (kind: "Object" | "Tile", piece: MapPiece): void => {
        if (!piece.Type || !piece.Style || piece.DeprecatedID != null) return;
        if (piece.Type === "EmptySpace") return;
        const style = piece.PaletteImage || piece.Style;
        const url = mapUrl(kind, piece.Type, style);
        if (seen.has(url)) return;
        seen.add(url);
        const groupLabel = mapTypeLabel(kind, piece.Type);
        items.push(choice(url, `${groupLabel} · ${pieceName(piece)}`, piece.Type, groupLabel, style));
    };
    for (const tile of tiles ?? []) push("Tile", tile);
    for (const object of objects ?? []) push("Object", object);
    items.sort((a, b) => a.label.localeCompare(b.label, uiLocale()));
    mapCache = items;
    return items;
}

function icons(): ImageChoice[] {
    if (iconCache) return iconCache;
    const items: ImageChoice[] = [];
    const activities = globals().ActivityFemale3DCG;
    const activityText = globals().ActivityDictionaryText;
    if (activities?.length) {
        for (const activity of activities) {
            if (!activity.Name || activity.Name.endsWith("Item")) continue;
            const raw = activityText?.(`Activity${activity.Name}`) ?? "";
            const name = raw && !raw.startsWith("MISSING") ? raw : activity.Name;
            const url = onlineAsset(`Icons/Activity/${activity.Name}.png`);
            items.push(choice(url, t("picker.activity", { name }), "activity", t("picker.action"), activity.Name));
        }
    }
    const expressions = globals().AssetGroup?.find((group) => group.Name === "Emoticon")?.AllowExpression;
    const names = expressions?.length ? expressions : EMOTICON_IDS;
    for (const name of names) {
        const label = textOf("emo", name) ?? name;
        items.push(choice(onlineAsset(`Icons/Expressions/Emoticon/${name}.png`), t("picker.emote", { name: label }), "emoticon", t("picker.emoteKind"), name));
    }
    if (items.length === 0) return [];
    items.sort((a, b) => a.label.localeCompare(b.label, uiLocale()));
    iconCache = items;
    return items;
}

function backgroundLabel(url: string): string {
    const match = /(?:^|\/)Backgrounds\/([^/?#]+)\.jpe?g$/i.exec(url);
    if (!match?.[1]) return "";
    const name = decodeURIComponent(match[1]);
    return backgrounds().find((item) => item.url.endsWith(`/${name}.jpg`))?.label || name;
}

function assetLabel(url: string): string {
    return wardrobe().find((item) => sameAsset(item.url, url))?.label ?? "";
}

/** 槽上显示的名字。认得出的背景和衣服用游戏里的名字。 */
export function imageCaption(url: string, room: ImageRef[]): string {
    const trimmed = url.trim();
    if (!trimmed) return "";
    if (/(?:^|\/)Backgrounds\/[^/?#]+\.jpe?g/i.test(trimmed)) {
        const label = backgroundLabel(trimmed);
        if (label) return label;
    }
    if (/\/Preview\/[^/?#]+\.png/i.test(trimmed)) {
        const label = assetLabel(trimmed);
        if (label) return label;
    }
    if (/(?:^|\/)Assets\/Map\/(?:Objects|Tiles)\//i.test(trimmed)) {
        const label = mapPieces().find((item) => sameAsset(item.url, trimmed))?.label;
        if (label) return label;
    }
    if (/Icons\/(?:Activity|Expressions\/Emoticon)\//i.test(trimmed)) {
        const label = icons().find((item) => sameAsset(item.url, trimmed))?.label;
        if (label) return label;
    }
    return room.find((item) => item.url === trimmed)?.label || fileTail(trimmed);
}

function remember(url: string): void {
    if (recent.some((item) => item.url === url)) return;
    recent.unshift({ url, label: t("picker.custom", { name: fileTail(url) }) });
    if (recent.length > 24) recent.pop();
}

export function dismissPicker(): void {
    closeSibling?.();
    open?.close(null);
}

/** 资产表首位的加号。点它去新建，不选中已有资产。 */
export function pickerAddCard(onCreate: () => void): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "lsp-card lsp-add";
    button.title = t("picker.create");
    const thumb = document.createElement("div");
    thumb.className = "lsp-thumb";
    thumb.textContent = "+";
    const name = document.createElement("b");
    name.textContent = t("picker.create");
    button.append(thumb, name);
    button.onclick = onCreate;
    return button;
}

export function ensurePickerStyle(): void {
    if (document.getElementById("lian-scene-picker-style")) return;
    const style = document.createElement("style");
    style.id = "lian-scene-picker-style";
    style.textContent = `
.lsp-back{position:fixed;inset:0;z-index:110000;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.55);font:13px/1.4 "Segoe UI",sans-serif;color:#ece8e1}
.lsp{width:min(880px,100%);height:min(680px,100%);display:flex;flex-direction:column;background:#16161a;border:1px solid rgba(255,255,255,.08);border-radius:14px;box-shadow:0 24px 64px rgba(0,0,0,.45);overflow:hidden}
.lsp *{box-sizing:border-box}
.lsp-head{display:flex;align-items:center;gap:8px;padding:12px 12px 8px 16px}
.lsp-title{font-size:14px;font-weight:650;letter-spacing:.04em}
.lsp-x{margin-left:auto;width:32px;height:32px;border:1px solid rgba(255,255,255,.18);border-radius:8px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.lsp-x:hover{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.28)}
.lsp-tabs,.lsp-sub{display:flex;flex-wrap:wrap;gap:4px;padding:0 12px 8px}
.lsp-sub[hidden]{display:none}
.lsp-tab{border:1px solid rgba(255,255,255,.18);border-radius:8px;padding:7px 12px;background:transparent;color:#a8a39a;font:inherit;cursor:pointer}
.lsp-tab:hover{background:rgba(255,255,255,.05);color:#ece8e1;border-color:rgba(255,255,255,.28)}
.lsp-tab.on{background:#7ee0d6;color:#102422;border-color:transparent}
.lsp-tools{display:flex;gap:8px;padding:0 14px 8px}
.lsp-search{flex:1;position:relative}
.lsp-search input{width:100%;border:1px solid rgba(255,255,255,.16);border-radius:8px;padding:8px 10px;background:#070709;color:#f7f4ee;-webkit-text-fill-color:#f7f4ee;font:inherit}
.lsp-search input{padding-right:32px}
.lsp-search input:focus,.lsp-url input:focus,.lsp-name input:focus,.lsp-group:focus{outline:2px solid rgba(231,177,90,.45);border-color:transparent}
.lsp-clear{position:absolute;right:4px;top:50%;transform:translateY(-50%);width:26px;height:26px;border:0;border-radius:6px;background:transparent;color:#a8a39a;font:inherit;cursor:pointer}
.lsp-clear:hover{background:rgba(255,255,255,.06);color:#ece8e1}
.lsp-group{width:auto;max-width:42%}
.lsp-count{padding:0 16px 6px;color:#a8a39a;font-size:12px}
.lsp-grid{flex:1;min-height:0;overflow:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(132px,1fr));gap:8px;padding:0 14px 12px;align-content:start}
.lsp-card{display:flex;flex-direction:column;gap:6px;padding:6px;border:1px solid rgba(255,255,255,.12);border-radius:10px;background:#101013;color:inherit;font:inherit;text-align:left;cursor:pointer}
.lsp-card:hover{border-color:rgba(255,255,255,.22)}
.lsp-card.on{border-color:#e7b15a;box-shadow:0 0 0 1px #e7b15a}
.lsp-thumb{aspect-ratio:1;border-radius:8px;overflow:hidden;display:grid;place-items:center;background:#0c0c10;color:#6f6a63;font-size:11px}
.lsp-thumb img{width:100%;height:100%;object-fit:contain}
.lsp-thumb pre{margin:0;padding:6px;width:100%;height:100%;overflow:hidden;color:#d9d3c7;font:10px/1.35 ui-monospace,Consolas,monospace;white-space:pre-wrap;text-align:left}
.lsp-card b{font-size:11px;font-weight:550;line-height:1.3;min-height:2.6em;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}
.lsp-card.lsp-add{border-style:dashed;border-color:rgba(255,255,255,.28);background:transparent}
.lsp-card.lsp-add:hover{border-color:rgba(126,224,214,.7)}
.lsp-add .lsp-thumb{background:transparent;color:#c8c2b8;font-size:32px;line-height:1}
.lsp-empty{grid-column:1/-1;padding:36px 12px;text-align:center;color:#a8a39a}
.lsp-name{display:flex;flex-direction:column;gap:6px;color:#a8a39a;font-size:12px}
.lsp-name input,.lsp-url input,.lsp-shader input,.lsp-group{width:100%;border:1px solid rgba(255,255,255,.16);border-radius:8px;padding:8px 10px;background:#070709;color:#f7f4ee;-webkit-text-fill-color:#f7f4ee;font:inherit}
.lsp-name[hidden]{display:none}
.lsp-url{flex:1;min-height:0;display:flex;flex-direction:column;gap:10px;padding:4px 14px 12px}
.lsp-preview{flex:1;min-height:120px;border-radius:10px;background:#0c0c10 center/contain no-repeat;display:grid;place-items:center;color:#6f6a63;overflow:hidden}
.lsp-preview img{max-width:100%;max-height:100%;object-fit:contain}
.lsp-note{margin:0;color:#a8a39a;font-size:12px}
.lsp-foot{display:flex;align-items:center;gap:8px;min-height:52px;padding:10px 14px;border-top:1px solid rgba(255,255,255,.06);background:#131316}
.lsp-foot .lsp-tab,.lsp-foot .lsp-use{box-sizing:border-box;height:32px;padding:0 14px;display:inline-flex;align-items:center;justify-content:center}
.lsp-picked{flex:1;min-width:0;color:#c8c2b8;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lsp-wrap{width:108px;flex:0 0 auto;border:1px solid rgba(255,255,255,.16);border-radius:8px;padding:7px 8px;background:#070709;color:#f7f4ee;font:inherit}
.lsp-use{border:0;border-radius:8px;padding:8px 14px;background:#e7b15a;color:#241c10;font:inherit;font-weight:650;cursor:pointer}
.lsp-use:hover{background:#f0c27a}
.lsp-use:disabled{opacity:.4;cursor:default}
.lsp-edit[hidden]{display:none}
.lsp-code{flex:1;min-height:180px;resize:none;border:1px solid rgba(255,255,255,.16);border-radius:8px;padding:8px;background:#070709;color:#f7f4ee;caret-color:#f7f4ee;font:12px/1.45 ui-monospace,Consolas,monospace;white-space:pre;overflow:auto}
.lsp-check{margin:0;padding:8px 14px;border-top:1px solid rgba(255,255,255,.06);color:#a8a39a;font-size:12px;display:flex;flex-direction:column;gap:4px}
.lsp-check .ok{color:#9dcea0}
.lsp-check .bad{color:#e08a7a}
.lsp-shader{flex:1;min-height:0;display:flex;flex-direction:column;gap:8px;padding:4px 14px 12px}
.lsp-shader input,.lsp-shader textarea{width:100%}
.lsp-shader[hidden],.lsp-url[hidden],.lsp-grid[hidden],.lsp-tools[hidden],.lsp-count[hidden],.lsp-sub[hidden]{display:none}
`;
    document.head.appendChild(style);
}

export function pickerEditButton(): HTMLButtonElement {
    const edit = document.createElement("button");
    edit.type = "button";
    edit.className = "lsp-tab lsp-edit";
    edit.textContent = t("picker.edit");
    edit.hidden = true;
    return edit;
}

export function pickImage(current: string, room: ImageRef[], known: SceneTexture[] = [], defaultName = "", startCreate = false, onEdit?: (id: string) => void): Promise<PickedImage | null> {
    dismissPicker();
    ensurePickerStyle();
    const roomChoices = roomChoicesOf(room);
    const located = locateAsset(current, roomChoices);
    let tab: Tab = startCreate ? "url" : located.tab;
    let kind: GameKind = located.kind;
    let query = "";
    let group = "";
    let selected = current.trim();
    let cursor = 0;
    let view: ImageChoice[] = [];

    const modeOf = (url: string): WrapMode => {
        if (!url) return "repeat";
        return known.find((item) => sameAsset(item.url, url))?.wrap ?? "repeat";
    };
    const currentWrap = (): WrapMode => wrapSelect.value === "clamp" || wrapSelect.value === "mirror" ? wrapSelect.value : "repeat";

    const back = document.createElement("div");
    back.className = "lsp-back";
    const dialog = document.createElement("div");
    dialog.className = "lsp";
    dialog.role = "dialog";
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", t("picker.dialog"));

    const head = document.createElement("div");
    head.className = "lsp-head";
    const title = document.createElement("div");
    title.className = "lsp-title";
    title.textContent = t("picker.dialog");
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "lsp-x";
    closeBtn.textContent = "×";
    closeBtn.setAttribute("aria-label", t("transfer.close"));
    head.append(title, closeBtn);

    const tabs = document.createElement("div");
    tabs.className = "lsp-tabs";
    tabs.setAttribute("role", "tablist");
    const tabButtons = new Map<Tab, HTMLButtonElement>();
    for (const [id, label] of [["room", t("picker.room")], ["game", t("picker.game")], ["url", t("picker.url")]] as const) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "lsp-tab";
        button.textContent = label;
        button.setAttribute("role", "tab");
        button.onclick = () => switchTab(id);
        tabButtons.set(id, button);
        tabs.append(button);
    }
    const subs = document.createElement("div");
    subs.className = "lsp-sub";
    subs.setAttribute("role", "tablist");
    subs.setAttribute("aria-label", t("picker.kinds"));
    const kindButtons = new Map<GameKind, HTMLButtonElement>();
    for (const [id, label] of [["background", t("picker.background")], ["wardrobe", t("picker.wardrobe")], ["map", t("picker.map")], ["icons", t("picker.icons")]] as const) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "lsp-tab";
        button.textContent = label;
        button.setAttribute("role", "tab");
        button.onclick = () => switchKind(id);
        kindButtons.set(id, button);
        subs.append(button);
    }

    const tools = document.createElement("div");
    tools.className = "lsp-tools";
    const searchWrap = document.createElement("div");
    searchWrap.className = "lsp-search";
    const search = document.createElement("input");
    search.type = "text";
    search.placeholder = t("picker.search");
    search.spellcheck = false;
    search.setAttribute("aria-label", t("picker.searchLabel"));
    const clear = document.createElement("button");
    clear.type = "button";
    clear.className = "lsp-clear";
    clear.textContent = "×";
    clear.setAttribute("aria-label", t("picker.clearSearch"));
    searchWrap.append(search, clear);
    const groupSelect = document.createElement("select");
    groupSelect.className = "lsp-group";
    groupSelect.setAttribute("aria-label", t("picker.group"));
    tools.append(searchWrap, groupSelect);

    const count = document.createElement("div");
    count.className = "lsp-count";
    const grid = document.createElement("div");
    grid.className = "lsp-grid";

    const urlForm = document.createElement("form");
    urlForm.className = "lsp-url";
    const nameWrap = document.createElement("label");
    nameWrap.className = "lsp-name";
    const nameLabel = document.createElement("span");
    nameLabel.textContent = t("picker.assetName");
    const nameInput = document.createElement("input");
    nameInput.placeholder = defaultName;
    nameInput.spellcheck = false;
    nameInput.maxLength = 24;
    nameInput.setAttribute("aria-label", t("picker.assetName"));
    nameWrap.append(nameLabel, nameInput);
    const urlInput = document.createElement("input");
    urlInput.placeholder = t("picker.urlPlaceholder");
    urlInput.spellcheck = false;
    urlInput.maxLength = 500;
    urlInput.setAttribute("aria-label", t("picker.urlLabel"));
    if (tab === "url") urlInput.value = selected;
    const preview = document.createElement("div");
    preview.className = "lsp-preview";
    const note = document.createElement("p");
    note.className = "lsp-note";
    note.textContent = t("picker.cors");
    urlForm.append(nameWrap, urlInput, preview, note);

    const foot = document.createElement("div");
    foot.className = "lsp-foot";
    const picked = document.createElement("div");
    picked.className = "lsp-picked";
    const wrapSelect = document.createElement("select");
    wrapSelect.className = "lsp-wrap";
    wrapSelect.setAttribute("aria-label", t("picker.wrap"));
    for (const [value, label] of [["repeat", t("wrap.repeat")], ["clamp", t("wrap.clamp")], ["mirror", t("wrap.mirror")]] as const) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        wrapSelect.append(option);
    }
    wrapSelect.value = modeOf(selected);
    const edit = pickerEditButton();
    const use = document.createElement("button");
    use.type = "button";
    use.className = "lsp-use";
    use.textContent = t("picker.use");
    foot.append(picked, wrapSelect, edit, use);

    dialog.append(head, tabs, subs, tools, count, grid, urlForm, foot);
    back.append(dialog);
    document.body.append(back);

    const finish = (pickedImage: PickedImage | null): void => {
        if (open?.close !== finish) return;
        open = null;
        window.removeEventListener("keydown", onKey);
        back.remove();
        if (pickedImage && tab === "url") remember(pickedImage.url);
        resolvePick(pickedImage);
    };
    let resolvePick: (pickedImage: PickedImage | null) => void = () => undefined;
    const promise = new Promise<PickedImage | null>((resolve) => {
        resolvePick = resolve;
    });
    open = { close: finish };

    closeBtn.onclick = () => finish(null);
    back.addEventListener("pointerdown", (event) => {
        event.stopPropagation();
        if (event.target === back) finish(null);
    });
    dialog.addEventListener("pointerdown", (event) => event.stopPropagation());

    search.oninput = () => {
        query = search.value;
        refresh(true);
    };
    clear.onclick = () => {
        search.value = "";
        query = "";
        refresh(true);
        search.focus();
    };
    groupSelect.onchange = () => {
        group = groupSelect.value;
        refresh(true);
    };
    urlInput.oninput = () => {
        selected = urlInput.value.trim().slice(0, 500);
        const saved = modeOf(selected);
        if (known.some((item) => sameAsset(item.url, selected))) wrapSelect.value = saved;
        paintPreview();
        paintFoot();
    };
    urlForm.onsubmit = (event) => {
        event.preventDefault();
        confirm();
    };
    use.onclick = () => confirm();
    edit.onclick = () => {
        const id = libraryIdOf(choice(), room);
        if (!id || !onEdit) return;
        finish(null);
        onEdit(id);
    };
    grid.addEventListener("scroll", () => {
        if (grid.scrollTop + grid.clientHeight < grid.scrollHeight - 160) return;
        reveal(false);
    });

    function onKey(event: KeyboardEvent): void {
        if (event.key === "Escape") {
            event.preventDefault();
            event.stopPropagation();
            if (query && tab !== "url") {
                search.value = "";
                query = "";
                refresh(true);
                return;
            }
            finish(null);
            return;
        }
        if (event.key === "Enter" && event.target !== groupSelect) {
            event.preventDefault();
            confirm();
        }
    }
    window.addEventListener("keydown", onKey);

    function confirm(): void {
        const url = choice();
        if (!url) return;
        if (url.startsWith("data:")) {
            picked.textContent = t("picker.noData");
            return;
        }
        const fromLibrary = tab === "room";
        const typed = nameInput.value.trim().slice(0, 24);
        const roomName = room.find((item) => item.url === url)?.label;
        finish({
            url,
            wrap: currentWrap(),
            name: fromLibrary ? roomName : (typed || imageCaption(url, room) || defaultName || undefined),
            created: !fromLibrary,
        });
    }

    function choice(): string {
        if (tab === "url") return urlInput.value.trim().slice(0, 500);
        return selected;
    }

    function switchTab(next: Tab): void {
        if (next !== tab) {
            group = "";
            groupSelect.replaceChildren();
        }
        tab = next;
        refresh(true);
        if (next === "url") urlInput.focus();
        else search.focus();
    }

    function switchKind(next: GameKind): void {
        if (next === kind) return;
        kind = next;
        group = "";
        groupSelect.replaceChildren();
        refresh(true);
        search.focus();
    }

    function source(): ImageChoice[] {
        if (tab === "room") return roomChoices;
        if (tab !== "game") return [];
        if (kind === "background") return backgrounds();
        if (kind === "wardrobe") return wardrobe();
        if (kind === "map") return mapPieces();
        return icons();
    }

    function refresh(reset: boolean): void {
        const browsing = tab !== "url";
        tools.hidden = !browsing;
        count.hidden = !browsing;
        grid.hidden = !browsing;
        urlForm.hidden = browsing;
        nameWrap.hidden = browsing;
        clear.hidden = !query;
        for (const [id, button] of tabButtons) {
            const on = id === tab;
            button.classList.toggle("on", on);
            button.setAttribute("aria-selected", on ? "true" : "false");
        }
        subs.hidden = tab !== "game";
        for (const [id, button] of kindButtons) {
            const on = tab === "game" && id === kind;
            button.classList.toggle("on", on);
            button.setAttribute("aria-selected", on ? "true" : "false");
        }
        search.placeholder = tab === "room" ? t("picker.searchRoom")
            : kind === "background" ? t("picker.searchBg")
            : kind === "map" ? t("picker.searchMap")
            : kind === "icons" ? t("picker.searchIcons")
            : t("picker.searchClothes");
        if (browsing && groupSelect.options.length === 0) fillGroups();
        groupSelect.hidden = tab !== "game" || groupSelect.options.length <= 1;
        if (!browsing) {
            paintPreview();
            paintFoot();
            return;
        }
        const q = query.trim().toLowerCase();
        view = source().filter((item) => {
            if (group && item.group !== group) return false;
            return !q || item.search.includes(q);
        });
        if (selected) {
            const index = view.findIndex((item) => sameAsset(item.url, selected));
            if (index > 0) view.unshift(...view.splice(index, 1));
        }
        reveal(reset);
        paintFoot();
    }

    function fillGroups(): void {
        const names = new Map<string, string>();
        for (const item of source()) {
            if (!item.group || names.has(item.group)) continue;
            names.set(item.group, item.groupLabel || item.group);
        }
        const current = group;
        groupSelect.replaceChildren();
        const all = document.createElement("option");
        all.value = "";
        all.textContent = kind === "wardrobe" ? t("picker.allSlots") : kind === "map" ? t("picker.allGroups") : t("picker.all");
        groupSelect.append(all);
        for (const [name, label] of [...names.entries()].sort((a, b) => a[1].localeCompare(b[1], uiLocale()))) {
            const option = document.createElement("option");
            option.value = name;
            option.textContent = label;
            groupSelect.append(option);
        }
        groupSelect.value = names.has(current) ? current : "";
        group = groupSelect.value;
    }

    function reveal(reset: boolean): void {
        if (reset) {
            grid.replaceChildren();
            cursor = 0;
            if (tab === "room") grid.append(pickerAddCard(() => switchTab("url")));
        }
        if (view.length === 0) {
            if (reset) grid.append(emptyState());
            count.textContent = t("picker.none");
            return;
        }
        const addPage = (): void => {
            for (const item of view.slice(cursor, cursor + PAGE)) grid.append(card(item));
            cursor = Math.min(view.length, cursor + PAGE);
        };
        if (reset) {
            do addPage();
            while (cursor < view.length && grid.clientHeight > 0 && grid.scrollHeight <= grid.clientHeight + 80);
        } else if (cursor < view.length) {
            addPage();
        }
        count.textContent = cursor < view.length ? t("picker.progress", { shown: cursor, total: view.length }) : t("picker.total", { total: view.length });
    }

    function emptyState(): HTMLElement {
        const el = document.createElement("div");
        el.className = "lsp-empty";
        el.textContent = tab === "room"
            ? t("picker.roomEmpty")
            : query || group ? t("picker.none") : t("picker.empty");
        return el;
    }

    function card(item: ImageChoice): HTMLElement {
        const button = document.createElement("button");
        button.type = "button";
        button.className = sameAsset(item.url, selected) ? "lsp-card on" : "lsp-card";
        button.title = item.label;
        const thumb = document.createElement("div");
        thumb.className = "lsp-thumb";
        const img = document.createElement("img");
        img.alt = "";
        img.loading = "lazy";
        img.decoding = "async";
        const src = previewUrl(item.url);
        if (!src) {
            thumb.textContent = t("dock.untrusted");
        } else {
            img.src = src;
            img.onerror = () => {
                img.remove();
                thumb.textContent = t("ui.noPreview");
            };
            thumb.append(img);
        }
        const name = document.createElement("b");
        name.textContent = item.label;
        button.append(thumb, name);
        button.onclick = () => {
            if (!sameAsset(selected, item.url)) wrapSelect.value = modeOf(item.url);
            selected = item.url;
            for (const other of Array.from(grid.querySelectorAll(".lsp-card"))) other.classList.toggle("on", other === button);
            paintFoot();
        };
        button.ondblclick = (event) => {
            event.preventDefault();
            if (!sameAsset(selected, item.url)) wrapSelect.value = modeOf(item.url);
            selected = item.url;
            confirm();
        };
        return button;
    }

    function paintPreview(): void {
        preview.replaceChildren();
        const url = urlInput.value.trim();
        if (!url || url.startsWith("data:")) {
            preview.textContent = t("picker.previewWait");
            return;
        }
        const src = previewUrl(url);
        if (!src) {
            preview.textContent = t("dock.untrusted");
            const domain = trustDomain(url);
            if (domain) {
                const trust = document.createElement("button");
                trust.type = "button";
                trust.textContent = t("dock.trust");
                trust.onclick = () => {
                    askTrust(domain, () => {
                        addTrustedHost(domain);
                        paintPreview();
                    });
                };
                preview.append(trust);
            }
            return;
        }
        const img = document.createElement("img");
        img.alt = "";
        img.src = src;
        img.onerror = () => {
            preview.textContent = t("picker.previewFail");
        };
        preview.append(img);
    }

    function paintFoot(): void {
        const url = choice();
        use.disabled = !url || url.startsWith("data:");
        const editId = tab === "room" ? libraryIdOf(url, room) : "";
        edit.hidden = !onEdit || !editId;
        if (!url) picked.textContent = t("picker.noneChosen");
        else if (url.startsWith("data:")) picked.textContent = t("picker.embedded");
        else picked.textContent = imageCaption(url, room) || fileTail(url);
    }

    refresh(true);
    if (tab === "url") urlInput.focus();
    else search.focus();
    return promise;
}

function libraryIdOf(url: string, room: ImageRef[]): string {
    if (!url) return "";
    return room.find((item) => item.id && (sameAsset(item.url, url) || item.url === url))?.id ?? "";
}

function roomChoicesOf(room: ImageRef[]): ImageChoice[] {
    const seen = new Set<string>();
    const items: ImageChoice[] = [];
    const push = (url: string, label: string, id?: string): void => {
        if (!url || seen.has(url) || /\.(glb|gltf)(\?|#|$)/i.test(url)) return;
        seen.add(url);
        items.push({ id, url, label, group: "", groupLabel: "", search: `${label} ${url}`.toLowerCase() });
    };
    for (const item of room) push(item.url, item.label, item.id);
    for (const item of recent) push(item.url, item.label);
    return items;
}

function locateAsset(current: string, room: ImageChoice[]): { tab: Tab; kind: GameKind } {
    const url = current.trim();
    const game = (kind: GameKind): { tab: Tab; kind: GameKind } => ({ tab: "game", kind });
    if (!url) return room.length ? { tab: "room", kind: "background" } : game("background");
    if (room.some((item) => sameAsset(item.url, url) || item.url === url)) return { tab: "room", kind: "background" };
    if (/(?:^|\/)Backgrounds\/[^/?#]+\.jpe?g(\?|#|$)/i.test(url)) return game("background");
    if (/\/Preview\/[^/?#]+\.png(\?|#|$)/i.test(url)) return game("wardrobe");
    if (/(?:^|\/)Assets\/Map\/(?:Objects|Tiles)\//i.test(url)) return game("map");
    if (/Icons\/(?:Activity|Expressions\/Emoticon)\//i.test(url)) return game("icons");
    return { tab: "url", kind: "background" };
}
