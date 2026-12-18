import { editBlocks, editCorners, editFarWall } from "./editor/corners";
import { BACKDROP_FRAGMENT, type RoomMark } from "./scene/roomBox";
import { PlayDock } from "./editor/dock";
import { EditorPanel, SPAWN_ID } from "./editor/panel";
import { modeOf, keepsKind, sceneModeOf } from "./scene/modes";
import { FlatView } from "./scene/flatView";
import { SceneWorld } from "./scene/world";
import { clearRoomScene, cloneScene, moveNodeInScene, newLight, newMesh, newNode, newPost, newText, publishRoomScene, readPose, readRoomScene, requestWalk, spawnTransform, writeLocalPose } from "./sync/sceneData";
import { PersonMenu } from "./editor/personMenu";
import { sameAsset } from "./assetUrl";
import { clampFarDistance, DEFAULT_FAR_DISTANCE, DEFAULT_FIXED_PITCH, DEFAULT_FOV, FIXED_PITCH_MAX, FIXED_PITCH_MIN, FOV_MAX, FOV_MIN, MAX_ENV_SHADER, MAX_LIGHTS, MAX_NODES, MAX_SHADER_PARAMS, clampRoomScale, defaultCorners, isRoomKind, type ImageFacing, type ImageRect, type LightType, type MaterialType, type MeshMaterial, type MeshShape, type NodeKind, type NodeRole, type SceneData, type SceneMode, type SceneNode, type ScenePose, type SceneSpawn, type ShaderParam, type TextLook, type WrapMode } from "./types";
import { normalizeTextLook } from "./scene/textPlate";
import { POST_DEFAULTS, POST_FRAGMENT } from "./scene/postPass";
import { ENV_RESERVED, keptParams, reservedFor } from "./scene/shaderPlate";

let suppressBody = false;
let hiddenFootName: string | null = null;
const portraitPending = new WeakSet<Character>();
const portraitPose = new WeakMap<Character, string>();
const portraitBlink = new WeakMap<Character, boolean>();
const callAssetScript = CommonCallFunctionByNameWarn as (name: string, data: object) => void;

/** 游戏重画了立绘之后记一笔，下一帧把新图贴进场景。 */
export function markPortraitStale(character: Character): void {
    portraitPending.add(character);
}

function poseSignature(character: Character): string {
    const pose = character.Pose?.join("\0") ?? "";
    const active = character.ActivePose?.join("\0") ?? "";
    return `${character.HeightModifier}\0${active}\0${pose}`;
}

function portraitYOffset(character: Character): number {
    const ratio = character.HeightRatio || 1;
    const proportion = character.HeightRatioProportion ?? 1;
    const modifier = character.HeightModifier || 0;
    return 1000 * (1 - ratio) * proportion - modifier * ratio;
}

/** 与 DrawCharacter 相同：先跑循环服饰脚本，到点再重画，并清掉必须重画标记。 */
function advancePortrait(character: Character): void {
    if (character.RunScripts && character.HasScriptedAssets) {
        for (const item of character.Appearance) {
            if (!item.Asset.DynamicScriptDraw) continue;
            callAssetScript(`Assets${item.Asset.Group.Name}${item.Asset.Name}ScriptDraw`, {
                C: character,
                Item: item,
                PersistentData: () => AnimationPersistentDataGet(character, item.Asset),
            });
        }
        const key = AnimationGetDynamicDataName(character);
        const last = AnimationPersistentStorage[AnimationDataTypes.RefreshTime][key] ?? 0;
        const rate = AnimationPersistentStorage[AnimationDataTypes.RefreshRate][key] ?? MS_PER_MIN;
        if (rate + last < CommonTime() && AnimationPersistentStorage[AnimationDataTypes.Rebuild][key]) {
            CharacterRefresh(character, false, false);
            AnimationPersistentStorage[AnimationDataTypes.Rebuild][key] = false;
            AnimationPersistentStorage[AnimationDataTypes.RefreshTime][key] = CommonTime();
        }
    }
    if (character.MustDraw || !character.Canvas) {
        CharacterLoadCanvas(character);
        character.MustDraw = false;
    }
}

/** 原项目约每 400 毫秒在睁眼和闭眼两张画布之间换一张。 */
function portraitCanvas(character: Character): HTMLCanvasElement | null {
    const closed = character.BlinkFactor > 0
        && !CommonPhotoMode
        && Math.round(CurrentTime / 400) % character.BlinkFactor === 0;
    if (closed && character.CanvasBlink) return character.CanvasBlink;
    return character.Canvas;
}

function portraitSource(character: Character): { canvas: HTMLCanvasElement; dirty: boolean } | null {
    advancePortrait(character);
    const signature = poseSignature(character);
    const poseChanged = portraitPose.get(character) !== signature;
    if (poseChanged && !portraitPending.has(character)) {
        CharacterLoadCanvas(character);
        portraitPose.set(character, poseSignature(character));
        portraitPending.add(character);
    } else if (poseChanged) {
        portraitPose.set(character, signature);
    }
    const canvas = portraitCanvas(character);
    if (!canvas) return null;
    const closed = canvas === character.CanvasBlink;
    const blinkChanged = portraitBlink.get(character) !== closed;
    portraitBlink.set(character, closed);
    if (!portraitPending.has(character) && !blinkChanged) return { canvas, dirty: false };
    portraitPending.delete(character);
    return { canvas, dirty: true };
}

export function drawingSuppressed(): boolean {
    return suppressBody;
}

/** 原版会把名字画在脚边。场景里改画到头顶时，先挡住这一笔。 */
export function footNameHidden(text: string): boolean {
    return hiddenFootName != null && text === hiddenFootName;
}

/** 跟原版一样：昵称、角色颜色、黑字往右下偏 1 像素。位置在头顶小图标下面。 */
function drawHeadName(character: Character, world: SceneWorld, member: number): void {
    if (!character.Name) return;
    if (ChatRoomHideIconState >= 3) return;
    const blur = Player.GetBlurLevel();
    const visible = (!Player.IsBlind() && blur <= 10) || Player.GameplaySettings?.SensDepChatLog === "SensDepLight";
    if (!visible) return;
    const rect = world.portraitRect(member);
    if (!rect) return;
    const name = CharacterNickname(character);
    if (!name) return;
    const color = CommonIsColor(character.LabelColor) ? character.LabelColor : "White";
    const canvas = MainCanvas;
    const font = canvas.font;
    const align = canvas.textAlign;
    const baseline = canvas.textBaseline;
    canvas.font = CommonGetFont(Math.max(15, Math.round(rect.zoom * 60)));
    canvas.textAlign = "center";
    canvas.textBaseline = "top";
    DrawText(name, rect.x + 255 * rect.zoom, rect.y + 4 * rect.zoom, color, "Black");
    canvas.font = font;
    canvas.textAlign = align;
    canvas.textBaseline = baseline;
}

export class SceneApp {
    readonly world = new SceneWorld();
    readonly panel: EditorPanel;
    readonly dock: PlayDock;
    private readonly flat: FlatView;
    private readonly personMenu: PersonMenu;
    /** 选了移动TA之后，下一次点地面让这个人走过去。 */
    private placing: number | null = null;
    private hovered: number | null = null;
    private draft: SceneData | null = null;
    private editing = false;
    private classic = false;
    private selected: string | null = null;
    private anchored = false;
    private roomName = "";
    private lastSend = 0;
    private wasMoving = false;
    private waitingSave = false;
    private settingUp = false;

    constructor() {
        this.panel = new EditorPanel({
            toggleEdit: () => this.toggleEdit(),
            save: () => this.save(),
            toggleClassic: () => this.onSceneButton(),
            select: (id) => this.selectNode(id),
            addImage: (url, role) => this.add("image", url, role),
            addSheet: (url) => this.addSheet(url),
            addModel: (url, role) => this.add("model", url, role),
            addRoom: (url, kind) => this.addRoom(url, kind),
            addSky: (url) => this.addSky(url),
            addMesh: (shape, role) => this.addMesh(shape, role),
            addLight: (light) => this.addLight(light),
            reconfigureRoom: (id) => this.reconfigureRoom(id),
            markBlocks: (id) => this.markBlocks(id),
            setRole: (id, role) => this.setRole(id, role),
            setShape: (id, shape) => this.setShape(id, shape),
            setMaterial: (id, material) => this.setMaterial(id, material),
            setLight: (id, light, color, intensity, distance, angle) => this.setLight(id, light, color, intensity, distance, angle),
            setUrl: (id, url) => this.setUrl(id, url),
            setTransform: (id, part, axis, value) => this.setTransform(id, part, axis, value),
            setName: (id, name) => this.setName(id, name),
            closeFront: (id, closed) => this.closeFront(id, closed),
            setFrontColor: (id, color) => this.setFrontColor(id, color),
            setMode: (mode) => this.world.setMode(mode),
            setSceneMode: (mode) => this.setSceneMode(mode),
            setFixedPitch: (pitch) => this.setFixedPitch(pitch),
            setFov: (fov) => this.setFov(fov),
            setRoomScale: (id, roomScale) => this.setRoomScale(id, roomScale),
            setFar: (id, url) => this.setFar(id, url),
            setFarDistance: (id, distance) => this.setFarDistance(id, distance),
            finishSetup: () => this.finishSetup(),
            remove: (id) => this.remove(id),
            moveNode: (id, parentId, index) => this.moveNode(id, parentId, index),
            placeSpawn: () => this.placeSpawn(),
            clearSpawn: () => this.clearSpawn(),
            resetLineup: () => this.resetLineup(),
            setFacing: (id, facing) => this.setFacing(id, facing),
            replaceScene: (scene) => this.replaceScene(scene),
            deleteScene: () => this.deleteScene(),
            setEnv: (source) => this.setEnv(source),
            setTexture: (url, wrap) => this.setTexture(url, wrap),
            setEnvMaps: (maps) => this.setEnvMaps(maps),
            setMaterialType: (id, type) => this.setMaterialType(id, type),
            setShader: (id, source) => this.setShader(id, source),
            setShaderMaps: (id, maps) => this.setShaderMaps(id, maps),
            addText: (text) => this.addText(text),
            addPost: () => this.addPost(),
            setTextLook: (id, look) => this.setTextLook(id, look),
        });
        this.world.attachPreview(this.panel.previewBody);
        this.world.setStatus((text) => this.panel.message(text));
        this.world.setTransformHandler((id, position, rotation, scale) => {
            if (!this.draft) return;
            if (id === SPAWN_ID) {
                this.draft.spawn = spawnTransform(
                    { x: position.x, y: position.y, z: position.z },
                    { x: rotation.x, y: rotation.y, z: rotation.z },
                    { x: scale.x, y: scale.y, z: scale.z },
                );
                return;
            }
            const node = this.draft.nodes.find((item) => item.id === id);
            if (!node) return;
            node.position = { x: position.x, y: position.y, z: position.z };
            node.rotation = { x: rotation.x, y: rotation.y, z: rotation.z };
            node.scale = { x: scale.x, y: scale.y, z: scale.z };
        });
        this.dock = new PlayDock({
            sceneButton: () => this.onSceneButton(),
            toggleEdit: () => this.toggleEdit(),
            focus: (member) => {
                this.hovered = member;
            },
            open: (member) => this.openCharacter(member),
            profile: (member) => this.openProfile(member),
            whisper: (member) => this.toggleWhisper(member),
            retryAsset: (url) => this.world.retryAsset(url),
        });
        this.personMenu = new PersonMenu((member, action) => this.onPersonAction(member, action));
        this.flat = new FlatView((scene) => this.world.paintFlat(scene), (scene, source) => this.world.gradePicture(scene, source), {
            select: (id) => this.selectNode(id),
            apply: (id, place) => this.applyFlat(id, place),
        });
        this.bindPointers();
    }

    active(): boolean {
        if (this.classic || CurrentScreen !== "ChatRoom" || !ChatRoomCharacterViewIsActive()) return false;
        if ((Player.ArousalSettings?.OrgasmTimer ?? 0) > 0) return false;
        const shown = this.viewScene();
        if (shown && !modeOf(shown.mode).ownsView) return false;
        return this.editing || readRoomScene() !== null;
    }

    /**
     * 2D 模式只换这一次背景绘制。角色仍走原版。
     * 铺法、模糊、压暗和染色跟原作 DrawRoomBackground 一致。
     */
    paintFlatBackground(bounds: unknown, opts: unknown): boolean {
        if (this.classic || CurrentScreen !== "ChatRoom" || !this.roomPictureVisible()) return false;
        const scene = this.viewScene();
        return scene !== null && this.flat.paintBackground(scene, this.editing, bounds, opts);
    }

    /** 没场景数据时左侧仍走原版，但管理员要能看见编辑入口。 */
    refreshChrome(): void {
        if (typeof CurrentScreen === "undefined" || CurrentScreen !== "ChatRoom") {
            this.leaveRoom();
            return;
        }
        if (!this.roomPictureVisible()) {
            this.hovered = null;
            this.world.setFocusMember(null);
            this.dismissPeople();
            this.dock.hide();
            this.panel.root.style.display = "none";
            this.world.showEditorCanvas(false, this.panel.stage);
            this.flat.show(false, null);
            return;
        }
        if (this.classic || this.editing) this.dismissPeople();
        const admin = ChatRoomPlayerIsAdmin();
        const scene = readRoomScene() !== null;
        this.panel.setEditing(this.editing, admin);
        this.panel.setClassic(this.classic);
        this.panel.sync(this.editing ? this.draft : null, this.selected);
        const shown = this.editing ? this.draft : readRoomScene();
        const profile = shown ? modeOf(shown.mode) : null;
        if (shown && profile && !profile.ownsView) this.world.watchScene(shown);
        this.world.showEditorCanvas(this.editing && profile?.ownsView === true, this.panel.stage);
        const flatEdit = this.editing && profile?.flatEdit === true;
        this.flat.show(flatEdit, flatEdit ? contentRect() : null, shown, this.selected);
        this.dock.setState({
            admin,
            classic: this.classic,
            scene,
            editing: this.editing,
        });
        this.dock.place(contentRect());
        if (scene && !this.classic && !this.editing) {
            const people = ChatRoomCharacter.flatMap((character) => {
                if (character.MemberNumber == null) return [];
                return [{ member: character.MemberNumber, name: CharacterNickname(character) || String(character.MemberNumber) }];
            });
            this.dock.syncPeople(people, ChatRoomTargetMemberNumber);
        }
        this.dock.syncAssets(this.world.assetReport());
    }

    draw(): void {
        this.refreshChrome();
        const scene = this.viewScene();
        if (!this.active() || !scene) {
            this.world.setFocusMember(null);
            this.world.showEditorCanvas(false, this.panel.stage);
            return;
        }
        this.world.sync(scene, this.editing);
        this.world.setFocusMember(this.editing || this.classic ? null : this.hovered);
        this.anchor(scene);
        this.world.showEditorCanvas(this.editing, this.panel.stage);
        const spawn = this.entranceOf(scene);
        const roster = ChatRoomCharacter.filter((character) => character.MemberNumber != null);
        const entries = roster.flatMap((character) => {
            const source = portraitSource(character);
            if (!source || character.MemberNumber == null) return [];
            const mine = character.IsPlayer();
            const index = roster.findIndex((item) => item.MemberNumber === character.MemberNumber);
            const saved = mine ? this.world.local : readPose(character.MapData);
            const pose = saved ?? (spawn
                ? { ...this.world.lineupPoint(spawn, index, roster.length), y: 0, yaw: spawn.rotation.y }
                : null);
            if (!pose) return [];
            return [{
                member: character.MemberNumber,
                pose,
                canvas: source.canvas,
                mine,
                heightRatio: character.HeightRatio || 1,
                yOffset: portraitYOffset(character),
                dirty: source.dirty,
            }];
        });
        this.world.updatePeople(entries);
        if (this.editing) this.world.showHover(null);
        else {
            const ndc = ndcFromGame();
            this.world.showHover(ndc && !this.world.dragged ? ndc : null, this.placingLead());
        }
        this.world.render(!this.editing);
        this.sendMotion();
        suppressBody = true;
        try {
            for (const entry of entries) {
                const rect = this.world.portraitRect(entry.member);
                if (!rect) continue;
                const character = ChatRoomCharacter.find((item) => item.MemberNumber === entry.member);
                if (!character) continue;
                ChatRoomCharacterViewDrawOverlay(character, rect.x, rect.y - 40 * rect.zoom, rect.zoom);
                DrawStatus(character, rect.x + 220 * rect.zoom, rect.y - 960 * rect.zoom, rect.zoom);
                hiddenFootName = CharacterNickname(character);
                DrawCharacter(character, rect.x, rect.y, rect.zoom);
                hiddenFootName = null;
            }
        } finally {
            suppressBody = false;
            hiddenFootName = null;
        }
        for (const entry of entries) {
            const character = ChatRoomCharacter.find((item) => item.MemberNumber === entry.member);
            if (character) drawHeadName(character, this.world, entry.member);
        }
        if (!this.editing) this.world.gradeGame(scene);
    }

    /** 背景模式不进三维绘制。角色画完之后再染左侧画面。 */
    gradeCharacterView(): void {
        if (this.classic || this.editing || CurrentScreen !== "ChatRoom" || !ChatRoomCharacterViewIsActive()) return;
        const scene = this.viewScene();
        if (!scene || modeOf(scene.mode).ownsView) return;
        this.world.gradeGame(scene);
    }

    private openCharacter(member: number): void {
        const character = ChatRoomCharacter.find((item) => item.MemberNumber === member);
        if (character) ChatRoomFocusCharacter(character);
    }

    private openProfile(member: number): void {
        const character = ChatRoomCharacter.find((item) => item.MemberNumber === member);
        if (character) InformationSheetLoadCharacter(character);
    }

    private toggleWhisper(member: number): void {
        ChatRoomSetTarget(ChatRoomTargetMemberNumber === member ? -1 : member);
    }

    click(): void {
        if (!this.active() || this.editing || this.world.dragged) return;
        const ndc = ndcFromGame();
        if (!ndc) return;
        const people = this.world.pickPeople(ndc.x, ndc.y);
        if (people.length) {
            this.placing = null;
            this.openPersonMenu(people);
            return;
        }
        if (this.personMenu.isOpen()) {
            this.personMenu.hide();
            return;
        }
        if (this.placing != null) {
            const member = this.placing;
            const from = this.feetOf(member);
            this.placing = null;
            if (!from) return;
            const spot = this.world.moveSpot(ndc.x, ndc.y, from.x, from.z, true);
            if (spot) this.walkMember(member, spot);
            return;
        }
        const spot = this.world.moveSpot(ndc.x, ndc.y);
        if (spot) this.world.localGoal = { x: spot.x, y: 0, z: spot.z, yaw: this.world.local.yaw };
    }

    /** 对方点了移动TA，这里按自己的走路走向那个点。 */
    receiveWalk(spot: { x: number; z: number }): void {
        this.world.localGoal = { x: spot.x, y: 0, z: spot.z, yaw: this.world.local.yaw };
    }

    private onPersonAction(member: number, action: "open" | "move" | "info" | "whisper"): void {
        if (action === "open") this.openCharacter(member);
        else if (action === "info") this.openProfile(member);
        else if (action === "whisper") this.toggleWhisper(member);
        else this.placing = member;
    }

    private openPersonMenu(members: number[]): void {
        const point = scenePointer();
        if (!point) return;
        const people = members.flatMap((member) => {
            const character = ChatRoomCharacter.find((item) => item.MemberNumber === member);
            if (!character) return [];
            const name = CharacterNickname(character) || String(member);
            return [{ member, name }];
        });
        this.personMenu.show(point.x, point.y, people);
    }

    private placingLead(): { x: number; z: number } | null {
        if (this.placing == null) return null;
        return this.feetOf(this.placing);
    }

    private feetOf(member: number): { x: number; z: number } | null {
        const character = ChatRoomCharacter.find((item) => item.MemberNumber === member);
        if (!character) return null;
        if (character.IsPlayer()) return { x: this.world.local.x, z: this.world.local.z };
        const shown = this.world.remoteFeet(member);
        if (shown) return shown;
        const saved = readPose(character.MapData);
        return saved ? { x: saved.x, z: saved.z } : null;
    }

    private walkMember(member: number, spot: { x: number; z: number }): void {
        const character = ChatRoomCharacter.find((item) => item.MemberNumber === member);
        if (!character) return;
        if (character.IsPlayer()) {
            this.world.localGoal = { x: spot.x, y: 0, z: spot.z, yaw: this.world.local.yaw };
            return;
        }
        requestWalk(member, spot.x, spot.z);
    }

    private dismissPeople(): void {
        this.personMenu.hide();
        this.placing = null;
    }

    private viewScene(): SceneData | null {
        return this.editing ? this.draft : readRoomScene();
    }

    private toggleEdit(): void {
        if (!ChatRoomPlayerIsAdmin()) return;
        this.editing = !this.editing;
        this.classic = false;
        this.hovered = null;
        this.world.setFocusMember(null);
        this.dismissPeople();
        this.world.localGoal = null;
        if (this.editing) {
            const existing = readRoomScene();
            this.draft = cloneScene(existing ?? { v: 1, nodes: [] });
            this.world.invalidate();
            if (!existing) {
                this.settingUp = true;
                this.selected = null;
                this.panel.beginSetup();
                this.panel.message("先选择场景模式。");
            } else {
                this.settingUp = false;
                if (!this.draft.mode) this.draft.mode = "free";
                this.world.setSceneMode(this.draft.mode);
                this.panel.message("编辑中。保存后其他人才看得到。");
            }
        } else {
            this.world.select(null);
            this.selected = null;
            this.draft = null;
            this.settingUp = false;
            this.world.invalidate();
            this.world.showEditorCanvas(false, this.panel.stage);
            if (readRoomScene() === null) this.classic = true;
        }
    }

    private setSceneMode(mode: SceneMode): void {
        if (!this.draft) return;
        this.draft.mode = mode;
        const adopted = this.adoptBackground(mode);
        const removed = this.dropForeign(mode);
        if (modeOf(mode).flatEdit) this.flattenImages();
        if (modeOf(mode).flatEdit && this.selected === SPAWN_ID) {
            this.selected = null;
            this.world.select(null);
        }
        this.world.setSceneMode(mode);
        if (mode === "fixed") {
            this.world.setPitch(this.draft.pitch ?? DEFAULT_FIXED_PITCH);
            this.world.setFov(this.draft.fov ?? DEFAULT_FOV);
        }
        if (removed) this.world.invalidate();
        if (!this.settingUp) {
            if (adopted && mode === "2d") {
                this.panel.message(removed
                    ? "背景图和着色器已留在背景模式。不能叠在背景上的节点已去掉。"
                    : "背景图和着色器已切到背景模式。角色仍按原版横排。");
            } else if (adopted && mode === "fixed") {
                this.panel.message(removed
                    ? "背景模式的图已改回房间背景。不能用在固定视角的节点已去掉。"
                    : "背景模式的图已改回房间背景。地面还是原来的四个角。");
            } else if (removed) {
                this.panel.message(mode === "2d"
                    ? "已去掉不能画在背景上的节点。角色仍按原版横排。"
                    : mode === "fixed"
                        ? "已删除不能用在固定视角的节点。固定视角只用房间背景。"
                        : "已删除不能用在自由视角的节点。自由视角只用房间盒。");
            }
            return;
        }
        if (mode === "free") this.finishSetup();
        else if (mode === "2d") {
            if (this.draft.nodes.some((node) => node.kind === "sheet" && node.url.trim())) {
                this.finishSetup();
                this.panel.message("背景图已切到背景模式。角色仍按原版横排。");
            } else {
                this.panel.showSheetStep();
                this.panel.message("选一张背景图。角色仍按原版横排画，图片叠在这张图上。");
            }
        } else {
            this.panel.showBackgroundStep();
            this.panel.message("选一张背景图，接着标地面和身高。");
        }
    }

    /** 房间背景和 2D 背景是同一张图：换模式只改类型，网址、着色器和地面四角都留着。 */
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

    /** 2D 只留一张背景和图片。固定视角去掉房间盒，自由视角去掉房间背景。 */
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
        if (this.selected && gone.has(this.selected)) {
            this.selected = null;
            this.world.select(null);
        }
        return true;
    }

    /** 从立体场景切过来时，图片按米存的位置不能当背景坐标用。 */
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
            this.panel.message("先选一张背景图");
            return;
        }
        this.draft.mode = "2d";
        const existing = this.draft.nodes.find((node) => node.kind === "sheet");
        if (existing) {
            existing.url = url;
            this.selectNode(existing.id);
            this.panel.message("已更换背景图");
        } else {
            const node = newNode("sheet", url, "prop");
            this.draft.nodes.unshift(node);
            this.selectNode(node.id);
            this.panel.message("背景图已放上。图片会叠在这张图上。");
        }
        this.world.invalidate();
        if (this.settingUp) this.finishSetup();
    }

    private setEnv(source: string): void {
        if (!this.draft) return;
        const text = source.slice(0, MAX_ENV_SHADER);
        if (text.trim()) this.draft.env = text;
        else delete this.draft.env;
        const envMaps = assignParams(keptParams(this.draft.env ?? "", this.draft.envMaps, ENV_RESERVED));
        if (envMaps) this.draft.envMaps = envMaps;
        else delete this.draft.envMaps;
        if (source.length > MAX_ENV_SHADER) this.panel.message(`环境着色器只保留前 ${MAX_ENV_SHADER} 个字符`);
    }

    private setTexture(url: string, wrap: WrapMode): void {
        if (!this.draft || !url.trim()) return;
        const next = { url: url.trim().slice(0, 500), wrap: wrap === "clamp" || wrap === "mirror" ? wrap : "repeat" as WrapMode };
        const list = this.draft.textures ? [...this.draft.textures] : [];
        const index = list.findIndex((item) => sameAsset(item.url, next.url));
        if (index >= 0) list[index] = next;
        else list.push(next);
        this.draft.textures = list;
    }

    private setEnvMaps(maps: ShaderParam[]): void {
        if (!this.draft) return;
        const next = assignParams(maps);
        if (next) this.draft.envMaps = next;
        else delete this.draft.envMaps;
    }

    private setMaterialType(id: string, type: MaterialType): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || !shadable(node.kind)) return;
        node.materialType = type;
        if (type === "shader" && (node.kind === "fixedRoom" || node.kind === "sheet") && !node.shader?.trim()) node.shader = BACKDROP_FRAGMENT;
    }

    private setShader(id: string, source: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || !shadable(node.kind)) return;
        const text = source.slice(0, MAX_ENV_SHADER);
        if (text.trim()) node.shader = text;
        else delete node.shader;
        let params = keptParams(node.shader ?? "", node.maps, reservedFor(node.kind));
        if (node.kind === "post" && node.shader?.trim() === POST_FRAGMENT.trim()) params = withDefaults(params, POST_DEFAULTS);
        const next = assignParams(params);
        if (next) node.maps = next;
        else delete node.maps;
        if (source.length > MAX_ENV_SHADER) this.panel.message(`着色器只保留前 ${MAX_ENV_SHADER} 个字符`);
    }

    private setShaderMaps(id: string, maps: ShaderParam[]): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || !shadable(node.kind)) return;
        const next = assignParams(maps);
        if (next) node.maps = next;
        else delete node.maps;
    }

    private setFixedPitch(pitch: number): void {
        if (!this.draft) return;
        const next = Math.min(FIXED_PITCH_MAX, Math.max(FIXED_PITCH_MIN, pitch));
        this.draft.pitch = next;
        if (this.draft.mode === "fixed") this.world.setPitch(next);
        this.world.invalidate();
    }

    private setFov(fov: number): void {
        if (!this.draft || !Number.isFinite(fov)) return;
        this.draft.fov = Math.min(FOV_MAX, Math.max(FOV_MIN, fov));
        if (this.draft.mode === "fixed") this.world.setFov(this.draft.fov);
        this.world.invalidate();
    }

    private setRoomScale(id: string, roomScale: number): void {
        const node = this.draft?.nodes.find((item) => item.id === id && isRoomKind(item.kind));
        if (!node) return;
        node.roomScale = clampRoomScale(roomScale);
    }

    private setFar(id: string, url: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id && item.kind === "fixedRoom");
        if (!node) return;
        const next = url.trim().slice(0, 500);
        if (!next) {
            delete node.farUrl;
            return;
        }
        node.farUrl = next;
        if (typeof node.farDistance !== "number") node.farDistance = DEFAULT_FAR_DISTANCE;
    }

    private setFarDistance(id: string, distance: number): void {
        const node = this.draft?.nodes.find((item) => item.id === id && item.kind === "fixedRoom");
        if (!node) return;
        node.farDistance = clampFarDistance(distance);
    }

    private finishSetup(): void {
        this.settingUp = false;
        this.panel.finishSetup();
    }

    /** 横排时只留这个按钮。没有场景时，管理员点它直接进入创建。 */
    private onSceneButton(): void {
        if (readRoomScene() === null) {
            if (!ChatRoomPlayerIsAdmin() || this.editing) return;
            this.toggleEdit();
            return;
        }
        this.classic = !this.classic;
        if (this.classic) this.editing = false;
        this.hovered = null;
        this.world.setFocusMember(null);
    }

    private roomPictureVisible(): boolean {
        return ChatRoomCharacterViewIsActive()
            && CurrentCharacter == null
            && (Player.ArousalSettings?.OrgasmTimer ?? 0) <= 0;
    }

    private replaceScene(scene: SceneData): void {
        const next = cloneScene(scene);
        next.mode = sceneModeOf(next.mode);
        this.draft = next;
        this.selected = null;
        this.world.select(null);
        this.settingUp = false;
        this.panel.finishSetup();
        this.world.invalidate();
        this.world.setSceneMode(next.mode);
        if (next.mode === "fixed") {
            this.world.setPitch(next.pitch ?? DEFAULT_FIXED_PITCH);
            this.world.setFov(next.fov ?? DEFAULT_FOV);
        }
        this.panel.message("已导入到编辑器。保存后其他人才看得到。");
    }

    private save(): void {
        if (!this.draft) return;
        this.waitingSave = true;
        publishRoomScene(this.draft);
        this.panel.message("正在发给房间");
    }

    /** 清掉房间上的场景数据，回到横排。没保存过的草稿只在本地丢掉。 */
    private deleteScene(): void {
        if (!ChatRoomPlayerIsAdmin()) return;
        clearRoomScene();
        this.editing = false;
        this.classic = true;
        this.hovered = null;
        this.world.setFocusMember(null);
        this.world.localGoal = null;
        this.world.select(null);
        this.selected = null;
        this.draft = null;
        this.settingUp = false;
        this.waitingSave = false;
        this.world.invalidate();
        this.world.showEditorCanvas(false, this.panel.stage);
    }

    /** 服务器对房间更新的答复。Updated 之后其他人才会收到场景。 */
    onRoomUpdateResponse(data: unknown): void {
        if (!this.waitingSave) return;
        this.waitingSave = false;
        this.panel.message(data === "Updated" ? "已保存，其他人会马上看到" : "服务器没有收下这次保存");
    }

    private add(kind: "image" | "model", url: string, role: NodeRole): void {
        if (!this.draft || !url) {
            this.panel.message("先填写网址");
            return;
        }
        if (this.draft.nodes.length >= MAX_NODES) {
            this.panel.message(`物件已到 ${MAX_NODES} 个上限`);
            return;
        }
        const node = newNode(kind, url, role);
        if (modeOf(this.draft.mode).flatEdit && kind === "image") {
            node.position = { x: 0.5, y: 0.5, z: 0 };
            node.scale = { x: 0.25, y: 0.25, z: 1 };
            node.role = "prop";
        }
        this.draft.nodes.push(node);
        this.selectNode(node.id);
        this.world.invalidate();
    }

    private addRoom(url: string, kind?: "roomBox" | "fixedRoom"): void {
        if (!this.draft || !url) {
            this.panel.message("先填写背景图网址");
            return;
        }
        const fixed = this.draft.mode === "fixed";
        const want = kind ?? (fixed ? "fixedRoom" : "roomBox");
        if (fixed && want !== "fixedRoom") {
            this.panel.message("固定视角只能添加房间背景");
            return;
        }
        if (!fixed && want !== "roomBox") {
            this.panel.message("自由视角只能添加房间盒");
            return;
        }
        if (want === "fixedRoom") this.addRoomBackground(url);
        else this.addRoomBox(url);
    }

    private addRoomBox(url: string): void {
        if (!this.draft) return;
        const existing = this.draft.nodes.find((node) => node.kind === "roomBox");
        if (existing) {
            this.selectNode(existing.id);
            this.panel.message("已经有房间盒，可以重新配置或删除");
            return;
        }
        editFarWall(url, undefined, (corners) => {
            if (!this.draft) return;
            const node = newNode("roomBox", url, "ground");
            node.corners = corners;
            this.draft.nodes.push(node);
            this.selectNode(node.id);
            this.world.invalidate();
            this.panel.message("房间盒已生成，近边是开口");
            if (this.settingUp) this.finishSetup();
        });
    }

    private addRoomBackground(url: string): void {
        if (!this.draft) return;
        const existing = this.draft.nodes.find((node) => node.kind === "fixedRoom");
        if (existing) {
            this.selectNode(existing.id);
            this.panel.message("已经有房间背景，可以重新配置或删除");
            return;
        }
        this.draft.mode = "fixed";
        this.draft.pitch = this.draft.pitch ?? DEFAULT_FIXED_PITCH;
        this.draft.fov = this.draft.fov ?? DEFAULT_FOV;
        this.world.setSceneMode("fixed");
        this.world.setPitch(this.draft.pitch);
        this.world.setFov(this.draft.fov);
        editCorners(url, { pitch: this.draft.pitch, fov: this.draft.fov, roomScale: 1 }, undefined, (mark, blocks) => {
            if (!this.draft) return;
            const node = newNode("fixedRoom", url, "ground");
            this.applyRoomMark(node, mark);
            this.storeBlocks(node, blocks);
            this.draft.nodes.push(node);
            this.selectNode(node.id);
            this.world.invalidate();
            this.panel.message("房间背景已生成");
            if (this.settingUp) this.finishSetup();
        });
    }

    private addSky(url: string): void {
        if (!this.draft || !url) {
            this.panel.message("先填写全景图网址");
            return;
        }
        const existing = this.draft.nodes.find((node) => node.kind === "skybox");
        if (existing) {
            this.selectNode(existing.id);
            this.panel.message("已经有天空盒，可以改图或删除");
            return;
        }
        if (this.draft.nodes.length >= MAX_NODES) {
            this.panel.message(`物件已到 ${MAX_NODES} 个上限`);
            return;
        }
        const node = newNode("skybox", url, "prop");
        this.draft.nodes.push(node);
        this.selectNode(node.id);
        this.world.invalidate();
    }

    private addMesh(shape: MeshShape, role: NodeRole): void {
        if (!this.draft) return;
        if (this.draft.nodes.length >= MAX_NODES) {
            this.panel.message(`物件已到 ${MAX_NODES} 个上限`);
            return;
        }
        const node = newMesh(shape, role);
        this.draft.nodes.push(node);
        this.selectNode(node.id);
        this.world.invalidate();
    }

    private addLight(light: LightType): void {
        if (!this.draft) return;
        if (this.draft.nodes.filter((node) => node.kind === "light").length >= MAX_LIGHTS) {
            this.panel.message("灯光最多 8 盏");
            return;
        }
        if (this.draft.nodes.length >= MAX_NODES) {
            this.panel.message(`物件已到 ${MAX_NODES} 个上限`);
            return;
        }
        const node = newLight(light);
        this.draft.nodes.push(node);
        this.selectNode(node.id);
        this.world.invalidate();
    }

    private reconfigureRoom(id: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id && isRoomKind(item.kind));
        if (!node) return;
        if (node.kind === "roomBox") {
            editFarWall(node.url, node.corners, (corners) => {
                node.corners = corners;
                this.world.invalidate();
                this.panel.message("已按远处墙面重新配置");
            });
            return;
        }
        editCorners(node.url, {
            corners: node.corners,
            pitch: this.draft?.pitch,
            fov: this.draft?.fov,
            roomScale: node.roomScale,
        }, node.blocks, (mark, blocks) => {
            this.applyRoomMark(node, mark);
            this.storeBlocks(node, blocks);
            this.world.invalidate();
            this.panel.message("已按地面四个角重新配置");
        });
    }

    private markBlocks(id: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id && isRoomKind(item.kind));
        if (!node || !this.draft) return;
        editBlocks(node.url, {
            corners: node.corners?.length === 4 ? node.corners : defaultCorners(),
            pitch: this.draft.pitch ?? DEFAULT_FIXED_PITCH,
            fov: this.draft.fov ?? DEFAULT_FOV,
            roomScale: node.roomScale ?? 1,
        }, node.blocks, (blocks) => {
            this.storeBlocks(node, blocks);
            this.world.invalidate();
            this.panel.message(blocks.length ? "已标出不能走的地面" : "已去掉地面禁行");
        });
    }

    private applyRoomMark(node: SceneNode, mark: RoomMark): void {
        node.corners = mark.corners;
        node.roomScale = clampRoomScale(mark.roomScale);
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
        if (!node || isRoomKind(node.kind) || node.kind === "skybox" || node.kind === "light" || node.kind === "text") return;
        node.role = role;
        this.world.invalidate();
    }

    private setShape(id: string, shape: MeshShape): void {
        const node = this.draft?.nodes.find((item) => item.id === id && item.kind === "mesh");
        if (!node || node.shape === shape) return;
        node.shape = shape;
        this.world.invalidate();
    }

    private setMaterial(id: string, material: MeshMaterial): void {
        const node = this.draft?.nodes.find((item) => item.id === id && (item.kind === "mesh" || item.kind === "image"));
        if (!node) return;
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
        const typeChanged = node.light !== light;
        node.light = light;
        node.color = color;
        node.intensity = Number.isFinite(intensity) ? Math.min(40, Math.max(0, intensity)) : node.intensity;
        node.distance = Number.isFinite(distance) ? Math.min(40, Math.max(0, distance)) : node.distance;
        node.angle = Number.isFinite(angle) ? Math.min(Math.PI / 2 - 0.02, Math.max(Math.PI / 180, angle)) : node.angle;
        if (typeChanged) this.world.invalidate();
    }

    private setUrl(id: string, url: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node) return;
        if (!url && node.kind === "model") return;
        node.url = url;
        this.world.invalidate();
    }

    private setName(id: string, name: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node) return;
        const next = name.trim().slice(0, 24);
        if (next) node.name = next;
        else delete node.name;
    }

    private setTransform(id: string, part: "position" | "rotation" | "scale", axis: "x" | "y" | "z", value: number): void {
        if (!this.draft || !Number.isFinite(value)) return;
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
        if (!box) return;
        box.frontClosed = closed;
        this.world.invalidate();
    }

    private setFrontColor(id: string, color: string): void {
        const box = this.draft?.nodes.find((node) => node.id === id && isRoomKind(node.kind));
        if (!box) return;
        box.frontColor = color;
        if (box.frontClosed) this.world.invalidate();
    }

    private addPost(): void {
        if (!this.draft) return;
        if (this.draft.nodes.length >= MAX_NODES) {
            this.panel.message(`物件已到 ${MAX_NODES} 个上限`);
            return;
        }
        const node = newPost();
        this.draft.nodes.push(node);
        this.selectNode(node.id);
        this.world.invalidate();
        this.panel.message("后处理已加上。示例把画面染成粉色，着色器在右侧改。");
    }

    private addText(text: string): void {
        if (!this.draft) return;
        if (this.draft.nodes.length >= MAX_NODES) {
            this.panel.message(`物件已到 ${MAX_NODES} 个上限`);
            return;
        }
        const node = newText();
        node.textStyle = normalizeTextLook({ ...(node.textStyle ?? {}), text });
        if (modeOf(this.draft.mode).flatEdit) {
            node.position = { x: 0.5, y: 0.5, z: 0 };
            node.rotation = { x: 0, y: 0, z: 0 };
            node.scale = { x: 0.46, y: 0.16, z: 1 };
            node.facing = "plane";
        }
        this.draft.nodes.push(node);
        this.selectNode(node.id);
        this.world.invalidate();
        this.panel.message("文字已放上。字体和样式在右侧改。");
    }

    private setTextLook(id: string, look: TextLook): void {
        const node = this.draft?.nodes.find((item) => item.id === id && item.kind === "text");
        if (!node) return;
        node.textStyle = normalizeTextLook(look);
    }

    private applyFlat(id: string, place: { x: number; y: number; w: number; h: number; rotation: number }): void {
        const node = this.draft?.nodes.find((item) => item.id === id && (item.kind === "image" || item.kind === "text"));
        if (!node || !this.draft) return;
        node.position.x = place.x;
        node.position.y = place.y;
        node.scale.x = place.w;
        node.scale.y = place.h;
        node.rotation.z = place.rotation;
        this.panel.sync(this.draft, this.selected);
        this.flat.show(true, contentRect(), this.draft, this.selected);
    }

    private selectNode(id: string | null): void {
        this.selected = id;
        if (id === SPAWN_ID && !this.draft?.spawn) {
            const shown = this.world.groundEntrance();
            if (shown) this.world.applySpawn(shown);
            this.world.select(shown ? SPAWN_ID : null);
            return;
        }
        this.world.select(id);
    }

    private entranceOf(scene: SceneData): SceneSpawn | null {
        return scene.spawn ?? this.world.groundEntrance();
    }

    private ensureSpawn(): SceneSpawn {
        if (!this.draft) throw new Error("没有正在编辑的场景");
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
            this.panel.message("地面还没准备好，放好房间背景或地面后再放入口");
            return;
        }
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
        this.panel.message("入口已包住当前地面，记得保存");
    }

    private resetLineup(): void {
        const scene = this.draft;
        const spawn = scene?.spawn ?? this.world.groundEntrance();
        if (!spawn) {
            this.panel.message("地面还没准备好，放好后再重排。");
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
                this.world.local = pose;
                this.world.localGoal = null;
                writeLocalPose(pose);
                this.anchored = true;
            } else {
                this.world.snapPerson(character.MemberNumber, pose);
            }
            moved += 1;
        }
        this.panel.message(moved
            ? `已按现在的入口重排 ${moved} 个没有位置的人。保存后，其他打开场景的人也会这样排。`
            : "没有需要重排的人。已经有位置的人保持不动。");
    }

    private setFacing(id: string, facing: ImageFacing): void {
        const node = this.draft?.nodes.find((item) => item.id === id && (item.kind === "image" || item.kind === "text"));
        if (!node) return;
        node.facing = facing;
    }

    private clearSpawn(): void {
        if (!this.draft) return;
        this.draft.spawn = undefined;
        this.selected = SPAWN_ID;
        this.panel.message("已清除入口。没单独设置时，整块地面都是入口。记得保存");
    }

    private moveNode(id: string, parentId: string | null, index: number): void {
        if (!this.draft) return;
        const next = moveNodeInScene(this.draft.nodes, id, parentId, index);
        if (!next) return;
        this.draft.nodes = next;
        const node = next.find((item) => item.id === id);
        if (!node) return;
        this.world.keepWorld(node);
        this.world.sync(this.draft, true);
    }

    private remove(id: string | null): void {
        if (!this.draft || !id) return;
        if (id === SPAWN_ID) {
            this.clearSpawn();
            return;
        }
        const removed = this.draft.nodes.find((node) => node.id === id);
        for (const node of this.draft.nodes) {
            if (node.parent === id) node.parent = removed?.parent;
        }
        this.draft.nodes = this.draft.nodes.filter((node) => node.id !== id);
        if (this.selected === id) this.selected = null;
        this.world.select(null);
        this.world.invalidate();
    }

    private leaveRoom(): void {
        this.panel.root.style.display = "none";
        this.hovered = null;
        this.world.setFocusMember(null);
        this.dismissPeople();
        this.dock.hide();
        this.world.showEditorCanvas(false, this.panel.stage);
        this.flat.show(false, null);
        this.anchored = false;
        this.roomName = "";
    }

    private anchor(scene: SceneData): void {
        const name = ChatRoomData?.Name ?? "";
        if (name !== this.roomName) {
            this.roomName = name;
            this.anchored = false;
        }
        if (this.anchored) return;
        const pose = readPose(Player.MapData);
        const spawn = scene.spawn ?? this.world.groundEntrance();
        if (!pose || !this.world.walkableAt(pose.x, pose.z)) {
            if (!spawn) return;
            const roster = ChatRoomCharacter.filter((character) => character.MemberNumber != null);
            const index = Math.max(0, roster.findIndex((character) => character.IsPlayer()));
            const spot = this.world.lineupPoint(spawn, index, roster.length);
            this.world.local = { x: spot.x, y: 0, z: spot.z, yaw: spawn.rotation.y };
            writeLocalPose(this.world.local);
        } else {
            this.world.local = pose;
        }
        this.anchored = true;
    }

    private sendMotion(): void {
        const moving = this.world.localGoal !== null;
        const now = performance.now();
        if (moving && now - this.lastSend > 200) {
            writeLocalPose(this.world.local);
            this.lastSend = now;
        }
        if (!moving && this.wasMoving) writeLocalPose(this.world.local);
        this.wasMoving = moving;
    }

    private bindPointers(): void {
        const main = () => document.getElementById("MainCanvas");
        const onMainDown = (event: PointerEvent) => {
            if (!this.active() || this.editing || !insideLeft(event, main())) return;
            this.world.dragged = false;
            (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
        };
        const onMainMove = (event: PointerEvent) => {
            if (!this.active() || this.editing || (event.buttons & 1) === 0 || !this.world.allowsOrbit()) return;
            if (Math.hypot(event.movementX, event.movementY) > 0) this.world.dragged = true;
            if (this.world.dragged) this.world.orbit(event.movementX, event.movementY);
        };
        const onWheel = (event: WheelEvent) => {
            if (!this.active() || this.editing || !insideLeft(event, main())) return;
            this.world.dolly(event.deltaY);
            event.preventDefault();
        };
        const attachMain = () => {
            const canvas = main();
            if (!canvas || canvas.dataset.lianScene) return;
            canvas.dataset.lianScene = "1";
            canvas.addEventListener("pointerdown", onMainDown);
            canvas.addEventListener("pointermove", onMainMove);
            canvas.addEventListener("wheel", onWheel, { passive: false });
        };
        attachMain();
        setInterval(() => {
            attachMain();
            this.refreshChrome();
        }, 1000);

        const el = this.world.renderer.domElement;
        let downX = 0;
        let downY = 0;
        el.addEventListener("pointerdown", (event) => {
            if (event.button === 1) event.preventDefault();
            downX = event.clientX;
            downY = event.clientY;
            this.world.dragged = false;
        });
        el.addEventListener("auxclick", (event) => {
            if (event.button === 1) event.preventDefault();
        });
        el.addEventListener("pointermove", (event) => {
            if (this.editing && (event.buttons & 4) !== 0) {
                if (Math.hypot(event.clientX - downX, event.clientY - downY) > 4) this.world.dragged = true;
                this.world.panEdit(event.movementX, event.movementY);
                return;
            }
            if (!this.editing || (event.buttons & 1) === 0 || !this.world.allowsOrbit()) return;
            if (Math.hypot(event.clientX - downX, event.clientY - downY) > 4) this.world.dragged = true;
            if (this.world.dragged) this.world.orbit(event.movementX, event.movementY);
        });
        el.addEventListener("pointerup", (event) => {
            if (!this.editing || this.world.dragged || this.world.takeGizmoClick()) return;
            const ndc = ndcFromElement(event, el);
            this.selected = this.world.pickNode(ndc.x, ndc.y);
            this.world.select(this.selected);
        });
        el.addEventListener("wheel", (event) => {
            if (!this.editing) return;
            this.world.dolly(event.deltaY);
            event.preventDefault();
        }, { passive: false });
        window.addEventListener("keydown", (event) => {
            if (event.key === "Escape") {
                this.dismissPeople();
                return;
            }
            if (!this.editing || event.key !== "Delete") return;
            this.remove(this.selected);
        });
        document.addEventListener("pointerdown", (event) => {
            if (!this.personMenu.isOpen()) return;
            const target = event.target;
            if (target instanceof Node && this.personMenu.contains(target)) return;
            const canvas = document.getElementById("MainCanvas");
            if (canvas && target instanceof Node && canvas.contains(target)) return;
            this.personMenu.hide();
        });
    }
}

function assignParams(params: ShaderParam[] | undefined): ShaderParam[] | undefined {
    const next = cleanParams(params ?? []);
    return next.length ? next : undefined;
}

function withDefaults(params: ShaderParam[], defaults: ShaderParam[]): ShaderParam[] {
    const next = params.map((item) => ({ ...item, value: item.value ? [...item.value] : undefined }));
    for (const item of defaults) {
        if (next.some((saved) => saved.name === item.name)) continue;
        next.push({ ...item, value: item.value ? [...item.value] : undefined });
    }
    return next;
}

function cleanParams(params: ShaderParam[]): ShaderParam[] {
    const next: ShaderParam[] = [];
    const seen = new Set<string>();
    for (const item of params) {
        if (next.length >= MAX_SHADER_PARAMS) break;
        const name = item.name.trim().slice(0, 32);
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || seen.has(name)) continue;
        const url = item.url?.trim().slice(0, 500) ?? "";
        const color = item.color && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(item.color) ? item.color.toLowerCase() : "";
        const value = (item.value ?? []).filter((entry) => Number.isFinite(entry)).slice(0, 4).map((entry) => Math.min(1e6, Math.max(-1e6, entry)));
        if (!url && !color && !value.length) continue;
        seen.add(name);
        const param: ShaderParam = { name };
        if (url) param.url = url;
        if (color) param.color = color;
        if (value.length) param.value = value;
        next.push(param);
    }
    return next;
}

function shadable(kind: NodeKind): boolean {
    return kind === "image" || kind === "model" || kind === "sheet" || isRoomKind(kind) || kind === "mesh" || kind === "post";
}

declare const MainCanvas: CanvasRenderingContext2D;

function ndcFromGame(): { x: number; y: number } | null {
    if (MouseX < 0 || MouseX >= 1000 || MouseY < 0 || MouseY > 1000) return null;
    return { x: (MouseX / 1000) * 2 - 1, y: -((MouseY / 1000) * 2 - 1) };
}

function ndcFromElement(event: PointerEvent, el: HTMLElement): { x: number; y: number } {
    const rect = el.getBoundingClientRect();
    return {
        x: ((event.clientX - rect.left) / rect.width) * 2 - 1,
        y: -(((event.clientY - rect.top) / rect.height) * 2 - 1),
    };
}

function contentRect(): DOMRect | null {
    const main = document.getElementById("MainCanvas");
    if (!main) return null;
    const rect = main.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return null;
    return rect;
}

function scenePointer(): { x: number; y: number } | null {
    const rect = contentRect();
    if (!rect || MouseX < 0 || MouseY < 0) return null;
    return {
        x: rect.left + (MouseX / 1000) * (rect.width / 2),
        y: rect.top + (MouseY / 1000) * rect.height,
    };
}

function insideLeft(event: PointerEvent | WheelEvent, canvas: HTMLElement | null): boolean {
    if (!canvas) return false;
    const rect = canvas.getBoundingClientRect();
    return event.clientX >= rect.left && event.clientX <= rect.left + rect.width / 2
        && event.clientY >= rect.top && event.clientY <= rect.bottom;
}
