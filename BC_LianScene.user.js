// ==UserScript==
// @name         LianScene 房间场景扩展
// @namespace    https://www.bondageprojects.com/
// @version      0.1.0
// @description  Lian 房间场景扩展
// @author       XinLian
// @match https://*.bondageprojects.elementfx.com/R*/*
// @match https://*.bondage-europe.com/R*/*
// @match https://*.bondageprojects.com/R*/*
// @match https://*.bondage-asia.com/Club/R*
// @match https://*.bondage-asia.com/club/R*
// @connect      github.io
// @license      MIT
// @run-at       document-end
// ==/UserScript==

(function () {
    'use strict';
    console.log("[LianScene] Start Load");
    const script = document.createElement("script");
    const timestamp = new Date().getTime(); // 时间戳，避免缓存旧版本
    // 打包产物是 ES 模块，必须按 module 加载。
    script.type = "module";
    script.src = `https://xinlian132243.github.io/BCMod/Source/LianScene/main.js?timestamp=${timestamp}`;
    script.onerror = () => console.error("[LianScene] 加载失败", script.src);
    document.head.appendChild(script);
})();
