// ==UserScript==
// @name         BC 左侧场景（本地）
// @namespace    https://www.bondageprojects.com/
// @version      0.1.0
// @description  从本机开发服务加载左侧 3D 场景。先在 LianScene 目录运行 npm run serve。
// @match        https://*.bondageprojects.elementfx.com/R*/*
// @match        https://*.bondage-europe.com/R*/*
// @match        https://*.bondageprojects.com/R*/*
// @match        https://*.bondage-asia.com/club/R*/*
// @match        https://*.bondage-asia.com/Club/R*/*
// @connect      127.0.0.1
// @connect      localhost
// @grant        GM_xmlhttpRequest
// @run-at       document-start
// ==/UserScript==

const DEV_URL = "http://127.0.0.1:8090/assets/main.js";

function mount(src) {
    const script = document.createElement("script");
    script.type = "module";
    script.src = src;
    (document.head || document.documentElement).appendChild(script);
    return script;
}

function injectFromLocalFile() {
    if (typeof GM_xmlhttpRequest !== "function") {
        console.error("[LianScene] 浏览器拦住了本地模块，而且脚本管理器没有放开 GM_xmlhttpRequest");
        return;
    }
    GM_xmlhttpRequest({
        method: "GET",
        url: `${DEV_URL}?t=${Date.now()}`,
        timeout: 20000,
        onload: (response) => {
            if (response.status !== 200) {
                console.error("[LianScene] 本地服务返回", response.status, "确认已运行 npm run serve");
                return;
            }
            const blob = new Blob([response.responseText], { type: "text/javascript" });
            mount(URL.createObjectURL(blob));
            console.log("[LianScene] 已从本机注入场景模块");
        },
        onerror: () => console.error("[LianScene] 连不上", DEV_URL, "先在 LianScene 目录运行 npm run serve"),
        ontimeout: () => console.error("[LianScene] 读取本地模块超时"),
    });
}

let injected = false;
const script = mount(`${DEV_URL}?t=${Date.now()}`);
script.onerror = () => {
    if (injected) return;
    injected = true;
    console.warn("[LianScene] 页面直接加载被拦住，改用脚本管理器读取本机文件");
    injectFromLocalFile();
};
