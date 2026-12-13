import { drawingSuppressed, footNameHidden, markPortraitStale, SceneApp } from "./app";

export function install(app: SceneApp, mod: ModSDKModAPI): void {
    mod.hookFunction("DrawProcess", 10, (args, next) => {
        const result = next(args);
        app.refreshChrome();
        return result;
    });
    mod.hookFunction("ChatRoomCharacterViewDraw", 10, (args, next) => {
        if (!app.active()) return next(args);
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
    mod.hookFunction("ChatAdminResponse", 0, (args, next) => {
        const result = next(args);
        app.onRoomUpdateResponse(args[0]);
        return result;
    });
}
