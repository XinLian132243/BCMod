let rootCache = "";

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
    if (/^[a-z][a-z0-9+.-]*:/i.test(path)) {
        const game = gamePath(path);
        return game ? new URL(game, gameRoot()).href : path;
    }
    return new URL(path.replace(/^\.\//, ""), gameRoot()).href;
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
