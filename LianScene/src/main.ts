import "bondage-club-mod-sdk";
import { SceneApp } from "./app";
import { install } from "./hooks";
import { registerPreferenceScreen } from "./editor/preferenceScreen";
import { ensureTrustStore } from "./sync/hostTrust";
import { loadZstdCodec } from "./sync/zstdCodec";
import { t } from "./locale";

const startupKey = "__LianSceneStartup";

function ready(): boolean {
    return typeof ChatRoomCharacterViewDraw === "function"
        && typeof ChatRoomCharacterViewClick === "function"
        && typeof DrawCharacter === "function"
        && typeof ChatAdminLoad === "function"
        && typeof bcModSdk !== "undefined";
}

function pageLoaded(): Promise<void> {
    if (document.readyState === "complete") return Promise.resolve();
    return new Promise((resolve) => window.addEventListener("load", () => resolve(), { once: true }));
}

async function boot(): Promise<void> {
    const holder = globalThis as { [startupKey]?: Promise<void> };
    if (holder[startupKey]) return holder[startupKey];
    holder[startupKey] = (async () => {
        // 场景、分享库和大数据都靠它压缩和解开。插件一启动就加载，不等进房。
        const codec = loadZstdCodec();
        while (!ready()) await new Promise((resolve) => setTimeout(resolve, 50));
        await pageLoaded();
        if (bcModSdk.getModsInfo().some((info) => info.name === "LianScene")) return;
        if (!await codec) {
            console.error("[LianScene] 压缩器没有加载，插件没有启动");
            return;
        }
        const mod = bcModSdk.registerMod({
            name: "LianScene",
            fullName: t("mod.name"),
            version: "0.1.0",
        }, { allowReplace: true });
        ensureTrustStore();
        registerPreferenceScreen();
        install(new SceneApp(), mod);
        console.log(t("mod.started"));
    })();
    return holder[startupKey];
}

void boot();
