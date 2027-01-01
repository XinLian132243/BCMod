/** 发布到 GitHub Pages 后的插件根目录。范例资源按这个地址写进场景。 */
export const PAGES_PLUGIN_ROOT = "https://xinlian132243.github.io/BCMod/LianScene/";

let rootCache = "";

/** 当前这份插件自己的根目录。本地服务和 GitHub Pages 都从加载地址推出来。 */
export function pluginRoot(): string {
    const hosted = (globalThis as { LianSceneRoot?: unknown }).LianSceneRoot;
    if (typeof hosted === "string" && /^https?:/i.test(hosted)) return hosted.endsWith("/") ? hosted : `${hosted}/`;
    try {
        const meta = import.meta.url;
        if (/^https?:/i.test(meta)) {
            if (meta.includes("/assets/main.js")) return new URL("../", meta).href;
            if (/\/main\.js(?:[?#]|$)/.test(meta)) return new URL("./", meta).href;
        }
    } catch {
        /* 测试环境没有模块地址 */
    }
    return PAGES_PLUGIN_ROOT;
}

/** 范例资源在场景里记发布地址。插件跑在本地时，下载改到同一份本地目录。 */
export function livePluginUrl(url: string): string {
    const clean = url.trim();
    const root = pluginRoot();
    if (!clean.startsWith(PAGES_PLUGIN_ROOT) || root === PAGES_PLUGIN_ROOT) return clean;
    return new URL(clean.slice(PAGES_PLUGIN_ROOT.length), root).href;
}

/** 游戏页面所在目录。跟这次打开的站点走。 */
function gameRoot(): string {
    if (rootCache) return rootCache;
    const script = document.querySelector("script[src*='Scripts/Game.js']");
    if (script instanceof HTMLScriptElement && script.src) {
        rootCache = new URL("../", script.src).href;
        return rootCache;
    }
    const sheet = document.querySelector("link[href*='CSS/Styles.css']");
    if (sheet instanceof HTMLLinkElement && sheet.href) {
        rootCache = new URL("../", sheet.href).href;
        return rootCache;
    }
    rootCache = new URL("./", document.baseURI).href;
    return rootCache;
}

const GAME_HOSTS = /(^|\.)(bondageprojects\.elementfx\.com|bondage-europe\.com|bondageprojects\.com|bondage-asia\.com)$/i;
// 例：/R120/BondageClub/Backgrounds/X.jpg、/club/R121/Assets/...；版本目录和资源目录之间可以隔几层。
const GAME_PATH = /\/R\d+[^/]*\/(?:[^/]+\/)*?((?:Backgrounds|Assets|Icons|Screens|Audio)\/.+)$/;

/**
 * 原作资源的完整地址换回游戏目录下的相对路径。
 * 别的镜像站、旧版本号目录存下的地址，在别人那里会跨域或已经下线，换成相对路径后都从当前站点下。
 * 不是原作资源时返回 null。
 */
export function gamePath(url: string): string | null {
    const clean = url.trim();
    if (!/^https?:/i.test(clean)) return null;
    try {
        const parsed = new URL(clean);
        if (!GAME_HOSTS.test(parsed.hostname)) return null;
        const match = GAME_PATH.exec(parsed.pathname);
        return match ? `${match[1]}${parsed.search}` : null;
    } catch {
        return null;
    }
}

/** 相对路径补成当前站点上的完整地址。原作资源的完整地址也改到当前站点，其余网址保持原样。 */
export function onlineAsset(path: string): string {
    const live = livePluginUrl(path);
    if (/^[a-z][a-z0-9+.-]*:/i.test(live)) {
        const game = gamePath(live);
        return game ? new URL(game, gameRoot()).href : live;
    }
    return new URL(live.replace(/^\.\//, ""), gameRoot()).href;
}

function assetPath(url: string): string {
    const clean = (url.split(/[?#]/)[0] ?? url).replace(/^\.\//, "");
    try {
        if (/^[a-z][a-z0-9+.-]*:/i.test(clean)) return decodeURIComponent(new URL(clean).pathname);
    } catch {
        /* 保持原样 */
    }
    return clean.startsWith("/") ? clean : `/${clean}`;
}

/** 相对路径和同一站点上的完整地址算同一张图。 */
export function sameAsset(a: string, b: string): boolean {
    const leftLong = assetPath(a);
    const right = assetPath(b);
    const left = leftLong.length >= right.length ? leftLong : right;
    const short = leftLong.length >= right.length ? right : leftLong;
    if (left === short) return true;
    return left.endsWith(short) && left.charAt(left.length - short.length - 1) === "/";
}
