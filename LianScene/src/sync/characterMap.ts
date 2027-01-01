import type { CharacterLianScene, ScenePose } from "../types";
import { isRecord, num } from "../document/json";
import { MAX_SCRIPT_DATA } from "../types";
import { cleanJsonObject } from "./jsonValue";

export type LocalCharacterMap = ChatRoomMapData & { LianScene?: CharacterLianScene };

export function readLianScene(map: ChatRoomMapData | undefined): CharacterLianScene | null {
    const extra = map as (ChatRoomMapData & { LianScene?: unknown }) | undefined;
    const pose = extra?.LianScene;
    if (!isRecord(pose)) return null;
    const next: CharacterLianScene = { x: num(pose.x, 0), y: 0, z: num(pose.z, 0), yaw: num(pose.yaw, 0) };
    const data = readData(pose.data);
    if (data) next.data = data;
    if (typeof pose.pack === "string" && pose.pack.trim()) next.pack = pose.pack.trim();
    if (typeof pose.hash === "string" && pose.hash.trim()) next.hash = pose.hash.trim().slice(0, 32);
    if (!next.pack && Array.isArray(pose.assets)) next.assets = pose.assets as CharacterLianScene["assets"];
    if (!next.pack && Array.isArray(pose.share)) next.share = pose.share as CharacterLianScene["share"];
    return next;
}

export function readPose(map: ChatRoomMapData | undefined): ScenePose | null {
    const extra = map as (ChatRoomMapData & { LianScene?: unknown }) | undefined;
    const pose = extra?.LianScene;
    if (!isRecord(pose)) return null;
    return { x: num(pose.x, 0), y: 0, z: num(pose.z, 0), yaw: num(pose.yaw, 0) };
}

/** 只取分享库哈希。走路同步姿态时不要为此解开整份 LianScene。 */
export function readShareHash(map: ChatRoomMapData | undefined): string {
    const extra = map as (ChatRoomMapData & { LianScene?: unknown }) | undefined;
    const pose = extra?.LianScene;
    if (!isRecord(pose) || typeof pose.hash !== "string") return "";
    return pose.hash.trim().slice(0, 32);
}

export function readData(value: unknown, maxText?: number): Record<string, unknown> | undefined {
    return cleanJsonObject(value, MAX_SCRIPT_DATA, maxText ? { blockDangerous: false, maxText } : { blockDangerous: false });
}

/** 改姿态或脚本数据时，把原来的分享库原样留下。 */
export function keepShareFields(previous: CharacterLianScene | null, next: CharacterLianScene): CharacterLianScene {
    if (previous?.data && !next.data) next.data = previous.data;
    if (previous?.pack) {
        next.pack = previous.pack;
        if (previous.hash) next.hash = previous.hash;
        return next;
    }
    if (previous?.assets?.length) next.assets = previous.assets;
    if (previous?.share?.length) next.share = previous.share;
    return next;
}

export function localCharacterMap(): LocalCharacterMap {
    const map = (Player.MapData ?? {
        Pos: { X: 20, Y: 20 },
        PrivateState: {},
    }) as LocalCharacterMap;
    if (!map.Pos) map.Pos = { X: 20, Y: 20 };
    if (!map.PrivateState) map.PrivateState = {};
    return map;
}

function commit(scene: CharacterLianScene): LocalCharacterMap {
    const map = localCharacterMap();
    map.LianScene = scene;
    Player.MapData = map;
    return map;
}

export function writePoseLocal(pose: ScenePose): LocalCharacterMap {
    const previous = readLianScene(localCharacterMap());
    const next = keepShareFields(previous, { x: pose.x, y: 0, z: pose.z, yaw: pose.yaw });
    if (previous?.data) next.data = previous.data;
    return commit(next);
}

export function writeDataLocal(data: Record<string, unknown> | undefined): LocalCharacterMap {
    const previous = readLianScene(localCharacterMap()) ?? { x: 0, y: 0, z: 0, yaw: 0 };
    const next = keepShareFields(previous, { x: previous.x, y: 0, z: previous.z, yaw: previous.yaw });
    const clean = data ? readData(data) : undefined;
    if (clean) next.data = clean;
    else delete next.data;
    return commit(next);
}

export function writeSceneLocal(scene: CharacterLianScene): LocalCharacterMap {
    return commit({
        x: scene.x,
        y: 0,
        z: scene.z,
        yaw: scene.yaw,
        ...(scene.data ? { data: scene.data } : {}),
        ...(scene.pack ? { pack: scene.pack, ...(scene.hash ? { hash: scene.hash } : {}) } : {}),
        ...(!scene.pack && scene.assets?.length ? { assets: scene.assets } : {}),
        ...(!scene.pack && scene.share?.length ? { share: scene.share } : {}),
    });
}

export function writeShareLocal(scene: CharacterLianScene): LocalCharacterMap {
    return commit(scene);
}
