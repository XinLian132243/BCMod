import { sameAsset } from "../../assetUrl";
import { bindSceneAssets } from "../../document/assets";
import type { SceneData, WrapMode } from "../../types";
import { favoriteFromScene, favoriteScene, saveFavorite, type Favorite, type FavoriteError } from "../favorites";
import type { EditorActions } from "../panel";
import * as assetOps from "./assetOps";
import * as library from "./libraryOps";
import * as nodeOps from "./nodeOps";
import { sceneAssetRefLines } from "./assetRefs";
import { NO, type OpResult } from "./nodeOps";

/**
 * 收藏夹里正在看的一条。所有编辑只改内存里的工作副本，点保存才写回本地存储。
 * 没有撤销、三维预览和场景级操作。
 */
export class FavoriteSource {
    /** 已保存的版本。添加到场景用它。 */
    saved: Favorite | null = null;
    scene: SceneData | null = null;
    selected: string | null = null;
    dirty = false;
    revision = 0;

    constructor(private readonly onChange: () => void, private readonly message: (text: string) => void) {}

    open(item: Favorite): void {
        this.saved = item;
        this.scene = favoriteScene(item);
        bindSceneAssets(this.scene);
        this.selected = this.scene.nodes[0]?.id ?? null;
        this.dirty = false;
        this.revision += 1;
    }

    close(): void {
        this.saved = null;
        this.scene = null;
        this.selected = null;
        this.dirty = false;
        this.revision += 1;
    }

    discard(): void {
        const keep = this.selected;
        if (!this.saved) return;
        this.open(this.saved);
        if (keep && this.scene?.nodes.some((node) => node.id === keep)) this.selected = keep;
        this.onChange();
    }

    /** 写进本地存储，重算哈希和保存时间。失败时工作副本保留。 */
    save(name?: string): FavoriteError | "empty" | null {
        if (!this.saved || !this.scene) return null;
        const next = favoriteFromScene({ ...this.saved, name: name ?? this.saved.name }, this.scene);
        if (!next) return "empty";
        const error = saveFavorite(next);
        if (error) return error;
        this.saved = next;
        this.dirty = false;
        this.revision += 1;
        this.onChange();
        return null;
    }

    select(id: string | null): void {
        if (!id || !this.scene?.nodes.some((node) => node.id === id)) return;
        this.selected = id;
        this.revision += 1;
        this.onChange();
    }

    private run(op: (scene: SceneData) => OpResult): OpResult {
        if (!this.scene) return NO;
        const result = op(this.scene);
        if (result.message) this.message(result.message);
        if (!result.changed) return result;
        this.dirty = true;
        this.revision += 1;
        this.onChange();
        return result;
    }

    private setTexture(url: string, wrap: WrapMode): void {
        const clean = url.trim().slice(0, 500);
        if (!clean) return;
        this.run((scene) => {
            const list = scene.textures ? [...scene.textures] : [];
            const index = list.findIndex((item) => sameAsset(item.url, clean));
            const next = { url: clean, wrap: wrap === "clamp" || wrap === "mirror" ? wrap : "repeat" as WrapMode };
            if (index >= 0 && list[index]!.wrap === next.wrap) return NO;
            if (index >= 0) list[index] = next;
            else list.push(next);
            scene.textures = list;
            bindSceneAssets(scene);
            return { changed: true };
        });
    }

    actions(): EditorActions {
        const run = (op: (scene: SceneData) => OpResult) => {
            this.run(op);
        };
        return {
            ...noopActions(),
            select: (id) => this.select(id),
            setRole: (id, role) => run((s) => nodeOps.setRole(s, id, role)),
            setShape: (id, shape) => run((s) => nodeOps.setShape(s, id, shape)),
            setMaterial: (id, material) => run((s) => nodeOps.setMaterial(s, id, material)),
            setLight: (id, light, color, intensity, distance, angle) => run((s) => nodeOps.setLight(s, id, light, color, intensity, distance, angle)),
            setUrl: (id, url, name) => run((s) => nodeOps.setUrl(s, id, url, name)),
            setTransform: (id, part, axis, value) => run((s) => nodeOps.setTransform(s, id, part, axis, value)),
            setName: (id, name) => run((s) => nodeOps.setName(s, id, name)),
            closeFront: (id, closed) => run((s) => nodeOps.closeFront(s, id, closed)),
            setFrontColor: (id, color) => run((s) => nodeOps.setFrontColor(s, id, color)),
            setRoomScale: (id, roomScale) => run((s) => nodeOps.setRoomScale(s, id, roomScale)),
            setFar: (id, url, name) => run((s) => nodeOps.setFar(s, id, url, name)),
            setFarDistance: (id, distance) => run((s) => nodeOps.setFarDistance(s, id, distance)),
            setFacing: (id, facing) => run((s) => nodeOps.setFacing(s, id, facing)),
            setTextLook: (id, look) => run((s) => nodeOps.setTextLook(s, id, look)),
            setMaterialType: (id, type) => run((s) => assetOps.setMaterialType(s, id, type)),
            setPostScope: (id, scope) => run((s) => assetOps.setPostScope(s, id, scope)),
            setShader: (id, source) => run((s) => assetOps.setShader(s, id, source)),
            setShaderUrl: (id, url) => run((s) => assetOps.setShaderUrl(s, id, url)),
            bindNodeShader: (id, url, source, name, assetId) => run((s) => assetOps.bindNodeShader(s, id, url, source, name, assetId)),
            setShaderMaps: (id, maps) => run((s) => assetOps.setShaderMaps(s, id, maps)),
            bindNodeScript: (id, url, source, name, assetId) => run((s) => assetOps.bindNodeScript(s, id, url, source, name, assetId)),
            setScriptMaps: (id, maps) => run((s) => assetOps.setScriptMaps(s, id, maps)),
            setTexture: (url, wrap) => this.setTexture(url, wrap),
            namePickedAsset: (kind, url, source, name) => run((s) => library.namePickedAsset(s, kind, url, source, name)),
            addLibraryAsset: (kind, url, source, wrap, name) => this.run((s) => library.addLibraryAsset(s, kind, url, source, wrap, name)).id ?? "",
            setAssetUrl: (id, url) => run((s) => library.setAssetUrl(s, id, url)),
            setAssetWrap: (id, wrap) => run((s) => library.setAssetWrap(s, id, wrap)),
            setAssetShader: (id, source) => run((s) => library.setAssetShader(s, id, source)),
            setAssetShaderUrl: (id, url) => run((s) => library.setAssetShaderUrl(s, id, url)),
            setAssetScript: (id, source) => run((s) => library.setAssetScript(s, id, source)),
            setAssetScriptUrl: (id, url) => run((s) => library.setAssetScriptUrl(s, id, url)),
            setAssetName: (id, name) => run((s) => library.setAssetName(s, id, name)),
            dropLibraryAsset: (id) => run((s) => library.dropLibraryAsset(s, id)),
            libraryAssetRefs: (id) => {
                const asset = this.scene?.assets?.find((item) => item.id === id);
                return asset && this.scene ? sceneAssetRefLines(this.scene, asset, this.saved?.name ?? "") : [];
            },
        };
    }
}

/**
 * 把每个动作转给 pick() 当时返回的那一份。房间编辑和个人编辑来回切换时，面板拿着同一份对象不用重建。
 * 按 noopActions 的键逐个列出，加了新动作这里不用改。
 */
export function activeActions(pick: () => EditorActions): EditorActions {
    const out = {} as Record<string, unknown>;
    for (const key of Object.keys(noopActions()) as (keyof EditorActions)[]) {
        out[key] = (...args: unknown[]) => (pick()[key] as (...items: unknown[]) => unknown)(...args);
    }
    return out as unknown as EditorActions;
}

/** 什么也不做的一份动作。各数据源只覆盖自己支持的。 */
export function noopActions(): EditorActions {
    const noop = () => undefined;
    return {
        toggleEdit: noop, save: noop, toggleClassic: noop, select: noop,
        addImage: noop, addModel: noop, addRoom: noop, addSky: noop, addMesh: noop, addLight: noop, addSheet: noop, addText: noop, addPost: noop,
        reconfigureRoom: noop, markBlocks: noop,
        setRole: noop, setShape: noop, setMaterial: noop, setLight: noop, setUrl: noop, setTransform: noop, setName: noop,
        closeFront: noop, setFrontColor: noop, setMode: noop, setSceneMode: noop, setFixedPitch: noop, setFov: noop,
        setRoomScale: noop, setFar: noop, setFarDistance: noop, finishSetup: noop, placeSetupFixed: noop, placeSetupBox: noop, remove: noop, moveNode: noop,
        placeSpawn: noop, clearSpawn: noop, resetLineup: noop, setFacing: noop, replaceScene: noop, deleteScene: noop,
        selectScene: noop, addScene: noop, addSampleScene: () => false, setMainScene: noop, setSceneName: noop, setSceneUrl: noop, removeSceneSlot: noop,
        setEnv: noop, setEnvUrl: noop, setTexture: noop,
        setAssetUrl: noop, setAssetWrap: noop, setAssetShader: noop, setAssetShaderUrl: noop, setAssetName: noop,
        libraryAssetRefs: () => [], dropLibraryAsset: noop, namePickedAsset: noop, addLibraryAsset: () => "",
        setEnvMaps: noop, setMaterialType: noop, setPostScope: noop, setShader: noop, setShaderUrl: noop, bindNodeShader: noop, bindEnvShader: noop,
        setShaderMaps: noop, bindNodeScript: noop, setScriptMaps: noop, setAssetScript: noop, setAssetScriptUrl: noop,
        setTextLook: noop, setSharePerm: noop, setShareKind: noop, setShareLibrary: noop, setShareScripts: noop, setBindMove: noop,
        undo: noop, redo: noop, retryAsset: noop, deleteAsset: noop, assetRefs: () => [],
        groupProblem: () => null, addGroup: () => false,
    };
}
