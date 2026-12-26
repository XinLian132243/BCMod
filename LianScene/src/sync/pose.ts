import { MAX_SHARE_PACKET_BYTES, type CharacterLianScene, type ScenePose } from "../types";
import {
    readData,
    readLianScene,
    readPose,
    writeDataLocal,
    writePoseLocal,
    writeSceneLocal,
} from "./characterMap";
import { publishCharacterMap } from "./mapPublish";
import { shareUpdateBytes } from "./packet";

export { readData, readLianScene, readPose };

export function writeLocalPose(pose: ScenePose): void {
    writePoseLocal(pose);
    publishCharacterMap();
}

/** 写脚本数据并广播。整包超过上限时回滚并返回假。 */
export function writeLocalData(data: Record<string, unknown> | undefined): boolean {
    const previous = readLianScene(Player.MapData)?.data;
    writeDataLocal(data);
    if (Player.MapData && shareUpdateBytes(Player.MapData) > MAX_SHARE_PACKET_BYTES) {
        writeDataLocal(previous);
        return false;
    }
    publishCharacterMap();
    return true;
}

/** 把整份角色 LianScene 写回本机。send 为假时只恢复本地，不立刻广播。 */
export function writeLocalScene(scene: CharacterLianScene, send: boolean): void {
    writeSceneLocal(scene);
    if (send) publishCharacterMap();
}

export function publishLocalMap(): void {
    publishCharacterMap();
}
