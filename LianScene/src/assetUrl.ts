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

/** 相对路径补成当前站点上的完整地址。已经是网址的保持原样。 */
export function onlineAsset(path: string): string {
    if (/^[a-z][a-z0-9+.-]*:/i.test(path)) return path;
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
