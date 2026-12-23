import { sameAsset } from "../assetUrl";
import { kindLabel, t } from "../locale";
import type { SceneData } from "../types";
import { cloneScene } from "./nodes";

/** 把已下载的脚本正文填进一份只用于显示和执行的场景。 */
export function resolveScripts(scene: SceneData, textOf: (url: string) => string | null): SceneData {
    const next = cloneScene(scene);
    const assets = next.assets ?? [];
    for (const node of next.nodes) {
        if (!node.script) continue;
        const asset = assets.find((item) => item.id === node.script && item.kind === "script");
        if (!asset) {
            delete node.scriptSource;
            continue;
        }
        if (asset.url) {
            const text = textOf(asset.url);
            if (text?.trim()) node.scriptSource = text;
        } else if (asset.source?.trim()) node.scriptSource = asset.source;
        else delete node.scriptSource;
    }
    return next;
}

export class ScriptResolveCache {
    private source: SceneData | null = null;
    private view: SceneData | null = null;
    private key = "";

    resolve(scene: SceneData, textOf: (url: string) => string | null, stamp: string): SceneData {
        const key = `${stamp}|${scriptStamp(scene)}`;
        if (this.source === scene && this.view && this.key === key) return this.view;
        this.source = scene;
        this.key = key;
        this.view = resolveScripts(scene, textOf);
        return this.view;
    }

    clear(): void {
        this.source = null;
        this.view = null;
        this.key = "";
    }
}

export function sceneScriptUrls(data: SceneData): { url: string; label: string }[] {
    const items: { url: string; label: string }[] = [];
    const push = (url: string | undefined, label: string) => {
        const clean = url?.trim();
        if (!clean) return;
        if (items.some((item) => sameAsset(item.url, clean))) return;
        items.push({ url: clean, label });
    };
    for (const node of data.nodes) {
        if (!node.script) continue;
        const asset = data.assets?.find((item) => item.id === node.script && item.kind === "script");
        if (asset?.url) push(asset.url, node.name?.trim() || kindLabel(node.kind));
    }
    for (const asset of data.assets ?? []) {
        if (asset.kind !== "script") continue;
        push(asset.url, asset.name?.trim() || t("ui.assetScript"));
    }
    return items;
}

function scriptStamp(scene: SceneData): string {
    const parts: string[] = [];
    for (const asset of scene.assets ?? []) {
        if (asset.kind !== "script") continue;
        parts.push(`${asset.id}:${asset.url ?? ""}:${asset.source ?? ""}`);
    }
    for (const node of scene.nodes) {
        if (!node.script) continue;
        parts.push(`${node.id}:${node.script}:${node.scriptSource ?? ""}`);
    }
    return parts.join("|");
}
