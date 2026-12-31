import { sameAsset } from "../../assetUrl";
import { bindSceneAssets, nameAsset } from "../../document/assets";
import { keptScriptMaps } from "../../document/scripts";
import { t } from "../../locale";
import { isPostExample, POST_DEFAULTS } from "../../scene/postPass";
import { BACKDROP_FRAGMENT } from "../../scene/roomBox";
import { ENV_RESERVED, keptParams, reservedFor } from "../../scene/shaderPlate";
import {
    isEntityKind,
    MAX_ENV_SHADER,
    MAX_SCRIPT_URL,
    MAX_SHADER_URL,
    newGuid,
    type MaterialType,
    type SceneAsset,
    type SceneData,
    type SceneNode,
    type ScriptParam,
    type ShaderParam,
    postScopeOf,
    type PostScope,
} from "../../types";
import { assignParams, shadable, withDefaults } from "../params";
import { done, NO, nodeIn, refuse, type OpResult } from "./nodeOps";

export function setMaterialType(scene: SceneData, id: string, type: MaterialType): OpResult {
    const node = nodeIn(scene, id);
    if (!node || !shadable(node.kind) || node.materialType === type) return NO;
    node.materialType = type;
    if (type === "shader" && (node.kind === "fixedRoom" || node.kind === "sheet") && !node.shader?.trim() && !node.shaderUrl) {
        node.shader = BACKDROP_FRAGMENT;
        bindSceneAssets(scene);
    }
    return done();
}

/** 后处理染哪一层。all 不写进存档，省几个字节。 */
export function setPostScope(scene: SceneData, id: string, scope: PostScope): OpResult {
    const node = nodeIn(scene, id);
    if (!node || node.kind !== "post" || postScopeOf(node.postScope) === scope) return NO;
    if (scope === "all") delete node.postScope;
    else node.postScope = scope;
    return done();
}

/** 选已有着色器用原来的 GUID。新建内嵌源码时另开一条，不按正文合并。 */
function linkShader(scene: SceneData, assetId: string | undefined, url: string, source: string): string | undefined {
    const list = scene.assets ? [...scene.assets] : [];
    const found = assetId
        ? list.find((item) => item.id === assetId && item.kind === "shader")
        : url ? list.find((item) => item.kind === "shader" && item.url && sameAsset(item.url, url)) : undefined;
    if (found) {
        scene.assets = list;
        return found.id;
    }
    if (!url && !source.trim()) return undefined;
    const asset: SceneAsset = { id: newGuid(), kind: "shader" };
    if (url) asset.url = url;
    else asset.source = source;
    list.push(asset);
    scene.assets = list;
    return asset.id;
}

function shaderParams(node: SceneNode, text: string): void {
    let params = keptParams(text, node.maps, reservedFor(node.kind));
    if (node.kind === "post" && text && isPostExample(text)) params = withDefaults(params, POST_DEFAULTS);
    const next = assignParams(params);
    if (next) node.maps = next;
    else delete node.maps;
}

export function bindNodeShader(scene: SceneData, id: string, url: string, source: string, name?: string, assetId?: string): OpResult {
    const node = nodeIn(scene, id);
    if (!node || !shadable(node.kind)) return NO;
    const nextUrl = url.trim().slice(0, MAX_SHADER_URL);
    const text = source.slice(0, MAX_ENV_SHADER);
    bindSceneAssets(scene);
    const linked = linkShader(scene, assetId, nextUrl, text);
    if (linked) node.shaderRef = linked;
    else delete node.shaderRef;
    delete node.shaderUrl;
    delete node.shader;
    if (nextUrl) node.shaderUrl = nextUrl;
    else if (text.trim()) node.shader = text;
    if (!nextUrl) shaderParams(node, text);
    bindSceneAssets(scene);
    if (name && node.shaderRef) nameAsset(scene, node.shaderRef, name);
    return done(true);
}

/** 只改正文，不换资产。网址着色器只读。 */
export function setShader(scene: SceneData, id: string, source: string): OpResult {
    const node = nodeIn(scene, id);
    if (!node || !shadable(node.kind)) return NO;
    if (node.shaderUrl) return refuse(t("msg.shaderUrlReadonly"));
    const text = source.slice(0, MAX_ENV_SHADER);
    if (text.trim()) node.shader = text;
    else delete node.shader;
    shaderParams(node, node.shader ?? "");
    bindSceneAssets(scene);
    const result = done();
    if (source.length > MAX_ENV_SHADER) result.message = t("msg.shaderTrim", { max: MAX_ENV_SHADER });
    return result;
}

export function setShaderUrl(scene: SceneData, id: string, url: string): OpResult {
    const node = nodeIn(scene, id);
    if (!node || !shadable(node.kind)) return NO;
    const next = url.trim().slice(0, MAX_SHADER_URL);
    if ((node.shaderUrl ?? "") === next) return NO;
    if (next) {
        node.shaderUrl = next;
        delete node.shader;
    } else delete node.shaderUrl;
    bindSceneAssets(scene);
    return done(true);
}

export function setShaderMaps(scene: SceneData, id: string, maps: ShaderParam[]): OpResult {
    const node = nodeIn(scene, id);
    if (!node || !shadable(node.kind)) return NO;
    const next = assignParams(maps);
    if (next) node.maps = next;
    else delete node.maps;
    bindSceneAssets(scene);
    return done();
}

export function bindNodeScript(scene: SceneData, id: string, url: string, source: string, name?: string, assetId?: string): OpResult {
    const node = nodeIn(scene, id);
    if (!node || !isEntityKind(node.kind)) return NO;
    const nextUrl = url.trim().slice(0, MAX_SCRIPT_URL);
    bindSceneAssets(scene);
    if (!assetId && !nextUrl && !source.trim()) {
        delete node.script;
        delete node.scriptSource;
        delete node.scriptMaps;
        bindSceneAssets(scene);
        return done(true);
    }
    const list = scene.assets ? [...scene.assets] : [];
    const found = assetId
        ? list.find((item) => item.id === assetId && item.kind === "script")
        : nextUrl ? list.find((item) => item.kind === "script" && item.url && sameAsset(item.url, nextUrl)) : undefined;
    const asset = found ?? { id: newGuid(), kind: "script" as const };
    if (!found) {
        if (nextUrl) asset.url = nextUrl;
        else asset.source = source;
        list.push(asset);
    }
    scene.assets = list;
    node.script = asset.id;
    if (asset.url) delete node.scriptSource;
    else node.scriptSource = asset.source ?? source;
    const kept = keptScriptMaps(node.scriptSource ?? "", node.scriptMaps);
    if (kept.length) node.scriptMaps = kept;
    else delete node.scriptMaps;
    bindSceneAssets(scene);
    if (name && !found) nameAsset(scene, asset.id, name);
    return done(true);
}

export function setScriptMaps(scene: SceneData, id: string, maps: ScriptParam[]): OpResult {
    const node = nodeIn(scene, id);
    if (!node || !isEntityKind(node.kind)) return NO;
    if (maps.length) node.scriptMaps = maps;
    else delete node.scriptMaps;
    return done();
}

export function bindEnvShader(scene: SceneData, url: string, source: string, name?: string, assetId?: string): OpResult {
    const nextUrl = url.trim().slice(0, MAX_SHADER_URL);
    const text = source.slice(0, MAX_ENV_SHADER);
    bindSceneAssets(scene);
    const linked = linkShader(scene, assetId, nextUrl, text);
    if (linked) scene.envRef = linked;
    else delete scene.envRef;
    delete scene.envUrl;
    delete scene.env;
    if (nextUrl) scene.envUrl = nextUrl;
    else if (text.trim()) scene.env = text;
    if (!nextUrl) {
        const envMaps = assignParams(keptParams(text, scene.envMaps, ENV_RESERVED));
        if (envMaps) scene.envMaps = envMaps;
        else delete scene.envMaps;
    }
    bindSceneAssets(scene);
    if (name && scene.envRef) nameAsset(scene, scene.envRef, name);
    return done(true);
}
