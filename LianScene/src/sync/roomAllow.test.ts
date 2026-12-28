import { beforeEach, describe, expect, it, vi } from "vitest";
import { allowCurrentRoom, clearRoomVisit, denyCurrentRoomVisit, roomScriptsAllowed, roomScriptsNeedAsk, sceneHasScripts } from "./roomAllow";
import { emptyScene, type SceneData } from "../types";

function setRoom(name: string, admin = false): void {
    (globalThis as { ChatRoomData?: unknown }).ChatRoomData = { Name: name, MapData: { Type: "Never" } };
    vi.stubGlobal("ChatRoomPlayerIsAdmin", () => admin);
}

function sceneWithScript(): SceneData {
    const scene = emptyScene();
    scene.nodes = [{
        id: "n1",
        kind: "image",
        url: "",
        name: "物品",
        position: { x: 0, y: 0, z: 0 },
        rotation: { x: 0, y: 0, z: 0 },
        scale: { x: 1, y: 1, z: 1 },
        script: "s1",
    } as SceneData["nodes"][number]];
    return scene;
}

describe("房间脚本信任", () => {
    beforeEach(() => {
        clearRoomVisit();
        // 插件存储按玩家设置走。没有 Player 时名单为空，房管自动放行也读不到设置。
        (globalThis as { Player?: unknown }).Player = { ExtensionSettings: {} };
        vi.stubGlobal("ChatRoomCharacterIsWhitelisted", () => false);
    });

    it("没答过之前不允许，而且要问", () => {
        setRoom("客厅");
        expect(roomScriptsAllowed()).toBe(false);
        expect(roomScriptsNeedAsk()).toBe(true);
    });

    it("答了不允许就不再问，也仍然不允许", () => {
        setRoom("客厅");
        denyCurrentRoomVisit();
        expect(roomScriptsNeedAsk()).toBe(false);
        expect(roomScriptsAllowed()).toBe(false);
    });

    it("答了允许之后不再问", () => {
        setRoom("客厅");
        allowCurrentRoom();
        expect(roomScriptsAllowed()).toBe(true);
        expect(roomScriptsNeedAsk()).toBe(false);
    });

    it("名单写不进去时，这一次仍按允许算，不会一直问", () => {
        // 没有插件存储可写，addAllowedRoom 会失败。
        (globalThis as { Player?: unknown }).Player = undefined;
        setRoom("客厅");
        expect(allowCurrentRoom()).toBe(false);
        expect(roomScriptsAllowed()).toBe(true);
        expect(roomScriptsNeedAsk()).toBe(false);
    });

    it("这个房间拒了，换个房间仍要问", () => {
        setRoom("客厅");
        denyCurrentRoomVisit();
        setRoom("书房");
        expect(roomScriptsNeedAsk()).toBe(true);
        expect(roomScriptsAllowed()).toBe(false);
    });

    it("自己是房管时按设置自动放行", () => {
        setRoom("我的房间", true);
        expect(roomScriptsAllowed()).toBe(true);
    });

    it("只绑了脚本、正文还没下到，也算有脚本要问", () => {
        expect(sceneHasScripts(sceneWithScript())).toBe(true);
        expect(sceneHasScripts(emptyScene())).toBe(false);
    });
});
