import { drawingSuppressed, footNameHidden, markPortraitStale, SceneApp } from "./app";
import { readWalk } from "./sync/sceneData";

export function install(app: SceneApp, mod: ModSDKModAPI): void {
    mod.hookFunction("DrawProcess", 10, (args, next) => {
        const result = next(args);
        app.refreshChrome();
        return result;
    });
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
    mod.hookFunction("ChatRoomCharacterViewClick", 10, (args, next) => {
        if (!app.active()) return next(args);
        app.click();
    });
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
    mod.hookFunction("ChatRoomMessageProcessHidden", 10, (args, next) => {
        const data = args[0] as { Content?: unknown } | undefined;
        const spot = typeof data?.Content === "string" ? readWalk(data.Content) : null;
        const result = next(args);
        if (spot) app.receiveWalk(spot);
        return result;
    });
    mod.hookFunction("ChatAdminResponse", 0, (args, next) => {
        const result = next(args);
        app.onRoomUpdateResponse(args[0]);
        return result;
    });
}
