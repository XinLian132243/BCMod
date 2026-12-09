import "bondage-club-mod-sdk";
import { SceneApp } from "./app";
import { install } from "./hooks";

const startupKey = "__LianSceneStartup";

function ready(): boolean {
    return typeof ChatRoomCharacterViewDraw === "function"
        && typeof ChatRoomCharacterViewClick === "function"
        && typeof DrawCharacter === "function"
        && typeof bcModSdk !== "undefined";
}

async function boot(): Promise<void> {
    const holder = globalThis as { [startupKey]?: Promise<void> };
    if (holder[startupKey]) return holder[startupKey];
    holder[startupKey] = (async () => {
        while (!ready()) await new Promise((resolve) => setTimeout(resolve, 50));
        if (bcModSdk.getModsInfo().some((info) => info.name === "LianScene")) return;
        const mod = bcModSdk.registerMod({
            name: "LianScene",
            fullName: "左侧场景",
            version: "0.1.0",
        }, { allowReplace: true });
        install(new SceneApp(), mod);
        console.log("[LianScene] 已启动");
    })();
    return holder[startupKey];
}

void boot();
