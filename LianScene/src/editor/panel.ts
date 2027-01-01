import { sceneText } from "../document/codec";
import { roomUpdateBytes } from "../sync/packet";
import { DEFAULT_FIXED_PITCH, DEFAULT_FOV, isEntityKind, isRoomKind, MAX_ROOM_PACKET_BYTES, MAX_SHARE_PACKET_BYTES, type AssetKind, type ImageFacing, type ImagePoint, type ImageRect, type LightType, type MaterialType, type MeshMaterial, type MeshShape, type NodeRole, type RoomBook, type SceneData, type SceneMode, type SceneNode, type ScriptParam, type ShaderParam, type TextLook, type WrapMode } from "../types";
import { dismissConfirm } from "./confirmDialog";
import { dismissPicker, pickImage } from "./picker";
import { closeSceneWizard, paintSceneWizard, type WizardStep } from "./sceneWizard";
import { readSceneSamples, sceneSampleFor, sceneSamplesFor } from "./sceneSamples";
import { previewUrl } from "../sync/hostTrust";
import { editCorners, editFarWall, type MarkMount } from "./corners";
import type { RoomMark } from "../scene/roomBox";
import { nextAssetName } from "./assetPicker";
import { defaultRoomBackgroundUrl } from "../scene/roomBackground";
import { sceneModeOf } from "../scene/modes";
import { dismissAssetPicker } from "./assetPicker";
import { ENV_RESERVED } from "../scene/shaderPlate";
import { dismissSceneTransfer, openSceneTransfer } from "./transfer";
import { t } from "../locale";
import { ensureStyle } from "./panel/styles";
import { askDeleteScene, askDropAsset, button, clamp, declSig, hint, section, urlSig } from "./panel/widgets";
import { NodeInspector } from "./panel/nodeInspector";
import { LibraryWindow } from "./panel/libraryWindow";
import { BookWindow } from "./panel/bookWindow";
import { AddMenu } from "./panel/addMenu";
import { NodeList, SPAWN_ID } from "./panel/nodeList";
import { SceneInspector } from "./panel/sceneInspector";
import type { NodeGroup } from "./data/insertGroup";
import { personalCaps, roomCaps, type EditCaps } from "./data/source";
import { FavoritesWindow, favoriteError } from "./panel/favoritesWindow";
import { favoriteHashes, GroupHashCache, makeFavorite, saveFavorite } from "./favorites";

export { SPAWN_ID };

type Axis = "x" | "y" | "z";
type TransformPart = "position" | "rotation" | "scale";

export interface EditorActions {
    toggleEdit(): void;
    save(): void;
    toggleClassic(): void;
    select(id: string | null): void;
    addImage(url: string, role: NodeRole): void;
    addModel(url: string, role: NodeRole): void;
    addRoom(url: string, kind?: "roomBox" | "fixedRoom"): void;
    addSky(url: string): void;
    addMesh(shape: MeshShape, role: NodeRole): void;
    addLight(light: LightType): void;
    reconfigureRoom(id: string): void;
    markBlocks(id: string): void;
    setRole(id: string, role: NodeRole): void;
    setShape(id: string, shape: MeshShape): void;
    setMaterial(id: string, material: MeshMaterial): void;
    setLight(id: string, light: LightType, color: string, intensity: number, distance: number, angle: number): void;
    setUrl(id: string, url: string, name?: string): void;
    setTransform(id: string, part: TransformPart, axis: Axis, value: number): void;
    setName(id: string, name: string): void;
    closeFront(id: string, closed: boolean): void;
    setFrontColor(id: string, color: string): void;
    setMode(mode: "translate" | "rotate" | "scale"): void;
    setSceneMode(mode: SceneMode): void;
    setFixedPitch(pitch: number): void;
    setFov(fov: number): void;
    setRoomScale(id: string, roomScale: number): void;
    setFar(id: string, url: string, name?: string): void;
    setFarDistance(id: string, distance: number): void;
    finishSetup(): void;
    placeSetupFixed(url: string, mark: RoomMark, blocks: ImageRect[]): void;
    placeSetupBox(url: string, corners: ImagePoint[]): void;
    remove(id: string): void;
    moveNode(id: string, parentId: string | null, index: number): void;
    placeSpawn(): void;
    clearSpawn(): void;
    resetLineup(): void;
    setFacing(id: string, facing: ImageFacing): void;
    replaceScene(scene: SceneData): void;
    deleteScene(): void;
    selectScene(id: string): void;
    addScene(name: string, url: string): void;
    /** 把一份场景范例加进房间，并切到这个新场景。成功返回 true。 */
    addSampleScene(name: string, scene: SceneData): boolean;
    setMainScene(id: string): void;
    setSceneName(id: string, name: string): void;
    setSceneUrl(id: string, url: string): void;
    removeSceneSlot(id: string): void;
    setEnv(source: string): void;
    setEnvUrl(url: string): void;
    setTexture(url: string, wrap: WrapMode): void;
    setAssetUrl(id: string, url: string): void;
    setAssetWrap(id: string, wrap: WrapMode): void;
    setAssetShader(id: string, source: string): void;
    setAssetShaderUrl(id: string, url: string): void;
    setAssetName(id: string, name: string): void;
    libraryAssetRefs(id: string): string[];
    dropLibraryAsset(id: string): void;
    namePickedAsset(kind: AssetKind, url: string, source: string, name: string): void;
    addLibraryAsset(kind: AssetKind, url: string, source: string, wrap: WrapMode, name: string): string;
    setEnvMaps(maps: ShaderParam[]): void;
    setMaterialType(id: string, type: MaterialType): void;
    setPostScope(id: string, scope: import("../types").PostScope): void;
    addSheet(url: string): void;
    setShader(id: string, source: string): void;
    setShaderUrl(id: string, url: string): void;
    bindNodeShader(id: string, url: string, source: string, name?: string, assetId?: string): void;
    bindEnvShader(url: string, source: string, name?: string, assetId?: string): void;
    setShaderMaps(id: string, maps: ShaderParam[]): void;
    bindNodeScript(id: string, url: string, source: string, name?: string, assetId?: string): void;
    setScriptMaps(id: string, maps: ScriptParam[]): void;
    setAssetScript(id: string, source: string): void;
    setAssetScriptUrl(id: string, url: string): void;
    addText(text: string): void;
    addPost(): void;
    setTextLook(id: string, look: TextLook): void;
    setSharePerm(perm: import("../types").SharePerm): void;
    setShareKind(kind: import("../types").ShareKind, on: boolean): void;
    setShareLibrary(on: boolean): void;
    setShareScripts(on: boolean): void;
    setBindMove(on: boolean): void;
    undo(): void;
    redo(): void;
    retryAsset(url: string): void;
    deleteAsset(url: string): void;
    assetRefs(url: string): string[];
    /** 收藏夹里的一组节点能不能放进当前场景。能放时返回 null，否则返回原因。 */
    groupProblem(group: NodeGroup): string | null;
    /** 把一组节点拷进当前场景并选中根节点。成功返回 true。 */
    addGroup(group: NodeGroup): boolean;
}

export interface EditorAsset {
    url: string;
    label: string;
    state: "loading" | "ready" | "failed" | "blocked";
}

export class EditorPanel {
    readonly root = document.createElement("div");
    private readonly edit = document.createElement("button");
    private readonly classic = document.createElement("button");
    private readonly save = document.createElement("button");
    private readonly more = document.createElement("button");
    private readonly moreMenu = document.createElement("div");
    private readonly usage = document.createElement("span");
    private readonly undoBtn = document.createElement("button");
    private readonly redoBtn = document.createElement("button");
    private readonly title = document.createElement("span");
    private readonly titleLabel = document.createTextNode("");
    private addBtn: HTMLButtonElement | null = null;
    private addSceneBtn: HTMLButtonElement | null = null;
    private readonly libraryBtn = document.createElement("button");
    private readonly libraryWin: LibraryWindow;
    private readonly bookWindow: BookWindow;
    private readonly transfer = document.createElement("button");
    /** ⋯ 里的房间场景设置。分享权限这些只在这里改。 */
    private readonly bookBtn = document.createElement("button");
    private readonly removeScene = document.createElement("button");
    private readonly stageTitle = document.createElement("span");
    private readonly editorBody = document.createElement("div");
    private readonly assets = document.createElement("div");
    private assetKey = "";
    private readonly inspector = document.createElement("div");
    private readonly status = document.createElement("div");
    private readonly adder: AddMenu;
    private readonly nodeList: NodeList;
    private readonly sceneIns: SceneInspector;
    private readonly tools = document.createElement("div");
    readonly stage = document.createElement("div");
    readonly previewBody = document.createElement("div");
    private readonly toolButtons = new Map<"translate" | "rotate" | "scale", HTMLButtonElement>();
    private editing = false;
    private listKey = "";
    private inspectorKey = "";
    private holdInspector = false;
    private anchorReady = false;
    private anchorSelection: string | null = null;
    private setupStep: WizardStep | "sheet" | null = null;
    private samplesReturn: WizardStep | "sheet" | null = null;
    private sampleMode: SceneMode = "fixed";
    private wizardKey = "";
    private setupUrl = "";
    private setupName = "";
    private markMount: MarkMount | null = null;
    private scene: SceneData | null = null;
    private book: RoomBook | null = null;
    private currentId: string | null = null;
    private locked = false;
    private personal = false;
    private shareUsed = 0;
    private usageDirty = true;
    private usageDue = 0;
    private readonly ins: NodeInspector;
    /** 当前数据源允许做什么。每次 sync 按当前编辑重新算。 */
    private caps: EditCaps = roomCaps(null, null, null);
    private readonly favorites: FavoritesWindow;
    private readonly favoritesBtn = document.createElement("button");
    private readonly favoriteHashes = new GroupHashCache();

    constructor(private readonly actions: EditorActions) {
        this.ins = new NodeInspector(actions, {
            scene: () => this.scene,
            locked: () => this.locked,
            message: (text) => this.message(text),
            openLibraryAsset: (id) => this.libraryWin.openAsset(id),
            gizmo: () => true,
            nameExtra: (node) => this.favoriteButton(node),
        });
        this.favorites = new FavoritesWindow({
            message: (text) => this.message(text),
            problem: (group) => this.actions.groupProblem(group),
            insert: (group) => {
                this.holdInspector = false;
                this.anchorReady = false;
                return this.actions.addGroup(group);
            },
            importScene: (name, scene) => this.actions.addSampleScene(name, scene),
            bindDrag: (handle, target) => this.bindWindowDrag(handle, target),
            resizeHandle: (target, minW, minH) => this.resizeHandle(target, minW, minH),
            anchor: () => this.root.getBoundingClientRect(),
            changed: () => {
                this.inspectorKey = "";
            },
        });
        this.nodeList = new NodeList({
            book: () => this.book,
            scene: () => this.scene,
            currentId: () => this.currentId,
            personal: () => this.personal,
            caps: () => this.caps,
            actions: () => this.actions,
            message: (text) => this.message(text),
            repaint: () => {
                this.listKey = "";
            },
            release: () => {
                this.holdInspector = false;
                this.anchorReady = false;
            },
        });
        this.adder = new AddMenu({
            scene: () => this.scene,
            caps: () => this.caps,
            actions: () => this.actions,
            inspector: () => this.ins,
            openFavorites: () => this.favorites.show(),
            showForm: (key, form) => {
                this.holdInspector = true;
                this.anchorReady = false;
                this.ins.liveInputs.clear();
                this.inspector.replaceChildren(form);
                this.inspectorKey = key;
            },
        });
        this.sceneIns = new SceneInspector({
            book: () => this.book,
            scene: () => this.scene,
            currentId: () => this.currentId,
            setupStep: () => this.setupStep,
            actions: () => this.actions,
            message: (text) => this.message(text),
            inspector: () => this.ins,
            openAsset: (id) => this.libraryWin.openAsset(id),
        });
        this.libraryWin = new LibraryWindow({
            scene: () => this.scene,
            locked: () => this.locked,
            actions: () => this.actions,
            message: (text) => this.message(text),
            inspector: () => this.ins,
            button: this.libraryBtn,
            anchor: () => this.root.getBoundingClientRect(),
            bindDrag: (handle, target) => this.bindWindowDrag(handle, target),
            resizeHandle: (target, minW, minH) => this.resizeHandle(target, minW, minH),
        });
        this.bookWindow = new BookWindow({
            book: () => this.book,
            scene: () => this.scene,
            actions: () => this.actions,
            sceneInspector: () => this.sceneIns,
            button: this.bookBtn,
            anchor: () => this.root.getBoundingClientRect(),
            bindDrag: (handle, target) => this.bindWindowDrag(handle, target),
            resizeHandle: (target, minW, minH) => this.resizeHandle(target, minW, minH),
        });
        this.favoritesBtn.type = "button";
        this.favoritesBtn.className = "lse-btn";
        this.favoritesBtn.style.display = "none";
        this.favoritesBtn.onclick = () => this.favorites.toggle();
        ensureStyle();
        this.root.className = "lse";
        this.edit.className = "lse-btn";
        this.classic.className = "lse-btn";
        this.save.className = "lse-btn lse-btn-primary";
        this.more.className = "lse-btn";
        this.more.type = "button";
        this.more.textContent = "…";
        this.undoBtn.type = "button";
        this.undoBtn.className = "lse-btn";
        this.undoBtn.title = "Ctrl+Z";
        this.undoBtn.disabled = true;
        this.undoBtn.onclick = () => this.actions.undo();
        this.redoBtn.type = "button";
        this.redoBtn.className = "lse-btn";
        this.redoBtn.title = "Ctrl+Shift+Z";
        this.redoBtn.disabled = true;
        this.redoBtn.onclick = () => this.actions.redo();
        this.edit.onclick = () => this.actions.toggleEdit();
        this.classic.onclick = () => this.actions.toggleClassic();
        this.save.onclick = () => this.actions.save();
        this.more.onclick = (event) => {
            event.stopPropagation();
            const open = this.moreMenu.style.display === "flex";
            this.moreMenu.style.display = open ? "none" : "flex";
        };
        this.moreMenu.className = "lse-menu lse-more-menu";
        this.transfer.type = "button";
        this.transfer.className = "lse-menu-item";
        this.transfer.onclick = (event) => {
            event.stopPropagation();
            this.moreMenu.style.display = "none";
            if (!this.scene) return;
            openSceneTransfer(() => sceneText(this.scene as SceneData), (scene) => this.actions.replaceScene(scene));
        };
        this.removeScene.type = "button";
        this.removeScene.className = "lse-menu-item lse-menu-danger";
        this.removeScene.onclick = (event) => {
            event.stopPropagation();
            this.moreMenu.style.display = "none";
            askDeleteScene(() => this.actions.deleteScene());
        };
        this.bookBtn.type = "button";
        this.bookBtn.className = "lse-menu-item";
        this.bookBtn.onclick = (event) => {
            event.stopPropagation();
            this.moreMenu.style.display = "none";
            this.bookWindow.toggle();
        };
        this.moreMenu.append(this.bookBtn, this.transfer, this.removeScene);
        const moreWrap = document.createElement("div");
        moreWrap.className = "lse-more";
        moreWrap.append(this.more, this.moreMenu);
        const head = document.createElement("div");
        head.className = "lse-head";
        this.title.className = "lse-title";
        this.usage.className = "lse-usage";
        this.title.append(this.titleLabel);
        this.libraryBtn.type = "button";
        this.libraryBtn.className = "lse-btn";
        this.libraryBtn.style.display = "none";
        this.libraryBtn.onclick = () => this.libraryWin.toggle();
        const headLeft = document.createElement("div");
        headLeft.className = "lse-head-left";
        headLeft.append(this.title, this.libraryBtn, this.favoritesBtn, this.usage);
        const center = document.createElement("div");
        center.className = "lse-head-center";
        center.append(this.undoBtn, this.redoBtn);
        const actionsBar = document.createElement("div");
        actionsBar.className = "lse-head-actions";
        actionsBar.append(moreWrap, this.edit, this.classic, this.save);
        head.append(headLeft, center, actionsBar);
        const listColumn = document.createElement("div");
        listColumn.className = "lse-list-col";
        this.assets.className = "lse-assets";
        listColumn.append(this.addBar(), this.nodeList.root, this.assets);
        this.editorBody.className = "lse-body";
        this.editorBody.append(listColumn, this.inspector);
        this.inspector.className = "lse-inspector";
        this.status.className = "lse-status";
        this.root.append(head, this.editorBody, this.status, this.resizeHandle(this.root, 480, 280));
        this.tools.className = "lse-tools";
        for (const mode of ["translate", "rotate", "scale"] as const) {
            const item = button("", () => this.chooseTool(mode));
            this.toolButtons.set(mode, item);
            this.tools.append(item);
        }
        this.chooseTool("translate");
        const bar = document.createElement("div");
        bar.className = "lse-stage-bar";
        this.stageTitle.className = "lse-title";
        bar.append(this.tools, this.stageTitle);
        this.previewBody.className = "lse-stage-body";
        this.stage.className = "lse-stage";
        this.stage.append(bar, this.previewBody);
        this.paintChrome();
        this.bindWindowDrag(head, this.root);
        document.body.append(this.root, this.stage);
        this.root.style.display = "none";
        document.addEventListener("pointerdown", (event) => {
            const target = event.target as Node;
            if (!this.adder.menu.contains(target) && target !== this.addBtn) {
                this.adder.hide();
            }
            if (!this.moreMenu.contains(target) && target !== this.more) {
                this.moreMenu.style.display = "none";
            }
        });
        this.inspector.addEventListener("pointerdown", (event) => this.blockLockedEdit(event), true);
        this.inspector.addEventListener("focusin", (event) => this.blockLockedEdit(event), true);
    }

    /** 标题栏这些字只建一次。打开编辑时按当前语言再写一遍。 */
    private paintChrome(): void {
        this.more.title = t("ui.more");
        this.save.textContent = t("ui.save");
        this.undoBtn.textContent = t("ui.undo");
        this.redoBtn.textContent = t("ui.redo");
        this.transfer.textContent = t("ui.transfer");
        this.removeScene.textContent = t("ui.deleteScene");
        this.bookBtn.textContent = t("ui.bookSettings");
        this.titleLabel.textContent = this.personal ? t("ui.myObjects") : t("ui.scene");
        if (this.addBtn) this.addBtn.textContent = t("ui.addNode");
        if (this.addSceneBtn) {
            this.addSceneBtn.textContent = t("ui.newScene");
            this.addSceneBtn.style.display = this.caps.bookOps ? "" : "none";
        }
        this.libraryBtn.textContent = t("ui.assetLibrary");
        this.favoritesBtn.textContent = t("fav.button");
        this.libraryWin?.paintText();
        this.bookWindow?.paintText();
        this.stageTitle.textContent = t("ui.preview");
        this.toolButtons.get("translate")!.textContent = t("ui.move");
        this.toolButtons.get("rotate")!.textContent = t("ui.rotate");
        this.toolButtons.get("scale")!.textContent = t("ui.scale");
    }

    setPersonal(personal: boolean): void {
        if (this.personal === personal) return;
        this.personal = personal;
        this.caps = personal ? personalCaps(this.book, this.scene) : roomCaps(this.book, this.scene, this.currentId);
        this.listKey = "";
        this.inspectorKey = "";
        this.paintChrome();
    }

    setEditing(editing: boolean, admin: boolean): void {
        const entering = editing && !this.editing;
        const leaving = this.editing && !editing;
        this.editing = editing;
        this.root.style.display = editing ? "" : "none";
        if (editing) this.paintChrome();
        if (entering) {
            this.usageDirty = true;
            this.usageDue = performance.now() + 1000;
        }
        this.edit.textContent = editing ? t("ui.leaveEdit") : t("ui.edit");
        this.edit.style.display = admin || this.personal ? "" : "none";
        this.save.style.display = editing ? "" : "none";
        this.more.style.display = editing && this.caps.bookOps ? "" : "none";
        this.libraryBtn.style.display = editing && this.caps.library ? "" : "none";
        this.favoritesBtn.style.display = editing ? "" : "none";
        if (this.addSceneBtn) this.addSceneBtn.style.display = this.caps.bookOps ? "" : "none";
        this.root.classList.toggle("lse-on", editing);
        if (!editing) {
            this.usage.textContent = "";
            this.usage.classList.remove("over");
            this.usageDirty = true;
            this.usageDue = 0;
            this.moreMenu.style.display = "none";
            if (leaving) dismissConfirm();
            this.listKey = "";
            this.inspectorKey = "";
            this.assetKey = "";
            this.assets.replaceChildren();
            this.assets.classList.remove("on");
            this.libraryWin.reset();
            this.bookWindow.reset();
            this.favoritesBtn.classList.remove("on");
            if (this.favorites.isOpen) void this.favorites.close();
            this.holdInspector = false;
            this.anchorReady = false;
            this.ins.liveInputs.clear();
            this.setupStep = null;
            this.setupUrl = "";
            this.setupName = "";
            this.markMount = null;
            this.locked = false;
            this.root.classList.remove("lse-locked");
            dismissPicker();
            dismissAssetPicker();
            dismissSceneTransfer();
            closeSceneWizard();
            this.wizardKey = "";
        }
    }

    setClassic(classic: boolean): void {
        this.classic.textContent = classic ? t("ui.showScene") : t("ui.classic");
        this.classic.style.display = this.editing ? "none" : "";
    }

    openSamples(mode: SceneMode): void {
        if (this.setupStep !== "samples") this.samplesReturn = this.setupStep;
        this.sampleMode = mode;
        this.setupStep = "samples";
        this.wizardKey = "";
        this.paintWizard();
    }

    beginSetup(): void {
        this.setupStep = "mode";
        this.samplesReturn = null;
        this.setupUrl = "";
        this.setupName = "";
        this.markMount = null;
        this.inspectorKey = "";
        this.holdInspector = false;
        this.paintWizard();
    }

    showModeStep(): void {
        this.beginSetup();
    }

    showBackgroundStep(): void {
        this.setupStep = "background";
        this.inspectorKey = "";
        this.paintWizard();
    }

    showSheetStep(): void {
        this.showBackgroundStep();
    }

    showDoneStep(): void {
        this.setupStep = "done";
        this.inspectorKey = "";
        this.paintWizard();
    }

    finishSetup(): void {
        this.setupStep = null;
        this.samplesReturn = null;
        this.setupUrl = "";
        this.setupName = "";
        this.markMount = null;
        this.inspectorKey = "";
        closeSceneWizard();
        this.wizardKey = "";
    }

    message(text: string): void {
        this.status.textContent = text;
    }

    private windowDrag: { el: HTMLElement; dx: number; dy: number } | null = null;
    private windowResize: { el: HTMLElement; x: number; y: number; w: number; h: number; minW: number; minH: number } | null = null;

    private resizeHandle(target: HTMLElement, minW: number, minH: number): HTMLElement {
        const handle = document.createElement("div");
        handle.className = "lse-resize";
        handle.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) return;
            event.preventDefault();
            event.stopPropagation();
            const rect = target.getBoundingClientRect();
            this.windowResize = {
                el: target,
                x: event.clientX,
                y: event.clientY,
                w: rect.width,
                h: rect.height,
                minW,
                minH,
            };
            handle.setPointerCapture(event.pointerId);
        });
        handle.addEventListener("pointermove", (event) => {
            if (!this.windowResize || this.windowResize.el !== target || (event.buttons & 1) === 0) return;
            const width = Math.max(this.windowResize.minW, Math.min(window.innerWidth - 8, this.windowResize.w + event.clientX - this.windowResize.x));
            const height = Math.max(this.windowResize.minH, Math.min(window.innerHeight - 8, this.windowResize.h + event.clientY - this.windowResize.y));
            target.style.width = `${width}px`;
            target.style.height = `${height}px`;
            target.style.maxHeight = "none";
        });
        const end = () => {
            if (this.windowResize?.el === target) this.windowResize = null;
        };
        handle.addEventListener("pointerup", end);
        handle.addEventListener("pointercancel", end);
        return handle;
    }

    private bindWindowDrag(handle: HTMLElement, target: HTMLElement): void {
        handle.addEventListener("pointerdown", (event) => {
            if (event.button !== 0) return;
            const hit = event.target instanceof Element ? event.target : null;
            if (hit?.closest("button, input, select, a")) return;
            const rect = target.getBoundingClientRect();
            this.windowDrag = { el: target, dx: event.clientX - rect.left, dy: event.clientY - rect.top };
            handle.setPointerCapture(event.pointerId);
        });
        handle.addEventListener("pointermove", (event) => {
            if (!this.windowDrag || this.windowDrag.el !== target || (event.buttons & 1) === 0) return;
            const width = target.offsetWidth;
            const left = clamp(event.clientX - this.windowDrag.dx, 48 - width, window.innerWidth - 48);
            const top = clamp(event.clientY - this.windowDrag.dy, 0, window.innerHeight - 28);
            target.style.left = `${left}px`;
            target.style.top = `${top}px`;
        });
        const end = () => {
            if (this.windowDrag?.el === target) this.windowDrag = null;
        };
        handle.addEventListener("pointerup", end);
        handle.addEventListener("pointercancel", end);
    }

    private chooseTool(mode: "translate" | "rotate" | "scale"): void {
        this.actions.setMode(mode);
        for (const [key, item] of this.toolButtons) item.classList.toggle("on", key === mode);
    }

    setHistory(canUndo: boolean, canRedo: boolean): void {
        this.undoBtn.disabled = !canUndo;
        this.redoBtn.disabled = !canRedo;
    }

    /** 收藏夹里有没保存的改动时先问。返回 false 表示用户取消，调用方不要离开编辑。 */
    settleFavorites(): Promise<boolean> {
        return this.favorites.settle();
    }

    /** 撤销换过整份草稿后，让列表和检查器按新数据重画。 */
    forgetInspector(): void {
        this.listKey = "";
        this.inspectorKey = "";
        this.libraryWin.forget();
        this.bookWindow.forget();
    }

    markUsageDirty(): void {
        this.usageDirty = true;
        this.usageDue = performance.now() + 1000;
    }

    /** 标题上的占用是压缩后的整段房间更新。连续 1 秒没有新修改才重算。 */
    private showUsage(book: RoomBook): void {
        if (!this.usageDirty) return;
        const now = performance.now();
        if (!this.usageDue) this.usageDue = now + 1000;
        if (now < this.usageDue) return;
        const share = this.caps.packet === "share";
        const used = share ? this.shareUsed : roomUpdateBytes(book);
        const max = share ? MAX_SHARE_PACKET_BYTES : MAX_ROOM_PACKET_BYTES;
        const kb = used / 1000;
        const shown = kb >= 10 ? kb.toFixed(0) : kb.toFixed(1);
        const text = `${shown} / ${max / 1000} KB`;
        if (this.usage.textContent !== text) this.usage.textContent = text;
        this.usage.classList.toggle("over", used > max);
        this.usage.title = t(share ? "ui.sharePacket" : "ui.packet", { used, max });
        this.usageDirty = false;
        this.usageDue = 0;
    }

    syncAssets(items: EditorAsset[]): void {
        if (!this.editing) return;
        const pending = items.filter((item) => item.state !== "ready");
        const key = pending.map((item) => `${item.state}|${item.label}|${item.url}`).join(";");
        this.assets.classList.toggle("on", pending.length > 0);
        if (key === this.assetKey) return;
        this.assetKey = key;
        this.assets.replaceChildren();
        if (pending.length === 0) return;
        const title = document.createElement("div");
        title.className = "lse-assets-title";
        title.textContent = t("ui.pendingAssets");
        this.assets.append(title);
        for (const item of pending) {
            const row = document.createElement("div");
            row.className = "lse-asset bad";
            const name = document.createElement("span");
            name.className = "lse-asset-name";
            name.textContent = item.label;
            name.title = item.url;
            const state = document.createElement("span");
            state.className = "lse-asset-state";
            state.textContent = item.state === "failed" ? t("dock.failed")
                : item.state === "blocked" ? t("dock.untrusted")
                : t("dock.loading");
            const retry = document.createElement("button");
            retry.type = "button";
            retry.className = "lse-retry";
            retry.textContent = t("dock.retry");
            retry.onclick = () => this.actions.retryAsset(item.url);
            const drop = document.createElement("button");
            drop.type = "button";
            drop.className = "lse-drop";
            drop.textContent = t("dock.delete");
            drop.onclick = () => askDropAsset(this.actions.assetRefs(item.url), () => this.actions.deleteAsset(item.url));
            row.append(name, state, retry, drop);
            this.assets.append(row);
        }
    }

    sync(book: RoomBook | null, scene: SceneData | null, currentId: string | null, selected: string | null, shareUsed = 0): void {
        this.book = book;
        this.currentId = currentId;
        this.scene = scene;
        if (shareUsed !== this.shareUsed) this.usageDirty = true;
        this.shareUsed = shareUsed;
        this.caps = this.personal ? personalCaps(book, scene) : roomCaps(book, scene, currentId);
        if (!this.editing || !book || !scene) {
            closeSceneWizard();
            this.wizardKey = "";
            return;
        }
        this.locked = this.caps.locked;
        this.root.classList.toggle("lse-locked", this.locked);
        this.showUsage(book);
        this.favoritesBtn.classList.toggle("on", this.favorites.isOpen);
        this.libraryWin.paint();
        this.bookWindow.sync();
        const listKey = [
            book.main,
            currentId ?? "",
            this.locked ? "lock" : "",
            book.scenes.map((item) => `${item.id}:${item.name ?? ""}:${item.url ?? ""}:${item.scene ? 1 : 0}`).join(","),
            scene.spawn ? `${scene.spawn.x.toFixed(1)},${scene.spawn.z.toFixed(1)}` : "",
            scene.env || scene.envUrl ? "env" : "",
            (scene.envMaps ?? []).map((item) => `${item.name}:${item.url}`).join(","),
            (scene.textures ?? []).map((item) => `${item.wrap}:${item.url}`).join(","),
            ...scene.nodes.map((node) => `${node.id}:${node.parent ?? ""}:${node.kind}:${node.role}:${node.url}:${node.shape ?? ""}:${node.light ?? ""}:${node.name ?? ""}:${node.materialType ?? ""}:${node.textStyle?.text ?? ""}`),
            selected ?? "",
        ].join("|");
        if (listKey !== this.listKey) {
            this.listKey = listKey;
            this.nodeList.render(scene, selected);
        }
        const node = scene.nodes.find((item) => item.id === selected);
        const hasRoom = scene.nodes.some((item) => isRoomKind(item.kind));
        const slot = book.scenes.find((item) => item.id === selected);
        const inspectorKey = this.setupStep ? `setup:${this.setupStep}`
            : !selected ? `book:${book.main}:${book.scenes.length}`
            : slot ? `slot:${slot.id}:${slot.name ?? ""}:${slot.url ?? ""}:${book.main}:${scene.mode ?? "free"}:${hasRoom ? 1 : 0}:${scene.pitch ?? ""}:${scene.fov ?? ""}:${scene.envUrl ?? ""}:${declSig(scene.env ?? "", ENV_RESERVED)}:${urlSig(scene.envMaps)}:${(scene.textures ?? []).map((item) => `${item.wrap}:${item.url}`).join(",")}:${(scene.assets ?? []).map((item) => `${item.id}:${item.name ?? ""}`).join(",")}`
            : selected === SPAWN_ID ? `spawn:${scene.spawn ? 1 : 0}`
            : node ? `node:${NodeInspector.keyOf(scene, node)}` : "missing";
        if (this.holdInspector) {
            if (!this.anchorReady) {
                this.anchorReady = true;
                this.anchorSelection = selected;
            }
            if (selected === this.anchorSelection) return;
            this.holdInspector = false;
            this.anchorReady = false;
        }
        if (inspectorKey !== this.inspectorKey) {
            this.inspectorKey = inspectorKey;
            this.renderInspector(scene, selected);
            this.paintLockedInspector();
        }
        this.paintWizard();
        if (selected === SPAWN_ID && scene.spawn) {
            const spawn = scene.spawn;
            this.ins.writeLive({ x: spawn.x, y: spawn.y, z: spawn.z }, spawn.rotation, spawn.scale);
            return;
        }
        if (node) this.ins.writeLive(node.position, node.rotation, node.scale);
    }

    private addBar(): HTMLElement {
        const wrap = document.createElement("div");
        wrap.className = "lse-add";
        const add = button(t("ui.addNode"), () => {
            if (this.locked) {
                this.message(t("msg.urlSceneReadonly"));
                return;
            }
            this.adder.toggle();
        }, "primary");
        this.addBtn = add;
        const addScene = button(t("ui.newScene"), () => {
            this.holdInspector = false;
            this.actions.select(null);
            this.setupStep = null;
            this.inspectorKey = "";
            if (this.book && this.scene) this.renderInspector(this.scene, null);
        });
        addScene.classList.add("lse-keep");
        this.addSceneBtn = addScene;
        wrap.append(add, addScene, this.adder.menu);
        return wrap;
    }

    /** 名字旁的「加入收藏」。整组哈希已在收藏夹里时变灰，显示「已收藏」。 */
    private favoriteButton(node: SceneNode): HTMLElement | null {
        const scene = this.scene;
        if (!scene) return null;
        const hash = this.favoriteHashes.hashOf(scene, node.id);
        const known = Boolean(hash) && favoriteHashes().has(hash);
        const btn = button(known ? t("fav.added") : t("fav.add"), () => {
            const current = this.scene;
            if (!current) return;
            const item = makeFavorite(current, node.id, node.name?.trim() ?? "");
            if (!item) return;
            const error = saveFavorite(item);
            if (error) {
                this.message(favoriteError(error));
                return;
            }
            this.message(t("fav.addedMsg"));
            btn.disabled = true;
            btn.textContent = t("fav.added");
            if (this.favorites.isOpen) this.favorites.reload();
        });
        btn.disabled = known;
        btn.classList.add("lse-keep", "lse-fav-btn");
        return btn;
    }

    private blockLockedEdit(event: Event): void {
        if (!this.locked) return;
        const target = event.target;
        if (!(target instanceof Element)) return;
        if (target.closest(".lse-keep")) return;
        if (!target.closest("input, select, textarea, button, .lse-slot-main, .lse-choice, .lse-check")) return;
        event.preventDefault();
        event.stopPropagation();
        if (target instanceof HTMLElement) target.blur();
        this.message(t("msg.urlSceneReadonly"));
    }

    private paintLockedInspector(): void {
        if (!this.locked) return;
        for (const field of Array.from(this.inspector.querySelectorAll("input, select, textarea"))) {
            if (field.closest(".lse-keep")) continue;
            if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.readOnly = true;
            if (field instanceof HTMLSelectElement) field.disabled = true;
        }
    }

    private renderInspector(scene: SceneData, selected: string | null): void {
        this.ins.liveInputs.clear();
        this.inspector.replaceChildren();
        if (!selected) {
            if (this.personal) this.inspector.append(hint(t("ui.personalEditHint")));
            else if (this.setupStep) this.inspector.append(hint(t("ui.createSetupHint")));
            else this.inspector.append(hint(t("ui.bookWindowHint")));
            return;
        }
        if (this.setupStep) {
            this.inspector.append(hint(t("ui.createSetupHint")));
            return;
        }
        const slot = this.book?.scenes.find((item) => item.id === selected);
        if (slot) {
            this.inspector.append(this.sceneIns.slotSettings(slot), this.sceneIns.sceneSettings(scene));
            return;
        }
        if (selected === SPAWN_ID) {
            const spawn = scene.spawn;
            const body = [
                button(spawn ? t("ui.refitSpawn") : t("ui.placeSpawn"), () => this.actions.placeSpawn(), "primary"),
            ];
            body.push(button(t("ui.reline"), () => this.actions.resetLineup(), "primary"));
            if (spawn) body.push(button(t("ui.clearSpawn"), () => this.actions.clearSpawn()));
            const fields = spawn
                ? [this.ins.transformVectors(SPAWN_ID, { x: spawn.x, y: spawn.y, z: spawn.z }, spawn.rotation, spawn.scale), section(t("ui.entrance"), ...body)]
                : [section(t("ui.entrance"), ...body)];
            this.inspector.append(...fields);
            return;
        }
        const node = scene.nodes.find((item) => item.id === selected);
        if (!node) {
            this.inspector.append(hint(t("ui.nodeGone")));
            return;
        }
        if (this.caps.kind === "personal" && !this.caps.canEditNode(selected)) {
            this.inspector.append(hint(t("msg.roomNodeReadonly")));
            return;
        }
        if (this.caps.kind === "room" && (selected.startsWith("share:") || selected.startsWith("local:"))) {
            this.inspector.append(hint(t("msg.shareNodeReadonly")));
            return;
        }
        this.inspector.append(this.ins.transformSection(node), this.ins.detailSection(node));
        if (isEntityKind(node.kind) && this.caps.scripts) this.inspector.append(this.ins.functionSection(node));
    }

    private paintWizard(): void {
        const step = this.setupStep === "sheet" ? "background" : this.setupStep;
        const key = step ? `${step}:${sceneModeOf(this.scene?.mode)}:${this.setupUrl}` : "";
        if (key === this.wizardKey && (step ? document.querySelector(".lse-wiz-back") : !document.querySelector(".lse-wiz-back"))) return;
        this.wizardKey = key;
        this.markMount = null;
        paintSceneWizard({
            step: () => step,
            mode: () => sceneModeOf(this.scene?.mode),
            url: () => this.setupUrl,
            chooseMode: (mode) => this.actions.setSceneMode(mode),
            pickBackground: () => this.pickSetupBackground(),
            fillDefaultBackground: () => this.fillDefaultBackground(),
            next: () => this.nextSetup(),
            done: () => this.actions.finishSetup(),
            mountSlot: (host) => host.append(this.ins.imageSlot(this.setupUrl, (url, name) => {
                this.setupUrl = url;
                this.setupName = name ?? "";
                this.wizardKey = "";
                this.paintWizard();
            }, t("ui.addBackdrop"), t("ui.pickImage"), true)),
            mountMark: (host) => this.mountSetupMark(host),
            openSamples: (mode) => this.openSamples(mode),
            hasSamples: (mode) => sceneSamplesFor(mode).length > 0,
            backToMode: () => {
                if (this.samplesReturn) {
                    this.setupStep = this.samplesReturn === "sheet" ? "background" : this.samplesReturn;
                    this.samplesReturn = null;
                    this.wizardKey = "";
                    this.paintWizard();
                    return;
                }
                this.finishSetup();
            },
            sceneSamples: () => sceneSamplesFor(this.sampleMode).map((sample) => ({
                id: sample.id,
                name: sample.name,
                note: sample.note,
                preview: sample.preview ? previewUrl(sample.preview) ?? "" : "",
            })),
            chooseSample: (id) => {
                const sample = readSceneSamples().find((item) => item.id === id);
                const scene = sample ? sceneSampleFor(sample, this.sampleMode) : null;
                if (sample && scene) this.actions.addSampleScene(sample.name, scene);
            },
        });
    }

    private pickSetupBackground(): void {
        const scene = this.scene;
        if (!scene) return;
        void pickImage(this.setupUrl, this.ins.libraryImages(), scene.textures ?? [], nextAssetName(scene.assets, "image"), false, (id) => this.libraryWin.openAsset(id)).then((picked) => {
            if (!picked?.url) return;
            this.actions.setTexture(picked.url, picked.wrap);
            this.setupUrl = picked.url;
            this.setupName = picked.created ? (picked.name ?? "") : "";
            this.wizardKey = "";
            this.paintWizard();
        });
    }

    private fillDefaultBackground(): void {
        const url = defaultRoomBackgroundUrl();
        if (!url) {
            this.message(t("msg.needBackdropUrl"));
            return;
        }
        this.setupUrl = url;
        this.setupName = "";
        this.wizardKey = "";
        this.paintWizard();
    }

    private nextSetup(): void {
        const url = this.setupUrl.trim();
        if (!url) return;
        const mode = sceneModeOf(this.scene?.mode);
        if (this.setupStep === "background") {
            if (mode === "2d") {
                this.actions.addSheet(url);
                if (this.setupName) this.actions.namePickedAsset("image", url, "", this.setupName);
                return;
            }
            this.setupStep = "mark";
            this.wizardKey = "";
            this.paintWizard();
            return;
        }
        if (this.setupStep === "mark") this.markMount?.confirm();
    }

    private mountSetupMark(host: HTMLElement): void {
        const url = this.setupUrl.trim();
        if (!url) return;
        const mode = sceneModeOf(this.scene?.mode);
        if (mode === "fixed") {
            const mounted = editCorners(url, { pitch: this.scene?.pitch ?? DEFAULT_FIXED_PITCH, fov: this.scene?.fov ?? DEFAULT_FOV, roomScale: 1 }, undefined, (mark, blocks) => {
                this.finishSetupMark(url, mark, blocks);
            }, host);
            this.markMount = mounted ?? null;
            return;
        }
        const mounted = editFarWall(url, undefined, (corners) => {
            this.finishSetupBox(url, corners);
        }, host);
        this.markMount = mounted ?? null;
    }

    private finishSetupMark(url: string, mark: RoomMark, blocks: ImageRect[]): void {
        this.actions.placeSetupFixed(url, mark, blocks);
        if (this.setupName) this.actions.namePickedAsset("image", url, "", this.setupName);
    }

    private finishSetupBox(url: string, corners: ImagePoint[]): void {
        this.actions.placeSetupBox(url, corners);
        if (this.setupName) this.actions.namePickedAsset("image", url, "", this.setupName);
    }
}


