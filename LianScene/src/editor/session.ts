import type { EditorActions } from "./panel";
import { SPAWN_ID } from "./panel";
import { EditHistory, snapshotOf, type EditSnapshot } from "./history";
import type { JsonLibrary } from "../download/jsonLibrary";
import type { TextLibrary } from "../download/textLibrary";
import { bindSceneAssets, dropUnusedAssets, unusedAssets } from "../document/assets";
import { packRoomBook, slotOf, cloneBook } from "../document/book";
import { cloneScene, moveNodeInScene, newLight, newMesh, newNode, newPost, newText, nextNodeName, sceneKey, spawnTransform } from "../document/nodes";
import { mergeRoomEditScene, parseOwnedId } from "../document/mergeScene";
import { ShaderResolveCache } from "../document/shaders";
import { readPose, writeLocalPose } from "../sync/pose";
import { assignParams } from "./params";
import { editBlocks, editCorners, editFarWall } from "./corners";
import { type RoomMark } from "../scene/roomBox";
import { modeOf, keepsKind, sceneModeOf } from "../scene/modes";
import { SceneWorld } from "../scene/world";
import { lineupSlots } from "../scene/lineupSlots";
import { sameAsset } from "../assetUrl";
import { DEFAULT_FIXED_PITCH, DEFAULT_FOV, emptyScene, emptySlot, FIXED_PITCH_MAX, FIXED_PITCH_MIN, FOV_MAX, FOV_MIN, MAX_ENV_SHADER, MAX_LIGHTS, MAX_NODES, MAX_SCENE_NAME, MAX_SCENE_URL, MAX_SCENES, MAX_SHADER_URL, clampRoomScale, defaultCorners, isLockedBackdrop, isRoomKind, type AssetKind, type ImageFacing, type ImagePoint, type ImageRect, type LightType, type MaterialType, type MeshMaterial, type MeshShape, type NodeRole, type RoomBook, type SceneData, type SceneMode, type SceneNode, type ScenePose, type SceneSlot, type SceneSpawn, type ScriptParam, type ShaderParam, type TextLook, type WrapMode } from "../types";
import { normalizeTextLook } from "../scene/textPlate";
import { kindLabel, t } from "../locale";
import { ENV_RESERVED, keptParams } from "../scene/shaderPlate";
import * as nodeOps from "./data/nodeOps";
import * as assetOps from "./data/assetOps";
import * as library from "./data/libraryOps";
import { NO, type Axis, type FlatPlace, type OpResult, type Part } from "./data/nodeOps";
import { insertGroup, insertProblem, type NodeGroup } from "./data/insertGroup";
import { keepWorldDuring, keepWorldOf } from "../document/transform";
import { nodeTitle, sceneAssetRefLines, sceneHasUrl, sceneRefLines, slotTitle, stripSceneUrl } from "./data/assetRefs";

/** 会话改完场景后通知界面。界面不直接改草稿。 */
export interface EditSurface {
    message(text: string): void;
    sync(book: RoomBook | null, scene: SceneData | null, currentId: string | null, selected: string | null): void;
    finishSetup(): void;
    showSheetStep(): void;
    showBackgroundStep(): void;
    showModeStep(): void;
    showDoneStep(): void;
    setHistory(canUndo: boolean, canRedo: boolean): void;
    forgetInspector(): void;
    markUsageDirty(): void;
}

/** 重排入口时要写回角色位置。场景草稿不管这个。 */
export interface PosePort {
    setLocal(pose: ScenePose): void;
    clearGoal(): void;
    snap(member: number, pose: ScenePose): void;
    walkLocal(x: number, z: number): void;
    walkOther(member: number, x: number, z: number): void;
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

    /** 房间草稿里还没被引用的资产。网址场景没有本地资产库。 */
    unusedAssets(): { scene: string; name: string }[] {
        if (!this.book) return [];
        this.commitAssets();
        const out: { scene: string; name: string }[] = [];
        for (const slot of this.book.scenes) {
            if (slot.url || !slot.scene) continue;
            const sceneName = slotTitle(slot);
            for (const asset of unusedAssets(slot.scene)) {
                out.push({ scene: sceneName, name: asset.name?.trim() || asset.url?.trim() || asset.id });
            }
        }
        return out;
    }

    /** 删掉各场景里未引用的资产，并记一步撤销。 */
    dropUnusedAssets(): number {
        if (!this.book || !this.currentId) return 0;
        this.commitAssets();
        const before = this.capture();
        let count = 0;
        for (const slot of this.book.scenes) {
            if (!slot.url && slot.scene) count += dropUnusedAssets(slot.scene);
        }
        if (!count) return 0;
        this.record(null, before);
        this.syncUi();
        return count;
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

    /** 从零创建时先选模式，不改已有场景。 */
    beginCreateSetup(): void {
        this.settingUp = true;
        this.select(null);
        this.ui.showModeStep();
        this.syncUi();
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
            placeSetupFixed: edit((url, mark, blocks) => this.placeSetupFixed(url, mark, blocks)),
            placeSetupBox: edit((url, corners) => this.placeSetupBox(url, corners)),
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
            addSampleScene: (name, scene) => this.addSampleScene(name, scene),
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
            setPostScope: edit((id, scope) => this.apply(null, (scene) => assetOps.setPostScope(scene, id, scope))),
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
            setBindMove: (on) => this.setBindMove(on),
            undo: () => this.undo(),
            redo: () => this.redo(),
            retryAsset: () => undefined,
            deleteAsset: () => undefined,
            assetRefs: () => [],
            groupProblem: (group) => this.groupProblem(group),
            addGroup: (group) => !this.refuseUrlEdit() && this.addGroup(group),
        };
    }

    private groupProblem(group: NodeGroup): string | null {
        if (!this.draft) return t("msg.noDraft");
        if (this.urlLocked()) return t("msg.urlSceneReadonly");
        return insertProblem(group, this.draft);
    }

    /** 从收藏夹添加一组节点。记一步撤销，添加后选中根节点。 */
    private addGroup(group: NodeGroup): boolean {
        const problem = this.groupProblem(group);
        if (problem) {
            this.ui.message(problem);
            return false;
        }
        const result = this.apply(null, (scene) => {
            const inserted = insertGroup(group, scene);
            scene.assets = [...scene.assets ?? [], ...inserted.added];
            scene.nodes.push(...inserted.nodes);
            bindSceneAssets(scene);
            return { changed: true, invalidate: true, id: inserted.rootId, message: t("fav.inserted") };
        });
        if (!result.id) return false;
        this.commitAssets();
        this.select(result.id);
        this.syncUi();
        return true;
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

    private merging(key: string | null): boolean {
        return key !== null && key === this.strokeKey && performance.now() < this.strokeUntil;
    }

    /** key 相同且还在滑动窗口里时，不再另起一步。null 每次都单独记。 */
    private checkpoint(key: string | null): void {
        if (!this.draft) return;
        this.record(key, this.merging(key) ? null : this.capture());
    }

    private record(key: string | null, before: EditSnapshot | null): void {
        if (before) this.history.push(before);
        this.markTouched();
        this.revision += 1;
        this.assetsDirty = true;
        this.strokeKey = key;
        this.strokeUntil = key === null ? 0 : performance.now() + STROKE_MS;
        this.ui.markUsageDirty();
        this.ui.setHistory(this.history.canUndo, this.history.canRedo);
    }

    /** 先留快照再改。没改动时丢掉快照，不记这一步。 */
    private apply(key: string | null, op: (scene: SceneData) => OpResult): OpResult {
        const scene = this.draft;
        if (!scene) return NO;
        const before = this.merging(key) ? null : this.capture();
        const result = op(scene);
        if (result.message) this.ui.message(result.message);
        if (!result.changed) return result;
        this.record(key, before);
        if (result.invalidate) this.world.invalidate();
        return result;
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

    /** 当前场景按哪套规则换算父子变换。2D 要背景图宽高比。 */
    private transformSpace(): { flat: boolean; aspect: number } {
        const flat = modeOf(this.draft?.mode).flatEdit;
        return { flat, aspect: flat ? this.world.flatAspect(this.draft) : 1 };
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
        if (!clean) {
            this.select(null);
            this.ui.showModeStep();
            this.syncUi();
        } else this.ui.finishSetup();
    }

    /** 范例场景直接作为新场景放进房间，不再走选模式。 */
    private addSampleScene(name: string, scene: SceneData): boolean {
        if (!this.book) return false;
        const current = this.currentSlot();
        const replaceEmpty = this.settingUp && Boolean(current) && !current?.url && (this.draft?.nodes.length ?? 0) === 0;
        if (!replaceEmpty && this.book.scenes.length >= MAX_SCENES) {
            this.ui.message(t("msg.sceneLimit", { max: MAX_SCENES }));
            return false;
        }
        this.checkpoint(null);
        const next = cloneScene(scene);
        bindSceneAssets(next);
        const slot = replaceEmpty && current ? current : emptySlot(name);
        slot.scene = next;
        delete slot.url;
        delete slot.pack;
        const clean = name.trim().slice(0, MAX_SCENE_NAME);
        if (clean) slot.name = clean;
        if (!replaceEmpty) this.book.scenes.push(slot);
        this.currentId = slot.id;
        this.selected = slot.id;
        this.settingUp = false;
        this.assetsDirty = true;
        this.applyDownloads();
        this.showCurrent();
        this.ui.finishSetup();
        this.syncUi();
        this.ui.message(t("fav.sceneImported", { name: slotTitle(slot) }));
        return true;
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

    private setBindMove(on: boolean): void {
        if (!this.book || (this.book.bindMove === true) === on) return;
        this.checkpoint(null);
        if (on) this.book.bindMove = true;
        else delete this.book.bindMove;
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
        if (!this.apply(null, (scene) => library.dropLibraryAsset(scene, id)).changed) return;
        this.commitAssets();
        this.syncUi();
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
        this.ui.showBackgroundStep();
        this.ui.message(mode === "fixed" ? t("msg.pickFixed") : mode === "2d" ? t("msg.pickSheet") : t("msg.pickRoomBox"));
        this.syncUi();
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
        const draft = this.draft;
        const orphans = draft.nodes.filter((node) => node.parent && gone.has(node.parent)).map((node) => node.id);
        const restore = keepWorldOf(() => draft.nodes, orphans, this.transformSpace());
        for (const node of draft.nodes) {
            if (node.parent && gone.has(node.parent)) delete node.parent;
        }
        restore();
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
        if (this.settingUp) this.ui.showDoneStep();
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

    private setAssetName(id: string, name: string): void {
        this.apply(`asset-name:${id}`, (scene) => library.setAssetName(scene, id, name));
    }

    private namePickedAsset(kind: AssetKind, url: string, source: string, name: string): void {
        this.apply(null, (scene) => library.namePickedAsset(scene, kind, url, source, name));
    }

    /** 往资产库加一条，可以先不挂到节点上。已有同内容时沿用原来的 GUID。 */
    private addLibraryAsset(kind: AssetKind, url: string, source: string, wrap: WrapMode, name: string): string {
        return this.apply(null, (scene) => library.addLibraryAsset(scene, kind, url, source, wrap, name)).id ?? "";
    }

    private setAssetUrl(id: string, url: string): void {
        this.apply(null, (scene) => library.setAssetUrl(scene, id, url));
    }

    private setAssetWrap(id: string, wrap: WrapMode): void {
        this.apply(null, (scene) => library.setAssetWrap(scene, id, wrap));
    }

    private setAssetShader(id: string, source: string): void {
        this.apply(null, (scene) => library.setAssetShader(scene, id, source));
    }

    private setAssetShaderUrl(id: string, url: string): void {
        this.apply(null, (scene) => library.setAssetShaderUrl(scene, id, url));
    }

    private setAssetScript(id: string, source: string): void {
        this.apply(null, (scene) => library.setAssetScript(scene, id, source));
    }

    private setAssetScriptUrl(id: string, url: string): void {
        this.apply(null, (scene) => library.setAssetScriptUrl(scene, id, url));
    }

    private setEnvMaps(maps: ShaderParam[]): void {
        if (!this.draft) return;
        this.checkpoint("env-maps");
        const next = assignParams(maps);
        if (next) this.draft.envMaps = next;
        else delete this.draft.envMaps;
    }

    private setMaterialType(id: string, type: MaterialType): void {
        this.apply(null, (scene) => assetOps.setMaterialType(scene, id, type));
    }

    private setShader(id: string, source: string): void {
        this.apply(null, (scene) => assetOps.setShader(scene, id, source));
    }

    private setShaderUrl(id: string, url: string): void {
        this.apply(null, (scene) => assetOps.setShaderUrl(scene, id, url));
    }

    private bindNodeShader(id: string, url: string, source: string, name?: string, assetId?: string): void {
        this.apply(null, (scene) => assetOps.bindNodeShader(scene, id, url, source, name, assetId));
    }

    private bindEnvShader(url: string, source: string, name?: string, assetId?: string): void {
        this.apply(null, (scene) => assetOps.bindEnvShader(scene, url, source, name, assetId));
    }

    private setShaderMaps(id: string, maps: ShaderParam[]): void {
        this.apply(`maps:${id}`, (scene) => assetOps.setShaderMaps(scene, id, maps));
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
        this.apply(null, (scene) => assetOps.bindNodeScript(scene, id, url, source, name, assetId));
    }

    private setScriptMaps(id: string, maps: ScriptParam[]): void {
        this.apply(`script-maps:${id}`, (scene) => assetOps.setScriptMaps(scene, id, maps));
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
        this.apply(`room-scale:${id}`, (scene) => nodeOps.setRoomScale(scene, id, roomScale));
    }

    private setFar(id: string, url: string, name?: string): void {
        this.apply(null, (scene) => nodeOps.setFar(scene, id, url, name));
    }

    private setFarDistance(id: string, distance: number): void {
        this.apply(`far:${id}`, (scene) => nodeOps.setFarDistance(scene, id, distance));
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
            if (this.settingUp) this.ui.showDoneStep();
        });
    }

    /** 引导里已经标好运处墙面，不再另开窗口。 */
    placeSetupBox(url: string, corners: ImagePoint[]): void {
        if (!this.draft || !url) return;
        this.checkpoint(null);
        const node = newNode("roomBox", url, "ground");
        this.nameNode(node);
        node.corners = corners;
        this.draft.nodes.push(node);
        this.select(node.id);
        this.world.invalidate();
        this.ui.message(t("msg.roomBoxMade"));
        if (this.settingUp) this.ui.showDoneStep();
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
            if (this.settingUp) this.ui.showDoneStep();
        });
    }

    /** 引导里已经标好地面，不再另开窗口。 */
    placeSetupFixed(url: string, mark: RoomMark, blocks: ImageRect[]): void {
        if (!this.draft || !url) return;
        this.checkpoint(null);
        this.draft.mode = "fixed";
        this.draft.pitch = this.draft.pitch ?? DEFAULT_FIXED_PITCH;
        this.draft.fov = this.draft.fov ?? DEFAULT_FOV;
        const node = newNode("fixedRoom", url, "ground");
        this.nameNode(node);
        this.applyRoomMark(node, mark);
        this.storeBlocks(node, blocks);
        this.draft.nodes.push(node);
        this.select(node.id);
        this.world.invalidate();
        this.ui.message(t("msg.fixedMade"));
        if (this.settingUp) this.ui.showDoneStep();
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
        this.apply(null, (scene) => nodeOps.setRole(scene, id, role));
    }

    private setShape(id: string, shape: MeshShape): void {
        this.apply(null, (scene) => nodeOps.setShape(scene, id, shape));
    }

    private setMaterial(id: string, material: MeshMaterial): void {
        this.apply(`material:${id}`, (scene) => nodeOps.setMaterial(scene, id, material));
    }

    private setLight(id: string, light: LightType, color: string, intensity: number, distance: number, angle: number): void {
        this.apply(`light:${id}`, (scene) => nodeOps.setLight(scene, id, light, color, intensity, distance, angle));
    }

    private setUrl(id: string, url: string, name?: string): void {
        this.apply(null, (scene) => nodeOps.setUrl(scene, id, url, name));
    }

    private setName(id: string, name: string): void {
        this.apply(`name:${id}`, (scene) => nodeOps.setName(scene, id, name));
    }

    private nameNode(node: SceneNode): void {
        node.name = nextNodeName(this.draft?.nodes ?? [], kindLabel(node.kind));
    }

    private setTransform(id: string, part: Part, axis: Axis, value: number): void {
        if (!this.draft || !Number.isFinite(value)) return;
        const key = `xform:${id}:${part}:${axis}`;
        if (id === SPAWN_ID) {
            this.checkpoint(key);
            const spawn = this.ensureSpawn();
            if (part === "position") spawn[axis] = value;
            else spawn[part][axis] = value;
            this.world.applySpawn(spawn);
            this.world.select(SPAWN_ID);
            return;
        }
        const result = this.apply(key, (scene) => nodeOps.setTransform(scene, id, part, axis, value));
        const node = this.draft.nodes.find((item) => item.id === id);
        if (result.changed && node) this.world.applyStoredTransform(node);
    }

    private closeFront(id: string, closed: boolean): void {
        this.apply(null, (scene) => nodeOps.closeFront(scene, id, closed));
    }

    private setFrontColor(id: string, color: string): void {
        this.apply(`front:${id}`, (scene) => nodeOps.setFrontColor(scene, id, color));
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
        this.apply(`text:${id}`, (scene) => nodeOps.setTextLook(scene, id, look));
    }

    applyFlat(id: string, place: FlatPlace): void {
        if (!this.draft) return;
        if (this.refuseUrlEdit()) return;
        const before = this.flatOpen ? null : this.capture();
        if (!nodeOps.placeFlat(this.draft, id, place).changed) return;
        if (before) {
            this.record(null, before);
            this.flatOpen = true;
            this.strokeKey = `flat:${id}`;
        } else {
            this.revision += 1;
            this.ui.markUsageDirty();
        }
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
        // 重排时先清空站位，再按预定格从头补上。
        const slots = lineupSlots(roster.map((character) => ({
            member: character.MemberNumber as number,
            pose: null,
        })), (slot) => this.world.lineupPoint(spawn, slot));
        let moved = 0;
        for (const character of roster) {
            if (character.MemberNumber == null) continue;
            const spot = this.world.lineupPoint(spawn, slots.get(character.MemberNumber) ?? 0);
            const pose = { x: spot.x, y: 0, z: spot.z, yaw: spawn.rotation.y };
            if (character.IsPlayer()) {
                this.poses.walkLocal(spot.x, spot.z);
                this.poses.markAnchored();
            } else if (readPose(character.MapData)) {
                // 装了插件的人自己走路过去，和「移动TA」同一条路。
                this.poses.walkOther(character.MemberNumber, spot.x, spot.z);
            } else {
                this.poses.snap(character.MemberNumber, pose);
            }
            moved += 1;
        }
        this.ui.message(moved ? t("msg.lineupMoved", { count: moved }) : t("msg.lineupNone"));
    }

    private setFacing(id: string, facing: ImageFacing): void {
        this.apply(null, (scene) => nodeOps.setFacing(scene, id, facing));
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
        const draft = this.draft;
        // 换父节点时画面上不动：先记下实际摆放，换完再换算成新父节点下的本地值。
        const restore = keepWorldDuring(() => draft.nodes, id, this.transformSpace());
        const next = moveNodeInScene(draft.nodes.map((node) => ({ ...node })), id, parentId, index);
        if (!next) return;
        this.checkpoint(null);
        draft.nodes = next;
        restore();
        this.world.sync(draft, true);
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
        if (!this.apply(null, (scene) => nodeOps.removeNode(scene, id, this.transformSpace())).changed) return;
        if (this.selected === id) this.selected = null;
        this.world.select(null);
    }
}
