import { PlayDock, type DockShare } from "./editor/dock";
import { EditorPanel, type EditorActions } from "./editor/panel";
import { activeActions } from "./editor/data/favoriteSource";
import { SceneEditSession } from "./editor/session";
import { PersonalEditSession } from "./editor/personalSession";
import { modeOf } from "./scene/modes";
import { FlatView } from "./scene/flatView";
import { SceneWorld, SLOW_WALK_SPEED, WALK_SPEED } from "./scene/world";
import { ImageHotspot } from "./scene/hotspot";
import { cloneBook } from "./document/book";
import { worldNodes } from "./document/transform";
import { fullBookHash } from "./document/hash";
import { scriptPointer, ScriptResolveCache } from "./document/scripts";
import { SceneMemo } from "./document/resolveCache";
import { ShaderResolveCache } from "./document/shaders";
import { ScriptPlay } from "./script/play";
import { DownloadPipeline } from "./download/pipeline";
import { clearRoomScene, forgetRoomBook, publishRoomBook, readRoomBook } from "./sync/roomStore";
import { lineupSlots } from "./scene/lineupSlots";
import { roomUpdateBytes } from "./sync/packet";
import { loadZstdCodec, zstdReady } from "./sync/zstdCodec";
import { syncDataReady } from "./sync/dataReady";
import { ensureLocalScene, pauseLocalSceneVisit, syncLocalSceneHold } from "./sync/mapRestore";
import { clearDataOwners, releaseGonePlayerData } from "./script/host/dataOwners";
import { readPose, writeLocalPose } from "./sync/pose";
import { requestWalk } from "./sync/walk";
import { activitySpot, planActivityMove } from "./sync/activityMove";
import { paintCharacter } from "./scene/portraitDraw";
import { beyondLeash, clampToLeash, leashHolder, leashedMembers } from "./sync/leash";
import type { SceneMessage } from "./sync/envelope";
import { clearNet, pumpNet, receiveSceneMessage as enqueueIncoming } from "./sync/net";
import { emptyBook, MAX_ROOM_PACKET_BYTES, moveLimitOf, type MoveLimit, type RoomBook, type SceneData } from "./types";
import { clearShareLayer, mergePlayScene, mergeRoomEditScene, mineNodeId, parseOwnedId, readSelfShare, shareNodeId } from "./document/mergeScene";
import { clearLocalShare, clearShareMemory, cloneShareBag, incomingShareBag, writeLocalShare } from "./sync/ownedNodes";
import { shareNodesAllowed } from "./sync/sharePerm";
import { clearLocalBag, dropLocalOwnedBy, localRevision } from "./sync/localBag";
import { sendShareRevoke, type ShareRevokeNotice } from "./sync/shareNotice";
import { t } from "./locale";
import { mayDownload, onTrustChange, trustDomain } from "./sync/hostTrust";
import { askTrust } from "./editor/trustDialog";
import { askChoice, askConfirm, dismissConfirm } from "./editor/confirmDialog";
import { closeSettingsPanel, settingsHeldByPreference } from "./editor/preferenceScreen";
import { allowCurrentRoom, clearRoomVisit, denyCurrentRoomVisit, roomScriptsAllowed, roomScriptsNeedAsk, sceneHasScripts } from "./sync/roomAllow";
import { ensureTrustStore } from "./sync/hostTrust";
import { PersonMenu } from "./editor/personMenu";
import { hideRoomCreateButton, syncRoomCreateButton } from "./editor/roomCreateButton";

let suppressBody = false;
let hiddenFootName: string | null = null;
const portraitGeneration = new WeakMap<Character, number>();
const portraitSeen = new WeakMap<Character, number>();
const portraitPose = new WeakMap<Character, string>();
const portraitBlink = new WeakMap<Character, boolean>();
const portraitBake = new WeakMap<Character, HTMLCanvasElement>();
function callAssetScript(name: string, data: object): void {
    const call = (globalThis as unknown as { CommonCallFunctionByNameWarn?: (name: string, data: object) => void }).CommonCallFunctionByNameWarn;
    if (typeof call === "function") call(name, data);
}

/** 游戏重画了立绘之后记一笔。场景停画期间这笔记录还在，切回来才会重贴。 */
export function markPortraitStale(character: Character): void {
    portraitGeneration.set(character, (portraitGeneration.get(character) ?? 0) + 1);
}

function poseSignature(character: Character): string {
    const pose = character.Pose?.join("\0") ?? "";
    const active = character.ActivePose?.join("\0") ?? "";
    return `${character.HeightRatio}\0${character.HeightModifier}\0${active}\0${pose}`;
}

/** 与 DrawCharacter 相同：先核对绘制钩子，再跑循环服饰脚本，到点再重画。 */
function advancePortrait(character: Character): void {
    CharacterCheckHooks(character, CurrentCharacter != null);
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

function portraitClosed(character: Character): boolean {
    return character.BlinkFactor > 0
        && !CommonPhotoMode
        && Math.round(CurrentTime / 400) % character.BlinkFactor === 0;
}

function portraitSource(character: Character): { canvas: HTMLCanvasElement; dirty: boolean } | null {
    advancePortrait(character);
    const signature = poseSignature(character);
    const poseChanged = portraitPose.get(character) !== signature;
    const generation = portraitGeneration.get(character) ?? 0;
    if (poseChanged && portraitSeen.get(character) === generation) {
        CharacterLoadCanvas(character);
        portraitPose.set(character, poseSignature(character));
    } else if (poseChanged) {
        portraitPose.set(character, signature);
    }
    if (!character.Canvas) return null;
    const closed = portraitClosed(character);
    const blinkChanged = portraitBlink.get(character) !== closed;
    portraitBlink.set(character, closed);
    const latest = portraitGeneration.get(character) ?? 0;
    const dirty = portraitSeen.get(character) !== latest || blinkChanged;
    if (dirty) portraitSeen.set(character, latest);
    let canvas = portraitBake.get(character);
    if (!canvas) {
        canvas = document.createElement("canvas");
        portraitBake.set(character, canvas);
    }
    if (!dirty && canvas.width > 0) return { canvas, dirty: false };
    return paintCharacter(character, canvas) ? { canvas, dirty: true } : null;
}

export function drawingSuppressed(): boolean {
    return suppressBody;
}

/** 原版会把名字画在脚边。场景里改画到头顶时，先挡住这一笔。 */
export function footNameHidden(text: string): boolean {
    return hiddenFootName != null && text === hiddenFootName;
}

/** 跟原版角色视图一样：图标没藏到兴奋条时才画。 */
function arousalMeterShown(): boolean {
    return ChatRoomHideIconState <= ChatRoomHideIconStateType.NO_ICONS;
}

function arousalMeterVisible(character: Character): boolean {
    if (!arousalMeterShown()) return false;
    if (typeof ActivityAllowed === "function" && !ActivityAllowed()) return false;
    if (typeof PreferenceArousalAtLeast === "function" && !PreferenceArousalAtLeast(character, "Manual")) return false;
    if (!character.IsPlayer() && !Player.ArousalSettings?.ShowOtherMeter) return false;
    if (!character.IsPlayer() && (character.ArousalSettings?.Visible !== "Access" || !character.AllowItem) && character.ArousalSettings?.Visible !== "All") return false;
    return true;
}

/** 原版兴奋条画在角色左侧。未放大时是小条，点开放大后才能拖。 */
function drawArousalMeter(character: Character, rect: { x: number; y: number; zoom: number }): void {
    if (!arousalMeterVisible(character) || typeof DrawArousalMeter !== "function") return;
    DrawArousalMeter(character, rect.x, rect.y, rect.zoom);
}

function arousalMeterHit(character: Character, rect: { x: number; y: number; zoom: number }): boolean {
    if (!arousalMeterVisible(character)) return false;
    const zoom = rect.zoom;
    if (character.ArousalZoom) return MouseIn(rect.x + 50 * zoom, rect.y + 200 * zoom, 100 * zoom, 500 * zoom);
    return MouseIn(rect.x + 60 * zoom, rect.y + 400 * zoom, 80 * zoom, 100 * zoom);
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
    readonly downloads = new DownloadPipeline(this.world);
    readonly panel: EditorPanel;
    readonly dock: PlayDock;
    private readonly flat: FlatView;
    private readonly personMenu: PersonMenu;
    private readonly play: ScriptPlay;
    /** 选了移动TA之后，下一次点地面让这个人走过去。 */
    private placing: number | null = null;
    private readonly leashSent = new Map<number, { x: number; z: number; at: number }>();
    private hovered: number | null = null;
    /** 上一帧画出兴奋条的角色。光标移到条上时继续高亮。 */
    private meterMember: number | null = null;
    /** 进入个人编辑后，等节点建好再把镜头对准它。 */
    private pendingNodeFocus: string | null = null;
    private editing = false;
    private personalEditing = false;
    private classic = false;
    /** 场景立绘正在往画面上贴。横排、对话或离开角色视图时停掉，切回来要整份重贴。 */
    private portraitsLive = false;
    private anchored = false;
    private roomName = "";
    private lastSend = 0;
    private wasMoving = false;
    private waitingSave = false;
    /** 这次写进房间的哈希。保存成功后跟在提示后面，方便对照客人有没有收到。 */
    private savedHash = "";
    private askingRoom = false;
    /** 上次真正打开并建好的房间哈希。玩家只记这个，不在本地重算。 */
    private openedHash = "";
    private watchStamp = "";
    private readonly shaderView = new ShaderResolveCache();
    private readonly scriptView = new ScriptResolveCache();
    private readonly viewMemo = new SceneMemo();
    private readonly shownMemo = new SceneMemo();
    private readonly session: SceneEditSession;
    private readonly personal: PersonalEditSession;

    private get draft(): SceneData | null {
        return this.personalEditing ? this.personal.draft : this.session.draft;
    }

    /** 编辑界面看到的场景。房间草稿仍只含房间节点，分享节点只叠在显示层。 */
    private editScene(): SceneData | null {
        if (this.personalEditing) return this.personal.draft;
        const scene = this.session.draft;
        const book = this.session.book;
        if (!scene || !book) return scene;
        return mergeRoomEditScene(scene, book);
    }

    private get selected(): string | null {
        return this.personalEditing ? this.personal.selected : this.session.selected;
    }

    private busyEdit(): boolean {
        return this.editing || this.personalEditing;
    }

    private roomActions!: EditorActions;
    private personalActions!: EditorActions;

    /** 当前编辑的数据源。面板的每个动作都转给它。 */
    private editActions(): EditorActions {
        return this.personalEditing ? this.personalActions : this.roomActions;
    }

    constructor() {
        this.session = new SceneEditSession(this.world, {
            message: (text) => this.panel.message(text),
            sync: (book, scene, currentId, selected) => this.panel.sync(book, scene, currentId, selected),
            finishSetup: () => this.panel.finishSetup(),
            showSheetStep: () => this.panel.showSheetStep(),
            showBackgroundStep: () => this.panel.showBackgroundStep(),
            showModeStep: () => this.panel.showModeStep(),
            showDoneStep: () => this.panel.showDoneStep(),
            setHistory: (canUndo, canRedo) => this.panel.setHistory(canUndo, canRedo),
            forgetInspector: () => this.panel.forgetInspector(),
            markUsageDirty: () => this.panel.markUsageDirty(),
        }, {
            setLocal: (pose) => {
                this.world.local = pose;
            },
            clearGoal: () => {
                this.world.stopWalk();
            },
            snap: (member, pose) => this.world.snapPerson(member, pose),
            walkLocal: (x, z) => {
                this.world.walkToward(x, z, true);
            },
            walkOther: (member, x, z) => requestWalk(member, x, z),
            markAnchored: () => {
                this.anchored = true;
            },
        }, this.downloads.files, this.downloads.texts);
        this.personal = new PersonalEditSession(this.world, {
            message: (text) => this.panel.message(text),
        });
        this.roomActions = this.session.actions();
        this.personalActions = this.personal.actions();
        const roomRemove = this.roomActions.remove;
        // 房间编辑里删别人的分享节点，走管理员撤回分享。
        this.roomActions.remove = (id) => {
            const owned = parseOwnedId(id);
            if (owned?.scope === "share") {
                this.adminDropShare(owned.member, owned.id);
                if (this.session.selected === id) this.session.select(null);
                return;
            }
            roomRemove(id);
        };
        this.panel = new EditorPanel({
            ...activeActions(() => this.editActions()),
            toggleEdit: () => this.toggleEdit(),
            save: () => this.save(),
            toggleClassic: () => this.onSceneButton(),
            deleteScene: () => this.deleteScene(),
            retryAsset: (url) => this.retryAsset(url),
            deleteAsset: (url) => this.deleteAsset(url),
            assetRefs: (url) => this.personalEditing ? [] : this.session.assetRefs(url),
        });
        this.world.attachPreview(this.panel.previewBody);
        this.world.setStatus((text) => this.panel.message(text));
        this.dock = new PlayDock({
            sceneButton: () => this.onSceneButton(),
            toggleEdit: () => this.toggleEdit(),
            focus: (member) => {
                this.hovered = member;
            },
            open: (member) => this.openCharacter(member),
            profile: (member) => this.openProfile(member),
            whisper: (member) => this.toggleWhisper(member),
            retryAsset: (url) => this.downloads.retry(url),
            trustAsset: (url) => this.downloads.trust(url),
            trustChanged: () => this.downloads.releaseTrusted(),
            togglePersonal: () => this.personalEditing ? this.toggleEdit() : this.togglePersonal(),
            removeShare: (id) => this.removeOwnShare(id),
            adminDropShare: (member, id) => this.adminDropShare(member, id),
            openShare: (member, id, mine) => this.openShare(member, id, mine),
            focusShare: (member, id) => this.focusShare(member, id),
        });
        onTrustChange(() => {
            this.downloads.releaseTrusted();
            this.panel.forgetInspector();
        });
        this.personMenu = new PersonMenu((member, action) => this.onPersonAction(member, action));
        this.play = new ScriptPlay(this.world, {
            viewScene: () => this.viewScene(),
            playReady: () => this.playReady(),
            inRoom: () => this.inRoom(),
            scriptsAllowed: () => roomScriptsAllowed(),
            playingFlat: () => this.playingFlat(),
            roomPictureVisible: () => this.roomPictureVisible(),
            selfPose: () => this.playingFlat() ? this.flatSelf() : { x: this.world.local.x, y: 0, z: this.world.local.z },
            contentRect,
            pointer: scenePointer,
            panelMessage: (text) => this.panel.message(text),
            hidePersonMenu: () => this.personMenu.hide(),
            showScriptMenu: (title, items) => {
                const point = scenePointer();
                if (point) this.personMenu.showLabels(point.x, point.y, title, items);
            },
            requestTrust: (url) => {
                const domain = trustDomain(url);
                if (!domain) return;
                askTrust(domain, () => this.downloads.trust(url));
            },
        });
        this.play.bindTrust(() => this.downloads.releaseTrusted());
        this.flat = new FlatView(
            (scene) => this.world.paintFlat(scene),
            (scene) => this.world.flatFrame(scene),
            (scene, bounds, source, dest, inverted) => this.world.paintFlatPlay(scene, bounds, source, dest, inverted),
            {
                select: (id) => this.personalEditing ? this.personal.select(id) : this.session.select(id),
                apply: (id, place) => { if (this.personalEditing) this.personal.applyFlat(id, place); else this.session.applyFlat(id, place); },
                begin: () => { if (!this.personalEditing) this.session.beginFlat(); },
                end: () => { if (this.personalEditing) this.personal.endFlat(); else this.session.endFlat(); },
                refuse: () => this.personalEditing ? false : this.session.refuseUrlEdit(),
                pickable: (id) => !this.personalEditing || isMineId(id),
            },
        );
        this.bindPointers();
    }

    active(): boolean {
        if (this.classic || CurrentScreen !== "ChatRoom" || !ChatRoomCharacterViewIsActive()) return false;
        if ((Player.ArousalSettings?.OrgasmTimer ?? 0) > 0) return false;
        const shown = this.viewScene();
        if (shown && !modeOf(shown.mode).ownsView) return false;
        return this.busyEdit() || shown !== null;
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

    /** 没场景数据时左侧仍走原版。创建入口在房间设置里。 */
    refreshChrome(): void {
        if (typeof CurrentScreen === "undefined" || CurrentScreen !== "ChatRoom") {
            this.portraitsLive = false;
            syncLocalSceneHold();
            if (CurrentScreen === "ChatAdmin") {
                this.play.hide();
                this.dock.hide();
                syncRoomCreateButton(() => this.createFromAdmin());
                return;
            }
            hideRoomCreateButton();
            this.leaveRoom();
            return;
        }
        hideRoomCreateButton();
        ensureLocalScene();
        syncDataReady();
        this.releaseGoneData();
        if (!this.roomPictureVisible()) {
            this.portraitsLive = false;
            this.hovered = null;
            this.world.setFocusMember(null);
            this.dismissPeople();
            // 对话、高潮这类遮挡只是暂时看不到画面，脚本和游戏照常留着。
            this.play.pause();
            this.dock.hide();
            this.panel.root.style.display = "none";
            this.world.showEditorCanvas(false, this.panel.stage);
            this.flat.show(false, null);
            return;
        }
        // 进编辑或切回横排只是不显示，别把上下文销毁，否则正在进行的游戏会散掉。
        if (this.classic || this.busyEdit()) {
            this.dismissPeople();
            this.play.pause();
        }
        if (!this.playReady()) this.play.pause();
        else if (this.playSceneReady()) this.play.syncContexts(this.viewScene());
        this.play.paint();
        const admin = ChatRoomPlayerIsAdmin();
        const book = this.liveBook();
        this.syncShareAccess();
        if (this.editing) this.session.applyDownloads();
        this.watchDownloads(book);
        const scene = book !== null;
        this.panel.setPersonal(this.personalEditing);
        this.panel.setEditing(this.busyEdit(), admin);
        this.panel.setClassic(this.classic);
        this.panel.sync(
            this.busyEdit() ? (this.personalEditing ? this.personal.book : this.session.book) : null,
            this.busyEdit() ? this.shownDraft() : null,
            this.personalEditing ? this.personal.book?.main ?? null : this.session.currentId,
            this.selected,
            this.personalEditing ? this.personal.usageBytes() : 0,
        );
        const shown = this.viewScene();
        const profile = shown ? modeOf(shown.mode) : null;
        const shareSelected = Boolean(this.selected && (this.selected.startsWith("share:") || this.selected.startsWith("local:")));
        const locked = this.editing && (this.session.urlLocked() || shareSelected);
        this.world.setLocked(locked);
        this.flat.setLocked(locked);
        if (shown && profile && !profile.ownsView) this.world.watchScene(shown);
        this.world.showEditorCanvas(this.busyEdit() && profile?.ownsView === true, this.panel.stage);
        const flatEdit = this.busyEdit() && profile?.flatEdit === true;
        this.flat.show(flatEdit, flatEdit ? contentRect() : null, shown, this.selected);
        this.dock.setState({
            admin,
            classic: this.classic,
            scene,
            editing: this.busyEdit(),
            personal: shareNodesAllowed() || ChatRoomPlayerIsAdmin(),
        });
        this.dock.place(contentRect());
        if (scene && !this.classic && !this.editing) {
            const people = ChatRoomCharacter.flatMap((character) => {
                if (character.MemberNumber == null) return [];
                return [{ member: character.MemberNumber, name: CharacterNickname(character) || String(character.MemberNumber) }];
            });
            this.dock.syncPeople(people, ChatRoomTargetMemberNumber);
        }
        const assets = this.downloads.report();
        this.dock.syncAssets(assets);
        this.dock.syncPersonal(this.dockShares(), admin);
        if (this.busyEdit()) this.panel.syncAssets(assets);
        if (!this.active()) this.portraitsLive = false;
    }

    draw(): void {
        this.refreshChrome();
        const scene = this.viewScene();
        if (!this.active() || !scene) {
            this.portraitsLive = false;
            this.world.setFocusMember(null);
            this.world.showEditorCanvas(false, this.panel.stage);
            return;
        }
        const resumePortraits = !this.portraitsLive;
        this.portraitsLive = true;
        const roomName = ChatRoomData?.Name ?? "";
        if (roomName !== this.roomName) this.openedHash = "";
        const roomHash = this.busyEdit() ? "" : (readRoomBook()?.hash ?? "");
        // 自己走路：正常 2 m/s，拘束缓慢时降到 0.5 m/s。移动TA 按最高速度，不受这项限制。
        const limit = this.moveLimit();
        this.world.walkScale = limit === "slow" ? SLOW_WALK_SPEED / WALK_SPEED : 1;
        this.world.walkBlocked = limit === "stuck";
        this.world.sync(scene, this.busyEdit());
        if (this.busyEdit()) this.panel.syncAssets(this.downloads.report());
        if (roomHash) this.openedHash = roomHash;
        if (this.pendingNodeFocus && (!modeOf(scene.mode).ownsView || this.world.focusNode(this.pendingNodeFocus))) this.pendingNodeFocus = null;
        this.world.setFocusMember(this.busyEdit() || this.classic ? null : this.hovered);
        ensureLocalScene();
        syncDataReady();
        this.anchor(scene);
        const flat = !modeOf(scene.mode).ownsView;
        this.world.showEditorCanvas(this.busyEdit() && !flat, this.panel.stage);
        if (flat) {
            this.sendMotion();
            this.maybeAskRoomScripts(scene);
            this.play.tick(scene);
            this.play.paintToast();
            this.play.paint();
            return;
        }
        const spawn = scene.spawn ?? this.world.groundEntrance();
        const roster = ChatRoomCharacter.filter((character) => character.MemberNumber != null);
        // 没写位置的人站到空着的预定格上。有人站着的格子留下。
        const slots = spawn
            ? lineupSlots(roster.map((character) => ({
                member: character.MemberNumber as number,
                pose: character.IsPlayer() ? this.world.local : readPose(character.MapData),
            })), (slot) => this.world.lineupPoint(spawn, slot))
            : new Map<number, number>();
        const entries = roster.flatMap((character) => {
            const source = portraitSource(character);
            if (!source || character.MemberNumber == null) return [];
            const mine = character.IsPlayer();
            const saved = mine ? this.world.local : readPose(character.MapData);
            const pose = saved ?? (spawn
                ? { ...this.world.lineupPoint(spawn, slots.get(character.MemberNumber) ?? 0), y: 0, yaw: spawn.rotation.y }
                : null);
            if (!pose) return [];
            return [{
                member: character.MemberNumber,
                pose,
                canvas: source.canvas,
                mine,
                dirty: source.dirty || resumePortraits,
            }];
        });
        this.world.leashAnchor = this.heldBy();
        this.world.placeAnchor = this.placingLeash();
        this.world.updatePeople(entries);
        this.pullLeashed();
        if (this.busyEdit()) this.world.showHover(null);
        else {
            const ndc = ndcFromGame();
            this.world.showHover(ndc && !this.world.dragged ? ndc : null, this.placingLead(), scene);
            this.holdArousalHover();
        }
        this.world.render(!this.busyEdit());
        this.sendMotion();
        this.maybeAskRoomScripts(scene);
        this.play.tick(scene);
        const hoverMember = this.busyEdit() ? null : this.world.hoveredPerson();
        this.meterMember = hoverMember;
        for (const entry of entries) {
            const rect = this.world.portraitRect(entry.member);
            if (!rect) continue;
            const character = ChatRoomCharacter.find((item) => item.MemberNumber === entry.member);
            if (!character) continue;
            ChatRoomCharacterViewDrawOverlay(character, rect.x, rect.y - 40 * rect.zoom, rect.zoom);
            DrawStatus(character, rect.x + 220 * rect.zoom, rect.y - 960 * rect.zoom, rect.zoom);
            if (hoverMember === entry.member) drawArousalMeter(character, rect);
        }
        for (const entry of entries) {
            const character = ChatRoomCharacter.find((item) => item.MemberNumber === entry.member);
            if (character) drawHeadName(character, this.world, entry.member);
        }
        if (!this.busyEdit()) this.world.gradeGame(scene);
        this.play.paintToast();
        this.play.paint();
    }

    /** 背景模式不进三维绘制。角色画完之后再染左侧画面。 */
    gradeCharacterView(): void {
        if (this.classic || this.busyEdit() || CurrentScreen !== "ChatRoom" || !ChatRoomCharacterViewIsActive()) return;
        const scene = this.viewScene();
        if (!scene || modeOf(scene.mode).ownsView) return;
        const roomHash = readRoomBook()?.hash ?? "";
        if (roomHash) this.openedHash = roomHash;
        const point = this.flat.picturePoint(MouseX, MouseY);
        const hoverId = point ? this.pickFlatScript(scene, point) : null;
        const node = hoverId && point ? worldNodes(scene.nodes, { flat: true, aspect: point.aspect }).find((item) => item.id === hoverId) : undefined;
        this.flat.paintHover(scene, hoverId, node && point ? this.world.entityOutlineCanvas(node, point.aspect) : null, MouseX, MouseY);
        this.world.gradeGame(scene);
        this.maybeAskRoomScripts(scene);
        this.play.tick(scene);
        this.play.paintToast();
        this.play.paint();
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

    /** 兴奋条画在角色透明边上时，光标离开身体也继续高亮，条才不会闪掉。 */
    private holdArousalHover(): void {
        if (this.world.hoveredPerson() != null) return;
        const member = this.meterMember;
        if (member == null) return;
        const character = ChatRoomCharacter.find((item) => item.MemberNumber === member);
        const rect = character ? this.world.portraitRect(member) : null;
        if (character && rect && arousalMeterHit(character, rect)) this.world.holdPersonFocus(member);
    }

    /** 原版点兴奋条：小条放大，大条可收起，自己的手动条可改数值。 */
    private clickArousalMeter(): boolean {
        const member = this.world.hoveredPerson() ?? this.meterMember;
        if (member == null) return false;
        const character = ChatRoomCharacter.find((item) => item.MemberNumber === member);
        const rect = character ? this.world.portraitRect(member) : null;
        if (!character || !rect || !arousalMeterVisible(character)) return false;
        const zoom = rect.zoom;
        if (MouseIn(rect.x + 60 * zoom, rect.y + 400 * zoom, 80 * zoom, 100 * zoom) && !character.ArousalZoom) {
            character.ArousalZoom = true;
            return true;
        }
        if (MouseIn(rect.x + 50 * zoom, rect.y + 615 * zoom, 100 * zoom, 85 * zoom) && character.ArousalZoom) {
            character.ArousalZoom = false;
            return true;
        }
        if (character.IsPlayer() && MouseIn(rect.x + 50 * zoom, rect.y + 200 * zoom, 100 * zoom, 500 * zoom) && character.ArousalZoom) {
            if (PreferenceArousalAtLeast(Player, "Manual") && !PreferenceArousalAtLeast(Player, "Automatic")) {
                const arousal = Math.round((rect.y + 625 * zoom - MouseY) / (4 * zoom));
                ActivitySetArousal(Player, arousal);
                ActivityExpression(Player, Player.ArousalSettings.Progress);
                if (Player.ArousalSettings.Progress === 100) ActivityOrgasmPrepare(Player);
            }
            return true;
        }
        if (MouseIn(rect.x + 50 * zoom, rect.y + 200 * zoom, 100 * zoom, 415 * zoom) && character.ArousalZoom) return true;
        return false;
    }

    click(): void {
        if (this.busyEdit() || this.world.dragged) return;
        if (this.play.holdsClick()) return;
        if (this.playingFlat()) {
            this.clickFlat();
            return;
        }
        if (!this.active()) return;
        const ndc = ndcFromGame();
        if (!ndc) return;
        if (this.clickArousalMeter()) return;
        const people = this.world.pickPeople(ndc.x, ndc.y);
        if (people.length) {
            this.placing = null;
            this.play.clearMenu();
            this.openPersonMenu(people);
            return;
        }
        if (this.personMenu.isOpen()) {
            this.personMenu.hide();
            return;
        }
        const scene = this.viewScene();
        const entity = scene ? this.world.pickEntity(ndc.x, ndc.y, scene) : null;
        if (scene && entity && this.play.trigger(scene, entity)) return;
        if (this.placing != null) {
            const member = this.placing;
            const from = this.feetOf(member);
            this.placing = null;
            if (!from) return;
            const spot = this.world.moveSpot(ndc.x, ndc.y, from.x, from.z, true);
            const held = spot && leashedMembers().includes(member)
                ? this.world.keepLeash(from.x, from.z, spot, { x: this.world.local.x, z: this.world.local.z })
                : spot;
            if (held) this.walkMember(member, held);
        }
    }

    /** 2D 模式点背景上的实体。点在角色上时仍走原版。 */
    clickFlat(): boolean {
        if (!this.playingFlat()) return false;
        if (this.play.holdsClick()) return true;
        const scene = this.viewScene();
        if (!scene) return false;
        const point = this.flat.picturePoint(MouseX, MouseY);
        if (!point) return false;
        const id = this.pickFlatScript(scene, point);
        if (!id) return false;
        return this.play.trigger(scene, id);
    }

    /**
     * 背景模式下光标指着的玩法物品。只看挂了可点脚本的图和文字，没脚本的装饰图不挡。
     * 和角色重叠时按轮廓分：落在角色非透明像素上归角色，落在角色框里的透明处归物品。
     */
    private pickFlatScript(scene: SceneData, point: { u: number; v: number; aspect: number }): string | null {
        if (!scene.nodes.some((node) => scriptPointer(node.scriptSource ?? ""))) return null;
        const nodes = worldNodes(scene.nodes, { flat: true, aspect: point.aspect }).filter((node) => scriptPointer(node.scriptSource ?? ""));
        const id = this.world.pickFlatEntity(point.u, point.v, nodes, point.aspect);
        if (!id || flatPersonPixel()) return null;
        return id;
    }

    /** 右键，或移动端长按，让自己走向光标下的地面。点在角色身上也照地面落点走。 */
    moveSelf(): boolean {
        if (!this.active() || this.editing || this.world.dragged) return false;
        if (this.play.hitsClient()) return true;
        const ndc = ndcFromGame();
        if (!ndc) return false;
        this.placing = null;
        this.personMenu.hide();
        // 房间开了按拘束限制时，完全走不动就只能靠别人「移动TA」。地上的叉已经说明了，不再提示。
        if (this.moveLimit() === "stuck") return true;
        const spot = this.world.moveSpot(ndc.x, ndc.y, undefined, undefined, true);
        const held = spot ? this.world.keepLeash(this.world.local.x, this.world.local.z, spot) : null;
        if (held) this.world.walkToward(held.x, held.z);
        return true;
    }

    /** 这个房间按拘束限制走动时，自己现在是哪一档。 */
    private moveLimit(): MoveLimit {
        return moveLimitOf(readRoomBook()?.bindMove === true);
    }

    /** 对方点了移动TA，按最高步行速度走向那个点，不受自己的拘束减速。 */
    receiveWalk(spot: { x: number; z: number }): void {
        this.world.walkToward(spot.x, spot.z, true);
    }

    /** 动作扩展发出钻进怀里、抱入怀中、拉到身边这类动作时，发起或该走的人按移动TA同一条路走过去。钻进怀里站身前，抱入怀中站身后。 */
    receiveActivity(data: ServerChatRoomMessage | undefined): void {
        if (!data || !this.active() || this.busyEdit()) return;
        const plan = planActivityMove(data);
        if (!plan || plan.mover !== Player.MemberNumber) return;
        const anchor = this.personPose(plan.anchor);
        if (!anchor) return;
        const aim = activitySpot(plan.kind, anchor, this.world.behindDir());
        const spot = this.world.reachable(this.world.local.x, this.world.local.z, aim.x, aim.z);
        this.world.walkToward(spot.x, spot.z, true);
    }

    /** 只处理 ChatRoomMessageProcessHidden 送来的 LianScene 消息。公屏 Action / Activity 不进 onMessage。 */
    receiveSceneMessage(message: SceneMessage): void {
        enqueueIncoming(message);
    }

    /** 先交出收到的消息，再按剩余额度发送。后台帧也要跑，否则 Hidden 会停在队列里。 */
    pumpMessages(): void {
        pumpNet((message) => this.play.receive(message));
        this.play.pumpSync();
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

    /** 正在移动自己牵着的人时，光标也收进牵引圈。 */
    private placingLeash(): { x: number; z: number } | null {
        if (this.placing == null || !leashedMembers().includes(this.placing)) return null;
        return { x: this.world.local.x, z: this.world.local.z };
    }

    /** 牵着自己的人现在站在哪。优先用对方已经同步过来的落脚点。 */
    private heldBy(): { x: number; z: number } | null {
        const holder = leashHolder();
        if (holder == null || holder === Player.MemberNumber) return null;
        return this.leashFeet(holder);
    }

    /** 自己牵着的人超出距离时，发移动TA，把对方收进牵引圈。 */
    private pullLeashed(): void {
        if (!this.active() || this.busyEdit()) return;
        const hold = { x: this.world.local.x, z: this.world.local.z };
        for (const member of leashedMembers()) {
            if (member === Player.MemberNumber) continue;
            const feet = this.leashFeet(member);
            if (!feet || !beyondLeash(feet, hold, this.world.leashRange)) continue;
            const spot = clampToLeash(feet, hold, this.world.leashRange);
            const reachable = this.world.reachable(feet.x, feet.z, spot.x, spot.z);
            const last = this.leashSent.get(member);
            const now = performance.now();
            if (last && Math.hypot(last.x - reachable.x, last.z - reachable.z) < 0.05 && now - last.at < 200) continue;
            this.leashSent.set(member, { x: reachable.x, z: reachable.z, at: now });
            requestWalk(member, reachable.x, reachable.z, `LianSceneLeash ${member}`);
        }
    }

    /** 牵引距离按已经同步的落脚点算。画面上的跟随位置会晚一截，不能拿来判断绳子松了没有。 */
    private leashFeet(member: number): { x: number; z: number } | null {
        const character = ChatRoomCharacter.find((item) => item.MemberNumber === member);
        if (!character) return null;
        if (character.IsPlayer()) return { x: this.world.local.x, z: this.world.local.z };
        const saved = readPose(character.MapData);
        if (saved) return { x: saved.x, z: saved.z };
        return this.feetOf(member);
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

    private personPose(member: number): { x: number; z: number; yaw: number } | null {
        const feet = this.feetOf(member);
        if (!feet) return null;
        const character = ChatRoomCharacter.find((item) => item.MemberNumber === member);
        const saved = character?.IsPlayer() ? this.world.local : readPose(character?.MapData);
        return { x: feet.x, z: feet.z, yaw: saved?.yaw ?? 0 };
    }

    private walkMember(member: number, spot: { x: number; z: number }): void {
        const character = ChatRoomCharacter.find((item) => item.MemberNumber === member);
        if (!character) return;
        if (character.IsPlayer()) {
            this.world.walkToward(spot.x, spot.z, true);
            return;
        }
        requestWalk(member, spot.x, spot.z);
    }

    private dismissPeople(): void {
        this.personMenu.hide();
        this.placing = null;
    }

    private liveBook(): RoomBook | null {
        return this.editing ? this.session.book : readRoomBook();
    }

    private watchDownloads(book: RoomBook | null, force = false): void {
        if (this.editing) this.session.commitAssets();
        const stamp = [
            this.editing ? "edit" : "play",
            this.session.revision,
            this.downloads.stamp(),
            book?.hash ?? "",
            book?.main ?? "",
            book?.scenes.map((slot) => `${slot.id}:${slot.url ?? ""}:${slot.scene ? 1 : 0}`).join(",") ?? "",
        ].join("|");
        if (!force && stamp === this.watchStamp) return;
        this.watchStamp = stamp;
        this.downloads.watchBook(book);
        if (this.editing && book) this.downloads.watchScenes(this.downloads.resolvedScenes(book));
        else if (book) {
            const play = this.playScene();
            this.downloads.watchScenes(play ? [play] : null);
        } else this.downloads.watchScenes(null);
    }

    /** 下载管线里还有没成功的，就不能保存。 */
    private downloadsPending(): boolean {
        const book = this.session.book;
        if (!book) return false;
        this.watchDownloads(book, true);
        return this.downloads.pending();
    }

    private viewStamp(): string {
        const shareHash = typeof ChatRoomCharacter === "undefined" ? "" : ChatRoomCharacter.map((character) => {
            const saved = character.IsPlayer() ? Player.MapData : character.MapData;
            const hash = (saved as { LianScene?: { hash?: unknown } } | undefined)?.LianScene?.hash;
            return typeof hash === "string" ? hash : "";
        }).join(",");
        return `${this.busyEdit() ? "edit" : "play"}|${this.session.revision}|${this.personal.revision}|${localRevision()}|${this.openedHash}|${shareHash}|${this.downloads.texts.revision}|${this.downloads.files.revision}`;
    }

    private shownDraft(): SceneData | null {
        return this.shownMemo.read(`draft|${this.viewMemoStamp()}`, () => this.resolveShown(this.busyEdit() ? this.editScene() : this.draft));
    }

    private viewScene(): SceneData | null {
        return this.viewMemo.read(this.viewMemoStamp(), () => this.resolveShown(this.busyEdit() ? this.editScene() : this.playScene()));
    }

    private resolveShown(scene: SceneData | null): SceneData | null {
        if (!scene) return null;
        if (this.editing) this.session.commitAssets();
        const textOf = (url: string) => this.downloads.texts.current(url);
        // 解析缓存要带上房间哈希。只看玩家进出时，哈希已经变了画面仍会停在上一份。
        const stamp = this.viewMemoStamp();
        return this.scriptView.resolve(this.shaderView.resolve(scene, textOf, stamp), textOf, stamp);
    }

    private viewMemoStamp(): string {
        const book = readRoomBook();
        const ready = book && this.downloads.resolveSlot(book, book.main) ? "1" : "0";
        return `${this.busyEdit() ? 1 : 0}|${this.editing ? 1 : 0}|${this.personalEditing ? 1 : 0}|${ready}|${book?.hash ?? ""}|${this.viewStamp()}`;
    }

    private playSceneReady(): boolean {
        const book = readRoomBook();
        return !book || Boolean(this.downloads.resolveSlot(book, book.main));
    }

    private clearViewMemo(): void {
        this.viewMemo.clear();
        this.shownMemo.clear();
    }

    /** 已发布场景里消失的节点，清掉只有它写过的本机同步数据。编辑草稿不算。 */
    private releaseGoneData(): void {
        if (CurrentScreen !== "ChatRoom" || !ChatRoomData) return;
        if (!this.playSceneReady()) return;
        const scene = this.viewScene();
        releaseGonePlayerData(new Set((scene?.nodes ?? []).map((node) => node.id)));
    }

    private playScene(): SceneData | null {
        const book = readRoomBook();
        if (!book) return null;
        const room = this.downloads.resolveSlot(book, book.main);
        return room ? mergePlayScene(room, book) : null;
    }

    /** 离开编辑前，收藏夹里没保存的改动先问一次。取消时留在编辑里。 */
    private toggleEdit(): void {
        if (!this.busyEdit()) {
            this.toggleEditNow();
            return;
        }
        void this.panel.settleFavorites().then((ok) => {
            if (ok && this.busyEdit()) this.toggleEditNow();
        });
    }

    private toggleEditNow(): void {
        if (this.personalEditing) {
            this.togglePersonal();
            return;
        }
        if (!ChatRoomPlayerIsAdmin()) return;
        this.editing = !this.editing;
        this.classic = false;
        this.hovered = null;
        this.world.setFocusMember(null);
        this.dismissPeople();
        this.pendingNodeFocus = null;
        this.world.setFocusMember(null);
        this.world.focusNode(null);
        this.play.pause();
        if (this.editing) {
            const existing = readRoomBook();
            const book = existing ? cloneBook(existing) : emptyBook();
            this.watchDownloads(book, true);
            this.session.open(book, !existing);
            this.world.invalidate();
            if (!existing) {
                this.session.beginCreateSetup();
            } else {
                const draft = this.draft;
                if (draft && !draft.mode) draft.mode = "free";
                if (draft) this.world.setSceneMode(draft.mode ?? "free");
                this.panel.message(t("msg.editing"));
            }
        } else {
            this.world.select(null);
            this.session.close();
            this.watchStamp = "";
            this.shaderView.clear();
            this.scriptView.clear();
            this.clearViewMemo();
            this.play.clearNear();
            this.world.invalidate();
            this.world.showEditorCanvas(false, this.panel.stage);
            if (readRoomBook() === null) this.classic = true;
        }
    }

    private togglePersonal(): void {
        if (!shareNodesAllowed() && !this.personalEditing) {
            this.panel.message(t("msg.shareDenied"));
            return;
        }
        if (this.editing) return;
        this.personalEditing = !this.personalEditing;
        this.classic = false;
        this.hovered = null;
        this.world.setFocusMember(null);
        this.dismissPeople();
        this.pendingNodeFocus = null;
        this.world.setFocusMember(null);
        this.world.focusNode(null);
        // 个人编辑只是暂时不显示。节点 GUID、参数和脚本哈希不变时，脚本继续跑。
        this.play.pause();
        if (this.personalEditing) {
            const book = readRoomBook();
            const room = book ? this.downloads.resolveSlot(book, book.main) : null;
            if (!room) {
                this.personalEditing = false;
                return;
            }
            this.personal.open(room);
            this.world.setTransformHandler((id, position, rotation, scale) => this.personal.applyGizmo(id, position, rotation, scale));
            this.world.invalidate();
            this.panel.message(t("msg.editingPersonal"));
        } else {
            this.personal.close();
            this.world.select(null);
            this.world.setTransformHandler((id, position, rotation, scale) => this.session.applyGizmoPublic(id, position, rotation, scale));
            this.world.invalidate();
            this.world.showEditorCanvas(false, this.panel.stage);
        }
    }

    /** 点物品列表：自己的进入个人编辑并选中，镜头对准该物体。别人的只对准镜头。 */
    private openShare(member: number, id: string, mine: boolean): void {
        if (!mine) {
            this.focusShare(member, id);
            return;
        }
        if (!this.personalEditing) this.togglePersonal();
        if (!this.personalEditing) return;
        const nodeId = mineNodeId(id);
        this.personal.select(nodeId);
        this.pendingNodeFocus = nodeId;
        this.world.focusNode(nodeId);
    }

    private focusShare(member: number | null, id: string | null): void {
        if (this.busyEdit()) return;
        if (member == null || !id) {
            if (!this.pendingNodeFocus) this.world.focusNode(null);
            return;
        }
        this.world.focusNode(shareNodeId(member, id));
    }

    private syncShareAccess(): void {
        if (shareNodesAllowed()) return;
        const bag = readSelfShare();
        if (!bag.assets.length && !bag.share.length) {
            if (this.personalEditing) this.togglePersonal();
            return;
        }
        clearLocalShare();
        clearShareLayer();
        if (this.personalEditing) this.togglePersonal();
        this.panel.message(t("msg.shareCleared"));
    }

    private dockShares(): DockShare[] {
        const book = readRoomBook();
        if (!book) return [];
        const room = this.downloads.resolveSlot(book, book.main);
        const items: DockShare[] = [];
        const self = Player.MemberNumber;
        for (const character of ChatRoomCharacter) {
            if (character.MemberNumber == null) continue;
            const bag = incomingShareBag(character, book, room?.assets ?? []);
            for (const node of bag.share) {
                items.push({
                    id: node.id,
                    member: character.MemberNumber,
                    mine: character.MemberNumber === self,
                    name: node.name?.trim() || node.kind,
                    detail: node.sceneId === book.main ? node.kind : t("ui.otherScene"),
                });
            }
        }
        return items;
    }

    private removeOwnShare(id: string): void {
        const bag = cloneShareBag(readSelfShare());
        bag.share = bag.share.filter((item) => item.id !== id);
        writeLocalShare(bag);
        clearShareLayer();
    }

    private adminDropShare(member: number, id: string): void {
        if (!ChatRoomPlayerIsAdmin()) return;
        const book = readRoomBook();
        if (!book) return;
        const next = cloneBook(book);
        const row = next.shareRevoked?.find((item) => item.member === member) ?? { member, nodes: [], assets: [] };
        row.nodes = [...new Set([...(row.nodes ?? []), id])];
        next.shareRevoked = [...(next.shareRevoked ?? []).filter((item) => item.member !== member), row];
        if (this.editing && this.session.book) {
            const draft = cloneBook(this.session.book);
            const draftRow = draft.shareRevoked?.find((item) => item.member === member) ?? { member, nodes: [], assets: [] };
            draftRow.nodes = [...new Set([...(draftRow.nodes ?? []), id])];
            draft.shareRevoked = [...(draft.shareRevoked ?? []).filter((item) => item.member !== member), draftRow];
            this.session.book = draft;
        }
        next.hash = this.bookHash(next);
        publishRoomBook(next);
        sendShareRevoke(member, [], [id]);
        clearShareLayer();
    }

    receiveShareRevoke(notice: ShareRevokeNotice): void {
        const bag = cloneShareBag(readSelfShare());
        bag.assets = bag.assets.filter((item) => !notice.assets.includes(item.id));
        bag.share = bag.share.filter((item) => !notice.nodes.includes(item.id));
        writeLocalShare(bag);
        clearShareLayer();
        const book = readRoomBook();
        const room = book ? this.downloads.resolveSlot(book, book.main) : null;
        if (this.personalEditing && room) this.personal.open(room);
    }

    /** 房间设置里的创建按钮：先回到房间，再进入背景模式的创建界面。 */
    createFromAdmin(): void {
        hideRoomCreateButton();
        if (typeof ChatAdminExit === "function") ChatAdminExit();
        const enter = (): void => {
            if (CurrentScreen !== "ChatRoom") {
                requestAnimationFrame(enter);
                return;
            }
            if (!ChatRoomPlayerIsAdmin() || this.editing || readRoomBook() !== null) return;
            this.toggleEdit();
        };
        enter();
    }

    /** 横排时点三角回到扩展场景。 */
    private onSceneButton(): void {
        if (readRoomBook() === null) return;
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

    private save(): void {
        void this.saveNow();
    }

    /** 保存前若有未引用资产，先问删不删。取消则什么也不做。 */
    private async saveNow(): Promise<void> {
        const unused = this.personalEditing
            ? this.personal.unusedAssets()
            : this.session.unusedAssets().map((item) => item.scene ? `${item.scene} · ${item.name}` : item.name);
        if (unused.length) {
            const picked = await askChoice({
                title: t("ask.unusedTitle"),
                body: t("ask.unusedBody", { count: unused.length }),
                lines: unused,
                choices: [
                    { id: "drop", label: t("ask.unusedDrop"), kind: "danger" },
                    { id: "keep", label: t("ask.unusedKeep"), kind: "primary" },
                ],
            });
            if (!picked) return;
            if (picked === "drop") {
                if (this.personalEditing) this.personal.dropUnusedAssets();
                else this.session.dropUnusedAssets();
            }
        }
        this.publishSave();
    }

    /** 发房间前都要按最终内容重算哈希。玩家只认这个值，算漏了那一次改动就传不出去。 */
    private bookHash(book: RoomBook): string {
        return fullBookHash(book, (slot) => {
            if (slot.url) return this.downloads.files.current(slot.url);
            return slot.scene ?? null;
        }, (url) => this.downloads.texts.current(url));
    }

    private publishSave(): void {
        if (this.personalEditing) {
            if (this.personal.save()) clearShareLayer();
            return;
        }
        const book = this.session.packed();
        if (!book || !this.session.book) return;
        if (this.downloadsPending()) {
            this.panel.message(t("msg.assetsNotReady"));
            return;
        }
        // 压缩器还没好就先等它，好了再存。不要让用户再点一次。
        if (!zstdReady()) {
            this.panel.message(t("msg.packerNotReady"));
            void loadZstdCodec().then((ok) => {
                if (ok) this.publishSave();
            });
            return;
        }
        book.hash = this.bookHash(this.session.book);
        const used = roomUpdateBytes(book);
        if (used > MAX_ROOM_PACKET_BYTES) {
            this.panel.message(t("msg.packetTooBig", { used, max: MAX_ROOM_PACKET_BYTES }));
            return;
        }
        this.waitingSave = true;
        if (!publishRoomBook(book)) {
            this.waitingSave = false;
            this.panel.message(t("msg.packetTooBig", { used: roomUpdateBytes(book), max: MAX_ROOM_PACKET_BYTES }));
            return;
        }
        const written = (ChatRoomData?.MapData as { LianScene?: { hash?: unknown } } | undefined)?.LianScene?.hash;
        this.savedHash = typeof written === "string" ? written : "";
        this.panel.message(t("msg.sending"));
    }

    private retryAsset(url: string): void {
        if (!mayDownload(url)) {
            const domain = trustDomain(url);
            if (!domain) return;
            askTrust(domain, () => this.downloads.trust(url));
            return;
        }
        this.downloads.retry(url);
    }

    private deleteAsset(url: string): void {
        if (!this.editing) return;
        if (!this.session.dropAsset(url)) this.deleteScene();
    }

    /** 清掉房间上的场景数据，回到横排。没保存过的草稿只在本地丢掉。 */
    private deleteScene(): void {
        if (!ChatRoomPlayerIsAdmin()) return;
        clearRoomScene();
        this.editing = false;
        this.classic = true;
        this.hovered = null;
        this.world.setFocusMember(null);
        this.world.stopWalk();
        this.world.select(null);
        this.session.close();
        this.waitingSave = false;
        this.savedHash = "";
        this.world.invalidate();
        this.world.showEditorCanvas(false, this.panel.stage);
    }

    /** 服务器对房间更新的答复。Updated 之后其他人才会收到场景。 */
    onRoomUpdateResponse(data: unknown): void {
        if (!this.waitingSave) return;
        this.waitingSave = false;
        this.panel.message(data === "Updated" ? t("msg.saved", { hash: this.savedHash }) : t("msg.rejected"));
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
        this.openedHash = "";
        this.watchStamp = "";
        this.shaderView.clear();
        this.scriptView.clear();
        this.clearViewMemo();
        this.play.clearNear();
        this.play.clearMenu();
        this.play.hide();
        this.play.hideToast();
        this.personalEditing = false;
        this.personal.close();
        clearLocalBag();
        clearShareMemory();
        clearShareLayer();
        clearDataOwners();
        clearNet();
        pauseLocalSceneVisit();
        this.askingRoom = false;
        hideRoomCreateButton();
        dismissConfirm();
        if (!settingsHeldByPreference()) closeSettingsPanel();
        forgetRoomBook();
        clearRoomVisit();
    }

    /** 房间有功能脚本、又还没允许时，问一次要不要跑。 */
    private maybeAskRoomScripts(scene: SceneData): void {
        if (!this.playReady() || this.askingRoom || !sceneHasScripts(scene) || !roomScriptsNeedAsk()) return;
        this.askingRoom = true;
        const room = ChatRoomData?.Name ?? "";
        void askConfirm({
            title: t("pref.askTitle"),
            body: t("pref.askBody", { room }),
            okText: t("pref.allow"),
        }).then((ok) => {
            this.askingRoom = false;
            if (!this.playReady() || (ChatRoomData?.Name ?? "") !== room) return;
            if (ok) allowCurrentRoom();
            else denyCurrentRoomVisit();
        });
    }

    private anchor(scene: SceneData): void {
        const name = ChatRoomData?.Name ?? "";
        if (name !== this.roomName) {
            this.roomName = name;
            this.anchored = false;
        }
        if (this.anchored) return;
        ensureLocalScene();
        const pose = readPose(Player.MapData);
        const spawn = scene.spawn ?? this.world.groundEntrance();
        if (!pose || !this.world.walkableAt(pose.x, pose.z)) {
            if (!spawn) return;
            // 自己落在哪一格，和别人看到的算法一致：站到空着的预定格上。
            const slots = lineupSlots(ChatRoomCharacter
                .filter((character) => character.MemberNumber != null)
                .map((character) => ({
                    member: character.MemberNumber as number,
                    pose: character.IsPlayer() ? null : readPose(character.MapData),
                })), (slot) => this.world.lineupPoint(spawn, slot));
            const spot = this.world.lineupPoint(spawn, slots.get(Player.MemberNumber as number) ?? 0);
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
        const leashed = leashHolder() != null || leashedMembers().length > 0;
        const wait = leashed ? 200 : 500;
        if (moving && now - this.lastSend > wait) {
            writeLocalPose(this.world.local);
            this.lastSend = now;
        }
        if (!moving && this.wasMoving) writeLocalPose(this.world.local);
        this.wasMoving = moving;
    }

    private playingFlat(): boolean {
        if (this.classic || this.busyEdit() || CurrentScreen !== "ChatRoom" || !this.roomPictureVisible()) return false;
        const scene = this.viewScene();
        return Boolean(scene && !modeOf(scene.mode).ownsView);
    }

    private playReady(): boolean {
        return Boolean(typeof ServerIsConnected !== "undefined" && ServerIsConnected && ChatRoomData && CurrentScreen === "ChatRoom" && !this.busyEdit() && !this.classic);
    }

    /** 还在这个房间里。编辑和横排也算，所以脚本只是暂停，不会被销毁。 */
    private inRoom(): boolean {
        return Boolean(typeof ServerIsConnected !== "undefined" && ServerIsConnected && ChatRoomData && CurrentScreen === "ChatRoom");
    }

    private flatSelf(): { x: number; y: number; z: number } {
        const roster = ChatRoomCharacter.filter((character) => character.MemberNumber != null);
        const index = Math.max(0, roster.findIndex((character) => character.IsPlayer()));
        const u = (index + 0.5) / Math.max(1, roster.length);
        return { x: u, y: 0, z: 0.82 };
    }

    private bindPointers(): void {
        const main = () => document.getElementById("MainCanvas");
        const onMainDown = (event: PointerEvent) => {
            if (!this.active() || this.busyEdit() || !insideLeft(event, main())) return;
            this.world.dragged = false;
            (event.currentTarget as Element).setPointerCapture?.(event.pointerId);
        };
        const onMainMove = (event: PointerEvent) => {
            if (!this.active() || this.busyEdit() || (event.buttons & 1) === 0 || !this.world.allowsOrbit()) return;
            if (Math.hypot(event.movementX, event.movementY) > 0) this.world.dragged = true;
            if (this.world.dragged) this.world.orbit(event.movementX, event.movementY);
        };
        const onWheel = (event: WheelEvent) => {
            if (!this.active() || this.busyEdit() || !insideLeft(event, main())) return;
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
            if (event.button === 0) this.world.noteGizmoPointer();
        });
        el.addEventListener("auxclick", (event) => {
            if (event.button === 1) event.preventDefault();
        });
        el.addEventListener("pointermove", (event) => {
            if (this.busyEdit() && (event.buttons & 4) !== 0) {
                if (Math.hypot(event.clientX - downX, event.clientY - downY) > 4) this.world.dragged = true;
                this.world.panEdit(event.movementX, event.movementY);
                return;
            }
            if (!this.busyEdit() || (event.buttons & 1) === 0) return;
            if (Math.hypot(event.clientX - downX, event.clientY - downY) > 4) this.world.dragged = true;
            if (this.world.dragged && this.world.allowsOrbit()) this.world.orbit(event.movementX, event.movementY);
        });
        el.addEventListener("pointerup", (event) => {
            const moved = Math.hypot(event.clientX - downX, event.clientY - downY) > 4;
            if (!this.busyEdit() || this.world.dragged || moved || this.world.takeGizmoClick()) return;
            const ndc = ndcFromElement(event, el);
            const picked = this.world.pickNode(ndc.x, ndc.y, this.personalEditing ? isMineId : undefined);
            if (this.personalEditing) this.personal.select(picked);
            else this.session.select(picked);
        });
        el.addEventListener("wheel", (event) => {
            if (!this.busyEdit()) return;
            this.world.dolly(event.deltaY);
            event.preventDefault();
        }, { passive: false });
        window.addEventListener("keydown", (event) => {
            if (event.key === "Escape") {
                if (this.play.closeTop()) return;
                this.dismissPeople();
                return;
            }
            if (!this.busyEdit() || event.key !== "Delete") return;
            if (this.personalEditing) this.personal.actions().remove(this.selected ?? "");
            else this.session.remove(this.selected);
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

declare const MainCanvas: CanvasRenderingContext2D;
declare function MouseIn(x: number, y: number, w: number, h: number): boolean;
declare function ChatRoomCharacterViewLoopCharacters(loop: (charIdx: number, charX: number, charY: number, space: number, zoom: number) => void): void;

const personHotspots = new WeakMap<Character, ImageHotspot>();

/**
 * 背景模式下光标是否压在某个角色的非透明像素上。
 * 坐标换算照原作 DrawCharacter：立绘按 HeightRatio * Zoom 缩放，上方多出 CanvasUpperOverflow。
 * 读不到像素时退回整个角色框，和原版点击范围一致。
 */
function flatPersonPixel(): boolean {
    let hit = false;
    ChatRoomCharacterViewLoopCharacters((charIdx, charX, charY, space, zoom) => {
        if (hit || !MouseIn(charX, charY, space, 1000 * zoom)) return;
        const character = ChatRoomCharacterDrawlist[charIdx];
        const canvas = character?.Canvas;
        if (!character || !(canvas instanceof HTMLCanvasElement) || canvas.width < 1 || canvas.height < 1) {
            hit = true;
            return;
        }
        // 聊天室里 DrawCharacter 总是裁顶：源从 700 - YOffset/HR 起取 1000/HR 高，目标高 1000*Zoom。
        // 目标宽是画布宽 * HR * Zoom，水平居中在 charX + 250*Zoom。加宽画布的插件（画布 1000 宽）也是这样居中。
        const ratio = character.HeightRatio || 1;
        const drawW = canvas.width * ratio * zoom;
        const left = charX + 250 * zoom - drawW / 2;
        let fx = (MouseX - left) / drawW;
        let fy = (MouseY - charY) / (1000 * zoom);
        if (CharacterAppearsInverted(character)) {
            fx = 1 - fx;
            fy = 1 - fy;
        }
        const x = fx * canvas.width;
        const y = CanvasUpperOverflow - CharacterAppearanceYOffset(character, ratio) / ratio + fy * (1000 / ratio);
        let hotspot = personHotspots.get(character);
        if (!hotspot) {
            hotspot = new ImageHotspot();
            personHotspots.set(character, hotspot);
        }
        hotspot.bind(canvas, portraitGeneration.get(character) ?? 0);
        if (!hotspot.readable()) {
            hit = true;
            return;
        }
        if (fx < 0 || fx > 1) return;
        hit = hotspot.hit(x / canvas.width, y / canvas.height, false);
    });
    return hit;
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

/** 个人编辑草稿里，自己的节点 id 带 mine: 前缀。 */
function isMineId(id: string): boolean {
    return parseOwnedId(id)?.scope === "mine";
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
