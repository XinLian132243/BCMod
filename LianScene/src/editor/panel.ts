import { descendantOf, sceneText } from "../sync/sceneData";
import { DEFAULT_FIXED_PITCH, PITCH_MAX, PITCH_MIN, type ImageFacing, type LightType, type MeshMaterial, type MeshShape, type NodeKind, type NodeRole, type SceneData, type SceneMode, type SceneNode, type Vec3 } from "../types";
import { onlineAsset } from "../assetUrl";
import { dismissPicker, imageCaption, pickImage, type ImageRef } from "./picker";
import { dismissSceneTransfer, openSceneTransfer } from "./transfer";

export const SPAWN_ID = "__spawn";
const SCENE_ROOT = "__scene";

type Axis = "x" | "y" | "z";
type TransformPart = "position" | "rotation" | "scale";
type AddKind = typeof ADD_KINDS[number][0];

export interface EditorActions {
    toggleEdit(): void;
    save(): void;
    toggleClassic(): void;
    select(id: string | null): void;
    addImage(url: string, role: NodeRole): void;
    addModel(url: string, role: NodeRole): void;
    addRoom(url: string): void;
    addSky(url: string): void;
    addMesh(shape: MeshShape, role: NodeRole): void;
    addLight(light: LightType): void;
    reconfigureRoom(id: string): void;
    setRole(id: string, role: NodeRole): void;
    setShape(id: string, shape: MeshShape): void;
    setMaterial(id: string, material: MeshMaterial): void;
    setLight(id: string, light: LightType, color: string, intensity: number, distance: number, angle: number): void;
    setUrl(id: string, url: string): void;
    setTransform(id: string, part: TransformPart, axis: Axis, value: number): void;
    setName(id: string, name: string): void;
    closeFront(id: string, closed: boolean): void;
    setFrontColor(id: string, color: string): void;
    setMode(mode: "translate" | "rotate" | "scale"): void;
    setSceneMode(mode: SceneMode): void;
    setFixedPitch(pitch: number): void;
    finishSetup(): void;
    remove(id: string): void;
    moveNode(id: string, parentId: string | null, index: number): void;
    placeSpawn(): void;
    clearSpawn(): void;
    resetLineup(): void;
    setFacing(id: string, facing: ImageFacing): void;
    replaceScene(scene: SceneData): void;
}

const KIND_LABEL: Record<NodeKind, string> = {
    image: "图片",
    model: "模型",
    roomBox: "房间盒",
    skybox: "天空盒",
    mesh: "基本体",
    light: "灯光",
};

const SHAPE_LABEL: Record<MeshShape, string> = {
    box: "方块",
    plane: "平面",
    sphere: "球",
};

const LIGHT_LABEL: Record<LightType, string> = {
    point: "点光",
    directional: "平行光",
    spot: "聚光",
};

const ROLE_LABEL: Record<NodeRole, string> = {
    ground: "地面",
    wall: "墙",
    prop: "摆件",
    byNormal: "按朝向",
};

const ADD_KINDS = [
    ["image", "图片", "立式贴图"],
    ["model", "模型", "glTF / GLB"],
    ["roomBox", "房间盒", "背景图折成房间"],
    ["skybox", "天空盒", "等距柱状全景"],
    ["mesh", "基本体", "方块、平面、球"],
    ["light", "灯光", "点光、平行光、聚光"],
] as const;

const STYLE = `
.lse{position:fixed;left:12px;top:12px;z-index:100000;width:max-content;max-height:calc(100vh - 24px);display:flex;flex-direction:column;gap:0;box-sizing:border-box;color:#ece8e1;background:#16161a;border:1px solid rgba(255,255,255,.08);border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.35);font:13px/1.4 "Segoe UI",sans-serif;overflow:hidden}
.lse.lse-on{width:min(720px,calc(100vw - 24px))}
.lse *{box-sizing:border-box}
.lse-head{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;padding:6px 8px;background:#1d1d22;border-bottom:1px solid rgba(255,255,255,.06);cursor:grab;user-select:none;touch-action:none}
.lse-head:active{cursor:grabbing}
.lse-title{font-size:12px;font-weight:650;letter-spacing:.08em;color:#a8a39a;justify-self:start}
.lse-head-center{display:flex;justify-content:center;align-items:center}
.lse-head-actions{display:flex;gap:6px;justify-self:end}
.lse-btn{border:1px solid transparent;border-radius:7px;padding:5px 10px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.lse-btn:hover{background:rgba(255,255,255,.06)}
.lse-btn-primary{background:#e7b15a;color:#241c10;font-weight:650}
.lse-btn-primary:hover{background:#f0c27a}
.lse-btn-danger{color:#f0b4ae;padding:2px 7px}
.lse-btn-danger:hover{background:rgba(220,80,70,.18)}
.lse-body{display:none;min-height:0;flex:1}
.lse-on .lse-body{display:flex}
.lse-list-col{width:232px;min-width:232px;display:flex;flex-direction:column;gap:8px;padding:10px;border-right:1px solid rgba(255,255,255,.06);background:#131316}
.lse-list{overflow:auto;flex:1;min-height:120px;max-height:calc(100vh - 180px);display:flex;flex-direction:column}
.lse-inspector{flex:1;min-width:0;overflow:auto;max-height:calc(100vh - 148px);display:flex;flex-direction:column;gap:12px;padding:12px}
.lse-status{min-height:18px;padding:6px 12px 8px;color:#a8a39a;font-size:12px}
.lse-status:empty{display:none}
.lse-add{position:relative}
.lse-add>.lse-btn{width:100%}
.lse-menu{display:none;position:absolute;left:0;right:0;top:calc(100% + 4px);z-index:2;flex-direction:column;padding:4px;background:#24242b;border:1px solid rgba(255,255,255,.08);border-radius:8px;box-shadow:0 12px 28px rgba(0,0,0,.4)}
.lse-menu-item{display:flex;flex-direction:column;align-items:flex-start;gap:1px;width:100%;text-align:left;padding:7px 8px;border:0;border-radius:6px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.lse-menu-item:hover{background:rgba(255,255,255,.06)}
.lse-menu-item small{color:#a8a39a;font-size:11px}
.lse-row{display:flex;align-items:center;width:100%;padding:0 2px;border-radius:4px;background:transparent;position:relative}
.lse-row:hover{background:rgba(255,255,255,.04)}
.lse-row.on{background:rgba(231,177,90,.16)}
.lse-row.drop-in{outline:1px solid #e7b15a}
.lse-row.drop-before::before,.lse-row.drop-after::after{content:"";position:absolute;left:10px;right:8px;height:2px;background:#e7b15a;border-radius:1px}
.lse-row.drop-before::before{top:0}
.lse-row.drop-after::after{bottom:0}
.lse-row.dragging{opacity:.45}
.lse-twist{width:14px;height:18px;flex:0 0 auto;border:0;padding:0;background:transparent;color:#a8a39a;font:10px/18px sans-serif;cursor:pointer}
.lse-twist.spacer{visibility:hidden}
.lse-row-main{flex:1;min-width:0;display:flex;align-items:center;gap:5px;padding:0 2px;min-height:18px;border:0;border-radius:4px;background:transparent;color:inherit;font:12px/18px "Segoe UI",sans-serif;text-align:left;cursor:pointer}
.lse-badge{flex:0 0 auto;width:14px;height:14px;border-radius:3px;display:grid;place-items:center;font-size:9px;font-weight:700;color:#1a1a1a}
.lse-badge.image{background:#8eb7ff}.lse-badge.model{background:#c4b5fd}.lse-badge.roomBox{background:#e7b15a}.lse-badge.skybox{background:#7ee0d6}.lse-badge.mesh{background:#f0a07a}.lse-badge.light{background:#ffe08a}.lse-badge.spawn{background:#9ed39a}.lse-badge.scene{background:#d9d6cf}
.lse-stage{position:fixed;z-index:20;display:none;flex-direction:column;box-sizing:border-box;background:#101014;border:1px solid rgba(255,255,255,.16);border-radius:12px;box-shadow:0 18px 48px rgba(0,0,0,.5), inset 0 0 0 1px rgba(255,255,255,.04);overflow:hidden}
.lse-stage-bar{height:40px;flex:0 0 40px;display:flex;align-items:center;gap:8px;padding:0 8px 0 6px;background:#24242b;border-bottom:1px solid rgba(255,255,255,.08);cursor:grab;user-select:none;touch-action:none}
.lse-stage-bar:active{cursor:grabbing}
.lse-stage-bar .lse-title{margin-left:auto;font-size:12px;letter-spacing:.06em}
.lse-stage-body{position:relative;flex:1;min-height:0;background:#0c0c10}
.lse-tools{display:flex;gap:4px}
.lse-tools .lse-btn{padding:4px 10px;border-radius:7px;background:rgba(255,255,255,.04)}
.lse-tools .lse-btn.on{background:#e7b15a;color:#241c10}
.lse-row-text{min-width:0;display:flex;flex-direction:row;align-items:baseline;gap:6px}
.lse-row-text b{font-size:12px;font-weight:550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-row-text span{color:#a8a39a;font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-empty{padding:8px 4px;color:#a8a39a}
.lse-section{display:flex;flex-direction:column;gap:8px}
.lse-kicker{font-size:11px;font-weight:650;letter-spacing:.08em;color:#a8a39a}
.lse-hint{color:#a8a39a;font-size:12px}
.lse-field{display:grid;grid-template-columns:64px minmax(0,1fr);gap:8px;align-items:center}
.lse-field>span{color:#c8c2b8}
.lse input,.lse select{width:100%;border:1px solid rgba(255,255,255,.16);border-radius:7px;padding:6px 8px;background-color:#070709;color:#f7f4ee;color-scheme:dark;-webkit-text-fill-color:#f7f4ee;caret-color:#f7f4ee;font:inherit}
.lse input[type="number"]{appearance:textfield;-webkit-appearance:none;background-color:#070709}
.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]),.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):hover,.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):focus,.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):active,.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):valid,.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):invalid,.lse select,.lse select:hover,.lse select:focus,.lse select:active{background-color:#070709 !important;color:#f7f4ee !important;-webkit-text-fill-color:#f7f4ee !important;caret-color:#f7f4ee;box-shadow:0 0 0 1000px #070709 inset !important;-webkit-box-shadow:0 0 0 1000px #070709 inset !important}
.lse input:focus,.lse select:focus{outline:2px solid rgba(231,177,90,.45);border-color:transparent}
.lse input:-webkit-autofill,.lse input:-webkit-autofill:hover,.lse input:-webkit-autofill:focus,.lse input:-webkit-autofill:active,.lse input:autofill{background-color:#070709 !important;color:#f7f4ee !important;-webkit-text-fill-color:#f7f4ee !important;caret-color:#f7f4ee;box-shadow:0 0 0 1000px #070709 inset !important;-webkit-box-shadow:0 0 0 1000px #070709 inset !important;transition:background-color 99999s ease-out 0s}
.lse-vec{display:grid;grid-template-columns:36px repeat(3,minmax(0,1fr));gap:6px;align-items:center}
.lse-vec>span{color:#c8c2b8}
.lse-axis{display:flex;align-items:center;gap:4px}
.lse-axis i{width:12px;font-style:normal;font-size:11px;font-weight:700}
.lse-axis.x i{color:#f0918a}.lse-axis.y i{color:#8ed39a}.lse-axis.z i{color:#8eb7ff}
.lse-seg{display:flex;gap:4px}
.lse-check{display:flex;align-items:center;gap:8px;color:#c8c2b8}
.lse-check input{width:auto}
.lse-choice{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;text-align:left;padding:10px 12px;border:1px solid rgba(255,255,255,.1);border-radius:8px;background:#101013;color:inherit;font:inherit;cursor:pointer}
.lse-choice:hover{border-color:rgba(231,177,90,.7)}
.lse-choice b{font-weight:650}
.lse-choice small{color:#a8a39a;font-size:12px}
.lse-slot{display:flex;align-items:stretch;gap:8px}
.lse-slot-main{flex:1;min-width:0;display:flex;align-items:center;gap:10px;padding:8px;border:1px dashed rgba(255,255,255,.2);border-radius:10px;background:#101013;color:inherit;font:inherit;text-align:left;cursor:pointer}
.lse-slot-main:hover,.lse-slot-main:focus{border-color:rgba(231,177,90,.8);outline:none}
.lse-slot-main.has{border-style:solid;border-color:rgba(255,255,255,.12)}
.lse-slot-frame{width:72px;height:72px;flex:0 0 auto;border-radius:8px;display:grid;place-items:center;background:#0c0c10;overflow:hidden;color:#a8a39a;font-size:28px;line-height:1}
.lse-slot-frame img{width:100%;height:100%;object-fit:contain}
.lse-slot-meta{min-width:0;display:flex;flex-direction:column;gap:2px}
.lse-slot-meta b{font-size:13px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-slot-meta small{color:#a8a39a;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-slot-clear{align-self:center;flex:0 0 auto;width:28px;height:28px;padding:0}
.lse-facing{display:flex;flex-direction:column;gap:8px}
`;

export class EditorPanel {
    readonly root = document.createElement("div");
    private readonly edit = document.createElement("button");
    private readonly classic = document.createElement("button");
    private readonly save = document.createElement("button");
    private readonly transfer = document.createElement("button");
    private readonly editorBody = document.createElement("div");
    private readonly list = document.createElement("div");
    private readonly inspector = document.createElement("div");
    private readonly status = document.createElement("div");
    private readonly addMenu = document.createElement("div");
    private readonly tools = document.createElement("div");
    readonly stage = document.createElement("div");
    readonly previewBody = document.createElement("div");
    private readonly liveInputs = new Map<string, HTMLInputElement>();
    private readonly toolButtons = new Map<"translate" | "rotate" | "scale", HTMLButtonElement>();
    private toolMode: "translate" | "rotate" | "scale" = "translate";
    private editing = false;
    private listKey = "";
    private inspectorKey = "";
    private holdInspector = false;
    private anchorReady = false;
    private anchorSelection: string | null = null;
    private readonly collapsed = new Set<string>();
    private tree: SceneNode[] = [];
    private press: { id: string; x: number; y: number } | null = null;
    private dragId: string | null = null;
    private setupStep: "mode" | "background" | null = null;
    private scene: SceneData | null = null;

    constructor(private readonly actions: EditorActions) {
        ensureStyle();
        this.root.className = "lse";
        this.edit.className = "lse-btn";
        this.classic.className = "lse-btn";
        this.save.className = "lse-btn lse-btn-primary";
        this.transfer.className = "lse-btn";
        this.edit.textContent = "编辑场景";
        this.classic.textContent = "原版横排";
        this.save.textContent = "保存";
        this.transfer.textContent = "导入 / 导出";
        this.edit.onclick = () => this.actions.toggleEdit();
        this.classic.onclick = () => this.actions.toggleClassic();
        this.save.onclick = () => this.actions.save();
        this.transfer.onclick = () => {
            if (!this.scene) return;
            openSceneTransfer(() => sceneText(this.scene as SceneData), (scene) => this.actions.replaceScene(scene));
        };
        const head = document.createElement("div");
        head.className = "lse-head";
        const title = document.createElement("span");
        title.className = "lse-title";
        title.textContent = "场景";
        const center = document.createElement("div");
        center.className = "lse-head-center";
        center.append(this.transfer);
        const actionsBar = document.createElement("div");
        actionsBar.className = "lse-head-actions";
        actionsBar.append(this.edit, this.classic, this.save);
        head.append(title, center, actionsBar);
        const listColumn = document.createElement("div");
        listColumn.className = "lse-list-col";
        listColumn.append(this.addBar(), this.list);
        this.editorBody.className = "lse-body";
        this.editorBody.append(listColumn, this.inspector);
        this.list.className = "lse-list";
        this.inspector.className = "lse-inspector";
        this.status.className = "lse-status";
        this.root.append(head, this.editorBody, this.status);
        this.tools.className = "lse-tools";
        for (const [mode, label] of [["translate", "移动"], ["rotate", "旋转"], ["scale", "缩放"]] as const) {
            const item = button(label, () => this.chooseTool(mode));
            this.toolButtons.set(mode, item);
            this.tools.append(item);
        }
        this.chooseTool("translate");
        const bar = document.createElement("div");
        bar.className = "lse-stage-bar";
        const stageTitle = document.createElement("span");
        stageTitle.className = "lse-title";
        stageTitle.textContent = "预览";
        bar.append(this.tools, stageTitle);
        this.previewBody.className = "lse-stage-body";
        this.stage.className = "lse-stage";
        this.stage.append(bar, this.previewBody);
        this.bindWindowDrag(head, this.root);
        this.bindWindowDrag(bar, this.stage);
        document.body.append(this.root, this.stage);
        document.addEventListener("pointerdown", (event) => {
            if (!this.addMenu.contains(event.target as Node) && event.target !== this.addMenu.previousElementSibling) {
                this.addMenu.style.display = "none";
            }
        });
        document.addEventListener("pointermove", (event) => this.onDragMove(event));
        document.addEventListener("pointerup", (event) => this.onDragEnd(event));
    }

    setEditing(editing: boolean, admin: boolean): void {
        this.editing = editing;
        this.edit.textContent = editing ? "退出编辑" : "编辑场景";
        this.edit.style.display = admin ? "" : "none";
        this.save.style.display = editing ? "" : "none";
        this.transfer.style.display = editing ? "" : "none";
        this.root.classList.toggle("lse-on", editing);
        if (!editing) {
            this.listKey = "";
            this.inspectorKey = "";
            this.holdInspector = false;
            this.anchorReady = false;
            this.liveInputs.clear();
            this.setupStep = null;
            dismissPicker();
            dismissSceneTransfer();
        }
    }

    setClassic(classic: boolean): void {
        this.classic.textContent = classic ? "显示场景" : "原版横排";
        this.classic.style.display = this.editing ? "none" : "";
    }

    beginSetup(): void {
        this.setupStep = "mode";
        this.inspectorKey = "";
        this.holdInspector = false;
    }

    showBackgroundStep(): void {
        this.setupStep = "background";
        this.inspectorKey = "";
    }

    finishSetup(): void {
        this.setupStep = null;
        this.inspectorKey = "";
    }

    message(text: string): void {
        this.status.textContent = text;
    }

    private windowDrag: { el: HTMLElement; dx: number; dy: number } | null = null;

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
            if (target === this.stage) target.dataset.moved = "1";
        });
        const end = () => {
            if (this.windowDrag?.el === target) this.windowDrag = null;
        };
        handle.addEventListener("pointerup", end);
        handle.addEventListener("pointercancel", end);
    }

    private chooseTool(mode: "translate" | "rotate" | "scale"): void {
        this.toolMode = mode;
        this.actions.setMode(mode);
        for (const [key, item] of this.toolButtons) item.classList.toggle("on", key === mode);
    }

    sync(scene: SceneData | null, selected: string | null): void {
        this.scene = scene;
        if (!this.editing || !scene) return;
        this.tree = scene.nodes;
        const listKey = [
            scene.spawn ? `${scene.spawn.x.toFixed(1)},${scene.spawn.z.toFixed(1)}` : "",
            ...scene.nodes.map((node) => `${node.id}:${node.parent ?? ""}:${node.kind}:${node.role}:${node.url}:${node.shape ?? ""}:${node.light ?? ""}:${node.name ?? ""}`),
            selected ?? "",
        ].join("|");
        if (listKey !== this.listKey) {
            this.listKey = listKey;
            this.renderList(scene, selected);
        }
        const node = scene.nodes.find((item) => item.id === selected);
        const hasRoom = scene.nodes.some((node) => node.kind === "roomBox");
        const inspectorKey = this.setupStep ? `setup:${this.setupStep}`
            : !selected ? `settings:${scene.mode ?? "free"}:${hasRoom ? 1 : 0}:${scene.pitch ?? ""}`
            : selected === SPAWN_ID ? `spawn:${scene.spawn ? 1 : 0}`
            : node ? `${node.id}:${node.role}:${node.frontClosed ? 1 : 0}:${node.frontColor ?? ""}:${node.shape ?? ""}:${node.light ?? ""}:${node.url}:${node.facing ?? ""}:${node.name ?? ""}` : "missing";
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
        }
        if (selected === SPAWN_ID && scene.spawn) {
            const spawn = scene.spawn;
            this.writeLive({ x: spawn.x, y: spawn.y, z: spawn.z }, spawn.rotation, spawn.scale);
            return;
        }
        if (node) this.writeLive(node.position, node.rotation, node.scale);
    }

    private addBar(): HTMLElement {
        const wrap = document.createElement("div");
        wrap.className = "lse-add";
        const add = button("添加节点", () => {
            this.addMenu.style.display = this.addMenu.style.display === "none" ? "flex" : "none";
        }, "primary");
        this.addMenu.className = "lse-menu";
        for (const [kind, label, note] of ADD_KINDS) {
            const item = document.createElement("button");
            item.type = "button";
            item.className = "lse-menu-item";
            const name = document.createElement("span");
            name.textContent = label;
            const meta = document.createElement("small");
            meta.textContent = note;
            item.append(name, meta);
            item.onclick = (event) => {
                event.stopPropagation();
                this.addMenu.style.display = "none";
                this.promptAdd(kind);
            };
            this.addMenu.appendChild(item);
        }
        wrap.append(add, this.addMenu);
        return wrap;
    }

    private promptAdd(kind: AddKind): void {
        this.holdInspector = true;
        this.anchorReady = false;
        this.liveInputs.clear();
        this.inspector.replaceChildren();
        this.inspectorKey = `add:${kind}`;
        const fields: HTMLElement[] = [];
        if (kind === "mesh") {
            const shape = choice(SHAPE_LABEL, "box");
            const role = roleSelect("prop");
            fields.push(labeled("形状", shape), labeled("用途", role));
            fields.push(hint("边长为 1 米。平面默认竖着，要铺在地上就把旋转的 X 设为 -90。"));
            fields.push(button("添加", () => this.actions.addMesh(shape.value as MeshShape, role.value as NodeRole), "primary"));
        } else if (kind === "light") {
            const light = choice(LIGHT_LABEL, "point");
            fields.push(labeled("类型", light));
            fields.push(hint("平行光和聚光默认朝下，用旋转来对准。没有阴影。"));
            fields.push(button("添加", () => this.actions.addLight(light.value as LightType), "primary"));
        } else if (kind === "model") {
            const url = input("模型网址");
            const role = roleSelect("prop");
            fields.push(labeled("网址", url), labeled("用途", role));
            fields.push(button("添加", () => this.actions.addModel(url.value.trim(), role.value as NodeRole), "primary"));
        } else {
            const chosen = { url: "" };
            const slot = this.imageSlot("", (url) => {
                chosen.url = url;
            }, kind === "skybox" ? "添加全景图" : kind === "roomBox" ? "添加背景图" : "添加图片", "从房间、背景、衣服、地图或图标里选，或填一个新地址");
            fields.push(slot);
            if (kind === "image") {
                const role = roleSelect("prop");
                fields.push(labeled("用途", role));
                fields.push(button("添加", () => this.actions.addImage(chosen.url, role.value as NodeRole), "primary"));
            } else if (kind === "roomBox") {
                fields.push(hint("接下来标远处墙面的左上、左下、右上、右下。"));
                fields.push(button("标远处墙面", () => this.actions.addRoom(chosen.url), "primary"));
            } else {
                fields.push(hint("贴图包住整个场景，绕竖直轴旋转。"));
                fields.push(button("添加天空盒", () => this.actions.addSky(chosen.url), "primary"));
            }
        }
        this.inspector.append(section(`新建${KIND_LABEL[kind]}`, ...fields));
    }

    private renderList(scene: SceneData, selected: string | null): void {
        this.list.replaceChildren();
        const sceneOpen = !this.collapsed.has(SCENE_ROOT);
        this.list.append(this.row({
            id: SCENE_ROOT,
            kind: "scene",
            title: "场景",
            detail: "",
            depth: 0,
            parentId: null,
            index: 0,
            hasChildren: true,
            selected: false,
        }));
        if (!sceneOpen) return;
        this.list.append(this.row({
            id: SPAWN_ID,
            kind: "spawn",
            title: "入口",
            detail: scene.spawn ? "已放置" : "未放置",
            depth: 1,
            parentId: null,
            index: 0,
            hasChildren: false,
            selected: selected === SPAWN_ID,
        }));
        if (scene.nodes.length === 0) {
            const empty = document.createElement("div");
            empty.className = "lse-empty";
            empty.textContent = "还没有节点";
            this.list.appendChild(empty);
        }
        for (const item of flatten(scene.nodes, null, 1, this.collapsed)) {
            const kindTitle = item.node.kind === "mesh" ? SHAPE_LABEL[item.node.shape ?? "box"]
                : item.node.kind === "light" ? LIGHT_LABEL[item.node.light ?? "point"]
                : KIND_LABEL[item.node.kind];
            const custom = item.node.name?.trim() ?? "";
            const detail = custom ? kindTitle
                : item.node.kind === "roomBox" ? "远处墙面"
                : item.node.kind === "skybox" ? "全景"
                : item.node.kind === "light" ? "朝下"
                : ROLE_LABEL[item.node.role];
            const title = custom || kindTitle;
            this.list.append(this.row({
                id: item.node.id,
                kind: item.node.kind,
                title,
                detail,
                depth: item.depth,
                parentId: item.node.parent ?? null,
                index: item.index,
                hasChildren: item.hasChildren,
                selected: item.node.id === selected,
            }));
        }
    }

    private row(item: TreeRow): HTMLElement {
        const row = document.createElement("div");
        row.className = item.selected ? "lse-row on" : "lse-row";
        row.dataset.id = item.id;
        row.dataset.parent = item.parentId ?? "";
        row.dataset.index = String(item.index);
        row.style.paddingLeft = `${6 + item.depth * 14}px`;
        const twist = document.createElement("button");
        twist.type = "button";
        twist.className = item.hasChildren ? "lse-twist" : "lse-twist spacer";
        twist.textContent = this.collapsed.has(item.id) ? "▸" : "▾";
        twist.onclick = (event) => {
            event.stopPropagation();
            if (!item.hasChildren) return;
            if (this.collapsed.has(item.id)) this.collapsed.delete(item.id);
            else this.collapsed.add(item.id);
            this.listKey = "";
        };
        const main = document.createElement("button");
        main.type = "button";
        main.className = "lse-row-main";
        const badge = document.createElement("span");
        badge.className = `lse-badge ${item.kind}`;
        badge.textContent = item.title.slice(0, 1);
        const text = document.createElement("span");
        text.className = "lse-row-text";
        const name = document.createElement("b");
        name.textContent = item.title;
        text.append(name);
        if (item.detail) {
            const meta = document.createElement("span");
            meta.textContent = item.detail;
            text.append(meta);
        }
        main.append(badge, text);
        main.onclick = () => {
            if (this.dragId) return;
            this.holdInspector = false;
            this.anchorReady = false;
            this.actions.select(item.id === SCENE_ROOT ? null : item.id);
        };
        if (item.id !== SCENE_ROOT && item.id !== SPAWN_ID) {
            main.addEventListener("pointerdown", (event) => {
                if (event.button !== 0) return;
                this.press = { id: item.id, x: event.clientX, y: event.clientY };
                this.dragId = null;
            });
        }
        row.append(twist, main);
        if (item.id !== SCENE_ROOT) {
            const del = button("×", () => {
                this.holdInspector = false;
                this.anchorReady = false;
                this.actions.remove(item.id);
            }, "danger");
            del.title = "删除";
            del.setAttribute("aria-label", "删除");
            row.append(del);
        }
        return row;
    }

    private onDragMove(event: PointerEvent): void {
        if (!this.press) return;
        if (!this.dragId && Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) < 4) return;
        this.dragId = this.press.id;
        this.clearDrop();
        const row = this.list.querySelector<HTMLElement>(`.lse-row[data-id="${cssEscape(this.dragId)}"]`);
        row?.classList.add("dragging");
        const drop = this.dropAt(event.clientY);
        if (!drop) return;
        const target = this.list.querySelector<HTMLElement>(`.lse-row[data-id="${cssEscape(drop.marker)}"]`);
        target?.classList.add(drop.mode === "in" ? "drop-in" : drop.mode === "before" ? "drop-before" : "drop-after");
    }

    private onDragEnd(event: PointerEvent): void {
        if (!this.press) return;
        const id = this.dragId;
        const drop = id ? this.dropAt(event.clientY) : null;
        this.press = null;
        this.dragId = null;
        this.clearDrop();
        if (!id || !drop) return;
        if (drop.parentId) this.collapsed.delete(drop.parentId);
        this.collapsed.delete(id);
        this.actions.moveNode(id, drop.parentId, drop.index);
    }

    private dropAt(y: number): { parentId: string | null; index: number; mode: "before" | "after" | "in"; marker: string } | null {
        const rows = Array.from(this.list.querySelectorAll<HTMLElement>(".lse-row"));
        for (const row of rows) {
            const rect = row.getBoundingClientRect();
            if (y < rect.top || y > rect.bottom) continue;
            const id = row.dataset.id ?? "";
            if (id === this.dragId) return null;
            if (id === SPAWN_ID) return { parentId: null, index: 0, mode: "before", marker: id };
            if (id === SCENE_ROOT) {
                const roots = this.tree.filter((node) => !node.parent);
                return { parentId: null, index: roots.length, mode: "in", marker: id };
            }
            const parentId = row.dataset.parent || null;
            const index = Number(row.dataset.index);
            const t = (y - rect.top) / Math.max(1, rect.height);
            if (t < 0.28) return this.allow(parentId, index, "before", id);
            if (t > 0.72) return this.allow(parentId, index + 1, "after", id);
            return this.allow(id, this.tree.filter((node) => node.parent === id).length, "in", id);
        }
        const bounds = this.list.getBoundingClientRect();
        if (y >= bounds.top && y <= bounds.bottom) {
            return { parentId: null, index: this.tree.filter((node) => !node.parent).length, mode: "after", marker: SCENE_ROOT };
        }
        return null;
    }

    private allow(parentId: string | null, index: number, mode: "before" | "after" | "in", marker: string): { parentId: string | null; index: number; mode: "before" | "after" | "in"; marker: string } | null {
        if (!this.dragId) return null;
        if (parentId === this.dragId || (parentId && descendantOf(this.tree, this.dragId, parentId))) return null;
        return { parentId, index, mode, marker };
    }

    private clearDrop(): void {
        for (const row of Array.from(this.list.querySelectorAll(".lse-row"))) {
            row.classList.remove("drop-in", "drop-before", "drop-after", "dragging");
        }
    }

    private renderInspector(scene: SceneData, selected: string | null): void {
        this.liveInputs.clear();
        this.inspector.replaceChildren();
        if (!selected) {
            if (this.setupStep) this.inspector.append(this.setupForm());
            else this.inspector.append(this.sceneSettings(scene));
            return;
        }
        if (selected === SPAWN_ID) {
            const spawn = scene.spawn;
            const position = spawn ? { x: spawn.x, y: spawn.y, z: spawn.z } : { x: 0, y: 0, z: 0 };
            const rotation = spawn?.rotation ?? { x: 0, y: spawn?.yaw ?? 0, z: 0 };
            const scale = spawn?.scale ?? { x: 1, y: 1, z: 1 };
            const body = [
                hint(spawn ? "长方体范围，要罩住一块地面。缩放 X、Y、Z 是宽、高、深。只要中间有地面就行，否则标红。没进过地图的人先在入口中间横排，这一排排不下才换到下一排。旋转决定横排朝向。" : "还没有入口。在地面上放置或改变换都会创建一块长方体范围。"),
                button(spawn ? "在地面上重新放置" : "在地面上放置", () => this.actions.placeSpawn(), "primary"),
            ];
            if (spawn) {
                body.push(button("按入口重排没位置的人", () => this.actions.resetLineup(), "primary"));
                body.push(hint("没有地图位置的人，包括没用插件的，按现在的入口从左到右排，排不下再换下一排。已经有位置的人不动。"));
                body.push(button("清除入口", () => this.actions.clearSpawn()));
            }
            this.inspector.append(
                this.transformVectors(SPAWN_ID, position, rotation, scale),
                section("入口", ...body),
            );
            return;
        }
        const node = scene.nodes.find((item) => item.id === selected);
        if (!node) {
            this.inspector.append(hint("这个节点已经不在了。"));
            return;
        }
        this.inspector.append(this.transformSection(node), this.detailSection(node));
    }

    private setupForm(): HTMLElement {
        if (this.setupStep === "background") return this.backgroundForm(true);
        const fixed = this.choiceCard("固定视角场景", "背景图折成房间盒。相机从开口一侧看着房间，跟着人移动，不能转视角。", () => this.actions.setSceneMode("fixed"));
        const free = this.choiceCard("自由场景", "第三人称相机，可以拖动转动视角，滚轮放大或缩小画面。", () => this.actions.setSceneMode("free"));
        return section("选择场景模式", hint("创建之后，点左侧「场景」还能改。"), fixed, free);
    }

    private sceneSettings(scene: SceneData): HTMLElement {
        const mode = scene.mode === "fixed" ? "fixed" : "free";
        const select = choice({ fixed: "固定视角场景", free: "自由场景" } as Record<SceneMode, string>, mode);
        select.onchange = () => this.actions.setSceneMode(select.value as SceneMode);
        const fields: HTMLElement[] = [
            labeled("场景模式", select),
            hint(mode === "fixed"
                ? "相机固定从开口一侧看向远处墙面，并跟着主角。拖动不会转视角，滚轮放大或缩小画面。"
                : "第三人称相机，拖动转视角，滚轮放大或缩小画面。"),
        ];
        if (mode === "fixed") {
            fields.push(labeled("相机倾角", this.pitchInput(scene)), hint("单位是度。改这个角度会同时改相机俯角，角色后倾和高度跟着变。"));
        }
        if (mode === "fixed" && !scene.nodes.some((node) => node.kind === "roomBox")) {
            fields.push(hint("固定视角要用一张背景图做成房间盒。"), this.backgroundForm(false));
        }
        return section("场景设置", ...fields);
    }

    private pitchInput(scene: SceneData): HTMLInputElement {
        const el = document.createElement("input");
        el.type = "number";
        el.step = "0.1";
        el.min = formatNum(PITCH_MIN * 180 / Math.PI);
        el.max = formatNum(PITCH_MAX * 180 / Math.PI);
        el.value = formatNum((scene.pitch ?? DEFAULT_FIXED_PITCH) * 180 / Math.PI);
        el.onchange = () => {
            const degrees = Number(el.value);
            if (!Number.isFinite(degrees)) return;
            const pitch = Math.min(PITCH_MAX, Math.max(PITCH_MIN, degrees * Math.PI / 180));
            el.value = formatNum(pitch * 180 / Math.PI);
            this.actions.setFixedPitch(pitch);
        };
        return el;
    }

    private backgroundForm(setup: boolean): HTMLElement {
        const chosen = { url: "" };
        const fields = [
            this.imageSlot("", (url) => {
                chosen.url = url;
            }, "添加背景图", "从房间、背景、衣服、地图或图标里选，或填一个新地址"),
            hint("接下来标远处墙面的左上、左下、右上、右下。近边是开口，相机从这一侧看进去。"),
            button("标远处墙面", () => this.actions.addRoom(chosen.url), "primary"),
        ];
        if (setup) fields.push(button("稍后再放背景", () => this.actions.finishSetup()));
        return section(setup ? "房间背景" : "房间盒", ...fields);
    }

    private choiceCard(title: string, note: string, onClick: () => void): HTMLButtonElement {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "lse-choice";
        const name = document.createElement("b");
        name.textContent = title;
        const meta = document.createElement("small");
        meta.textContent = note;
        el.append(name, meta);
        el.onclick = (event) => {
            event.stopPropagation();
            onClick();
        };
        return el;
    }

    private roomImages(): ImageRef[] {
        const scene = this.scene;
        if (!scene) return [];
        const items: ImageRef[] = [];
        const seen = new Set<string>();
        for (const node of scene.nodes) {
            if (!node.url || node.kind === "model" || node.kind === "light") continue;
            if (seen.has(node.url)) continue;
            seen.add(node.url);
            items.push({ url: node.url, label: `${KIND_LABEL[node.kind]} · ${imageCaption(node.url, [])}` });
        }
        return items;
    }

    private imageSlot(url: string, onChange: (url: string) => void, emptyTitle: string, emptyNote: string, allowClear = true): HTMLElement {
        let current = url;
        const wrap = document.createElement("div");
        wrap.className = "lse-slot";
        const main = document.createElement("button");
        main.type = "button";
        main.className = "lse-slot-main";
        const frame = document.createElement("span");
        frame.className = "lse-slot-frame";
        const meta = document.createElement("span");
        meta.className = "lse-slot-meta";
        const name = document.createElement("b");
        const note = document.createElement("small");
        meta.append(name, note);
        main.append(frame, meta);
        const clear = button("×", () => {
            current = "";
            onChange("");
            paint();
        });
        clear.classList.add("lse-slot-clear");
        clear.title = "清空";
        clear.setAttribute("aria-label", "清空");
        wrap.append(main, clear);
        const paint = (): void => {
            frame.replaceChildren();
            const filled = current.length > 0;
            main.classList.toggle("has", filled);
            main.title = current || emptyTitle;
            clear.hidden = !allowClear || !filled;
            if (!filled) {
                frame.textContent = "+";
                name.textContent = emptyTitle;
                note.textContent = emptyNote;
                return;
            }
            const img = document.createElement("img");
            img.alt = "";
            img.src = onlineAsset(current);
            img.onerror = () => {
                frame.textContent = "无预览";
            };
            frame.append(img);
            name.textContent = imageCaption(current, this.roomImages());
            note.textContent = "点击更换";
        };
        main.onclick = () => {
            void pickImage(current, this.roomImages()).then((next) => {
                if (!next) return;
                current = next;
                onChange(next);
                paint();
            });
        };
        paint();
        return wrap;
    }

    private transformSection(node: SceneNode): HTMLElement {
        const wrap = document.createElement("div");
        wrap.style.display = "contents";
        wrap.append(this.nameSection(node), this.transformVectors(node.id, node.position, node.rotation, node.scale));
        return wrap;
    }

    private nameSection(node: SceneNode): HTMLElement {
        const field = input("留空则用类型名");
        field.maxLength = 24;
        field.value = node.name ?? "";
        field.autocomplete = "off";
        field.onchange = () => this.actions.setName(node.id, field.value.trim());
        return section("名称", labeled("名称", field));
    }

    private transformVectors(id: string, position: Vec3, rotation: Vec3, scale: Vec3): HTMLElement {
        return section(
            "变换",
            this.vecFields(id, "位置", "position", position, false),
            this.vecFields(id, "旋转", "rotation", rotation, true),
            this.vecFields(id, "缩放", "scale", scale, false),
        );
    }

    private detailSection(node: SceneNode): HTMLElement {
        if (node.kind === "mesh") return section("基本体", ...this.meshFields(node));
        if (node.kind === "light") return section("灯光", ...this.lightFields(node));
        const fields: HTMLElement[] = [];
        if (node.kind === "model") {
            const url = input("模型网址");
            url.value = node.url;
            url.onchange = () => this.actions.setUrl(node.id, url.value.trim());
            fields.push(labeled("网址", url));
        } else {
            fields.push(this.imageSlot(node.url, (url) => this.actions.setUrl(node.id, url), node.kind === "skybox" ? "添加全景图" : node.kind === "roomBox" ? "添加背景图" : "添加图片", "点击更换"));
        }
        if (node.kind === "roomBox") fields.push(...this.roomFields(node));
        else if (node.kind === "skybox") fields.push(hint("全景图绕旋转的 Y 轴转动。"));
        else if (node.kind === "image") fields.push(this.facingField(node), ...this.objectFields(node), ...this.materialFields(node));
        else fields.push(...this.objectFields(node));
        return section(KIND_LABEL[node.kind], ...fields);
    }

    private facingField(node: SceneNode): HTMLElement {
        const current: ImageFacing = node.facing === "camera" || node.facing === "upright" ? node.facing : node.billboard ? "camera" : "plane";
        const select = choice({ plane: "面片", camera: "始终面向相机", upright: "始终水平面向相机" }, current);
        select.onchange = () => this.actions.setFacing(node.id, select.value as ImageFacing);
        const box = document.createElement("div");
        box.className = "lse-facing";
        box.append(
            labeled("朝向", select),
            hint("面片用上面的旋转。始终面向相机会连同上下一起转。水平面向只左右转，图片仍然立着。铺在地上的图不转向。"),
        );
        return box;
    }

    private meshFields(node: SceneNode): HTMLElement[] {
        const shape = choice(SHAPE_LABEL, node.shape ?? "box");
        shape.onchange = () => this.actions.setShape(node.id, shape.value as MeshShape);
        return [
            labeled("形状", shape),
            ...this.objectFields(node),
            this.imageSlot(node.url, (url) => this.actions.setUrl(node.id, url), "添加贴图", "可以留空。没有贴图时用颜色。", true),
            ...this.materialFields(node),
            hint("没有贴图时，颜色就是表面。有贴图时，颜色会叠在图上。没有灯光时不计算粗糙度、金属度和自发光。"),
        ];
    }

    private materialFields(node: SceneNode): HTMLElement[] {
        const material = node.material ?? { color: node.kind === "image" ? "#ffffff" : "#d9d3c7", roughness: node.kind === "image" ? 1 : 0.6, metalness: 0, emissive: "#000000" };
        const color = colorInput(material.color);
        const emissive = colorInput(material.emissive);
        const roughness = rangeInput(material.roughness);
        const metalness = rangeInput(material.metalness);
        const publish = () => this.actions.setMaterial(node.id, {
            color: color.value,
            roughness: Number(roughness.value),
            metalness: Number(metalness.value),
            emissive: emissive.value,
        });
        color.onchange = publish;
        emissive.onchange = publish;
        roughness.oninput = publish;
        metalness.oninput = publish;
        const fields = [
            labeled(node.kind === "image" || node.url ? "染色" : "颜色", color),
            labeled("粗糙度", roughness),
            labeled("金属度", metalness),
            labeled("自发光", emissive),
        ];
        if (node.kind === "image") fields.push(hint("染色叠在图片上。没有灯光时只显示图片和染色。"));
        return fields;
    }

    private lightFields(node: SceneNode): HTMLElement[] {
        const type = node.light ?? "point";
        const light = choice(LIGHT_LABEL, type);
        const color = colorInput(node.color ?? "#ffffff");
        const intensity = document.createElement("input");
        intensity.type = "number";
        intensity.min = "0";
        intensity.max = "40";
        intensity.step = "0.1";
        intensity.value = formatNum(node.intensity ?? 1);
        const distance = document.createElement("input");
        distance.type = "number";
        distance.min = "0";
        distance.max = "40";
        distance.step = "0.1";
        distance.value = formatNum(node.distance ?? 0);
        const angle = document.createElement("input");
        angle.type = "number";
        angle.min = "1";
        angle.max = "89";
        angle.step = "1";
        angle.value = formatNum((node.angle ?? Math.PI / 6) * 180 / Math.PI);
        const publish = () => this.actions.setLight(
            node.id,
            light.value as LightType,
            color.value,
            Number(intensity.value),
            Number(distance.value),
            Number(angle.value) * Math.PI / 180,
        );
        light.onchange = publish;
        color.onchange = publish;
        intensity.onchange = publish;
        distance.onchange = publish;
        angle.onchange = publish;
        const fields = [
            labeled("类型", light),
            labeled("颜色", color),
            labeled("强度", intensity),
            hint("平行光和聚光从节点朝下照射，旋转节点来对准。没有阴影。"),
        ];
        if (type === "point" || type === "spot") fields.push(labeled("距离", distance), hint("距离为 0 时不限制照射远近。"));
        if (type === "spot") fields.push(labeled("张角", angle));
        return fields;
    }

    private objectFields(node: SceneNode): HTMLElement[] {
        const role = roleSelect(node.role);
        role.onchange = () => this.actions.setRole(node.id, role.value as NodeRole);
        return [
            labeled("用途", role),
            hint("地面可以走，墙不能走，摆件两者都不是，按朝向则看表面朝上还是朝墙。"),
        ];
    }

    private roomFields(node: SceneNode): HTMLElement[] {
        const closed = document.createElement("input");
        closed.type = "checkbox";
        closed.checked = node.frontClosed === true;
        closed.onchange = () => this.actions.closeFront(node.id, closed.checked);
        const color = document.createElement("input");
        color.type = "color";
        color.value = toColor(node.frontColor);
        color.onchange = () => this.actions.setFrontColor(node.id, color.value);
        const front = document.createElement("label");
        front.className = "lse-check";
        front.append(closed, document.createTextNode("用纯色关上近边开口"));
        return [
            button("重新配置房间盒", () => this.actions.reconfigureRoom(node.id)),
            hint("四个点标远处墙面的左上、左下、右上、右下。"),
            front,
            labeled("开口颜色", color),
        ];
    }

    private vecFields(id: string, label: string, part: TransformPart, value: Vec3, degrees: boolean): HTMLElement {
        const row = document.createElement("div");
        row.className = "lse-vec";
        const name = document.createElement("span");
        name.textContent = label;
        row.append(name);
        for (const axis of ["x", "y", "z"] as const) {
            const axisLabel = document.createElement("label");
            axisLabel.className = `lse-axis ${axis}`;
            const mark = document.createElement("i");
            mark.textContent = axis.toUpperCase();
            axisLabel.append(mark, this.numberInput(id, part, axis, value[axis], degrees));
            row.append(axisLabel);
        }
        return row;
    }

    private numberInput(id: string, part: TransformPart, axis: Axis, value: number, degrees: boolean): HTMLInputElement {
        const el = document.createElement("input");
        el.type = "number";
        el.step = "0.1";
        el.autocomplete = "off";
        el.value = formatNum(degrees ? value * 180 / Math.PI : value);
        el.title = axis.toUpperCase();
        el.onchange = () => {
            const next = Number(el.value);
            if (!Number.isFinite(next)) return;
            this.actions.setTransform(id, part, axis, degrees ? next * Math.PI / 180 : next);
        };
        this.liveInputs.set(`${part}.${axis}`, el);
        return el;
    }

    private writeLive(position: Vec3, rotation: Vec3, scale: Vec3): void {
        if (this.holdInspector) return;
        const values: Record<TransformPart, Vec3> = { position, rotation, scale };
        for (const part of ["position", "rotation", "scale"] as const) {
            for (const axis of ["x", "y", "z"] as const) {
                const input = this.liveInputs.get(`${part}.${axis}`);
                if (!input || document.activeElement === input) continue;
                const raw = values[part][axis];
                const text = formatNum(part === "rotation" ? raw * 180 / Math.PI : raw);
                if (input.value !== text) input.value = text;
            }
        }
    }
}

interface TreeRow {
    id: string;
    kind: NodeKind | "spawn" | "scene";
    title: string;
    detail: string;
    depth: number;
    parentId: string | null;
    index: number;
    hasChildren: boolean;
    selected: boolean;
}

function flatten(nodes: SceneNode[], parentId: string | null, depth: number, collapsed: Set<string>): { node: SceneNode; depth: number; index: number; hasChildren: boolean }[] {
    const rows: { node: SceneNode; depth: number; index: number; hasChildren: boolean }[] = [];
    const children = nodes.filter((node) => (node.parent ?? null) === parentId);
    children.forEach((node, index) => {
        const hasChildren = nodes.some((item) => item.parent === node.id);
        rows.push({ node, depth, index, hasChildren });
        if (hasChildren && !collapsed.has(node.id)) rows.push(...flatten(nodes, node.id, depth + 1, collapsed));
    });
    return rows;
}

function cssEscape(value: string): string {
    return value.replace(/[^a-zA-Z0-9_-]/g, "");
}

function ensureStyle(): void {
    if (document.getElementById("lian-scene-editor-style")) return;
    const style = document.createElement("style");
    style.id = "lian-scene-editor-style";
    style.textContent = STYLE;
    document.head.appendChild(style);
}

function choice<T extends string>(labels: Record<T, string>, current: T): HTMLSelectElement {
    const select = document.createElement("select");
    for (const [value, label] of Object.entries(labels) as [T, string][]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        if (value === current) option.selected = true;
        select.appendChild(option);
    }
    return select;
}

function colorInput(value: string): HTMLInputElement {
    const el = document.createElement("input");
    el.type = "color";
    el.value = toColor(value);
    return el;
}

function rangeInput(value: number): HTMLInputElement {
    const el = document.createElement("input");
    el.type = "range";
    el.min = "0";
    el.max = "1";
    el.step = "0.05";
    el.value = String(Math.min(1, Math.max(0, value)));
    return el;
}

function roleSelect(current: NodeRole): HTMLSelectElement {
    const select = document.createElement("select");
    for (const [value, label] of Object.entries(ROLE_LABEL) as [NodeRole, string][]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        if (value === current) option.selected = true;
        select.appendChild(option);
    }
    return select;
}

function section(title: string, ...children: HTMLElement[]): HTMLElement {
    const box = document.createElement("section");
    box.className = "lse-section";
    const name = document.createElement("div");
    name.className = "lse-kicker";
    name.textContent = title;
    box.append(name, ...children);
    return box;
}

function hint(text: string): HTMLElement {
    const el = document.createElement("div");
    el.className = "lse-hint";
    el.textContent = text;
    return el;
}

function labeled(name: string, field: HTMLElement): HTMLElement {
    const wrap = document.createElement("label");
    wrap.className = "lse-field";
    const title = document.createElement("span");
    title.textContent = name;
    wrap.append(title, field);
    return wrap;
}

function input(placeholder: string): HTMLInputElement {
    const el = document.createElement("input");
    el.placeholder = placeholder;
    return el;
}

function button(text: string, onClick: () => void, variant: "ghost" | "primary" | "danger" = "ghost"): HTMLButtonElement {
    const el = document.createElement("button");
    el.type = "button";
    el.className = variant === "ghost" ? "lse-btn" : `lse-btn lse-btn-${variant}`;
    el.textContent = text;
    el.onclick = (event) => {
        event.stopPropagation();
        onClick();
    };
    return el;
}

function toColor(value: string | undefined): string {
    return value && /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#d9d3c7";
}

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function formatNum(value: number): string {
    if (!Number.isFinite(value)) return "0";
    return String(Math.round(value * 100) / 100);
}
