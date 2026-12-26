import type { SceneData } from "../types";
import { sceneText } from "./codec";
import { parseScene } from "./parse";
import { unpackSceneText } from "../sync/scenePack";

export { sceneText };

/** 读入一份场景文本。只收新格式 JSON，或 Zstd / 旧 LZString 压缩字符。 */
export function sceneFromText(text: string): SceneData | null {
    const trimmed = text.trim();
    if (!trimmed) return null;
    const body = trimmed.startsWith("{") || trimmed.startsWith("[") ? trimmed : unpackSceneText(trimmed);
    if (!body) return null;
    try {
        return parseScene(JSON.parse(body) as unknown);
    } catch {
        return null;
    }
}

/** 压缩字符先解开，再收成场景。 */
export function sceneFromPack(pack: string): SceneData | null {
    const text = unpackSceneText(pack);
    return text ? sceneFromText(text) : null;
}
