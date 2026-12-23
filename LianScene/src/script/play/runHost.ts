import type { SceneData, SceneNode } from "../../types";
import type { SceneMessage } from "../../sync/message";
import type { SceneWorld } from "../../scene/world";
import { applyPlayerData, readPlayerData } from "../host/data";
import { buildSnapshot } from "../host/snapshot";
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
            member: joinLeave ? entry ?? 0 : 0,
        }),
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
        localBag: () => bag.localBag(node.id),
        setLocalBag: (next) => bag.setLocalBag(node.id, next),
        setData: (key, value) => applyPlayerData(key, value, false),
        deleteData: (key) => applyPlayerData(key, null, true),
        getData: (key) => readPlayerData(key),
    };
}
