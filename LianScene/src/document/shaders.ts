import { sameAsset } from "../assetUrl";
import { kindLabel, t } from "../locale";
import { MAX_ENV_SHADER, type SceneData } from "../types";
import { cloneScene } from "./nodes";

/** 把已下载的着色器正文填进一份只用于显示和编译的场景。 */
export function resolveShaders(scene: SceneData, textOf: (url: string) => string | null): SceneData {
    const next = cloneScene(scene);
    if (next.envUrl) {
        const text = textOf(next.envUrl);
        if (text?.trim()) next.env = text.slice(0, MAX_ENV_SHADER);
        else delete next.env;
    }
    for (const node of next.nodes) {
        if (!node.shaderUrl) continue;
        const text = textOf(node.shaderUrl);
        if (text?.trim()) node.shader = text.slice(0, MAX_ENV_SHADER);
        else delete node.shader;
    }
    return next;
}

/** 场景没改、着色器下载修订也没变时，复用上一份显示场景。 */
export class ShaderResolveCache {
    private source: SceneData | null = null;
    private view: SceneData | null = null;
    private key = "";

    resolve(scene: SceneData, textOf: (url: string) => string | null, stamp: string): SceneData {
        const key = `${stamp}|${shaderStamp(scene)}`;
        if (this.source === scene && this.view && this.key === key) return this.view;
        this.source = scene;
        this.key = key;
        this.view = resolveShaders(scene, textOf);
        return this.view;
    }

    clear(): void {
        this.source = null;
        this.view = null;
        this.key = "";
    }
}

function shaderStamp(scene: SceneData): string {
    const parts = [`${scene.envUrl ?? ""}:${scene.env ?? ""}`];
    for (const node of scene.nodes) {
        if (!node.shaderUrl && !node.shader) continue;
        parts.push(`${node.id}:${node.shaderUrl ?? ""}:${node.shader ?? ""}`);
    }
    return parts.join("|");
}

/** 这个场景要下载的着色器源码。同一地址只列一次。 */
export function sceneShaderUrls(data: SceneData): { url: string; label: string }[] {
    const items: { url: string; label: string }[] = [];
    const push = (url: string | undefined, label: string) => {
        const clean = url?.trim();
        if (!clean) return;
        if (items.some((item) => sameAsset(item.url, clean))) return;
        items.push({ url: clean, label });
    };
    push(data.envUrl, t("ui.envShader"));
    for (const node of data.nodes) {
        if (!node.shaderUrl) continue;
        push(node.shaderUrl, node.name?.trim() || kindLabel(node.kind));
    }
    for (const asset of data.assets ?? []) {
        if (asset.kind !== "shader") continue;
        push(asset.url, t("ui.envShader"));
    }
    return items;
}
