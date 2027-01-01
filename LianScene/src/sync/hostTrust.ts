import { onlineAsset, pluginRoot } from "../assetUrl";

/** 和聊天图片同一批默认图床。用户改过之后以服务器上的名单为准。 */
export const DEFAULT_TRUST_HOSTS = [
    "github.io",
    "gitlab.io",
    "ibb.co",
    "imgbb.com",
    "imgchest.com",
    "imgur.com",
    "postimg.cc",
    "hd-r.icu",
] as const;

const STORE_KEY = "LianScene";
const MAX_HOSTS = 40;
const MAX_HOST_LEN = 80;
const MAX_ROOMS = 40;
const ROOM_NAME = /^[\x20-\x7E]{1,20}$/;

/** 这些后缀本身不能当一级域名，信任时要再往下取一段。 */
const PUBLIC_SUFFIX = new Set([
    "github.io",
    "gitlab.io",
    "co.uk",
    "org.uk",
    "com.cn",
    "net.cn",
    "com.au",
    "co.jp",
    "com.tw",
    "com.hk",
    "co.kr",
    "com.br",
    "co.nz",
    "com.sg",
]);

const listeners = new Set<() => void>();
let seeded = false;

interface TrustBag {
    hosts?: unknown;
    rooms?: unknown;
    autoAllowStaff?: unknown;
    [key: string]: unknown;
}

function playerSettings(): Record<string, unknown> | null {
    const player = (globalThis as { Player?: { ExtensionSettings?: Record<string, unknown> } }).Player;
    if (!player?.ExtensionSettings || typeof player.ExtensionSettings !== "object") return null;
    return player.ExtensionSettings;
}

function syncStore(): void {
    const sync = (globalThis as { ServerPlayerExtensionSettingsSync?: (key: string) => void }).ServerPlayerExtensionSettingsSync;
    if (typeof sync === "function") sync(STORE_KEY);
}

function readBag(): TrustBag | null {
    const settings = playerSettings();
    const raw = settings?.[STORE_KEY];
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
    return raw as TrustBag;
}

function cleanHost(value: string): string {
    return value.trim().toLowerCase().replace(/\.$/, "").replace(/^www\./, "");
}

function validHost(host: string): boolean {
    if (!host || host.length > MAX_HOST_LEN || host.includes(":") || !host.includes(".")) return false;
    return /^[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?(\.[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?)+$/.test(host);
}

function sanitizeHosts(list: unknown): string[] | null {
    if (!Array.isArray(list)) return null;
    const hosts: string[] = [];
    for (const item of list) {
        if (typeof item !== "string") continue;
        const host = firstLevelDomain(item) || cleanHost(item);
        if (!validHost(host) || hosts.includes(host)) continue;
        hosts.push(host);
        if (hosts.length >= MAX_HOSTS) break;
    }
    return hosts;
}

function emit(): void {
    for (const listener of listeners) listener();
}

function writeBag(patch: TrustBag): void {
    const settings = playerSettings();
    if (!settings) return;
    const prev = readBag();
    settings[STORE_KEY] = { ...(prev ?? {}), ...patch };
    syncStore();
}

function writeHosts(hosts: string[]): void {
    writeBag({ hosts: [...hosts] });
}

function sanitizeRooms(list: unknown): string[] {
    if (!Array.isArray(list)) return [];
    const rooms: string[] = [];
    for (const item of list) {
        if (typeof item !== "string") continue;
        const name = item.trim();
        if (!ROOM_NAME.test(name) || rooms.includes(name)) continue;
        rooms.push(name);
        if (rooms.length >= MAX_ROOMS) break;
    }
    return rooms;
}

/** 第一次进游戏时把默认名单写进插件存储。之后以玩家改过的名单为准。 */
export function ensureTrustStore(): void {
    if (seeded) return;
    const settings = playerSettings();
    if (!settings) return;
    seeded = true;
    if (sanitizeHosts(readBag()?.hosts)) return;
    writeHosts([...DEFAULT_TRUST_HOSTS]);
}

export function trustedHosts(): string[] {
    ensureTrustStore();
    return sanitizeHosts(readBag()?.hosts) ?? [...DEFAULT_TRUST_HOSTS];
}

export function onTrustChange(listener: () => void): void {
    listeners.add(listener);
}

/** 主机名收成一级域名。github.io 这类后缀会多留一段。 */
export function firstLevelDomain(host: string): string {
    const labels = cleanHost(host).split(".").filter(Boolean);
    if (labels.length === 0) return "";
    if (labels.length === 1) return labels[0] ?? "";
    const last2 = labels.slice(-2).join(".");
    if (PUBLIC_SUFFIX.has(last2)) {
        if (labels.length === 2) return last2;
        return labels.slice(-3).join(".");
    }
    return last2;
}

/** 手动输入可以是域名，也可以是一条网址。 */
export function parseHostInput(raw: string): string {
    const text = raw.trim();
    if (!text) return "";
    try {
        if (/^[a-z][a-z0-9+.-]*:/i.test(text) || text.includes("/")) {
            const url = new URL(/^[a-z][a-z0-9+.-]*:/i.test(text) ? text : `https://${text}`);
            const host = firstLevelDomain(url.hostname);
            return validHost(host) ? host : "";
        }
    } catch {
        return "";
    }
    const host = firstLevelDomain(text.replace(/^\*\./, "").replace(/^\./, ""));
    return validHost(host) ? host : "";
}

/** 房间名白名单。只有名单里的房间，或设置允许的房管/白名单房间，才跑功能脚本。 */
export function allowedRooms(): string[] {
    ensureTrustStore();
    return sanitizeRooms(readBag()?.rooms);
}

export function parseRoomInput(raw: string): string {
    const name = raw.trim();
    return ROOM_NAME.test(name) ? name : "";
}

export function addAllowedRoom(name: string): boolean {
    const clean = parseRoomInput(name);
    if (!clean) return false;
    const rooms = allowedRooms();
    if (rooms.includes(clean)) return true;
    if (rooms.length >= MAX_ROOMS) return false;
    writeBag({ rooms: [...rooms, clean] });
    emit();
    return true;
}

export function removeAllowedRoom(name: string): void {
    const clean = name.trim();
    writeBag({ rooms: allowedRooms().filter((item) => item !== clean) });
    emit();
}

/** 打开后，当前玩家是房管或房间白名单时，功能脚本不用再问。没改过时默认打开。 */
export function autoAllowStaffRooms(): boolean {
    ensureTrustStore();
    return readBag()?.autoAllowStaff !== false;
}

export function setAutoAllowStaffRooms(on: boolean): void {
    writeBag({ autoAllowStaff: on === true });
    emit();
}

export function addTrustedHost(host: string): boolean {
    const clean = parseHostInput(host) || (validHost(cleanHost(host)) ? firstLevelDomain(host) : "");
    if (!clean) return false;
    const hosts = trustedHosts();
    if (hosts.includes(clean)) return true;
    if (hosts.length >= MAX_HOSTS) return false;
    writeHosts([...hosts, clean]);
    emit();
    return true;
}

export function removeTrustedHost(host: string): void {
    const clean = cleanHost(host);
    const hosts = trustedHosts().filter((item) => item !== clean);
    writeHosts(hosts);
    emit();
}

function gameHosts(): Set<string> {
    const hosts = new Set<string>();
    if (typeof location !== "undefined" && location.hostname) hosts.add(cleanHost(location.hostname));
    try {
        hosts.add(cleanHost(new URL(onlineAsset(".")).hostname));
    } catch {
        /* 游戏根地址还没解析出来时，只认当前页面 */
    }
    try {
        hosts.add(cleanHost(new URL(pluginRoot()).hostname));
    } catch {
        /* 插件根地址还没定时，只认游戏站点 */
    }
    return hosts;
}

function hostAllowed(host: string): boolean {
    const name = cleanHost(host);
    if (!name) return false;
    if (gameHosts().has(name)) return true;
    return trustedHosts().some((entry) => name === entry || name.endsWith(`.${entry}`));
}

/** 相对路径和游戏自己的地址直接下。外站要先在白名单里。 */
export function mayDownload(url: string): boolean {
    const clean = url.trim();
    if (!clean) return false;
    let parsed: URL;
    try {
        parsed = new URL(onlineAsset(clean), typeof document === "undefined" ? "https://local.invalid/" : document.baseURI);
    } catch {
        return false;
    }
    if (parsed.protocol === "data:" || parsed.protocol === "blob:") return true;
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return false;
    return hostAllowed(parsed.hostname);
}

/** 预览用的地址。还没信任时返回空，避免编辑器先把图拉下来。 */
export function previewUrl(url: string): string | null {
    if (!mayDownload(url)) return null;
    return onlineAsset(url);
}

/** 点信任时写入白名单的一级域名。游戏自己的地址不用信任。 */
export function trustDomain(url: string): string {
    try {
        const parsed = new URL(onlineAsset(url.trim()), typeof document === "undefined" ? "https://local.invalid/" : document.baseURI);
        if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return "";
        if (gameHosts().has(cleanHost(parsed.hostname))) return "";
        return firstLevelDomain(parsed.hostname);
    } catch {
        return "";
    }
}
