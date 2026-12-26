import { sameAsset } from "../../assetUrl";
import { kindLabel, t } from "../../locale";
import type { SceneAsset, SceneData, SceneNode, SceneSlot } from "../../types";

export function nodeTitle(node: SceneNode): string {
    return node.name?.trim() || kindLabel(node.kind);
}

export function slotTitle(slot: SceneSlot | null): string {
    return slot?.name?.trim() || t("ui.scene");
}

/** 当前场景里引用这个资产的节点和位置。 */
export function sceneAssetRefLines(scene: SceneData, asset: SceneAsset, sceneName: string): string[] {
    const lines: string[] = [];
    const push = (line: string) => {
        if (!lines.includes(line)) lines.push(line);
    };
    const url = asset.url?.trim() ?? "";
    if (asset.kind === "shader" && (scene.envRef === asset.id || (url && scene.envUrl && sameAsset(scene.envUrl, url)))) {
        push(t("ui.refPlace", { scene: sceneName, place: t("ui.envShader") }));
    }
    for (const item of scene.envMaps ?? []) {
        if (asset.kind === "image" && (item.tex === asset.id || (url && item.url && sameAsset(item.url, url)))) {
            push(t("ui.refPlace", { scene: sceneName, place: item.name?.trim() || t("label.envMap") }));
        }
    }
    for (const node of scene.nodes) {
        const nodeName = nodeTitle(node);
        if (node.asset === asset.id || (url && node.url && sameAsset(node.url, url) && (asset.kind === "image" || asset.kind === "model"))) {
            push(t("ui.refNodePlace", { scene: sceneName, node: nodeName, place: kindLabel(node.kind) }));
        }
        if (asset.kind === "image" && (node.far === asset.id || (url && node.farUrl && sameAsset(node.farUrl, url)))) {
            push(t("ui.refNodePlace", { scene: sceneName, node: nodeName, place: t("label.far") }));
        }
        if (asset.kind === "shader" && (node.shaderRef === asset.id || (url && node.shaderUrl && sameAsset(node.shaderUrl, url)))) {
            push(t("ui.refNodePlace", { scene: sceneName, node: nodeName, place: t("ui.shaderUrl") }));
        }
        if (asset.kind === "script" && node.script === asset.id) {
            push(t("ui.refNodePlace", { scene: sceneName, node: nodeName, place: t("ui.assetScript") }));
        }
        for (const item of node.maps ?? []) {
            if (asset.kind === "image" && (item.tex === asset.id || (url && item.url && sameAsset(item.url, url)))) {
                push(t("ui.refNodePlace", { scene: sceneName, node: nodeName, place: item.name?.trim() || t("label.shaderMap") }));
            }
        }
    }
    return lines;
}

export function stripSceneAsset(scene: SceneData, asset: SceneAsset): void {
    const url = asset.url?.trim() ?? "";
    if (asset.kind === "shader" && (scene.envRef === asset.id || (url && scene.envUrl && sameAsset(scene.envUrl, url)))) {
        delete scene.envRef;
        delete scene.envUrl;
        delete scene.env;
    }
    if (scene.envMaps) {
        for (const item of scene.envMaps) {
            if (asset.kind === "image" && (item.tex === asset.id || (url && item.url && sameAsset(item.url, url)))) {
                delete item.tex;
                delete item.url;
            }
        }
    }
    if (asset.kind === "image" && url && scene.textures) scene.textures = scene.textures.filter((item) => !sameAsset(item.url, url));
    for (const node of scene.nodes) {
        if (node.asset === asset.id || (url && node.url && sameAsset(node.url, url) && (asset.kind === "image" || asset.kind === "model"))) {
            node.url = "";
            delete node.asset;
        }
        if (asset.kind === "image" && (node.far === asset.id || (url && node.farUrl && sameAsset(node.farUrl, url)))) {
            delete node.far;
            delete node.farUrl;
        }
        if (asset.kind === "shader" && (node.shaderRef === asset.id || (url && node.shaderUrl && sameAsset(node.shaderUrl, url)))) {
            delete node.shaderRef;
            delete node.shaderUrl;
            delete node.shader;
        }
        if (asset.kind === "script" && node.script === asset.id) {
            delete node.script;
            delete node.scriptSource;
            delete node.scriptMaps;
        }
        if (!node.maps) continue;
        for (const item of node.maps) {
            if (asset.kind === "image" && (item.tex === asset.id || (url && item.url && sameAsset(item.url, url)))) {
                delete item.tex;
                delete item.url;
            }
        }
    }
}

export function sceneRefLines(scene: SceneData, url: string, sceneName: string): string[] {
    const lines: string[] = [];
    const push = (line: string) => {
        if (!lines.includes(line)) lines.push(line);
    };
    if (scene.envUrl && sameAsset(scene.envUrl, url)) push(t("ui.refPlace", { scene: sceneName, place: t("ui.envShader") }));
    for (const item of scene.envMaps ?? []) {
        if (item.url && sameAsset(item.url, url)) {
            push(t("ui.refPlace", { scene: sceneName, place: item.name?.trim() || t("label.envMap") }));
        }
    }
    for (const node of scene.nodes) {
        const nodeName = nodeTitle(node);
        if (node.url && sameAsset(node.url, url)) {
            push(t("ui.refNodePlace", { scene: sceneName, node: nodeName, place: kindLabel(node.kind) }));
        }
        if (node.farUrl && sameAsset(node.farUrl, url)) {
            push(t("ui.refNodePlace", { scene: sceneName, node: nodeName, place: t("label.far") }));
        }
        if (node.shaderUrl && sameAsset(node.shaderUrl, url)) {
            push(t("ui.refNodePlace", { scene: sceneName, node: nodeName, place: t("ui.shaderUrl") }));
        }
        const script = node.script ? scene.assets?.find((item) => item.id === node.script) : undefined;
        if (script?.url && sameAsset(script.url, url)) {
            push(t("ui.refNodePlace", { scene: sceneName, node: nodeName, place: t("ui.assetScript") }));
        }
        for (const item of node.maps ?? []) {
            if (item.url && sameAsset(item.url, url)) {
                push(t("ui.refNodePlace", { scene: sceneName, node: nodeName, place: item.name?.trim() || t("label.shaderMap") }));
            }
        }
    }
    return lines;
}

export function sceneHasUrl(scene: SceneData, url: string): boolean {
    if (scene.envUrl && sameAsset(scene.envUrl, url)) return true;
    if (scene.envMaps?.some((item) => item.url && sameAsset(item.url, url))) return true;
    return scene.nodes.some((node) => {
        if (node.url && sameAsset(node.url, url)) return true;
        if (node.farUrl && sameAsset(node.farUrl, url)) return true;
        if (node.shaderUrl && sameAsset(node.shaderUrl, url)) return true;
        const script = node.script ? scene.assets?.find((item) => item.id === node.script) : undefined;
        if (script?.url && sameAsset(script.url, url)) return true;
        return Boolean(node.maps?.some((item) => item.url && sameAsset(item.url, url)));
    });
}

export function stripSceneUrl(scene: SceneData, url: string): void {
    if (scene.envUrl && sameAsset(scene.envUrl, url)) delete scene.envUrl;
    if (scene.envMaps) {
        for (const item of scene.envMaps) {
            if (item.url && sameAsset(item.url, url)) delete item.url;
        }
    }
    if (scene.textures) scene.textures = scene.textures.filter((item) => !sameAsset(item.url, url));
    const drop = new Set<string>();
    for (const node of scene.nodes) {
        if (node.kind === "model" && node.url && sameAsset(node.url, url)) {
            drop.add(node.id);
            continue;
        }
        if (node.url && sameAsset(node.url, url)) node.url = "";
        if (node.farUrl && sameAsset(node.farUrl, url)) delete node.farUrl;
        if (node.shaderUrl && sameAsset(node.shaderUrl, url)) delete node.shaderUrl;
        const script = node.script ? scene.assets?.find((item) => item.id === node.script) : undefined;
        if (script?.url && sameAsset(script.url, url)) {
            delete node.script;
            delete node.scriptSource;
            delete node.scriptMaps;
        }
        if (!node.maps) continue;
        for (const item of node.maps) {
            if (item.url && sameAsset(item.url, url)) delete item.url;
        }
    }
    if (drop.size === 0) return;
    for (const node of scene.nodes) {
        if (node.parent && drop.has(node.parent)) node.parent = scene.nodes.find((item) => item.id === node.parent)?.parent;
    }
    scene.nodes = scene.nodes.filter((node) => !drop.has(node.id));
}
