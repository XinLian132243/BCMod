import { drawingSuppressed, footNameHidden, markPortraitStale, SceneApp } from "./app";
import { hideRoomCreateButton, syncRoomCreateButton } from "./editor/roomCreateButton";
import { markMapDataReady, clearDataReady } from "./sync/dataReady";
import { clearExitNotes, noteExitMessage } from "./sync/exitReason";
import { readHiddenIngress } from "./sync/hidden";
import { clearLocalSceneHold } from "./sync/mapRestore";
import { clearShareMemory } from "./sync/ownedNodes";
import { clearShareLayer } from "./document/mergeScene";
import { clearDataOwners } from "./script/host/dataOwners";
import { clearNet, noteServerSend } from "./sync/net";
import { shrinkAccountUpdate } from "./sync/packet";
import { forgetRoomBook } from "./sync/roomStore";

declare global {
    function ChatRoomCharacterViewRightClick(event: PointerEvent): void;
    function ChatRoomDrawArousalScreenFilter(y1: number, h: number, Width: number, ArousalOverride: number, Color?: string, AlphaBonus?: number): void;
    function ChatRoomDrawVibrationScreenFilter(y1: number, h: number, Width: number, VibratorLower: number, VibratorSides: number): void;
}

export function install(app: SceneApp, mod: ModSDKModAPI): void {
    mod.hookFunction("DrawProcess", 10, (args, next) => {
        app.pumpMessages();
        const result = next(args);
        app.refreshChrome();
        app.pumpMessages();
        return result;
    });
    if (typeof GameRunBackground === "function") {
        mod.hookFunction("GameRunBackground", 10, (args, next) => {
            const result = next(args);
            app.pumpMessages();
            return result;
        });
    }
    if (typeof ServerSend === "function") {
        mod.hookFunction("ServerSend", 10, (args, next) => {
            if (args[0] === "AccountUpdate") args[1] = shrinkAccountUpdate(args[1]) as typeof args[1];
            const result = next(args);
            noteServerSend();
            return result;
        });
    }
    mod.hookFunction("DrawRoomBackground", 10, (args, next) => {
        if (app.paintFlatBackground(args[1], args[2])) return;
        return next(args);
    });
    mod.hookFunction("ChatRoomCharacterViewDraw", 10, (args, next) => {
        if (!app.active()) {
            const result = next(args);
            app.gradeCharacterView();
            return result;
        }
        app.draw();
    });
    // 原作按横排人数把兴奋和振动滤镜收成中间一条。固定和自由视角铺满左侧，滤镜也要铺满。
    if (typeof ChatRoomDrawArousalScreenFilter === "function") {
        mod.hookFunction("ChatRoomDrawArousalScreenFilter", 5, (args, next) => {
            if (app.active()) {
                args[0] = 0;
                args[1] = 1000;
            }
            return next(args);
        });
    }
    if (typeof ChatRoomDrawVibrationScreenFilter === "function") {
        mod.hookFunction("ChatRoomDrawVibrationScreenFilter", 5, (args, next) => {
            if (app.active()) {
                args[0] = 0;
                args[1] = 1000;
            }
            return next(args);
        });
    }
    mod.hookFunction("ChatRoomCharacterViewClick", 10, (args, next) => {
        if (app.clickFlat()) return;
        if (!app.active()) return next(args);
        app.click();
    });
    // 公屏 Action / Activity 只负责显示。脚本专用消息不走这里。
    mod.hookFunction("ChatRoomMessage", 5, (args, next) => {
        const data = args[0] as ServerChatRoomMessage | undefined;
        // 离房事件不带原因。先从公屏 Action 记下是自己走的还是掉线。
        if (typeof data?.Sender === "number") noteExitMessage(data, data.Sender);
        if (data?.Type === "Activity" && data.Content === "Beep" && Array.isArray(data.Dictionary)) {
            const entry = data.Dictionary.find((item) => item && typeof item === "object" && "Tag" in item && (item as { Tag?: unknown }).Tag === "Beep") as { Text?: unknown } | undefined;
            if (typeof entry?.Text === "string" && entry.Text.trim()) {
                args[0] = { ...data, Type: "Action" };
            }
        }
        const result = next(args);
        app.receiveActivity(data);
        return result;
    });
    if (typeof ChatRoomCharacterViewRightClick === "function") {
        mod.hookFunction("ChatRoomCharacterViewRightClick", 10, (args, next) => {
            if (!app.moveSelf()) return next(args);
            const event = args[0] as { preventDefault?: () => void; stopPropagation?: () => void } | undefined;
            event?.preventDefault?.();
            event?.stopPropagation?.();
            return;
        });
    }
    mod.hookFunction("DrawCharacter", -100, (args, next) => {
        if (drawingSuppressed()) return;
        return next(args);
    });
    mod.hookFunction("DrawText", 10, (args, next) => {
        if (footNameHidden(String(args[0] ?? ""))) return;
        return next(args);
    });
    mod.hookFunction("CharacterLoadCanvas", 0, (args, next) => {
        const result = next(args);
        const character = args[0] as Character | undefined;
        if (character) markPortraitStale(character);
        return result;
    });
    // 脚本专用消息只处理 Hidden，入口是 ChatRoomMessageProcessHidden。
    mod.hookFunction("ChatRoomMessageProcessHidden", 10, (args, next) => {
        const data = args[0] as ServerChatRoomMessage | undefined;
        const incoming = readHiddenIngress(data, typeof Player?.MemberNumber === "number" ? Player.MemberNumber : 0);
        const result = next(args);
        if (incoming.walk) app.receiveWalk(incoming.walk);
        if (incoming.message) app.receiveSceneMessage(incoming.message);
        if (incoming.revoke) app.receiveShareRevoke(incoming.revoke);
        return result;
    });
    if (typeof ChatRoomLeave === "function") {
        mod.hookFunction("ChatRoomLeave", 5, (args, next) => {
            clearLocalSceneHold();
            clearDataReady();
            clearExitNotes();
            clearShareMemory();
            clearShareLayer();
            clearDataOwners();
            clearNet();
            forgetRoomBook();
            return next(args);
        });
    }
    if (typeof ChatRoomMapViewSyncMapData === "function") {
        mod.hookFunction("ChatRoomMapViewSyncMapData", 5, (args, next) => {
            const result = next(args);
            const data = args[0] as { MemberNumber?: unknown } | undefined;
            if (typeof data?.MemberNumber === "number") markMapDataReady(data.MemberNumber);
            return result;
        });
    }
    mod.hookFunction("ChatAdminResponse", 0, (args, next) => {
        const result = next(args);
        app.onRoomUpdateResponse(args[0]);
        return result;
    });
    if (typeof ChatAdminLoad === "function") {
        mod.hookFunction("ChatAdminLoad", 10, (args, next) => {
            const result = next(args);
            void Promise.resolve(result).then(() => syncRoomCreateButton(() => app.createFromAdmin()));
            return result;
        });
    }
    if (typeof ChatAdminUnload === "function") {
        mod.hookFunction("ChatAdminUnload", 10, (args, next) => {
            hideRoomCreateButton();
            return next(args);
        });
    }
}
