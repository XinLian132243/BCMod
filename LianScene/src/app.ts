import { editCorners } from "./editor/corners";
import { EditorPanel, SPAWN_ID } from "./editor/panel";
import { FLOOR_D } from "./scene/roomBox";
import { SceneWorld } from "./scene/world";
import { cloneScene, moveNodeInScene, newLight, newMesh, newNode, publishRoomScene, readPose, readRoomScene, spawnTransform, writeLocalPose } from "./sync/sceneData";
import { DEFAULT_FIXED_PITCH, MAX_LIGHTS, MAX_NODES, PITCH_MAX, PITCH_MIN, type ImageFacing, type LightType, type MeshMaterial, type MeshShape, type NodeRole, type SceneData, type SceneMode, type ScenePose, type SceneSpawn } from "./types";

let suppressBody = false;
let hiddenFootName: string | null = null;
const portraitPending = new WeakSet<Character>();
const portraitPose = new WeakMap<Character, string>();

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

function portraitSource(character: Character): { canvas: HTMLCanvasElement; dirty: boolean } | null {
    const signature = poseSignature(character);
    const poseChanged = portraitPose.get(character) !== signature;
    if (character.MustDraw || !character.Canvas || (poseChanged && !portraitPending.has(character))) {
        CharacterLoadCanvas(character);
        portraitPose.set(character, poseSignature(character));
        portraitPending.add(character);
    } else if (poseChanged) {
        portraitPose.set(character, signature);
    }
    const canvas = character.Canvas;
    if (!canvas) return null;
    if (!portraitPending.has(character)) return { canvas, dirty: false };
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
    private draft: SceneData | null = null;
    private editing = false;
    private classic = false;
    private placingSpawn = false;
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
            toggleClassic: () => this.toggleClassic(),
            select: (id) => this.selectNode(id),
            addImage: (url, role) => this.add("image", url, role),
            addModel: (url, role) => this.add("model", url, role),
            addRoom: (url) => this.addRoom(url),
            addSky: (url) => this.addSky(url),
            addMesh: (shape, role) => this.addMesh(shape, role),
            addLight: (light) => this.addLight(light),
            reconfigureRoom: (id) => this.reconfigureRoom(id),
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
            finishSetup: () => this.finishSetup(),
            remove: (id) => this.remove(id),
            moveNode: (id, parentId, index) => this.moveNode(id, parentId, index),
            placeSpawn: () => this.placeSpawn(),
            clearSpawn: () => this.clearSpawn(),
            resetLineup: () => this.resetLineup(),
            setFacing: (id, facing) => this.setFacing(id, facing),
            replaceScene: (scene) => this.replaceScene(scene),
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
        const admin = ChatRoomPlayerIsAdmin();
        const scene = this.viewScene();
        this.panel.root.style.display = admin || scene ? "" : "none";
        this.panel.setEditing(this.editing, admin);
        this.panel.setClassic(this.classic);
        this.panel.sync(this.editing ? this.draft : null, this.selected);
    }

    draw(): void {
        this.refreshChrome();
        const scene = this.viewScene();
        if (!this.active() || !scene) {
            this.world.showEditorCanvas(false, this.panel.stage);
            return;
        }
        this.world.sync(scene, this.editing);
        this.anchor(scene);
        this.world.showEditorCanvas(this.editing, this.panel.stage);
        const spawn = scene.spawn ?? defaultSpawn(scene);
        const roster = ChatRoomCharacter.filter((character) => character.MemberNumber != null);
        const entries = roster.flatMap((character) => {
            const source = portraitSource(character);
            if (!source || character.MemberNumber == null) return [];
            const mine = character.IsPlayer();
            const index = roster.findIndex((item) => item.MemberNumber === character.MemberNumber);
            const saved = mine ? this.world.local : readPose(character.MapData);
            const spot = this.world.lineupPoint(spawn, index, roster.length);
            const pose = saved ?? { x: spot.x, y: 0, z: spot.z, yaw: spawn.yaw };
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
            this.world.showHover(ndc && !this.world.dragged ? this.world.pick(ndc.x, ndc.y) : null);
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
        if (hit?.kind === "ground" && hit.point) {
            const spot = this.world.reachable(this.world.local.x, this.world.local.z, hit.point.x, hit.point.z);
            this.world.localGoal = { x: spot.x, y: 0, z: spot.z, yaw: this.world.local.yaw };
        }
    }

    private viewScene(): SceneData | null {
        return this.editing ? this.draft : readRoomScene();
    }

    private toggleEdit(): void {
        if (!ChatRoomPlayerIsAdmin()) return;
        this.editing = !this.editing;
        this.classic = false;
        this.placingSpawn = false;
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
        }
    }

    private setSceneMode(mode: SceneMode): void {
        if (!this.draft) return;
        this.draft.mode = mode;
        this.world.setSceneMode(mode);
        if (mode === "fixed") this.world.setPitch(this.draft.pitch ?? this.world.pitch);
        if (!this.settingUp) return;
        if (mode === "free") this.finishSetup();
        else this.panel.showBackgroundStep();
    }

    private setFixedPitch(pitch: number): void {
        if (!this.draft) return;
        const next = Math.min(PITCH_MAX, Math.max(PITCH_MIN, pitch));
        this.draft.pitch = next;
        this.world.setPitch(next);
    }

    private finishSetup(): void {
        this.settingUp = false;
        this.panel.finishSetup();
    }

    private toggleClassic(): void {
        this.classic = !this.classic;
        if (this.classic) this.editing = false;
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
        if (next.mode === "fixed") this.world.setPitch(next.pitch ?? DEFAULT_FIXED_PITCH);
        this.panel.message("已导入到编辑器。保存后其他人才看得到。");
    }

    private save(): void {
        if (!this.draft) return;
        this.waitingSave = true;
        publishRoomScene(this.draft);
        this.panel.message("正在发给房间");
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
            this.panel.message("物件已到 32 个上限");
            return;
        }
        const node = newNode(kind, url, role);
        this.draft.nodes.push(node);
        this.selectNode(node.id);
        this.world.invalidate();
    }

    private addRoom(url: string): void {
        if (!this.draft || !url) {
            this.panel.message("先填写背景图网址");
            return;
        }
        const existing = this.draft.nodes.find((node) => node.kind === "roomBox");
        if (existing) {
            this.selectNode(existing.id);
            this.panel.message("已经有房间盒，可以重新配置或删除");
            return;
        }
        editCorners(url, undefined, (corners) => {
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
            this.panel.message("物件已到 32 个上限");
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
            this.panel.message("物件已到 32 个上限");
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
            this.panel.message("物件已到 32 个上限");
            return;
        }
        const node = newLight(light);
        this.draft.nodes.push(node);
        this.selectNode(node.id);
        this.world.invalidate();
    }

    private reconfigureRoom(id: string): void {
        const node = this.draft?.nodes.find((item) => item.id === id && item.kind === "roomBox");
        if (!node) return;
        editCorners(node.url, node.corners, (corners) => {
            node.corners = corners;
            this.world.invalidate();
            this.panel.message("已按远处墙面重新配置");
        });
    }

    private setRole(id: string, role: NodeRole): void {
        const node = this.draft?.nodes.find((item) => item.id === id);
        if (!node || node.kind === "roomBox" || node.kind === "skybox" || node.kind === "light") return;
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
            spawn.yaw = spawn.rotation.y;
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
        const box = this.draft?.nodes.find((node) => node.id === id && node.kind === "roomBox");
        if (!box) return;
        box.frontClosed = closed;
        this.world.invalidate();
    }

    private setFrontColor(id: string, color: string): void {
        const box = this.draft?.nodes.find((node) => node.id === id && node.kind === "roomBox");
        if (!box) return;
        box.frontColor = color;
        if (box.frontClosed) this.world.invalidate();
    }

    private selectNode(id: string | null): void {
        this.placingSpawn = false;
        this.selected = id;
        if (id === SPAWN_ID && !this.draft?.spawn) {
            this.world.select(null);
            return;
        }
        this.world.select(id);
    }

    private ensureSpawn(): SceneSpawn {
        if (!this.draft) throw new Error("没有正在编辑的场景");
        if (!this.draft.spawn) {
            this.draft.spawn = {
                x: 0, y: 0, z: 0, yaw: 0,
                rotation: { x: 0, y: 0, z: 0 },
                scale: { x: 2, y: 1, z: 2 },
            };
        }
        return this.draft.spawn;
    }

    private placeSpawn(): void {
        this.selected = SPAWN_ID;
        this.placingSpawn = true;
        this.world.select(null);
        this.panel.message("点一块可走地面放下入口");
    }

    private resetLineup(): void {
        const scene = this.draft;
        if (!scene?.spawn) {
            this.panel.message("先放好入口，再重排。");
            return;
        }
        const spawn = scene.spawn;
        const roster = ChatRoomCharacter.filter((character) => character.MemberNumber != null);
        let moved = 0;
        for (const character of roster) {
            if (character.MemberNumber == null) continue;
            const saved = character.IsPlayer() ? readPose(Player.MapData) : readPose(character.MapData);
            if (saved && this.world.walkableAt(saved.x, saved.z)) continue;
            const index = roster.findIndex((item) => item.MemberNumber === character.MemberNumber);
            const spot = this.world.lineupPoint(spawn, index, roster.length);
            const pose = { x: spot.x, y: 0, z: spot.z, yaw: spawn.yaw };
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
        node.billboard = facing === "camera";
    }

    private clearSpawn(): void {
        if (!this.draft) return;
        this.draft.spawn = undefined;
        this.selected = SPAWN_ID;
        this.panel.message("已清除入口，记得保存");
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
        const spawn = scene.spawn ?? defaultSpawn(scene);
        if (!pose || !this.world.walkableAt(pose.x, pose.z)) {
            const roster = ChatRoomCharacter.filter((character) => character.MemberNumber != null);
            const index = Math.max(0, roster.findIndex((character) => character.IsPlayer()));
            const spot = this.world.lineupPoint(spawn, index, roster.length);
            this.world.local = { x: spot.x, y: 0, z: spot.z, yaw: spawn.yaw };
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
            downX = event.clientX;
            downY = event.clientY;
            this.world.dragged = false;
        });
        el.addEventListener("pointermove", (event) => {
            if (!this.editing || (event.buttons & 1) === 0 || !this.world.allowsOrbit()) return;
            if (Math.hypot(event.clientX - downX, event.clientY - downY) > 4) this.world.dragged = true;
            if (this.world.dragged) this.world.orbit(event.movementX, event.movementY);
        });
        el.addEventListener("pointerup", (event) => {
            if (!this.editing || this.world.dragged || this.world.takeGizmoClick()) return;
            const ndc = ndcFromElement(event, el);
            if (this.placingSpawn) {
                const hit = this.world.pick(ndc.x, ndc.y);
                if (hit?.kind === "ground" && hit.point && this.draft) {
                    const yaw = this.world.cameraYaw();
                    const prev = this.draft.spawn;
                    this.draft.spawn = {
                        x: hit.point.x,
                        y: hit.point.y,
                        z: hit.point.z,
                        yaw,
                        rotation: { x: prev?.rotation.x ?? 0, y: yaw, z: prev?.rotation.z ?? 0 },
                        scale: prev?.scale ?? { x: 2, y: 1, z: 2 },
                    };
                    this.placingSpawn = false;
                    this.selected = SPAWN_ID;
                    this.world.select(SPAWN_ID);
                    this.panel.message("入口已放下，记得保存");
                }
                return;
            }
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

function defaultSpawn(scene: SceneData): SceneSpawn {
    const pose = scene.nodes.some((node) => node.kind === "roomBox")
        ? { x: 0, y: 0, z: FLOOR_D / 2 - 0.5, yaw: Math.PI }
        : { x: 0, y: 0, z: 0, yaw: 0 };
    return {
        ...pose,
        rotation: { x: 0, y: pose.yaw, z: 0 },
        scale: { x: 2, y: 1, z: 2 },
    };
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

function insideLeft(event: PointerEvent | WheelEvent, canvas: HTMLElement | null): boolean {
    if (!canvas) return false;
    const rect = canvas.getBoundingClientRect();
    return event.clientX >= rect.left && event.clientX <= rect.left + rect.width / 2
        && event.clientY >= rect.top && event.clientY <= rect.bottom;
}
