import { sameAsset } from "../../assetUrl";
import { bindSceneAssets, nameBoundAsset, readAssetName } from "../../document/assets";
import { keptScriptMaps } from "../../document/scripts";
import { t } from "../../locale";
import {
    isInlineSourceKind,
    MAX_ENV_SHADER,
    MAX_SCRIPT_URL,
    MAX_SHADER_URL,
    newGuid,
    type AssetKind,
    type SceneAsset,
    type SceneData,
    type WrapMode,
} from "../../types";
import { stripSceneAsset } from "./assetRefs";
import { done, NO, refuse, type OpResult } from "./nodeOps";

function cleanWrap(wrap: WrapMode): WrapMode {
    return wrap === "clamp" || wrap === "mirror" ? wrap : "repeat";
}

/** 资源库已整理好的场景里按 GUID 找资产。 */
function assetIn(scene: SceneData, id: string): SceneAsset | undefined {
    bindSceneAssets(scene);
    return scene.assets?.find((item) => item.id === id);
}

function writeTextureWrap(scene: SceneData, url: string, wrap: WrapMode): void {
    const list = scene.textures ? [...scene.textures] : [];
    const index = list.findIndex((item) => sameAsset(item.url, url));
    if (index >= 0) list[index] = { url, wrap };
    else list.push({ url, wrap });
    scene.textures = list;
}

/** 往资产库加一条，可以先不挂到节点上。已有同网址时沿用原来的 GUID。 */
export function addLibraryAsset(scene: SceneData, kind: AssetKind, url: string, source: string, wrap: WrapMode, name: string): OpResult {
    bindSceneAssets(scene);
    const nextUrl = url.trim().slice(0, isInlineSourceKind(kind) ? MAX_SHADER_URL : 500);
    const nextSource = isInlineSourceKind(kind) && !nextUrl ? (kind === "script" ? source : source.slice(0, MAX_ENV_SHADER)) : "";
    if (!isInlineSourceKind(kind) && !nextUrl) return NO;
    if (isInlineSourceKind(kind) && !nextUrl && !nextSource.trim()) return NO;
    const list = scene.assets ? [...scene.assets] : [];
    const found = nextUrl ? list.find((item) => item.kind === kind && Boolean(item.url && sameAsset(item.url, nextUrl))) : undefined;
    const clean = readAssetName(name);
    if (found) {
        if (clean && !found.name) found.name = clean;
        if (kind === "image") found.wrap = cleanWrap(wrap);
        scene.assets = list;
        if (kind === "image" && found.url) writeTextureWrap(scene, found.url, found.wrap ?? "repeat");
        bindSceneAssets(scene);
        return { changed: true, id: found.id };
    }
    const asset: SceneAsset = { id: newGuid(), kind };
    if (clean) asset.name = clean;
    if (nextUrl) asset.url = nextUrl;
    if (kind === "image") asset.wrap = cleanWrap(wrap);
    if (isInlineSourceKind(kind) && nextSource.trim()) asset.source = nextSource;
    list.push(asset);
    scene.assets = list;
    if (kind === "image" && nextUrl) writeTextureWrap(scene, nextUrl, asset.wrap ?? "repeat");
    bindSceneAssets(scene);
    return { changed: true, invalidate: true, id: asset.id };
}

/** 新建后给刚绑上的资产起名。选已有资产时不改原来的名字。 */
export function namePickedAsset(scene: SceneData, kind: AssetKind, url: string, source: string, name: string): OpResult {
    bindSceneAssets(scene);
    nameBoundAsset(scene, kind, url, source, name);
    return NO;
}

export function setAssetName(scene: SceneData, id: string, name: string): OpResult {
    const asset = assetIn(scene, id);
    if (!asset) return NO;
    const next = readAssetName(name);
    if ((asset.name ?? "") === next) return NO;
    if (next) asset.name = next;
    else delete asset.name;
    return done();
}

export function setAssetUrl(scene: SceneData, id: string, url: string): OpResult {
    const asset = assetIn(scene, id);
    if (!asset) return NO;
    const next = url.trim().slice(0, isInlineSourceKind(asset.kind) ? MAX_SHADER_URL : 500);
    if (!isInlineSourceKind(asset.kind) && !next) return NO;
    if ((asset.url ?? "") === next) return NO;
    const previous = asset.url ?? "";
    if (next) asset.url = next;
    else delete asset.url;
    rewriteAssetUrl(scene, asset, previous, next);
    bindSceneAssets(scene);
    return done(true);
}

export function setAssetWrap(scene: SceneData, id: string, wrap: WrapMode): OpResult {
    const asset = assetIn(scene, id);
    if (!asset || asset.kind !== "image" || !asset.url) return NO;
    const next = cleanWrap(wrap);
    if ((asset.wrap ?? "repeat") === next) return NO;
    asset.wrap = next;
    writeTextureWrap(scene, asset.url, next);
    bindSceneAssets(scene);
    return done(true);
}

export function setAssetShader(scene: SceneData, id: string, source: string): OpResult {
    const asset = assetIn(scene, id);
    if (!asset || asset.kind !== "shader") return NO;
    if (asset.url) return refuse(t("msg.shaderUrlReadonly"));
    const text = source.slice(0, MAX_ENV_SHADER);
    if (text.trim()) asset.source = text;
    else delete asset.source;
    rewriteAssetShader(scene, asset, text);
    bindSceneAssets(scene);
    const result = done(true);
    if (source.length > MAX_ENV_SHADER) result.message = t("msg.shaderTrim", { max: MAX_ENV_SHADER });
    return result;
}

export function setAssetShaderUrl(scene: SceneData, id: string, url: string): OpResult {
    return setSourceUrl(scene, id, "shader", url.trim().slice(0, MAX_SHADER_URL));
}

export function setAssetScript(scene: SceneData, id: string, source: string): OpResult {
    const asset = assetIn(scene, id);
    if (!asset || asset.kind !== "script") return NO;
    if (asset.url) return refuse(t("msg.scriptUrlReadonly"));
    if (source.trim()) asset.source = source;
    else delete asset.source;
    rewriteAssetScript(scene, asset, source);
    bindSceneAssets(scene);
    return done(true);
}

export function setAssetScriptUrl(scene: SceneData, id: string, url: string): OpResult {
    return setSourceUrl(scene, id, "script", url.trim().slice(0, MAX_SCRIPT_URL));
}

function setSourceUrl(scene: SceneData, id: string, kind: "shader" | "script", next: string): OpResult {
    const asset = assetIn(scene, id);
    if (!asset || asset.kind !== kind) return NO;
    if ((asset.url ?? "") === next) return NO;
    const previous = asset.url ?? "";
    if (next) {
        asset.url = next;
        delete asset.source;
    } else delete asset.url;
    rewriteAssetUrl(scene, asset, previous, next);
    if (!next && kind === "shader") rewriteAssetShader(scene, asset, asset.source ?? "");
    if (!next && kind === "script") rewriteAssetScript(scene, asset, asset.source ?? "");
    bindSceneAssets(scene);
    return done(true);
}

/** 从资产库删掉这条，并清空节点上的对应引用。 */
export function dropLibraryAsset(scene: SceneData, id: string): OpResult {
    const asset = assetIn(scene, id);
    if (!asset) return NO;
    stripSceneAsset(scene, asset);
    const kept = (scene.assets ?? []).filter((item) => item.id !== id);
    if (kept.length) scene.assets = kept;
    else delete scene.assets;
    bindSceneAssets(scene);
    return { changed: true, invalidate: true, message: t("msg.libraryAssetDropped") };
}

function rewriteAssetScript(scene: SceneData, asset: SceneAsset, source: string): void {
    for (const node of scene.nodes) {
        if (node.script !== asset.id) continue;
        if (source.trim()) node.scriptSource = source;
        else delete node.scriptSource;
        const kept = keptScriptMaps(source, node.scriptMaps);
        if (kept.length) node.scriptMaps = kept;
        else delete node.scriptMaps;
    }
}

function rewriteAssetShader(scene: SceneData, asset: SceneAsset, source: string): void {
    if (scene.envRef === asset.id) {
        if (source.trim()) scene.env = source;
        else delete scene.env;
    }
    for (const node of scene.nodes) {
        if (node.shaderRef !== asset.id) continue;
        if (source.trim()) node.shader = source;
        else delete node.shader;
    }
}

function rewriteAssetUrl(scene: SceneData, asset: SceneAsset, previous: string, next: string): void {
    if (asset.kind === "script") {
        for (const node of scene.nodes) {
            if (node.script !== asset.id) continue;
            if (next) delete node.scriptSource;
            else if (asset.source) node.scriptSource = asset.source;
        }
        return;
    }
    if (asset.kind === "shader") {
        if (scene.envRef === asset.id) {
            if (next) {
                scene.envUrl = next;
                delete scene.env;
            } else delete scene.envUrl;
        }
        for (const node of scene.nodes) {
            if (node.shaderRef !== asset.id) continue;
            if (next) {
                node.shaderUrl = next;
                delete node.shader;
            } else delete node.shaderUrl;
        }
        return;
    }
    for (const node of scene.nodes) {
        if (node.asset === asset.id) node.url = next;
        if (node.far === asset.id) {
            if (next) node.farUrl = next;
            else delete node.farUrl;
        }
        for (const item of node.maps ?? []) {
            if (item.tex === asset.id) item.url = next;
        }
    }
    for (const item of scene.envMaps ?? []) {
        if (item.tex === asset.id) item.url = next;
    }
    if (previous && scene.textures) {
        scene.textures = scene.textures.map((item) => sameAsset(item.url, previous) ? { ...item, url: next } : item).filter((item) => item.url);
    }
}
