import type { ScenePose } from "../types";
import { isRecord, num } from "../document/json";

export function readPose(map: ChatRoomMapData | undefined): ScenePose | null {
    const extra = map as (ChatRoomMapData & { LianScene?: unknown }) | undefined;
    const pose = extra?.LianScene;
    if (!isRecord(pose)) return null;
    return { x: num(pose.x, 0), y: 0, z: num(pose.z, 0), yaw: num(pose.yaw, 0) };
}

const WALK_MESSAGE = "LianSceneWalk";

/** 让对方客户端按自己的走路逻辑走向这个点。对方没开插件时收不到。 */
export function requestWalk(member: number, x: number, z: number): void {
    if (!Number.isFinite(member) || !Number.isFinite(x) || !Number.isFinite(z)) return;
    ServerSend("ChatRoomChat", {
        Content: `${WALK_MESSAGE} ${x.toFixed(3)} ${z.toFixed(3)}`,
        Type: "Hidden",
        Target: member,
    });
}

/** 从隐藏消息里读出走到哪里。不是这条消息时返回 null。 */
export function readWalk(content: string): { x: number; z: number } | null {
    if (!content.startsWith(`${WALK_MESSAGE} `)) return null;
    const parts = content.split(" ");
    const x = Number(parts[1]);
    const z = Number(parts[2]);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    if (Math.abs(x) > 80 || Math.abs(z) > 80) return null;
    return { x, z };
}

export function writeLocalPose(pose: ScenePose): void {
    const map = (Player.MapData ?? {
        Pos: { X: 20, Y: 20 },
        PrivateState: {},
    }) as ChatRoomMapData & { LianScene?: ScenePose };
    if (!map.Pos) map.Pos = { X: 20, Y: 20 };
    if (!map.PrivateState) map.PrivateState = {};
    map.LianScene = { x: pose.x, y: 0, z: pose.z, yaw: pose.yaw };
    Player.MapData = map;
    ServerSend("ChatRoomCharacterMapDataUpdate", map);
}
