import type { SceneData } from "../types";
import { packSceneGraph } from "./assets";
import { packSceneText, unpackSceneText } from "../sync/scenePack";

/** 压缩字符先解开成文本。 */
export function unpackScene(pack: string): string | null {
    return unpackSceneText(pack);
}

/** 把一份场景收成 Zstd 5 + Z85 压缩字符。着色器有网址时不把下载正文写进去。 */
export function packScene(scene: SceneData): string {
    return packSceneText(JSON.stringify(packSceneGraph(scene)));
}

/** 把场景写成可读的文本。导入时再解析回来。 */
export function sceneText(scene: SceneData): string {
    return JSON.stringify(packSceneGraph(scene), null, 2);
}

