import { editBlocks, editCorners, editFarWall } from "./editor/corners";
import { BACKDROP_FRAGMENT, type RoomMark } from "./scene/roomBox";
import { PlayDock } from "./editor/dock";
import { EditorPanel, SPAWN_ID } from "./editor/panel";
import { SceneWorld } from "./scene/world";
import { clearRoomScene, cloneScene, moveNodeInScene, newLight, newMesh, newNode, publishRoomScene, readPose, readRoomScene, spawnTransform, writeLocalPose } from "./sync/sceneData";
import { sameAsset } from "./assetUrl";
import { clampFarDistance, DEFAULT_FAR_DISTANCE, DEFAULT_FIXED_PITCH, DEFAULT_FOV, FIXED_PITCH_MAX, FIXED_PITCH_MIN, FOV_MAX, FOV_MIN, MAX_ENV_SHADER, MAX_LIGHTS, MAX_NODES, MAX_SHADER_MAPS, clampRoomScale, defaultCorners, isRoomKind, type ImageFacing, type ImageRect, type LightType, type MaterialType, type MeshMaterial, type MeshShape, type NodeKind, type NodeRole, type SceneData, type SceneMode, type SceneNode, type ScenePose, type SceneSpawn, type ShaderMap, type WrapMode } from "./types";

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
        this.bindPointers();
    }

    active(): boolean {
        if (this.classic || CurrentScreen !== "ChatRoom" || !ChatRoomCharacterViewIsActive()) return false;
        if ((Player.ArousalSettings?.OrgasmTimer ?? 0) > 0) return false;
        return this.editing || readRoomScene() !== null;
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
            this.dock.hide();
            this.panel.root.style.display = "none";
            this.world.showEditorCanvas(false, this.panel.stage);
            return;
        }
        const admin = ChatRoomPlayerIsAdmin();
        const scene = readRoomScene() !== null;
        this.panel.setEditing(this.editing, admin);
        this.panel.setClassic(this.classic);
        this.panel.sync(this.editing ? this.draft : null, this.selected);
        this.world.showEditorCanvas(this.editing, this.panel.stage);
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
            this.world.showHover(ndc && !this.world.dragged ? ndc : null);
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
        const hit = this.world.pick(ndc.x, ndc.y);
        if (hit?.kind === "person" && hit.member != null) {
            const character = ChatRoomCharacter.find((item) => item.MemberNumber === hit.member);
            if (character) ChatRoomFocusCharacter(character);
            return;
        }
        const spot = this.world.moveSpot(ndc.x, ndc.y);
        if (spot) this.world.localGoal = { x: spot.x, y: 0, z: spot.z, yaw: this.world.local.yaw };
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
        const removed = this.dropOtherRoom(mode);
        this.world.setSceneMode(mode);
        if (mode === "fixed") {
            this.world.setPitch(this.draft.pitch ?? DEFAULT_FIXED_PITCH);
            this.world.setFov(this.draft.fov ?? DEFAULT_FOV);
        }
        if (removed) this.world.invalidate();
        if (!this.settingUp) {
            if (removed) this.panel.message(mode === "fixed" ? "已删除房间盒。固定视角只用房间背景。" : "已删除房间背景。自由视角只用房间盒。");
            return;
        }
        if (mode === "free") this.finishSetup();
        else {
            this.panel.showBackgroundStep();
            this.panel.message("选一张背景图，接着标地面和身高。");
        }
    }

    /** 固定视角只留房间背景，自由视角只留房间盒。 */
    private dropOtherRoom(mode: SceneMode): boolean {
        if (!this.draft) return false;
        const kind = mode === "fixed" ? "roomBox" : "fixedRoom";
        const gone = new Set(this.draft.nodes.filter((node) => node.kind === kind).map((node) => node.id));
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

    private setEnv(source: string): void {
        if (!this.draft) return;
        const text = source.slice(0, MAX_ENV_SHADER);
        if (text.trim()) this.draft.env = text;
        else delete this.draft.env;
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

    private setEnvMaps(maps: ShaderMap[]): void {
        if (!this.draft) return;
        const next = cleanMaps(maps);
        if (next.length) this.draft.envMaps = next;
        else delete this.draft.envMaps;
    }

    private setMaterialType(id: string, type: MaterialType): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || !shadable(node.kind)) return;
        node.materialType = type;
        if (type === "shader" && node.kind === "fixedRoom" && !node.shader?.trim()) node.shader = BACKDROP_FRAGMENT;
    }

    private setShader(id: string, source: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || !shadable(node.kind)) return;
        const text = source.slice(0, MAX_ENV_SHADER);
        if (text.trim()) node.shader = text;
        else delete node.shader;
        if (source.length > MAX_ENV_SHADER) this.panel.message(`着色器只保留前 ${MAX_ENV_SHADER} 个字符`);
    }

    private setShaderMaps(id: string, maps: ShaderMap[]): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || !shadable(node.kind)) return;
        const next = cleanMaps(maps);
        if (next.length) node.maps = next;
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
        if (next.mode !== "fixed" && next.mode !== "free") next.mode = "free";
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
        if (!node || isRoomKind(node.kind) || node.kind === "skybox" || node.kind === "light") return;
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
        const node = this.draft?.nodes.find((item) => item.id === id && item.kind === "image");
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
        this.dock.hide();
        this.world.showEditorCanvas(false, this.panel.stage);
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
            if (!this.editing || event.key !== "Delete") return;
            this.remove(this.selected);
        });
    }
}

function cleanMaps(maps: ShaderMap[]): ShaderMap[] {
    const next: ShaderMap[] = [];
    const seen = new Set<string>();
    for (const item of maps) {
        if (next.length >= MAX_SHADER_MAPS) break;
        const name = item.name.trim().slice(0, 32);
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || seen.has(name)) continue;
        seen.add(name);
        next.push({ name, url: item.url.trim().slice(0, 500) });
    }
    return next;
}

function shadable(kind: NodeKind): boolean {
    return kind === "image" || kind === "model" || isRoomKind(kind) || kind === "mesh";
}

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

function insideLeft(event: PointerEvent | WheelEvent, canvas: HTMLElement | null): boolean {
    if (!canvas) return false;
    const rect = canvas.getBoundingClientRect();
    return event.clientX >= rect.left && event.clientX <= rect.left + rect.width / 2
        && event.clientY >= rect.top && event.clientY <= rect.bottom;
}
