import type { CharacterLianScene, ScenePose } from "../types";
import { isRecord, num } from "../document/json";
import { MAX_SCRIPT_DATA } from "../types";
import { cleanJsonObject } from "./jsonValue";

export function readLianScene(map: ChatRoomMapData | undefined): CharacterLianScene | null {
    const extra = map as (ChatRoomMapData & { LianScene?: unknown }) | undefined;
    const pose = extra?.LianScene;
    if (!isRecord(pose)) return null;
    const next: CharacterLianScene = { x: num(pose.x, 0), y: 0, z: num(pose.z, 0), yaw: num(pose.yaw, 0) };
    const data = readData(pose.data);
    if (data) next.data = data;
    return next;
}

export function readPose(map: ChatRoomMapData | undefined): ScenePose | null {
    const saved = readLianScene(map);
    return saved ? { x: saved.x, y: 0, z: saved.z, yaw: saved.yaw } : null;
}

export function readData(value: unknown): Record<string, unknown> | undefined {
    return cleanJsonObject(value, MAX_SCRIPT_DATA, { blockDangerous: false });
}

export function writeLocalPose(pose: ScenePose): void {
    const map = localMap();
    const previous = readLianScene(map);
    const next: CharacterLianScene = { x: pose.x, y: 0, z: pose.z, yaw: pose.yaw };
    if (previous?.data) next.data = previous.data;
    map.LianScene = next;
    Player.MapData = map;
    ServerSend("ChatRoomCharacterMapDataUpdate", map);
}

export function writeLocalData(data: Record<string, unknown> | undefined): void {
    const map = localMap();
    const previous = readLianScene(map) ?? { x: 0, y: 0, z: 0, yaw: 0 };
    const next: CharacterLianScene = { x: previous.x, y: 0, z: previous.z, yaw: previous.yaw };
    const clean = data ? readData(data) : undefined;
    if (clean) next.data = clean;
    map.LianScene = next;
    Player.MapData = map;
    ServerSend("ChatRoomCharacterMapDataUpdate", map);
}

function localMap(): ChatRoomMapData & { LianScene?: CharacterLianScene } {
    const map = (Player.MapData ?? {
        Pos: { X: 20, Y: 20 },
        PrivateState: {},
    }) as ChatRoomMapData & { LianScene?: CharacterLianScene };
    if (!map.Pos) map.Pos = { X: 20, Y: 20 };
    if (!map.PrivateState) map.PrivateState = {};
    return map;
}
