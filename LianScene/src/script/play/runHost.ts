import type { SceneData, SceneNode } from "../../types";
import type { BigDataHub } from "../../sync/bigData";
import type { SceneMessage } from "../../sync/envelope";
import type { SceneWorld } from "../../scene/world";
import { applyPlayerData, readPlayerData } from "../host/data";
import {
    scriptAddLocal,
    scriptAddLocalAsset,
    scriptLocalAssets,
    scriptLocalList,
    scriptRemoveLocal,
    scriptRemoveLocalAsset,
    scriptUpdateLocal,
    scriptUpdateLocalAsset,
} from "../host/localApi";
import { buildSnapshot, characterData, characterLianScene, characterLooks, sceneBook, sceneEntities } from "../host/snapshot";
import type { ScriptRunHost } from "../host/types";
import type { ScriptUi } from "../ui/host";
import { nowMs } from "./toast";

export interface RunHostBag {
    world: SceneWorld;
    ui: ScriptUi;
    hidePersonMenu(): void;
    toast(text: string): void;
    localBag(entityId: string): Record<string, unknown>;
    setLocalBag(entityId: string, bag: Record<string, unknown>): void;
    bigData: BigDataHub;
}

export function createRunHost(
    bag: RunHostBag,
    scene: SceneData,
    node: SceneNode,
    hook: string,
    entry: number | undefined,
    label: string,
    ui: { id: string; value: string | number | boolean; key: string } | undefined,
    message: SceneMessage | undefined,
): ScriptRunHost {
    const joinLeave = hook === "onPlayerJoin" || hook === "onPlayerLeave";
    return {
        snapshot: buildSnapshot(scene, bag.world, {
            entity: node.id,
            hook,
            entry: joinLeave ? null : entry ?? null,
            label,
            time: nowMs(),
            uiKey: ui?.key ?? "",
            from: message?.from ?? 0,
            target: message?.target ?? 0,
            params: message?.params ?? null,
            node: message?.node ?? "",
            member: joinLeave ? entry ?? 0 : 0,
        }),
        sceneEntities: () => sceneEntities(scene, bag.world),
        sceneBook: () => sceneBook(),
        characterLooks: (member, items) => characterLooks(member, items),
        characterLianScene: (member) => characterLianScene(member),
        characterData: (member, key) => characterData(member, key),
        walkTo: (x, z) => {
            if (!Number.isFinite(x) || !Number.isFinite(z)) return;
            bag.world.localGoal = { x, y: 0, z, yaw: bag.world.local.yaw };
        },
        setPose: (x, z, yaw) => {
            if (!Number.isFinite(x) || !Number.isFinite(z)) return;
            bag.world.local = { x, y: 0, z, yaw: Number.isFinite(yaw) ? yaw : bag.world.local.yaw };
            bag.world.localGoal = null;
        },
        toast: (text) => bag.toast(text),
        showUi: (tree) => {
            bag.hidePersonMenu();
            bag.ui.show(tree, node.id, node.id);
        },
        updateUi: (tree) => bag.ui.update(tree, node.id, node.id),
        closeUi: (key) => bag.ui.close(key || undefined, key ? undefined : node.id),
        patchUi: (id, fields, key) => bag.ui.patch(id, fields, key || undefined, node.id),
        shownUi: (key) => bag.ui.shown(key || undefined, key ? undefined : node.id),
        lineUi: (id, x1, y1, x2, y2, color, width) => bag.ui.line(node.id, id, x1, y1, x2, y2, color, width),
        linesUi: (id, points, color, width) => bag.ui.lines(node.id, id, points, color, width),
        clearCanvas: (id) => bag.ui.clearCanvas(node.id, id),
        confirmUi: (id, text, alert) => bag.ui.confirm(node.id, ui?.key ?? "", id, text, alert),
        localBag: () => bag.localBag(node.id),
        setLocalBag: (next) => bag.setLocalBag(node.id, next),
        setData: (key, value) => applyPlayerData(key, value, false, node.id),
        deleteData: (key) => applyPlayerData(key, null, true, node.id),
        getData: (key) => readPlayerData(key),
        setBigData: (key, text) => bag.bigData.set(node.id, key, text),
        getBigData: (key) => bag.bigData.own(node.id, key),
        getMemberBigData: (member, key) => bag.bigData.get(node.id, member, key),
        requestBigData: (member, key) => bag.bigData.request(node.id, member, key, nowMs()),
        deleteBigData: (key) => bag.bigData.deleteKey(node.id, key),
        addLocalAsset: (asset) => scriptAddLocalAsset(asset),
        updateLocalAsset: (id, patch) => scriptUpdateLocalAsset(id, patch),
        removeLocalAsset: (id) => scriptRemoveLocalAsset(id),
        localAssets: () => scriptLocalAssets(),
        addLocal: (item) => scriptAddLocal(item, node.id),
        updateLocal: (id, patch) => scriptUpdateLocal(id, patch),
        removeLocal: (id) => scriptRemoveLocal(id),
        localList: () => scriptLocalList(),
    };
}
