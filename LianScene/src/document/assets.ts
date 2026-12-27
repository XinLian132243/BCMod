import { sameAsset } from "../assetUrl";
import { isGuid, isInlineSourceKind, MAX_ASSET_NAME, MAX_ENV_SHADER, MAX_SCRIPT_URL, newGuid, type AssetKind, type SceneAsset, type SceneData, type SceneNode, type ShaderParam, type WrapMode } from "../types";

const GUID_MAX = 40;

export function readGuid(value: unknown): string {
    if (typeof value !== "string") return "";
    return value.trim().slice(0, GUID_MAX);
}

export function parseAssets(value: unknown): SceneAsset[] {
    if (!Array.isArray(value)) return [];
    const list: SceneAsset[] = [];
    const seen = new Set<string>();
    for (const item of value) {
        if (!item || typeof item !== "object" || Array.isArray(item)) continue;
        const raw = item as Record<string, unknown>;
        const id = readGuid(raw.id);
        if (!id || !isGuid(id) || seen.has(id)) continue;
        const kind = raw.kind === "model" || raw.kind === "shader" || raw.kind === "image" || raw.kind === "script" ? raw.kind : null;
        if (!kind) continue;
        const asset: SceneAsset = { id, kind };
        if (typeof raw.name === "string") {
            const name = raw.name.trim().slice(0, MAX_ASSET_NAME);
            if (name) asset.name = name;
        }
        if (typeof raw.url === "string" && raw.url.trim()) asset.url = raw.url.trim().slice(0, 500);
        if (kind === "image") asset.wrap = raw.wrap === "clamp" || raw.wrap === "mirror" ? raw.wrap : "repeat";
        if ((kind === "shader" || kind === "script") && typeof raw.source === "string" && raw.source.trim() && !asset.url) {
            asset.source = kind === "script" ? raw.source : raw.source.slice(0, MAX_ENV_SHADER);
        }
        if (!isInlineSourceKind(kind) && !asset.url) continue;
        if (isInlineSourceKind(kind) && !asset.url && !asset.source) continue;
        seen.add(id);
        list.push(asset);
    }
    return list;
}

function assetOf(assets: SceneAsset[], id: string | undefined): SceneAsset | undefined {
    if (!id) return undefined;
    return assets.find((item) => item.id === id);
}

function wrapOf(scene: SceneData, url: string): WrapMode {
    const saved = scene.textures?.find((item) => sameAsset(item.url, url));
    return saved?.wrap ?? "repeat";
}

function reuseAsset(
    assets: SceneAsset[],
    kind: SceneAsset["kind"],
    url: string,
    source: string | undefined,
    previous: SceneAsset[],
): SceneAsset {
    const found = assets.find((item) => {
        if (item.kind !== kind) return false;
        if (url) return Boolean(item.url && sameAsset(item.url, url));
        return Boolean(source && item.source === source);
    });
    if (found) return found;
    const kept = previous.find((item) => {
        if (item.kind !== kind) return false;
        if (url) return Boolean(item.url && sameAsset(item.url, url));
        return Boolean(source && item.source === source);
    });
    const asset: SceneAsset = { id: kept?.id ?? newGuid(), kind };
    if (kept?.name) asset.name = kept.name;
    if (url) asset.url = url;
    if (kind === "image") asset.wrap = kept?.wrap ?? "repeat";
    if (isInlineSourceKind(kind) && source && !url) asset.source = source;
    assets.push(asset);
    return asset;
}

function cloneAsset(kept: SceneAsset): SceneAsset {
    const asset: SceneAsset = { id: kept.id, kind: kept.kind };
    if (kept.name) asset.name = kept.name;
    if (kept.url) asset.url = kept.url;
    if (kept.kind === "image") asset.wrap = kept.wrap ?? "repeat";
    if (isInlineSourceKind(kept.kind) && kept.source && !kept.url) asset.source = kept.source;
    return asset;
}

function keepById(assets: SceneAsset[], previous: SceneAsset[], id: string | undefined, kind: SceneAsset["kind"]): SceneAsset | undefined {
    if (!id) return undefined;
    const live = assets.find((item) => item.id === id && item.kind === kind);
    if (live) return live;
    const kept = previous.find((item) => item.id === id && item.kind === kind);
    if (!kept) return undefined;
    const asset = cloneAsset(kept);
    assets.push(asset);
    return asset;
}

function createInline(assets: SceneAsset[], kind: "shader" | "script", source: string): SceneAsset {
    const asset: SceneAsset = { id: newGuid(), kind, source };
    assets.push(asset);
    return asset;
}

export function readAssetName(value: string | undefined): string {
    return (value ?? "").trim().slice(0, MAX_ASSET_NAME);
}

/** 新建后把名字写到刚绑上的那条资产。选已有资产时不要改原来的名字。 */
export function nameBoundAsset(scene: SceneData, kind: AssetKind, url: string, source: string | undefined, name: string): void {
    const clean = readAssetName(name);
    if (!clean) return;
    const asset = (scene.assets ?? []).find((item) => {
        if (item.kind !== kind) return false;
        if (url) return Boolean(item.url && sameAsset(item.url, url));
        return Boolean(source && item.source === source);
    });
    if (asset) asset.name = clean;
}

export function nameAsset(scene: SceneData, id: string, name: string): void {
    const clean = readAssetName(name);
    if (!clean) return;
    const asset = (scene.assets ?? []).find((item) => item.id === id);
    if (asset) asset.name = clean;
}

function keepGuid(id: string, used: Set<string>): string {
    if (isGuid(id) && !used.has(id)) {
        used.add(id);
        return id;
    }
    let next = newGuid();
    while (used.has(next)) next = newGuid();
    used.add(next);
    return next;
}

/** 把资源库解开到节点和参数上，渲染和编辑继续按网址工作。 */
export function hydrateScene(scene: SceneData): SceneData {
    const assets = scene.assets ?? [];
    if (scene.envRef) {
        const shader = assetOf(assets, scene.envRef);
        if (shader?.url) scene.envUrl = shader.url;
        else if (shader?.source) scene.env = shader.source;
    }
    scene.envMaps = hydrateParams(scene.envMaps, assets);
    const textures = assets.filter((item) => item.kind === "image" && item.url).map((item) => ({
        url: item.url!,
        wrap: item.wrap ?? "repeat",
    }));
    if (textures.length) scene.textures = textures;
    for (const node of scene.nodes) hydrateNode(node, assets);
    return scene;
}

function hydrateNode(node: SceneNode, assets: SceneAsset[]): void {
    if (node.asset) {
        const asset = assetOf(assets, node.asset);
        if (asset?.url) node.url = asset.url;
    }
    if (node.far) {
        const asset = assetOf(assets, node.far);
        if (asset?.url) node.farUrl = asset.url;
    }
    if (node.shaderRef) {
        const asset = assetOf(assets, node.shaderRef);
        if (asset?.url) node.shaderUrl = asset.url;
        else if (asset?.source) node.shader = asset.source;
    }
    if (node.script) {
        const asset = assetOf(assets, node.script);
        if (asset?.kind === "script" && asset.source && !asset.url) node.scriptSource = asset.source;
        else if (!asset || asset.kind !== "script") {
            delete node.script;
            delete node.scriptSource;
        }
    }
    node.maps = hydrateParams(node.maps, assets);
}

function hydrateParams(params: ShaderParam[] | undefined, assets: SceneAsset[]): ShaderParam[] | undefined {
    if (!params) return params;
    for (const item of params) {
        if (!item.tex) continue;
        const asset = assetOf(assets, item.tex);
        if (asset?.url) item.url = asset.url;
    }
    return params;
}

/**
 * 按当前网址重建资源库，节点写回 GUID。
 * 同一网址共用一条资源；编辑过程中尽量沿用原来的 GUID。
 * 库里尚未被节点引用的资产也保留，方便先新建再引用。
 * 不改节点 id，保存时再换成 GUID。
 */
export function bindSceneAssets(scene: SceneData): SceneData {
    const previous = scene.assets ?? [];
    const assets: SceneAsset[] = [];
    if (scene.envRef || scene.envUrl?.trim() || scene.env?.trim()) {
        const kept = keepById(assets, previous, scene.envRef, "shader");
        if (kept) {
            const url = scene.envUrl?.trim() ?? "";
            if (url) {
                kept.url = url;
                delete kept.source;
            } else if (scene.env?.trim()) {
                kept.source = scene.env;
                delete kept.url;
            }
            scene.envRef = kept.id;
        } else if (scene.envUrl?.trim()) {
            scene.envRef = reuseAsset(assets, "shader", scene.envUrl.trim(), undefined, previous).id;
        } else if (scene.env?.trim()) {
            scene.envRef = createInline(assets, "shader", scene.env).id;
        } else delete scene.envRef;
    } else delete scene.envRef;
    scene.envMaps = packParams(scene.envMaps, assets, previous);
    hydrateParams(scene.envMaps, assets);
    for (const node of scene.nodes) bindNode(node, assets, previous);
    for (const kept of previous) {
        if (assets.some((item) => item.id === kept.id)) continue;
        if (!isInlineSourceKind(kept.kind) && !kept.url) continue;
        if (isInlineSourceKind(kept.kind) && !kept.url && !kept.source) continue;
        if (kept.url) reuseAsset(assets, kept.kind, kept.url.trim(), undefined, previous);
        else assets.push(cloneAsset(kept));
    }
    for (const asset of assets) {
        if (asset.kind !== "image" || !asset.url) continue;
        const kept = previous.find((item) => item.id === asset.id && item.kind === "image");
        asset.wrap = kept?.wrap ?? wrapOf(scene, asset.url);
    }
    if (assets.length) scene.assets = assets;
    else delete scene.assets;
    return hydrateScene(scene);
}

function bindNode(node: SceneNode, assets: SceneAsset[], previous: SceneAsset[]): void {
    const url = node.url.trim();
    if (url) node.asset = reuseAsset(assets, node.kind === "model" ? "model" : "image", url, undefined, previous).id;
    else delete node.asset;
    const far = node.farUrl?.trim() ?? "";
    if (far) node.far = reuseAsset(assets, "image", far, undefined, previous).id;
    else delete node.far;
    const shaderUrl = node.shaderUrl?.trim() ?? "";
    const shaderSource = node.shader?.trim() ?? "";
    if (node.shaderRef || shaderUrl || shaderSource) {
        const kept = keepById(assets, previous, node.shaderRef, "shader");
        if (kept) {
            if (shaderUrl) {
                kept.url = shaderUrl;
                delete kept.source;
            } else if (shaderSource) {
                kept.source = shaderSource;
                delete kept.url;
            }
            node.shaderRef = kept.id;
        } else if (shaderUrl) {
            node.shaderRef = reuseAsset(assets, "shader", shaderUrl, undefined, previous).id;
        } else if (shaderSource) {
            node.shaderRef = createInline(assets, "shader", shaderSource).id;
        } else delete node.shaderRef;
    } else delete node.shaderRef;
    if (node.script) {
        const kept = keepById(assets, previous, node.script, "script");
        if (kept) {
            if (kept.url) delete node.scriptSource;
            else if (node.scriptSource?.trim()) kept.source = node.scriptSource;
            node.script = kept.id;
        } else delete node.script;
    }
    node.maps = packParams(node.maps, assets, previous);
    hydrateParams(node.maps, assets);
}

/** 从当前网址和着色器收成资源库，节点只留 GUID。同一网址共用一条资源。 */
export function packSceneGraph(scene: SceneData): SceneData {
    const next = JSON.parse(JSON.stringify(scene)) as SceneData;
    bindSceneAssets(next);
    const used = new Set<string>();
    const idMap = new Map<string, string>();
    for (const node of next.nodes) {
        const id = keepGuid(node.id, used);
        idMap.set(node.id, id);
        node.id = id;
    }
    for (const node of next.nodes) {
        if (node.parent) node.parent = idMap.get(node.parent) ?? node.parent;
        delete (node as { url?: string }).url;
        delete node.farUrl;
        delete node.shader;
        delete node.shaderUrl;
        delete node.scriptSource;
        if (node.maps) {
            for (const item of node.maps) delete item.url;
            if (node.maps.length === 0) delete node.maps;
        }
    }
    delete next.env;
    delete next.envUrl;
    if (next.envMaps) {
        for (const item of next.envMaps) delete item.url;
        if (next.envMaps.length === 0) delete next.envMaps;
    }
    delete next.textures;
    next.assets = next.assets ?? [];
    return next;
}

function packParams(params: ShaderParam[] | undefined, assets: SceneAsset[], previous: SceneAsset[]): ShaderParam[] | undefined {
    if (!params) return params;
    for (const item of params) {
        const url = item.url?.trim() ?? "";
        if (url) item.tex = reuseAsset(assets, "image", url, undefined, previous).id;
        else delete item.tex;
    }
    return params;
}

export function assetUrl(scene: SceneData, id: string | undefined): string {
    if (!id) return "";
    return scene.assets?.find((item) => item.id === id)?.url?.trim() ?? "";
}

/** 场景里真正用到的资产编号。环境着色器、远景、脚本和贴图都算。 */
export function usedAssetIds(scene: SceneData): Set<string> {
    const used = new Set<string>();
    const add = (id: string | undefined) => {
        if (id) used.add(id);
    };
    add(scene.envRef);
    for (const item of scene.envMaps ?? []) add(item.tex);
    for (const node of scene.nodes) {
        add(node.asset);
        add(node.far);
        add(node.shaderRef);
        add(node.script);
        for (const item of node.maps ?? []) add(item.tex);
    }
    return used;
}

/** 库里有、但没有任何节点或场景设置引用的资产。 */
export function unusedAssets(scene: SceneData): SceneAsset[] {
    const used = usedAssetIds(scene);
    return (scene.assets ?? []).filter((item) => !used.has(item.id));
}

/** 删掉未引用的资产。返回删了几条。 */
export function dropUnusedAssets(scene: SceneData): number {
    const unused = unusedAssets(scene);
    if (!unused.length) return 0;
    const drop = new Set(unused.map((item) => item.id));
    scene.assets = (scene.assets ?? []).filter((item) => !drop.has(item.id));
    return unused.length;
}

/** 这份场景资源库里要下载的网址。同一地址只列一次。 */
export function sceneAssetUrls(scene: SceneData, kind?: AssetKind): { url: string; kind: AssetKind; label: string }[] {
    const items: { url: string; kind: AssetKind; label: string }[] = [];
    for (const asset of scene.assets ?? []) {
        const url = asset.url?.trim();
        if (!url) continue;
        if (kind && asset.kind !== kind) continue;
        if (items.some((item) => item.kind === asset.kind && sameAsset(item.url, url))) continue;
        items.push({ url, kind: asset.kind, label: url });
    }
    return items;
}
