// ==UserScript==
// @name         BC 左侧场景
// @namespace    https://www.bondageprojects.com/
// @version      0.1.0
// @description  加载左侧 3D 场景。模块地址跟这份加载脚本自己的位置走，本地服务和 GitHub Pages 都一样。
// @match        https://*.bondageprojects.elementfx.com/R*/*
// @match        https://*.bondage-europe.com/R*/*
// @match        https://*.bondageprojects.com/R*/*
// @match        https://*.bondage-asia.com/club/R*/*
// @match        https://*.bondage-asia.com/Club/R*/*
// @connect      127.0.0.1
// @connect      localhost
// @connect      github.io
// @connect      *.github.io
// @grant        GM_xmlhttpRequest
// @run-at       document-start
// ==/UserScript==

function loaderUrl() {
    const current = document.currentScript;
    if (current instanceof HTMLScriptElement && current.src) return current.src;
    const info = globalThis.GM_info;
    const script = info && info.script;
    const hosted = (script && (script.downloadURL || script.updateURL || script.fileURL))
        || (info && info.scriptUpdateURL);
    if (hosted) return hosted;
    const tags = document.querySelectorAll("script[src]");
    for (const tag of tags) {
        if (tag instanceof HTMLScriptElement && /loader(\.dev)?\.user\.js(?:[?#]|$)/.test(tag.src)) return tag.src;
    }
    return "";
}

function pluginUrl(file) {
    const base = loaderUrl();
    if (!base) return "";
    return new URL(file, base).href;
}

const MAIN_URL = pluginUrl("assets/main.js");
if (MAIN_URL) globalThis.LianSceneRoot = new URL("../", MAIN_URL).href;

function mount(src) {
    const script = document.createElement("script");
    script.type = "module";
    script.src = src;
    (document.head || document.documentElement).appendChild(script);
    return script;
}

function injectFromHost() {
    if (typeof GM_xmlhttpRequest !== "function") {
        console.error("[LianScene] 浏览器拦住了模块，而且脚本管理器没有放开 GM_xmlhttpRequest");
        return;
    }
    GM_xmlhttpRequest({
        method: "GET",
        url: `${MAIN_URL}${MAIN_URL.includes("?") ? "&" : "?"}t=${Date.now()}`,
        timeout: 20000,
        onload: (response) => {
            if (response.status !== 200) {
                console.error("[LianScene] 模块返回", response.status, MAIN_URL);
                return;
            }
            const blob = new Blob([response.responseText], { type: "text/javascript" });
            mount(URL.createObjectURL(blob));
            console.log("[LianScene] 已注入场景模块");
        },
        onerror: () => console.error("[LianScene] 连不上", MAIN_URL),
        ontimeout: () => console.error("[LianScene] 读取场景模块超时"),
    });
}

if (!MAIN_URL) {
    console.error("[LianScene] 找不到加载脚本自己的地址。请从本地服务或 GitHub Pages 安装 loader.user.js");
} else {
    let injected = false;
    const script = mount(`${MAIN_URL}${MAIN_URL.includes("?") ? "&" : "?"}t=${Date.now()}`);
    script.onerror = () => {
        if (injected) return;
        injected = true;
        console.warn("[LianScene] 页面直接加载被拦住，改用脚本管理器读取模块");
        injectFromHost();
    };
}
