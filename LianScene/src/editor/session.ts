import type { EditorActions } from "./panel";
import { SPAWN_ID } from "./panel";
import { EditHistory, snapshotOf, type EditSnapshot } from "./history";
import type { JsonLibrary } from "../download/jsonLibrary";
import type { TextLibrary } from "../download/textLibrary";
import { bindSceneAssets, nameAsset, nameBoundAsset, readAssetName } from "../document/assets";
import { packRoomBook, slotOf, cloneBook } from "../document/book";
import { cloneScene, moveNodeInScene, newLight, newMesh, newNode, newPost, newText, nextNodeName, sceneKey, spawnTransform } from "../document/nodes";
import { mergeRoomEditScene, parseOwnedId } from "../document/mergeScene";
import { keptScriptMaps } from "../document/scripts";
import { ShaderResolveCache } from "../document/shaders";
import { readPose, writeLocalPose } from "../sync/pose";
import { assignParams, shadable, withDefaults } from "./params";
import { editBlocks, editCorners, editFarWall } from "./corners";
import { BACKDROP_FRAGMENT, type RoomMark } from "../scene/roomBox";
import { modeOf, keepsKind, sceneModeOf } from "../scene/modes";
import { SceneWorld } from "../scene/world";
import { sameAsset } from "../assetUrl";
import { clampFarDistance, DEFAULT_FAR_DISTANCE, DEFAULT_FIXED_PITCH, DEFAULT_FOV, emptyScene, emptySlot, FIXED_PITCH_MAX, FIXED_PITCH_MIN, FOV_MAX, FOV_MIN, MAX_ENV_SHADER, MAX_LIGHTS, MAX_NODES, MAX_SCENE_NAME, MAX_SCENE_URL, MAX_SCENES, MAX_SCRIPT_URL, MAX_SHADER_URL, clampRoomScale, defaultCorners, isEntityKind, isInlineSourceKind, isLockedBackdrop, isRoomKind, newGuid, type AssetKind, type ImageFacing, type ImageRect, type LightType, type MaterialType, type MeshMaterial, type MeshShape, type NodeRole, type RoomBook, type SceneAsset, type SceneData, type SceneMode, type SceneNode, type ScenePose, type SceneSlot, type SceneSpawn, type ScriptParam, type ShaderParam, type TextLook, type WrapMode } from "../types";
import { normalizeTextLook } from "../scene/textPlate";
import { kindLabel, t } from "../locale";
import { isPostExample, POST_DEFAULTS } from "../scene/postPass";
import { ENV_RESERVED, keptParams, reservedFor } from "../scene/shaderPlate";

/** 会话改完场景后通知界面。界面不直接改草稿。 */
export interface EditSurface {
    message(text: string): void;
    sync(book: RoomBook | null, scene: SceneData | null, currentId: string | null, selected: string | null): void;
    finishSetup(): void;
    showSheetStep(): void;
    showBackgroundStep(): void;
    showModeStep(): void;
    setHistory(canUndo: boolean, canRedo: boolean): void;
    forgetInspector(): void;
    markUsageDirty(): void;
}

/** 重排入口时要写回角色位置。场景草稿不管这个。 */
export interface PosePort {
    setLocal(pose: ScenePose): void;
    clearGoal(): void;
    snap(member: number, pose: ScenePose): void;
    markAnchored(): void;
}

const STROKE_MS = 800;

/**
 * 编辑会话。面板、手柄和导入都从这里改草稿。
 * 每次改动前先留下快照，连续拖动和滑动条合并成一步。
 */
export class SceneEditSession {
    book: RoomBook | null = null;
    currentId: string | null = null;
    selected: string | null = null;
    settingUp = false;
    revision = 0;
    private assetsDirty = true;
    private readonly shaderView = new ShaderResolveCache();
    private readonly history = new EditHistory();
    private readonly touched = new Set<string>();
    private strokeKey: string | null = null;
    private strokeUntil = 0;
    private gizmo = false;
    private flatOpen = false;

    get draft(): SceneData | null {
        const slot = this.currentSlot();
        if (!slot) return null;
        if (!slot.scene) slot.scene = emptyScene();
        return slot.scene;
    }

    set draft(scene: SceneData | null) {
        const slot = this.currentSlot();
        if (!slot) return;
        slot.scene = scene ?? emptyScene();
    }

    packed(): RoomBook | null {
        if (!this.book) return null;
        this.commitAssets();
        return packRoomBook(this.book);
    }

    /** 当前场景来自网址时，内容只能预览。 */
    urlLocked(): boolean {
        return Boolean(this.currentSlot()?.url);
    }

    refuseUrlEdit(): boolean {
        if (!this.urlLocked()) return false;
        this.ui.message(t("msg.urlSceneReadonly"));
        return true;
    }

    constructor(
        private readonly world: SceneWorld,
        private readonly ui: EditSurface,
        private readonly poses: PosePort,
        private readonly files: JsonLibrary,
        private readonly texts: TextLibrary,
    ) {
        this.world.setTransformHandler((id, position, rotation, scale) => this.applyGizmo(id, position, rotation, scale));
        this.world.setDragHandler((dragging) => {
            this.gizmo = false;
            if (!dragging) this.strokeKey = null;
        });
        window.addEventListener("keydown", (event) => this.onKey(event));
    }

    /** 进入编辑。历史从这一份房间文档重新算。 */
    open(book: RoomBook, setup: boolean): void {
        this.history.clear();
        this.strokeKey = null;
        this.gizmo = false;
        this.flatOpen = false;
        this.touched.clear();
        this.book = cloneBook(book);
        this.revision += 1;
        this.assetsDirty = true;
        this.shaderView.clear();
        this.currentId = this.book.main;
        for (const slot of this.book.scenes) {
            if (!slot.scene && !slot.url) slot.scene = emptyScene();
        }
        this.applyDownloads();
        this.selected = this.currentId;
        this.settingUp = setup;
        this.ui.setHistory(false, false);
        this.ui.markUsageDirty();
        this.showCurrent();
    }

    /** 新建空场景时直接进入背景模式。 */
    beginBackdropSetup(): void {
        this.setSceneMode("2d");
    }

    close(): void {
        this.history.clear();
        this.strokeKey = null;
        this.touched.clear();
        this.book = null;
        this.currentId = null;
        this.selected = null;
        this.settingUp = false;
        this.revision += 1;
        this.assetsDirty = true;
        this.shaderView.clear();
        this.ui.setHistory(false, false);
    }

    /** 下载完成的场景 JSON 填进还没改过的网址场景。 */
    applyDownloads(): boolean {
        if (!this.book) return false;
        let changed = false;
        for (const slot of this.book.scenes) {
            if (!slot.url) continue;
            const remote = this.files.current(slot.url);
            if (!remote) continue;
            if (slot.scene && sceneKey(slot.scene) === sceneKey(remote)) continue;
            slot.scene = cloneScene(remote);
            changed = true;
        }
        if (changed) {
            this.revision += 1;
            this.ui.markUsageDirty();
        }
        if (changed && this.currentId) this.showCurrent();
        return changed;
    }

    actions(): EditorActions {
        const edit = <T extends unknown[]>(fn: (...args: T) => void) => (...args: T) => {
            if (this.refuseUrlEdit()) return;
            fn(...args);
        };
        return {
            toggleEdit: () => undefined,
            save: () => undefined,
            toggleClassic: () => undefined,
            select: (id) => this.select(id),
            addImage: edit((url, role) => this.add("image", url, role)),
            addSheet: edit((url) => this.addSheet(url)),
            addModel: edit((url, role) => this.add("model", url, role)),
            addRoom: edit((url, kind) => this.addRoom(url, kind)),
            addSky: edit((url) => this.addSky(url)),
            addMesh: edit((shape, role) => this.addMesh(shape, role)),
            addLight: edit((light) => this.addLight(light)),
            reconfigureRoom: edit((id) => this.reconfigureRoom(id)),
            markBlocks: edit((id) => this.markBlocks(id)),
            setRole: edit((id, role) => this.setRole(id, role)),
            setShape: edit((id, shape) => this.setShape(id, shape)),
            setMaterial: edit((id, material) => this.setMaterial(id, material)),
            setLight: edit((id, light, color, intensity, distance, angle) => this.setLight(id, light, color, intensity, distance, angle)),
            setUrl: edit((id, url, name) => this.setUrl(id, url, name)),
            setTransform: edit((id, part, axis, value) => this.setTransform(id, part, axis, value)),
            setName: edit((id, name) => this.setName(id, name)),
            closeFront: edit((id, closed) => this.closeFront(id, closed)),
            setFrontColor: edit((id, color) => this.setFrontColor(id, color)),
            setMode: (mode) => this.world.setMode(mode),
            setSceneMode: edit((mode) => this.setSceneMode(mode)),
            setFixedPitch: edit((pitch) => this.setFixedPitch(pitch)),
            setFov: edit((fov) => this.setFov(fov)),
            setRoomScale: edit((id, roomScale) => this.setRoomScale(id, roomScale)),
            setFar: edit((id, url, name) => this.setFar(id, url, name)),
            setFarDistance: edit((id, distance) => this.setFarDistance(id, distance)),
            finishSetup: () => this.finishSetup(),
            remove: (id) => this.remove(id),
            moveNode: edit((id, parentId, index) => this.moveNode(id, parentId, index)),
            placeSpawn: edit(() => this.placeSpawn()),
            clearSpawn: edit(() => this.clearSpawn()),
            resetLineup: edit(() => this.resetLineup()),
            setFacing: edit((id, facing) => this.setFacing(id, facing)),
            replaceScene: edit((scene) => this.replaceScene(scene)),
            deleteScene: () => undefined,
            selectScene: (id) => this.selectScene(id),
            addScene: (name, url) => this.addScene(name, url),
            setMainScene: (id) => this.setMainScene(id),
            setSceneName: (id, name) => this.setSceneName(id, name),
            setSceneUrl: (id, url) => this.setSceneUrl(id, url),
            removeSceneSlot: (id) => this.removeSceneSlot(id),
            setEnv: edit((source) => this.setEnv(source)),
            setEnvUrl: edit((url) => this.setEnvUrl(url)),
            setTexture: edit((url, wrap) => this.setTexture(url, wrap)),
            setAssetUrl: edit((id, url) => this.setAssetUrl(id, url)),
            setAssetWrap: edit((id, wrap) => this.setAssetWrap(id, wrap)),
            setAssetShader: edit((id, source) => this.setAssetShader(id, source)),
            setAssetShaderUrl: edit((id, url) => this.setAssetShaderUrl(id, url)),
            setAssetName: edit((id, name) => this.setAssetName(id, name)),
            libraryAssetRefs: (id) => this.libraryAssetRefs(id),
            dropLibraryAsset: edit((id) => this.dropLibraryAsset(id)),
            namePickedAsset: edit((kind, url, source, name) => this.namePickedAsset(kind, url, source, name)),
            addLibraryAsset: (kind, url, source, wrap, name) => {
                if (this.refuseUrlEdit()) return "";
                return this.addLibraryAsset(kind, url, source, wrap, name);
            },
            setEnvMaps: edit((maps) => this.setEnvMaps(maps)),
            setMaterialType: edit((id, type) => this.setMaterialType(id, type)),
            setShader: edit((id, source) => this.setShader(id, source)),
            setShaderUrl: edit((id, url) => this.setShaderUrl(id, url)),
            bindNodeShader: edit((id, url, source, name) => this.bindNodeShader(id, url, source, name)),
            bindEnvShader: edit((url, source, name) => this.bindEnvShader(url, source, name)),
            setShaderMaps: edit((id, maps) => this.setShaderMaps(id, maps)),
            bindNodeScript: edit((id, url, source, name, assetId) => this.bindNodeScript(id, url, source, name, assetId)),
            setScriptMaps: edit((id, maps) => this.setScriptMaps(id, maps)),
            setAssetScript: edit((id, source) => this.setAssetScript(id, source)),
            setAssetScriptUrl: edit((id, url) => this.setAssetScriptUrl(id, url)),
            addText: edit((text) => this.addText(text)),
            addPost: edit(() => this.addPost()),
            setTextLook: edit((id, look) => this.setTextLook(id, look)),
            setSharePerm: (perm) => this.setSharePerm(perm),
            setShareKind: (kind, on) => this.setShareKind(kind, on),
            setShareLibrary: (on) => this.setShareLibrary(on),
            setShareScripts: (on) => this.setShareScripts(on),
            undo: () => this.undo(),
            redo: () => this.redo(),
            retryAsset: () => undefined,
            deleteAsset: () => undefined,
            assetRefs: () => [],
        };
    }

    undo(): void {
        this.step(false);
    }

    redo(): void {
        this.step(true);
    }

    beginFlat(): void {
        this.flatOpen = false;
    }

    endFlat(): void {
        this.flatOpen = false;
        this.strokeKey = null;
    }

    private onKey(event: KeyboardEvent): void {
        if (!this.draft) return;
        if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
        const target = event.target;
        if (target instanceof HTMLTextAreaElement) return;
        if (target instanceof HTMLInputElement && (target.type === "text" || target.type === "search" || target.type === "url" || target.type === "password")) return;
        if (target instanceof HTMLElement && target.isContentEditable) return;
        const key = event.key.toLowerCase();
        const redo = (key === "z" && event.shiftKey) || key === "y";
        const undo = key === "z" && !event.shiftKey;
        if (!undo && !redo) return;
        event.preventDefault();
        if (undo) this.undo();
        else this.redo();
    }

    private step(forward: boolean): void {
        if (!this.draft) return;
        this.blurLiveFields();
        const current = this.capture();
        const next = forward ? this.history.redo(current) : this.history.undo(current);
        if (!next) return;
        this.strokeKey = null;
        this.gizmo = false;
        this.flatOpen = false;
        this.restore(next);
        this.ui.message(forward ? t("msg.redo") : t("msg.undo"));
    }

    private capture(): EditSnapshot {
        if (!this.book || !this.currentId) throw new Error(t("msg.noDraft"));
        return snapshotOf(this.book, this.currentId, this.selected);
    }

    /** key 相同且还在滑动窗口里时，不再另起一步。null 每次都单独记。 */
    private checkpoint(key: string | null): void {
        if (!this.draft) return;
        const now = performance.now();
        const keep = key !== null && key === this.strokeKey && now < this.strokeUntil;
        if (!keep) this.history.push(this.capture());
        this.markTouched();
        this.revision += 1;
        this.assetsDirty = true;
        this.strokeKey = key;
        this.strokeUntil = key === null ? 0 : now + STROKE_MS;
        this.ui.markUsageDirty();
        this.ui.setHistory(this.history.canUndo, this.history.canRedo);
    }

    private restore(snap: EditSnapshot): void {
        const next = snapshotOf(snap.book, snap.currentId, snap.selected);
        this.book = next.book;
        this.revision += 1;
        this.assetsDirty = true;
        this.shaderView.clear();
        this.currentId = this.book.scenes.some((slot) => slot.id === next.currentId) ? next.currentId : this.book.main;
        this.showCurrent();
        this.world.invalidate();
        const selected = next.selected;
        const scene = this.draft;
        const exists = selected === SPAWN_ID
            || selected === this.currentId
            || (selected != null && this.book.scenes.some((slot) => slot.id === selected))
            || (selected != null && scene?.nodes.some((node) => node.id === selected));
        this.select(exists ? selected : this.currentId);
        this.ui.forgetInspector();
        this.ui.markUsageDirty();
        this.syncUi();
        this.ui.setHistory(this.history.canUndo, this.history.canRedo);
    }

    private currentSlot(): SceneSlot | null {
        if (!this.book || !this.currentId) return null;
        return slotOf(this.book, this.currentId);
    }

    /** 草稿只留着色器网址。界面看到的是下载后的正文。 */
    private shown(): SceneData | null {
        const scene = this.draft;
        this.commitAssets();
        if (!scene || !this.book) return null;
        return this.shaderView.resolve(mergeRoomEditScene(scene, this.book), (url) => this.texts.current(url), `${this.revision}|${this.texts.revision}`);
    }

    private markTouched(): void {
        if (this.currentId) this.touched.add(this.currentId);
    }

    commitAssets(): void {
        if (!this.assetsDirty || !this.book) return;
        for (const slot of this.book.scenes) {
            if (!slot.url && slot.scene) bindSceneAssets(slot.scene);
        }
        this.assetsDirty = false;
    }

    private syncUi(): void {
        this.ui.sync(this.book, this.shown(), this.currentId, this.selected);
    }

    private showCurrent(): void {
        const scene = this.draft;
        if (!scene) return;
        const mode = sceneModeOf(scene.mode);
        this.world.setSceneMode(mode);
        if (mode === "fixed") {
            this.world.setPitch(scene.pitch ?? DEFAULT_FIXED_PITCH);
            this.world.setFov(scene.fov ?? DEFAULT_FOV);
        }
        this.world.setLocked(this.urlLocked());
        this.world.invalidate();
    }

    selectScene(id: string): void {
        if (!this.book || !this.book.scenes.some((slot) => slot.id === id)) return;
        if (this.currentId !== id) {
            this.currentId = id;
            this.settingUp = false;
            this.ui.finishSetup();
            this.showCurrent();
            this.ui.message(slotOf(this.book, id)?.url ? t("msg.scenePreview", { name: slotTitle(slotOf(this.book, id)) }) : t("msg.sceneSwitched", { name: slotTitle(slotOf(this.book, id)) }));
        }
        this.select(id);
        this.syncUi();
    }

    private addScene(name: string, url: string): void {
        if (!this.book) return;
        if (this.book.scenes.length >= MAX_SCENES) {
            this.ui.message(t("msg.sceneLimit", { max: MAX_SCENES }));
            return;
        }
        const clean = url.trim().slice(0, MAX_SCENE_URL);
        this.checkpoint(null);
        const slot = emptySlot(name);
        if (clean) {
            slot.url = clean;
            delete slot.scene;
            this.files.watch([{ url: clean, label: slot.name?.trim() || clean }]);
        }
        this.book.scenes.push(slot);
        this.currentId = slot.id;
        this.selected = slot.id;
        this.settingUp = !clean;
        this.applyDownloads();
        this.showCurrent();
        this.syncUi();
        this.ui.message(clean ? t("msg.sceneUrlAdded") : t("msg.sceneAdded"));
        if (!clean) this.setSceneMode("2d");
        else this.ui.finishSetup();
    }

    private setSharePerm(perm: import("../types").SharePerm): void {
        if (!this.book) return;
        this.checkpoint(null);
        this.book.sharePerm = perm;
        this.syncUi();
    }

    private setShareKind(kind: import("../types").ShareKind, on: boolean): void {
        if (!this.book) return;
        this.checkpoint(null);
        const current = this.book.shareKinds ?? ["image", "model", "mesh", "text", "post"];
        const next = on ? [...new Set([...current, kind])] : current.filter((item) => item !== kind);
        this.book.shareKinds = next;
        this.syncUi();
    }

    private setShareLibrary(on: boolean): void {
        if (!this.book) return;
        this.checkpoint(null);
        this.book.shareLibrary = on;
        this.syncUi();
    }

    private setShareScripts(on: boolean): void {
        if (!this.book) return;
        this.checkpoint(null);
        this.book.shareScripts = on;
        this.syncUi();
    }

    private setMainScene(id: string): void {
        if (!this.book || this.book.main === id || !this.book.scenes.some((slot) => slot.id === id)) return;
        this.checkpoint(null);
        this.book.main = id;
        this.syncUi();
        this.ui.message(t("msg.mainSceneSet", { name: slotTitle(slotOf(this.book, id)) }));
    }

    private setSceneName(id: string, name: string): void {
        const slot = this.book ? slotOf(this.book, id) : null;
        if (!slot) return;
        if (slot.url) {
            this.ui.message(t("msg.urlSceneReadonly"));
            return;
        }
        const next = name.trim().slice(0, MAX_SCENE_NAME);
        if ((slot.name ?? "") === next) return;
        this.checkpoint(`scene-name:${id}`);
        if (next) slot.name = next;
        else delete slot.name;
        this.syncUi();
    }

    private setSceneUrl(id: string, url: string): void {
        const slot = this.book ? slotOf(this.book, id) : null;
        if (!slot) return;
        this.ui.message(slot.url ? t("msg.urlSceneReadonly") : t("ui.newSceneHint"));
    }

    /** 当前场景里引用这个资产的节点和位置。 */
    libraryAssetRefs(id: string): string[] {
        if (!this.draft || !this.book) return [];
        const asset = this.draft.assets?.find((item) => item.id === id);
        if (!asset) return [];
        const slot = this.currentId ? slotOf(this.book, this.currentId) : null;
        return sceneAssetRefLines(this.draft, asset, slotTitle(slot));
    }

    /** 从当前场景资产库删掉这条，并清空节点上的对应引用。 */
    dropLibraryAsset(id: string): void {
        if (!this.draft) return;
        const asset = this.draft.assets?.find((item) => item.id === id);
        if (!asset) return;
        this.checkpoint(null);
        stripSceneAsset(this.draft, asset);
        const kept = (this.draft.assets ?? []).filter((item) => item.id !== id);
        if (kept.length) this.draft.assets = kept;
        else delete this.draft.assets;
        this.assetsDirty = true;
        this.commitAssets();
        this.world.invalidate();
        this.syncUi();
        this.ui.message(t("msg.libraryAssetDropped"));
    }

    /** 这个网址在房间草稿里的引用位置，以及会受影响的节点。 */
    assetRefs(url: string): string[] {
        if (!this.book) return [];
        const clean = url.trim();
        if (!clean) return [];
        const lines: string[] = [];
        const push = (line: string) => {
            if (!lines.includes(line)) lines.push(line);
        };
        for (const slot of this.book.scenes) {
            const sceneName = slotTitle(slot);
            if (slot.url && sameAsset(slot.url, clean)) {
                push(t("ui.refSceneUrl", { scene: sceneName }));
                const remote = this.files.current(slot.url) ?? slot.scene;
                if (remote) {
                    for (const node of remote.nodes) push(t("ui.refNode", { scene: sceneName, node: nodeTitle(node) }));
                } else {
                    push(t("ui.refSceneUnknown", { scene: sceneName }));
                }
                continue;
            }
            const scene = slot.url ? (this.files.current(slot.url) ?? slot.scene) : slot.scene;
            if (!scene) continue;
            const hits = sceneRefLines(scene, clean, sceneName);
            if (hits.length === 0) continue;
            for (const line of hits) push(line);
            if (slot.url) {
                push(t("ui.refUrlSceneDrop", { scene: sceneName }));
                for (const node of scene.nodes) push(t("ui.refNode", { scene: sceneName, node: nodeTitle(node) }));
            }
        }
        return lines;
    }

    /** 从房间草稿里拿掉这个网址。网址场景整份删掉，本地场景只去掉这处引用。删光了返回 false。 */
    dropAsset(url: string): boolean {
        if (!this.book) return true;
        const clean = url.trim();
        if (!clean) return true;
        const dropIds = new Set<string>();
        for (const slot of this.book.scenes) {
            if (slot.url && sameAsset(slot.url, clean)) {
                dropIds.add(slot.id);
                continue;
            }
            if (!slot.url) continue;
            const remote = this.files.current(slot.url) ?? slot.scene;
            if (remote && sceneHasUrl(remote, clean)) dropIds.add(slot.id);
        }
        const keepLocal = this.book.scenes.some((slot) => !dropIds.has(slot.id));
        if (!keepLocal) return false;
        this.checkpoint(null);
        this.book.scenes = this.book.scenes.filter((slot) => !dropIds.has(slot.id));
        for (const id of dropIds) this.touched.delete(id);
        for (const slot of this.book.scenes) {
            if (slot.url || !slot.scene) continue;
            stripSceneUrl(slot.scene, clean);
        }
        this.assetsDirty = true;
        this.commitAssets();
        if (!this.book.scenes.some((slot) => slot.id === this.book!.main)) this.book.main = this.book.scenes[0]!.id;
        if (!this.currentId || !this.book.scenes.some((slot) => slot.id === this.currentId)) {
            this.currentId = this.book.main;
            this.showCurrent();
        } else {
            this.world.invalidate();
        }
        this.selected = this.currentId;
        this.syncUi();
        this.ui.message(t("msg.assetDropped"));
        return true;
    }

    private removeSceneSlot(id: string): void {
        if (!this.book || this.book.scenes.length <= 1) {
            this.ui.message(t("msg.keepOneScene"));
            return;
        }
        if (!this.book.scenes.some((slot) => slot.id === id)) return;
        this.checkpoint(null);
        this.book.scenes = this.book.scenes.filter((slot) => slot.id !== id);
        this.touched.delete(id);
        if (this.book.main === id) this.book.main = this.book.scenes[0]!.id;
        if (this.currentId === id) {
            this.currentId = this.book.main;
            this.showCurrent();
        }
        this.selected = this.currentId;
        this.syncUi();
        this.ui.message(t("msg.sceneRemoved"));
    }

    private blurLiveFields(): void {
        const active = document.activeElement;
        if (!(active instanceof HTMLInputElement)) return;
        if (active.type === "text" || active.type === "search" || active.type === "url" || active.type === "password") return;
        if (active.closest(".lse, .lse-stage, .lse-flat")) active.blur();
    }

    private applyGizmo(id: string, position: { x: number; y: number; z: number }, rotation: { x: number; y: number; z: number }, scale: { x: number; y: number; z: number }): void {
        if (!this.draft) return;
        if (this.refuseUrlEdit()) return;
        const node = this.draft.nodes.find((item) => item.id === id);
        if (node && isLockedBackdrop(node.kind)) return;
        if (!this.gizmo) {
            this.checkpoint(null);
            this.gizmo = true;
            this.strokeKey = "gizmo";
        }
        if (id === SPAWN_ID) {
            this.draft.spawn = spawnTransform(
                { x: position.x, y: position.y, z: position.z },
                { x: rotation.x, y: rotation.y, z: rotation.z },
                { x: scale.x, y: scale.y, z: scale.z },
            );
            this.revision += 1;
            this.ui.markUsageDirty();
            return;
        }
        if (!node || isLockedBackdrop(node.kind)) return;
        node.position = { x: position.x, y: position.y, z: position.z };
        node.rotation = { x: rotation.x, y: rotation.y, z: rotation.z };
        node.scale = { x: scale.x, y: scale.y, z: scale.z };
        this.revision += 1;
        this.ui.markUsageDirty();
    }

    applyGizmoPublic(id: string, position: { x: number; y: number; z: number }, rotation: { x: number; y: number; z: number }, scale: { x: number; y: number; z: number }): void {
        this.applyGizmo(id, position, rotation, scale);
    }

    select(id: string | null): void {
        if (id && this.book?.scenes.some((slot) => slot.id === id) && id !== this.currentId) {
            this.selectScene(id);
            return;
        }
        this.selected = id;
        if (id && this.book?.scenes.some((slot) => slot.id === id)) {
            this.world.select(null);
            return;
        }
        const owned = id ? parseOwnedId(id) : null;
        this.world.setLocked(this.urlLocked() || owned?.scope === "share" || owned?.scope === "local");
        if (id === SPAWN_ID && !this.draft?.spawn) {
            const shown = this.world.groundEntrance();
            if (shown) this.world.applySpawn(shown);
            this.world.select(shown ? SPAWN_ID : null);
            return;
        }
        this.world.select(id);
    }

    private setSceneMode(mode: SceneMode): void {
        if (!this.draft) return;
        this.checkpoint(null);
        this.draft.mode = mode;
        const adopted = this.adoptBackground(mode);
        const removed = this.dropForeign(mode);
        if (modeOf(mode).flatEdit) this.flattenImages();
        if (modeOf(mode).flatEdit && this.selected === SPAWN_ID) this.select(null);
        this.world.setSceneMode(mode);
        if (mode === "fixed") {
            this.world.setPitch(this.draft.pitch ?? DEFAULT_FIXED_PITCH);
            this.world.setFov(this.draft.fov ?? DEFAULT_FOV);
        }
        if (removed) this.world.invalidate();
        if (!this.settingUp) {
            if (adopted && mode === "2d") {
                this.ui.message(removed ? t("msg.toFlatKept") : t("msg.toFlat"));
            } else if (adopted && mode === "fixed") {
                this.ui.message(removed ? t("msg.toFixedKept") : t("msg.toFixed"));
            } else if (removed) {
                this.ui.message(mode === "2d" ? t("msg.dropFlat") : mode === "fixed" ? t("msg.dropFixed") : t("msg.dropFree"));
            }
            return;
        }
        if (mode === "free") this.finishSetup();
        else if (mode === "2d") {
            if (this.draft.nodes.some((node) => node.kind === "sheet" && node.url.trim())) {
                this.finishSetup();
                this.ui.message(t("msg.sheetReady"));
            } else {
                this.ui.showSheetStep();
                this.ui.message(t("msg.pickSheet"));
            }
        } else {
            this.ui.showBackgroundStep();
            this.ui.message(t("msg.pickFixed"));
        }
    }

    private adoptBackground(mode: SceneMode): boolean {
        if (!this.draft) return false;
        if (mode === "2d") {
            if (this.draft.nodes.some((node) => node.kind === "sheet")) return false;
            const room = this.draft.nodes.find((node) => node.kind === "fixedRoom");
            if (!room) return false;
            room.kind = "sheet";
            room.role = "prop";
            return true;
        }
        if (mode === "fixed") {
            if (this.draft.nodes.some((node) => node.kind === "fixedRoom")) return false;
            const sheet = this.draft.nodes.find((node) => node.kind === "sheet");
            if (!sheet) return false;
            sheet.kind = "fixedRoom";
            sheet.role = "ground";
            if (!sheet.corners || sheet.corners.length !== 4) sheet.corners = defaultCorners();
            if (typeof sheet.roomScale !== "number") sheet.roomScale = 1;
            return true;
        }
        return false;
    }

    private dropForeign(mode: SceneMode): boolean {
        if (!this.draft) return false;
        const gone = new Set(this.draft.nodes.filter((node) => !keepsKind(mode, node.kind)).map((node) => node.id));
        if (modeOf(mode).background === "sheet") {
            let sheet = false;
            for (const node of this.draft.nodes) {
                if (node.kind !== "sheet" || gone.has(node.id)) continue;
                if (sheet) gone.add(node.id);
                else sheet = true;
            }
        }
        if (gone.size === 0) return false;
        for (const node of this.draft.nodes) {
            if (node.parent && gone.has(node.parent)) delete node.parent;
        }
        this.draft.nodes = this.draft.nodes.filter((node) => !gone.has(node.id));
        if (this.selected && gone.has(this.selected)) this.select(null);
        return true;
    }

    private flattenImages(): void {
        if (!this.draft) return;
        for (const node of this.draft.nodes) {
            if (node.kind !== "image" && node.kind !== "text") continue;
            node.position = { x: 0.5, y: 0.5, z: 0 };
            node.rotation = { x: 0, y: 0, z: 0 };
            node.scale = node.kind === "text" ? { x: 0.46, y: 0.16, z: 1 } : { x: 0.25, y: 0.25, z: 1 };
            node.role = "prop";
        }
    }

    private addSheet(url: string): void {
        if (!this.draft || !url) {
            this.ui.message(t("msg.pickSheetFirst"));
            return;
        }
        this.checkpoint(null);
        this.draft.mode = "2d";
        const existing = this.draft.nodes.find((node) => node.kind === "sheet");
        if (existing) {
            existing.url = url;
            this.select(existing.id);
            this.ui.message(t("msg.sheetReplaced"));
        } else {
            const node = newNode("sheet", url, "prop");
            this.nameNode(node);
            this.draft.nodes.unshift(node);
            this.select(node.id);
            this.ui.message(t("msg.sheetPlaced"));
        }
        this.world.invalidate();
        if (this.settingUp) this.finishSetup();
    }

    private setEnv(source: string): void {
        if (!this.draft) return;
        if (this.draft.envUrl) {
            this.ui.message(t("msg.shaderUrlReadonly"));
            return;
        }
        this.checkpoint(null);
        const text = source.slice(0, MAX_ENV_SHADER);
        if (text.trim()) this.draft.env = text;
        else delete this.draft.env;
        this.assetsDirty = true;
        const envMaps = assignParams(keptParams(this.draft.env ?? "", this.draft.envMaps, ENV_RESERVED));
        if (envMaps) this.draft.envMaps = envMaps;
        else delete this.draft.envMaps;
        if (source.length > MAX_ENV_SHADER) this.ui.message(t("msg.envTrim", { max: MAX_ENV_SHADER }));
    }

    private setEnvUrl(url: string): void {
        if (!this.draft) return;
        const next = url.trim().slice(0, MAX_SHADER_URL);
        if ((this.draft.envUrl ?? "") === next) return;
        this.checkpoint(null);
        if (next) {
            this.draft.envUrl = next;
            delete this.draft.env;
        } else delete this.draft.envUrl;
        this.assetsDirty = true;
        this.world.invalidate();
    }

    private setTexture(url: string, wrap: WrapMode): void {
        if (!this.draft || !url.trim()) return;
        this.checkpoint(null);
        const next = { url: url.trim().slice(0, 500), wrap: wrap === "clamp" || wrap === "mirror" ? wrap : "repeat" as WrapMode };
        const list = this.draft.textures ? [...this.draft.textures] : [];
        const index = list.findIndex((item) => sameAsset(item.url, next.url));
        if (index >= 0) list[index] = next;
        else list.push(next);
        this.draft.textures = list;
        this.assetsDirty = true;
        this.world.invalidate();
    }

    private draftAsset(id: string): SceneAsset | null {
        if (!this.draft) return null;
        this.commitAssets();
        return this.draft.assets?.find((item) => item.id === id) ?? null;
    }

    private setAssetName(id: string, name: string): void {
        const asset = this.draftAsset(id);
        if (!asset || !this.draft) return;
        const next = readAssetName(name);
        if ((asset.name ?? "") === next) return;
        this.checkpoint(`asset-name:${id}`);
        if (next) asset.name = next;
        else delete asset.name;
    }

    private namePickedAsset(kind: SceneAsset["kind"], url: string, source: string, name: string): void {
        if (!this.draft) return;
        this.commitAssets();
        nameBoundAsset(this.draft, kind, url, source, name);
    }

    /** 往资产库加一条，可以先不挂到节点上。已有同内容时沿用原来的 GUID。 */
    private addLibraryAsset(kind: AssetKind, url: string, source: string, wrap: WrapMode, name: string): string {
        if (!this.draft) return "";
        this.commitAssets();
        const nextUrl = url.trim().slice(0, isInlineSourceKind(kind) ? MAX_SHADER_URL : 500);
        const nextSource = isInlineSourceKind(kind) && !nextUrl ? (kind === "script" ? source : source.slice(0, MAX_ENV_SHADER)) : "";
        if (!isInlineSourceKind(kind) && !nextUrl) return "";
        if (isInlineSourceKind(kind) && !nextUrl && !nextSource.trim()) return "";
        const list = this.draft.assets ? [...this.draft.assets] : [];
        const found = nextUrl ? list.find((item) => item.kind === kind && Boolean(item.url && sameAsset(item.url, nextUrl))) : undefined;
        this.checkpoint(null);
        if (found) {
            const clean = readAssetName(name);
            if (clean && !found.name) found.name = clean;
            if (kind === "image") found.wrap = wrap === "clamp" || wrap === "mirror" ? wrap : "repeat";
            this.draft.assets = list;
            if (kind === "image" && found.url) this.writeLibraryWrap(found.url, found.wrap ?? "repeat");
            this.assetsDirty = true;
            this.commitAssets();
            return found.id;
        }
        const asset: SceneAsset = { id: newGuid(), kind };
        const clean = readAssetName(name);
        if (clean) asset.name = clean;
        if (nextUrl) asset.url = nextUrl;
        if (kind === "image") asset.wrap = wrap === "clamp" || wrap === "mirror" ? wrap : "repeat";
        if (isInlineSourceKind(kind) && nextSource.trim()) asset.source = nextSource;
        list.push(asset);
        this.draft.assets = list;
        if (kind === "image" && nextUrl) this.writeLibraryWrap(nextUrl, asset.wrap ?? "repeat");
        this.assetsDirty = true;
        this.commitAssets();
        this.world.invalidate();
        return asset.id;
    }

    private writeLibraryWrap(url: string, wrap: WrapMode): void {
        if (!this.draft) return;
        const next = { url, wrap };
        const textures = this.draft.textures ? [...this.draft.textures] : [];
        const index = textures.findIndex((item) => sameAsset(item.url, url));
        if (index >= 0) textures[index] = next;
        else textures.push(next);
        this.draft.textures = textures;
    }

    private setAssetUrl(id: string, url: string): void {
        const asset = this.draftAsset(id);
        if (!asset || !this.draft) return;
        const next = url.trim().slice(0, isInlineSourceKind(asset.kind) ? MAX_SHADER_URL : 500);
        if (!isInlineSourceKind(asset.kind) && !next) return;
        if ((asset.url ?? "") === next) return;
        this.checkpoint(null);
        const previous = asset.url ?? "";
        if (next) asset.url = next;
        else delete asset.url;
        this.rewriteAssetUrl(asset, previous, next);
        this.assetsDirty = true;
        this.commitAssets();
        this.world.invalidate();
    }

    private setAssetWrap(id: string, wrap: WrapMode): void {
        const asset = this.draftAsset(id);
        if (!asset || asset.kind !== "image" || !asset.url || !this.draft) return;
        const next = wrap === "clamp" || wrap === "mirror" ? wrap : "repeat";
        if ((asset.wrap ?? "repeat") === next) return;
        this.checkpoint(null);
        asset.wrap = next;
        this.writeTextureWrap(asset.url, next);
        this.assetsDirty = true;
        this.commitAssets();
        this.world.invalidate();
    }

    private setAssetShader(id: string, source: string): void {
        const asset = this.draftAsset(id);
        if (!asset || asset.kind !== "shader" || !this.draft) return;
        if (asset.url) {
            this.ui.message(t("msg.shaderUrlReadonly"));
            return;
        }
        this.checkpoint(null);
        const text = source.slice(0, MAX_ENV_SHADER);
        if (text.trim()) asset.source = text;
        else delete asset.source;
        this.rewriteAssetShader(asset, text);
        this.assetsDirty = true;
        this.commitAssets();
        this.world.invalidate();
        if (source.length > MAX_ENV_SHADER) this.ui.message(t("msg.shaderTrim", { max: MAX_ENV_SHADER }));
    }

    private setAssetShaderUrl(id: string, url: string): void {
        const asset = this.draftAsset(id);
        if (!asset || asset.kind !== "shader" || !this.draft) return;
        const next = url.trim().slice(0, MAX_SHADER_URL);
        if ((asset.url ?? "") === next) return;
        this.checkpoint(null);
        const previous = asset.url ?? "";
        if (next) {
            asset.url = next;
            delete asset.source;
        } else delete asset.url;
        this.rewriteAssetUrl(asset, previous, next);
        if (!next) this.rewriteAssetShader(asset, asset.source ?? "");
        this.assetsDirty = true;
        this.commitAssets();
        this.world.invalidate();
    }

    private setAssetScript(id: string, source: string): void {
        const asset = this.draftAsset(id);
        if (!asset || asset.kind !== "script" || !this.draft) return;
        if (asset.url) {
            this.ui.message(t("msg.scriptUrlReadonly"));
            return;
        }
        this.checkpoint(null);
        const text = source;
        if (text.trim()) asset.source = text;
        else delete asset.source;
        this.rewriteAssetScript(asset, text);
        this.assetsDirty = true;
        this.commitAssets();
        this.world.invalidate();
    }

    private setAssetScriptUrl(id: string, url: string): void {
        const asset = this.draftAsset(id);
        if (!asset || asset.kind !== "script" || !this.draft) return;
        const next = url.trim().slice(0, MAX_SCRIPT_URL);
        if ((asset.url ?? "") === next) return;
        this.checkpoint(null);
        const previous = asset.url ?? "";
        if (next) {
            asset.url = next;
            delete asset.source;
        } else delete asset.url;
        this.rewriteAssetUrl(asset, previous, next);
        if (!next) this.rewriteAssetScript(asset, asset.source ?? "");
        this.assetsDirty = true;
        this.commitAssets();
        this.world.invalidate();
    }

    private rewriteAssetScript(asset: SceneAsset, source: string): void {
        if (!this.draft) return;
        for (const node of this.draft.nodes) {
            if (node.script !== asset.id) continue;
            if (source.trim()) node.scriptSource = source;
            else delete node.scriptSource;
            const kept = keptScriptMaps(source, node.scriptMaps);
            if (kept.length) node.scriptMaps = kept;
            else delete node.scriptMaps;
        }
    }

    private rewriteAssetUrl(asset: SceneAsset, previous: string, next: string): void {
        if (!this.draft) return;
        if (asset.kind === "script") {
            for (const node of this.draft.nodes) {
                if (node.script !== asset.id) continue;
                if (next) delete node.scriptSource;
                else if (asset.source) node.scriptSource = asset.source;
            }
            return;
        }
        if (asset.kind === "shader") {
            if (this.draft.envRef === asset.id) {
                if (next) {
                    this.draft.envUrl = next;
                    delete this.draft.env;
                } else delete this.draft.envUrl;
            }
            for (const node of this.draft.nodes) {
                if (node.shaderRef !== asset.id) continue;
                if (next) {
                    node.shaderUrl = next;
                    delete node.shader;
                } else delete node.shaderUrl;
            }
            return;
        }
        for (const node of this.draft.nodes) {
            if (node.asset === asset.id) node.url = next;
            if (node.far === asset.id) {
                if (next) node.farUrl = next;
                else delete node.farUrl;
            }
            for (const item of node.maps ?? []) {
                if (item.tex === asset.id) item.url = next;
            }
        }
        for (const item of this.draft.envMaps ?? []) {
            if (item.tex === asset.id) item.url = next;
        }
        if (previous && this.draft.textures) {
            this.draft.textures = this.draft.textures.map((item) => sameAsset(item.url, previous) ? { ...item, url: next } : item).filter((item) => item.url);
        }
    }

    private rewriteAssetShader(asset: SceneAsset, source: string): void {
        if (!this.draft) return;
        if (this.draft.envRef === asset.id) {
            if (source.trim()) this.draft.env = source;
            else delete this.draft.env;
        }
        for (const node of this.draft.nodes) {
            if (node.shaderRef !== asset.id) continue;
            if (source.trim()) node.shader = source;
            else delete node.shader;
        }
    }

    private writeTextureWrap(url: string, wrap: WrapMode): void {
        if (!this.draft) return;
        const list = this.draft.textures ? [...this.draft.textures] : [];
        const index = list.findIndex((item) => sameAsset(item.url, url));
        if (index >= 0) list[index] = { url, wrap };
        else list.push({ url, wrap });
        this.draft.textures = list;
    }

    private setEnvMaps(maps: ShaderParam[]): void {
        if (!this.draft) return;
        this.checkpoint("env-maps");
        const next = assignParams(maps);
        if (next) this.draft.envMaps = next;
        else delete this.draft.envMaps;
    }

    private setMaterialType(id: string, type: MaterialType): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || !shadable(node.kind) || node.materialType === type) return;
        this.checkpoint(null);
        node.materialType = type;
        if (type === "shader" && (node.kind === "fixedRoom" || node.kind === "sheet") && !node.shader?.trim() && !node.shaderUrl) {
            node.shader = BACKDROP_FRAGMENT;
            this.assetsDirty = true;
        }
    }

    private setShader(id: string, source: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || !shadable(node.kind)) return;
        if (node.shaderUrl) {
            this.ui.message(t("msg.shaderUrlReadonly"));
            return;
        }
        this.checkpoint(null);
        const text = source.slice(0, MAX_ENV_SHADER);
        if (text.trim()) node.shader = text;
        else delete node.shader;
        this.assetsDirty = true;
        let params = keptParams(node.shader ?? "", node.maps, reservedFor(node.kind));
        if (node.kind === "post" && node.shader && isPostExample(node.shader)) params = withDefaults(params, POST_DEFAULTS);
        const next = assignParams(params);
        if (next) node.maps = next;
        else delete node.maps;
        if (source.length > MAX_ENV_SHADER) this.ui.message(t("msg.shaderTrim", { max: MAX_ENV_SHADER }));
    }

    private setShaderUrl(id: string, url: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || !shadable(node.kind)) return;
        const next = url.trim().slice(0, MAX_SHADER_URL);
        if ((node.shaderUrl ?? "") === next) return;
        this.checkpoint(null);
        if (next) {
            node.shaderUrl = next;
            delete node.shader;
        } else delete node.shaderUrl;
        this.assetsDirty = true;
        this.world.invalidate();
    }

    private bindNodeShader(id: string, url: string, source: string, name?: string, assetId?: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || !shadable(node.kind) || !this.draft) return;
        const nextUrl = url.trim().slice(0, MAX_SHADER_URL);
        const text = source.slice(0, MAX_ENV_SHADER);
        this.checkpoint(null);
        this.commitAssets();
        const linked = this.linkShader(assetId, nextUrl, text);
        if (linked) node.shaderRef = linked;
        else delete node.shaderRef;
        if (nextUrl) {
            node.shaderUrl = nextUrl;
            delete node.shader;
        } else if (text.trim()) {
            delete node.shaderUrl;
            node.shader = text;
        } else {
            delete node.shaderUrl;
            delete node.shader;
        }
        if (!nextUrl) {
            let params = keptParams(text, node.maps, reservedFor(node.kind));
            if (node.kind === "post" && text && isPostExample(text)) params = withDefaults(params, POST_DEFAULTS);
            const next = assignParams(params);
            if (next) node.maps = next;
            else delete node.maps;
        }
        this.assetsDirty = true;
        this.commitAssets();
        this.world.invalidate();
        if (name && node.shaderRef) this.nameAsset(node.shaderRef, name);
    }

    private bindEnvShader(url: string, source: string, name?: string, assetId?: string): void {
        if (!this.draft) return;
        const nextUrl = url.trim().slice(0, MAX_SHADER_URL);
        const text = source.slice(0, MAX_ENV_SHADER);
        this.checkpoint(null);
        this.commitAssets();
        const linked = this.linkShader(assetId, nextUrl, text);
        if (linked) this.draft.envRef = linked;
        else delete this.draft.envRef;
        if (nextUrl) {
            this.draft.envUrl = nextUrl;
            delete this.draft.env;
        } else if (text.trim()) {
            delete this.draft.envUrl;
            this.draft.env = text;
        } else {
            delete this.draft.envUrl;
            delete this.draft.env;
        }
        if (!nextUrl) {
            const envMaps = assignParams(keptParams(text, this.draft.envMaps, ENV_RESERVED));
            if (envMaps) this.draft.envMaps = envMaps;
            else delete this.draft.envMaps;
        }
        this.assetsDirty = true;
        this.commitAssets();
        this.world.invalidate();
        if (name && this.draft.envRef) this.nameAsset(this.draft.envRef, name);
    }

    /** 选已有着色器用原来的 GUID。新建内嵌源码时另开一条，不按正文合并。 */
    private linkShader(assetId: string | undefined, url: string, source: string): string | undefined {
        if (!this.draft) return undefined;
        const list = this.draft.assets ? [...this.draft.assets] : [];
        const found = assetId
            ? list.find((item) => item.id === assetId && item.kind === "shader")
            : url ? list.find((item) => item.kind === "shader" && item.url && sameAsset(item.url, url)) : undefined;
        if (found) {
            this.draft.assets = list;
            return found.id;
        }
        if (!url && !source.trim()) return undefined;
        const asset: SceneAsset = { id: newGuid(), kind: "shader" };
        if (url) asset.url = url;
        else asset.source = source;
        list.push(asset);
        this.draft.assets = list;
        return asset.id;
    }

    private nameAsset(id: string, name: string): void {
        if (!this.draft) return;
        nameAsset(this.draft, id, name);
    }

    private setShaderMaps(id: string, maps: ShaderParam[]): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || !shadable(node.kind)) return;
        this.checkpoint(`maps:${id}`);
        const next = assignParams(maps);
        if (next) node.maps = next;
        else delete node.maps;
    }

    private setFixedPitch(pitch: number): void {
        if (!this.draft) return;
        const next = Math.min(FIXED_PITCH_MAX, Math.max(FIXED_PITCH_MIN, pitch));
        if (this.draft.pitch === next) return;
        this.checkpoint("pitch");
        this.draft.pitch = next;
        if (this.draft.mode === "fixed") this.world.setPitch(next);
        this.world.invalidate();
    }

    private bindNodeScript(id: string, url: string, source: string, name?: string, assetId?: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || !isEntityKind(node.kind) || !this.draft) return;
        const nextUrl = url.trim().slice(0, MAX_SCRIPT_URL);
        const text = source;
        this.checkpoint(null);
        this.commitAssets();
        const list = this.draft.assets ? [...this.draft.assets] : [];
        if (!assetId && !nextUrl && !text.trim()) {
            delete node.script;
            delete node.scriptSource;
            delete node.scriptMaps;
            this.assetsDirty = true;
            this.commitAssets();
            return;
        }
        const found = assetId
            ? list.find((item) => item.id === assetId && item.kind === "script")
            : nextUrl ? list.find((item) => item.kind === "script" && item.url && sameAsset(item.url, nextUrl)) : undefined;
        const asset = found ?? { id: newGuid(), kind: "script" as const };
        if (!found) {
            if (nextUrl) asset.url = nextUrl;
            else asset.source = text;
            list.push(asset);
        }
        this.draft.assets = list;
        node.script = asset.id;
        if (asset.url) delete node.scriptSource;
        else node.scriptSource = asset.source ?? text;
        const kept = keptScriptMaps(node.scriptSource ?? "", node.scriptMaps);
        if (kept.length) node.scriptMaps = kept;
        else delete node.scriptMaps;
        this.assetsDirty = true;
        this.commitAssets();
        this.world.invalidate();
        if (name && !found) this.nameAsset(asset.id, name);
    }

    private setScriptMaps(id: string, maps: ScriptParam[]): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || !isEntityKind(node.kind)) return;
        this.checkpoint(`script-maps:${id}`);
        if (maps.length) node.scriptMaps = maps;
        else delete node.scriptMaps;
    }

    private setFov(fov: number): void {
        if (!this.draft || !Number.isFinite(fov)) return;
        const next = Math.min(FOV_MAX, Math.max(FOV_MIN, fov));
        if (this.draft.fov === next) return;
        this.checkpoint("fov");
        this.draft.fov = next;
        if (this.draft.mode === "fixed") this.world.setFov(next);
        this.world.invalidate();
    }

    private setRoomScale(id: string, roomScale: number): void {
        const node = this.draft?.nodes.find((item) => item.id === id && isRoomKind(item.kind));
        if (!node) return;
        const next = clampRoomScale(roomScale);
        if (node.roomScale === next) return;
        this.checkpoint(`room-scale:${id}`);
        node.roomScale = next;
    }

    private setFar(id: string, url: string, name?: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id && item.kind === "fixedRoom");
        if (!node) return;
        const next = url.trim().slice(0, 500);
        if ((node.farUrl ?? "") === next) return;
        this.checkpoint(null);
        if (!next) {
            delete node.farUrl;
            this.assetsDirty = true;
            return;
        }
        node.farUrl = next;
        if (typeof node.farDistance !== "number") node.farDistance = DEFAULT_FAR_DISTANCE;
        this.assetsDirty = true;
        if (name) this.namePickedAsset("image", next, "", name);
    }

    private setFarDistance(id: string, distance: number): void {
        const node = this.draft?.nodes.find((item) => item.id === id && item.kind === "fixedRoom");
        if (!node || !Number.isFinite(distance)) return;
        const next = clampFarDistance(distance);
        if (node.farDistance === next) return;
        this.checkpoint(`far:${id}`);
        node.farDistance = next;
    }

    private finishSetup(): void {
        this.settingUp = false;
        this.ui.finishSetup();
    }

    replaceScene(scene: SceneData): void {
        if (!this.draft) return;
        this.checkpoint(null);
        const next = cloneScene(scene);
        next.mode = sceneModeOf(next.mode);
        this.draft = next;
        this.select(null);
        this.settingUp = false;
        this.ui.finishSetup();
        this.world.invalidate();
        this.world.setSceneMode(next.mode);
        if (next.mode === "fixed") {
            this.world.setPitch(next.pitch ?? DEFAULT_FIXED_PITCH);
            this.world.setFov(next.fov ?? DEFAULT_FOV);
        }
        this.markTouched();
        this.ui.message(t("msg.imported"));
    }

    private add(kind: "image" | "model", url: string, role: NodeRole): void {
        if (!this.draft || !url) {
            this.ui.message(t("msg.needUrl"));
            return;
        }
        if (this.draft.nodes.length >= MAX_NODES) {
            this.ui.message(t("msg.nodeLimit", { max: MAX_NODES }));
            return;
        }
        this.checkpoint(null);
        const node = newNode(kind, url, role, this.draft.mode, this.world.flatShape(this.draft, url));
        this.nameNode(node);
        this.draft.nodes.push(node);
        this.select(node.id);
        this.world.invalidate();
    }

    private addRoom(url: string, kind?: "roomBox" | "fixedRoom"): void {
        if (!this.draft || !url) {
            this.ui.message(t("msg.needBackdropUrl"));
            return;
        }
        const fixed = this.draft.mode === "fixed";
        const want = kind ?? (fixed ? "fixedRoom" : "roomBox");
        if (fixed && want !== "fixedRoom") {
            this.ui.message(t("msg.fixedOnlyRoom"));
            return;
        }
        if (!fixed && want !== "roomBox") {
            this.ui.message(t("msg.freeOnlyBox"));
            return;
        }
        if (want === "fixedRoom") this.addRoomBackground(url);
        else this.addRoomBox(url);
    }

    private addRoomBox(url: string): void {
        if (!this.draft) return;
        const existing = this.draft.nodes.find((node) => node.kind === "roomBox");
        if (existing) {
            this.select(existing.id);
            this.ui.message(t("msg.roomBoxExists"));
            return;
        }
        editFarWall(url, undefined, (corners) => {
            if (!this.draft) return;
            this.checkpoint(null);
            const node = newNode("roomBox", url, "ground");
            this.nameNode(node);
            node.corners = corners;
            this.draft.nodes.push(node);
            this.select(node.id);
            this.world.invalidate();
            this.ui.message(t("msg.roomBoxMade"));
            if (this.settingUp) this.finishSetup();
        });
    }

    private addRoomBackground(url: string): void {
        if (!this.draft) return;
        const existing = this.draft.nodes.find((node) => node.kind === "fixedRoom");
        if (existing) {
            this.select(existing.id);
            this.ui.message(t("msg.fixedExists"));
            return;
        }
        this.checkpoint(null);
        this.draft.mode = "fixed";
        this.draft.pitch = this.draft.pitch ?? DEFAULT_FIXED_PITCH;
        this.draft.fov = this.draft.fov ?? DEFAULT_FOV;
        this.world.setSceneMode("fixed");
        this.world.setPitch(this.draft.pitch);
        this.world.setFov(this.draft.fov);
        editCorners(url, { pitch: this.draft.pitch, fov: this.draft.fov, roomScale: 1 }, undefined, (mark, blocks) => {
            if (!this.draft) return;
            this.checkpoint(null);
            const node = newNode("fixedRoom", url, "ground");
            this.nameNode(node);
            this.applyRoomMark(node, mark);
            this.storeBlocks(node, blocks);
            this.draft.nodes.push(node);
            this.select(node.id);
            this.world.invalidate();
            this.ui.message(t("msg.fixedMade"));
            if (this.settingUp) this.finishSetup();
        });
    }

    private addSky(url: string): void {
        if (!this.draft || !url) {
            this.ui.message(t("msg.needPano"));
            return;
        }
        const existing = this.draft.nodes.find((node) => node.kind === "skybox");
        if (existing) {
            this.select(existing.id);
            this.ui.message(t("msg.skyExists"));
            return;
        }
        if (this.draft.nodes.length >= MAX_NODES) {
            this.ui.message(t("msg.nodeLimit", { max: MAX_NODES }));
            return;
        }
        this.checkpoint(null);
        const node = newNode("skybox", url, "prop");
        this.nameNode(node);
        this.draft.nodes.push(node);
        this.select(node.id);
        this.world.invalidate();
    }

    private addMesh(shape: MeshShape, role: NodeRole): void {
        if (!this.draft) return;
        if (this.draft.nodes.length >= MAX_NODES) {
            this.ui.message(t("msg.nodeLimit", { max: MAX_NODES }));
            return;
        }
        this.checkpoint(null);
        const node = newMesh(shape, role, this.draft.mode);
        this.nameNode(node);
        this.draft.nodes.push(node);
        this.select(node.id);
        this.world.invalidate();
    }

    private addLight(light: LightType): void {
        if (!this.draft) return;
        if (this.draft.nodes.filter((node) => node.kind === "light").length >= MAX_LIGHTS) {
            this.ui.message(t("msg.lightLimit", { max: MAX_LIGHTS }));
            return;
        }
        if (this.draft.nodes.length >= MAX_NODES) {
            this.ui.message(t("msg.nodeLimit", { max: MAX_NODES }));
            return;
        }
        this.checkpoint(null);
        const node = newLight(light);
        this.nameNode(node);
        this.draft.nodes.push(node);
        this.select(node.id);
        this.world.invalidate();
    }

    private reconfigureRoom(id: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id && isRoomKind(item.kind));
        if (!node) return;
        if (node.kind === "roomBox") {
            editFarWall(node.url, node.corners, (corners) => {
                this.checkpoint(null);
                node.corners = corners;
                this.world.invalidate();
                this.ui.message(t("msg.wallDone"));
            });
            return;
        }
        if (node.kind !== "fixedRoom" || this.draft?.mode !== "fixed") return;
        editCorners(node.url, {
            corners: node.corners,
            pitch: this.draft?.pitch,
            fov: this.draft?.fov,
            roomScale: node.roomScale,
            nearHeight: node.nearHeight,
            farHeight: node.farHeight,
        }, node.blocks, (mark, blocks) => {
            this.checkpoint(null);
            this.applyRoomMark(node, mark);
            this.storeBlocks(node, blocks);
            this.world.invalidate();
            this.ui.message(t("msg.floorDone"));
        });
    }

    private markBlocks(id: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id && item.kind === "fixedRoom");
        if (!node || !this.draft || this.draft.mode !== "fixed") return;
        editBlocks(node.url, {
            corners: node.corners?.length === 4 ? node.corners : defaultCorners(),
            pitch: this.draft.pitch ?? DEFAULT_FIXED_PITCH,
            fov: this.draft.fov ?? DEFAULT_FOV,
            roomScale: node.roomScale ?? 1,
        }, node.blocks, (blocks) => {
            this.checkpoint(null);
            this.storeBlocks(node, blocks);
            this.world.invalidate();
            this.ui.message(blocks.length ? t("msg.blocksSet") : t("msg.blocksCleared"));
        });
    }

    private applyRoomMark(node: SceneNode, mark: RoomMark): void {
        node.corners = mark.corners;
        node.roomScale = clampRoomScale(mark.roomScale);
        if (node.kind === "fixedRoom" && typeof mark.nearHeight === "number" && typeof mark.farHeight === "number") {
            node.nearHeight = mark.nearHeight;
            node.farHeight = mark.farHeight;
        } else {
            delete node.nearHeight;
            delete node.farHeight;
        }
        if (!this.draft) return;
        this.draft.pitch = mark.pitch;
        this.draft.fov = mark.fov;
        if (this.draft.mode === "fixed") {
            this.world.setPitch(mark.pitch);
            this.world.setFov(mark.fov);
        }
    }

    private storeBlocks(node: SceneNode, blocks: ImageRect[]): void {
        if (blocks.length) node.blocks = blocks;
        else delete node.blocks;
    }

    private setRole(id: string, role: NodeRole): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || isRoomKind(node.kind) || node.kind === "skybox" || node.kind === "light" || node.kind === "text" || node.role === role) return;
        this.checkpoint(null);
        node.role = role;
        this.world.invalidate();
    }

    private setShape(id: string, shape: MeshShape): void {
        const node = this.draft?.nodes.find((item) => item.id === id && item.kind === "mesh");
        if (!node || node.shape === shape) return;
        this.checkpoint(null);
        node.shape = shape;
        this.world.invalidate();
    }

    private setMaterial(id: string, material: MeshMaterial): void {
        const node = this.draft?.nodes.find((item) => item.id === id && (item.kind === "mesh" || item.kind === "image"));
        if (!node) return;
        this.checkpoint(`material:${id}`);
        node.material = {
            color: material.color,
            roughness: Math.min(1, Math.max(0, material.roughness)),
            metalness: Math.min(1, Math.max(0, material.metalness)),
            emissive: material.emissive,
        };
    }

    private setLight(id: string, light: LightType, color: string, intensity: number, distance: number, angle: number): void {
        const node = this.draft?.nodes.find((item) => item.id === id && item.kind === "light");
        if (!node) return;
        this.checkpoint(`light:${id}`);
        const typeChanged = node.light !== light;
        node.light = light;
        node.color = color;
        node.intensity = Number.isFinite(intensity) ? Math.min(40, Math.max(0, intensity)) : node.intensity;
        node.distance = Number.isFinite(distance) ? Math.min(40, Math.max(0, distance)) : node.distance;
        node.angle = Number.isFinite(angle) ? Math.min(Math.PI / 2 - 0.02, Math.max(Math.PI / 180, angle)) : node.angle;
        if (typeChanged) this.world.invalidate();
    }

    private setUrl(id: string, url: string, name?: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node) return;
        if (node.url === url) return;
        this.checkpoint(null);
        node.url = url;
        this.assetsDirty = true;
        this.world.invalidate();
        if (name && url) this.namePickedAsset(node.kind === "model" ? "model" : "image", url, "", name);
    }

    private setName(id: string, name: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node) return;
        const typed = name.trim().slice(0, 24);
        const next = typed || nextNodeName(this.draft?.nodes ?? [], kindLabel(node.kind), node.id);
        if ((node.name ?? "") === next) return;
        this.checkpoint(`name:${id}`);
        node.name = next;
    }

    private nameNode(node: SceneNode): void {
        node.name = nextNodeName(this.draft?.nodes ?? [], kindLabel(node.kind));
    }

    private setTransform(id: string, part: "position" | "rotation" | "scale", axis: "x" | "y" | "z", value: number): void {
        if (!this.draft || !Number.isFinite(value)) return;
        if (id !== SPAWN_ID && !this.draft.nodes.some((item) => item.id === id)) return;
        const locked = this.draft.nodes.find((item) => item.id === id);
        if (locked && isLockedBackdrop(locked.kind)) return;
        this.checkpoint(`xform:${id}:${part}:${axis}`);
        if (id === SPAWN_ID) {
            const spawn = this.ensureSpawn();
            if (part === "position") spawn[axis] = value;
            else spawn[part][axis] = value;
            this.world.applySpawn(spawn);
            this.world.select(SPAWN_ID);
            return;
        }
        const node = this.draft.nodes.find((item) => item.id === id);
        if (!node) return;
        node[part][axis] = value;
        this.world.applyStoredTransform(node);
    }

    private closeFront(id: string, closed: boolean): void {
        const box = this.draft?.nodes.find((node) => node.id === id && isRoomKind(node.kind));
        if (!box || box.frontClosed === closed) return;
        this.checkpoint(null);
        box.frontClosed = closed;
        this.world.invalidate();
    }

    private setFrontColor(id: string, color: string): void {
        const box = this.draft?.nodes.find((node) => node.id === id && isRoomKind(node.kind));
        if (!box) return;
        this.checkpoint(`front:${id}`);
        box.frontColor = color;
        if (box.frontClosed) this.world.invalidate();
    }

    private addPost(): void {
        if (!this.draft) return;
        if (this.draft.nodes.length >= MAX_NODES) {
            this.ui.message(t("msg.nodeLimit", { max: MAX_NODES }));
            return;
        }
        this.checkpoint(null);
        const node = newPost();
        this.nameNode(node);
        this.draft.nodes.push(node);
        this.select(node.id);
        this.world.invalidate();
        this.ui.message(t("msg.postAdded"));
    }

    private addText(text: string): void {
        if (!this.draft) return;
        if (this.draft.nodes.length >= MAX_NODES) {
            this.ui.message(t("msg.nodeLimit", { max: MAX_NODES }));
            return;
        }
        this.checkpoint(null);
        const node = newText(this.draft.mode, this.world.flatShape(this.draft));
        this.nameNode(node);
        node.textStyle = normalizeTextLook({ ...(node.textStyle ?? {}), text });
        this.draft.nodes.push(node);
        this.select(node.id);
        this.world.invalidate();
        this.ui.message(t("msg.textAdded"));
    }

    private setTextLook(id: string, look: TextLook): void {
        const node = this.draft?.nodes.find((item) => item.id === id && item.kind === "text");
        if (!node) return;
        this.checkpoint(`text:${id}`);
        node.textStyle = normalizeTextLook(look);
    }

    applyFlat(id: string, place: { x: number; y: number; w: number; h: number; rotation: number }): void {
        const node = this.draft?.nodes.find((item) => item.id === id && (item.kind === "image" || item.kind === "text"));
        if (!node || !this.draft) return;
        if (this.refuseUrlEdit()) return;
        if (!this.flatOpen) {
            this.checkpoint(null);
            this.flatOpen = true;
            this.strokeKey = `flat:${id}`;
        }
        node.position.x = place.x;
        node.position.y = place.y;
        node.scale.x = place.w;
        node.scale.y = place.h;
        node.rotation.z = place.rotation;
        this.revision += 1;
        this.ui.markUsageDirty();
        this.syncUi();
    }

    private ensureSpawn(): SceneSpawn {
        if (!this.draft) throw new Error(t("msg.noDraft"));
        if (!this.draft.spawn) {
            this.draft.spawn = this.world.groundEntrance() ?? {
                x: 0, y: 0, z: 0,
                rotation: { x: 0, y: 0, z: 0 },
                scale: { x: 2, y: 1, z: 2 },
            };
        }
        return this.draft.spawn;
    }

    private placeSpawn(): void {
        if (!this.draft) return;
        const spawn = this.world.groundEntrance();
        if (!spawn) {
            this.ui.message(t("msg.floorMissing"));
            return;
        }
        this.checkpoint(null);
        this.draft.spawn = {
            x: spawn.x,
            y: spawn.y,
            z: spawn.z,
            rotation: { ...spawn.rotation },
            scale: { ...spawn.scale },
        };
        this.selected = SPAWN_ID;
        this.world.applySpawn(this.draft.spawn);
        this.world.select(SPAWN_ID);
        this.ui.message(t("msg.spawnFit"));
    }

    private resetLineup(): void {
        const scene = this.draft;
        const spawn = scene?.spawn ?? this.world.groundEntrance();
        if (!spawn) {
            this.ui.message(t("msg.floorBeforeLineup"));
            return;
        }
        const roster = ChatRoomCharacter.filter((character) => character.MemberNumber != null);
        let moved = 0;
        for (const character of roster) {
            if (character.MemberNumber == null) continue;
            const saved = character.IsPlayer() ? readPose(Player.MapData) : readPose(character.MapData);
            if (saved && this.world.walkableAt(saved.x, saved.z)) continue;
            const index = roster.findIndex((item) => item.MemberNumber === character.MemberNumber);
            const spot = this.world.lineupPoint(spawn, index, roster.length);
            const pose = { x: spot.x, y: 0, z: spot.z, yaw: spawn.rotation.y };
            if (character.IsPlayer()) {
                this.poses.setLocal(pose);
                this.poses.clearGoal();
                writeLocalPose(pose);
                this.poses.markAnchored();
            } else {
                this.poses.snap(character.MemberNumber, pose);
            }
            moved += 1;
        }
        this.ui.message(moved ? t("msg.lineupMoved", { count: moved }) : t("msg.lineupNone"));
    }

    private setFacing(id: string, facing: ImageFacing): void {
        const node = this.draft?.nodes.find((item) => item.id === id && (item.kind === "image" || item.kind === "text"));
        if (!node || node.facing === facing) return;
        this.checkpoint(null);
        node.facing = facing;
    }

    private clearSpawn(): void {
        if (!this.draft || this.draft.spawn == null) return;
        this.checkpoint(null);
        this.draft.spawn = undefined;
        this.selected = SPAWN_ID;
        this.ui.message(t("msg.spawnCleared"));
    }

    private moveNode(id: string, parentId: string | null, index: number): void {
        if (!this.draft) return;
        const moving = this.draft.nodes.find((item) => item.id === id);
        if (moving && isLockedBackdrop(moving.kind) && parentId) return;
        const next = moveNodeInScene(this.draft.nodes, id, parentId, index);
        if (!next) return;
        this.checkpoint(null);
        this.draft.nodes = next;
        const node = next.find((item) => item.id === id);
        if (!node) return;
        this.world.keepWorld(node);
        this.world.sync(this.draft, true);
    }

    remove(id: string | null): void {
        if (!this.draft || !id) return;
        if (this.book?.scenes.some((slot) => slot.id === id)) {
            this.removeSceneSlot(id);
            return;
        }
        if (this.refuseUrlEdit()) return;
        if (id === SPAWN_ID) {
            this.clearSpawn();
            return;
        }
        if (!this.draft.nodes.some((node) => node.id === id)) return;
        this.checkpoint(null);
        const removed = this.draft.nodes.find((node) => node.id === id);
        for (const node of this.draft.nodes) {
            if (node.parent === id) node.parent = removed?.parent;
        }
        this.draft.nodes = this.draft.nodes.filter((node) => node.id !== id);
        if (this.selected === id) this.selected = null;
        this.world.select(null);
        this.world.invalidate();
    }
}

function nodeTitle(node: SceneNode): string {
    return node.name?.trim() || kindLabel(node.kind);
}

function sceneAssetRefLines(scene: SceneData, asset: SceneAsset, sceneName: string): string[] {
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

function stripSceneAsset(scene: SceneData, asset: SceneAsset): void {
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

function sceneRefLines(scene: SceneData, url: string, sceneName: string): string[] {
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

function sceneHasUrl(scene: SceneData, url: string): boolean {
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

function stripSceneUrl(scene: SceneData, url: string): void {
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

function slotTitle(slot: SceneSlot | null): string {
    return slot?.name?.trim() || t("ui.scene");
}
