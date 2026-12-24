import type { CharacterLianScene, ScenePose } from "../types";
import {
    readData,
    readLianScene,
    readPose,
    writeDataLocal,
    writePoseLocal,
    writeSceneLocal,
} from "./characterMap";
import { publishCharacterMap } from "./mapPublish";

export { readData, readLianScene, readPose };

export function writeLocalPose(pose: ScenePose): void {
    writePoseLocal(pose);
    publishCharacterMap();
}

export function writeLocalData(data: Record<string, unknown> | undefined): void {
    writeDataLocal(data);
    publishCharacterMap();
}

/** 把整份角色 LianScene 写回本机。send 为假时只恢复本地，不立刻广播。 */
export function writeLocalScene(scene: CharacterLianScene, send: boolean): void {
    writeSceneLocal(scene);
    if (send) publishCharacterMap();
}

export function publishLocalMap(): void {
    publishCharacterMap();
}
