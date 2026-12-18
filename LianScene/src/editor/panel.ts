import { descendantOf, sceneText } from "../sync/sceneData";
import { BACKDROP_FRAGMENT } from "../scene/roomBox";
import { clampFarDistance, DEFAULT_FAR_DISTANCE, FAR_DISTANCE_MAX, FAR_DISTANCE_MIN, isRoomKind, MAX_ENV_SHADER, type ImageFacing, type LightType, type MaterialType, type MeshMaterial, type MeshShape, type NodeKind, type NodeRole, type SceneData, type SceneMode, type SceneNode, type ShaderParam, type TextAlign, type TextFont, type TextLook, type Vec3, type WrapMode } from "../types";
import { onlineAsset, sameAsset } from "../assetUrl";
import { dismissPicker, imageCaption, pickImage, type ImageRef } from "./picker";
import { canAdd, MODE_ORDER, modeOf, MODES } from "../scene/modes";
import { POST_FRAGMENT } from "../scene/postPass";
import { ENV_RESERVED, reservedFor, shaderDecls, type ShaderDecl } from "../scene/shaderPlate";
import { cleanText, defaultTextLook, MAX_TEXT, normalizeTextLook, TEXT_FONT_LABEL } from "../scene/textPlate";
import { openShaderGuide } from "./shaderGuide";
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
    setUrl(id: string, url: string): void;
    setTransform(id: string, part: TransformPart, axis: Axis, value: number): void;
    setName(id: string, name: string): void;
    closeFront(id: string, closed: boolean): void;
    setFrontColor(id: string, color: string): void;
    setMode(mode: "translate" | "rotate" | "scale"): void;
    setSceneMode(mode: SceneMode): void;
    setFixedPitch(pitch: number): void;
    setFov(fov: number): void;
    setRoomScale(id: string, roomScale: number): void;
    setFar(id: string, url: string): void;
    setFarDistance(id: string, distance: number): void;
    finishSetup(): void;
    remove(id: string): void;
    moveNode(id: string, parentId: string | null, index: number): void;
    placeSpawn(): void;
    clearSpawn(): void;
    resetLineup(): void;
    setFacing(id: string, facing: ImageFacing): void;
    replaceScene(scene: SceneData): void;
    deleteScene(): void;
    setEnv(source: string): void;
    setTexture(url: string, wrap: WrapMode): void;
    setEnvMaps(maps: ShaderParam[]): void;
    setMaterialType(id: string, type: MaterialType): void;
    addSheet(url: string): void;
    setShader(id: string, source: string): void;
    setShaderMaps(id: string, maps: ShaderParam[]): void;
    addText(text: string): void;
    addPost(): void;
    setTextLook(id: string, look: TextLook): void;
}

const KIND_LABEL: Record<NodeKind, string> = {
    image: "图片",
    model: "模型",
    roomBox: "房间盒",
    fixedRoom: "房间背景",
    sheet: "背景图",
    skybox: "天空盒",
    mesh: "基本体",
    light: "灯光",
    text: "文字",
    post: "后处理",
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

const WRAP_LABEL: Record<WrapMode, string> = {
    repeat: "重复",
    clamp: "夹边",
    mirror: "镜像",
};

const ROLE_LABEL: Record<NodeRole, string> = {
    ground: "地面",
    wall: "墙",
    prop: "摆件",
    byNormal: "按朝向",
};

const ADD_KINDS = [
    ["image", "图片", "立式贴图"],
    ["text", "文字", "横排文字，可选字体和样式"],
    ["post", "后处理", "用片段着色器染整幅画面"],
    ["model", "模型", "glTF / GLB"],
    ["roomBox", "房间盒", "背景图折成房间，近边开口"],
    ["fixedRoom", "房间背景", "背景铺满，用身高对照大小"],
    ["skybox", "天空盒", "等距柱状全景"],
    ["mesh", "基本体", "方块、平面、球"],
    ["light", "灯光", "点光、平行光、聚光"],
] as const;

const ENV_DECLARATIONS = `uniform float uTime;
uniform vec2 uResolution;
varying vec2 vUv;
varying vec3 vDirection;`;

const ENV_SAMPLE = `${ENV_DECLARATIONS}

void main() {
    vec3 dir = normalize(vDirection);
    float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 color = mix(vec3(0.07, 0.09, 0.16), vec3(0.55, 0.72, 0.92), h);
    color += 0.05 * sin(uTime + vUv.x * 6.2831);
    color *= 0.85 + 0.15 * (gl_FragCoord.x / uResolution.x);
    gl_FragColor = linearToOutputTexel(vec4(color, 1.0));
}`;

const OBJECT_DECLARATIONS = `uniform float uTime;
uniform vec2 uResolution;
uniform sampler2D uMap;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPosition;`;

const OBJECT_SAMPLE = `${OBJECT_DECLARATIONS}

void main() {
    vec4 tex = texture2D(uMap, vUv);
    float light = 0.45 + 0.55 * clamp(vNormal.y, 0.0, 1.0);
    vec3 color = tex.rgb * light + 0.08 * sin(uTime + vWorldPosition.x);
    gl_FragColor = linearToOutputTexel(vec4(color, tex.a));
}`;

const STYLE = `
.lse{position:fixed;left:12px;top:12px;z-index:100000;width:max-content;max-height:calc(100vh - 24px);display:flex;flex-direction:column;gap:0;box-sizing:border-box;color:#ece8e1;background:#16161a;border:1px solid rgba(255,255,255,.08);border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.35);font:13px/1.4 "Segoe UI",sans-serif;overflow:hidden}
.lse.lse-on{width:min(720px,calc(100vw - 24px))}
.lse *{box-sizing:border-box}
.lse-head{display:grid;grid-template-columns:1fr auto 1fr;align-items:center;gap:8px;padding:6px 8px;background:#1d1d22;border-bottom:1px solid rgba(255,255,255,.06);cursor:grab;user-select:none;touch-action:none}
.lse-head:active{cursor:grabbing}
.lse-title{font-size:12px;font-weight:650;letter-spacing:.08em;color:#a8a39a;justify-self:start}
.lse-head-center{display:flex;justify-content:center;align-items:center}
.lse-head-actions{display:flex;gap:6px;justify-self:end}
.lse-confirm-back{position:fixed;inset:0;z-index:110000;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.55)}
.lse-confirm{width:min(360px,100%);display:flex;flex-direction:column;gap:12px;padding:16px;background:#16161a;border:1px solid rgba(255,255,255,.08);border-radius:14px;box-shadow:0 24px 64px rgba(0,0,0,.45);color:#ece8e1}
.lse-confirm h2{margin:0;font-size:14px;font-weight:650}
.lse-confirm p{margin:0;color:#c8c2b8}
.lse-confirm-row{display:flex;justify-content:flex-end;gap:8px}
.lse-confirm-danger{color:#ff7a7a;font-weight:650}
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
.lse-more{position:relative}
.lse-more-menu{right:0;left:auto;top:calc(100% + 4px);z-index:5;min-width:132px;width:max-content}
.lse-menu-danger{color:#ff7a7a}
.lse-menu-danger:hover{background:rgba(220,80,70,.16)}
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
.lse-badge.image{background:#8eb7ff}.lse-badge.model{background:#c4b5fd}.lse-badge.roomBox{background:#e7b15a}.lse-badge.fixedRoom{background:#e7b15a}.lse-badge.sheet{background:#e7b15a}.lse-badge.skybox{background:#7ee0d6}.lse-badge.mesh{background:#f0a07a}.lse-badge.light{background:#ffe08a}.lse-badge.text{background:#f3efe6}.lse-badge.post{background:#f3b6c8}.lse-badge.spawn{background:#9ed39a}.lse-badge.scene{background:#d9d6cf}
.lse-text{width:100%;min-height:72px;resize:vertical;border:1px solid rgba(255,255,255,.16);border-radius:7px;padding:8px;background:#070709;color:#f7f4ee;caret-color:#f7f4ee;font:13px/1.45 "Segoe UI",sans-serif;white-space:pre-wrap}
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
.lse-map{display:flex;flex-direction:column;gap:8px;padding:8px;border:1px solid rgba(255,255,255,.08);border-radius:8px}
.lse-num{display:grid;grid-template-columns:88px minmax(0,1fr);gap:8px;align-items:center}
.lse-num input[type=range]{padding:0}
.lse-map-head{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center}
.lse-code{width:100%;min-height:220px;resize:vertical;border:1px solid rgba(255,255,255,.16);border-radius:7px;padding:8px;background:#070709;color:#f7f4ee;caret-color:#f7f4ee;font:12px/1.45 ui-monospace,Consolas,monospace;white-space:pre;overflow:auto}
.lse-code:focus{outline:2px solid rgba(231,177,90,.45);border-color:transparent}
.lse-code-sample{margin:0;padding:8px;border-radius:7px;background:#070709;color:#d9d3c7;font:12px/1.45 ui-monospace,Consolas,monospace;white-space:pre-wrap;overflow:auto}
`;

export class EditorPanel {
    readonly root = document.createElement("div");
    private readonly edit = document.createElement("button");
    private readonly classic = document.createElement("button");
    private readonly save = document.createElement("button");
    private readonly more = document.createElement("button");
    private readonly moreMenu = document.createElement("div");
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
    private setupStep: "mode" | "background" | "sheet" | null = null;
    private scene: SceneData | null = null;

    constructor(private readonly actions: EditorActions) {
        ensureStyle();
        this.root.className = "lse";
        this.edit.className = "lse-btn";
        this.classic.className = "lse-btn";
        this.save.className = "lse-btn lse-btn-primary";
        this.more.className = "lse-btn";
        this.more.type = "button";
        this.more.textContent = "…";
        this.more.title = "更多";
        this.edit.textContent = "编辑场景";
        this.classic.textContent = "原版横排";
        this.save.textContent = "保存";
        this.edit.onclick = () => this.actions.toggleEdit();
        this.classic.onclick = () => this.actions.toggleClassic();
        this.save.onclick = () => this.actions.save();
        this.more.onclick = (event) => {
            event.stopPropagation();
            const open = this.moreMenu.style.display === "flex";
            this.moreMenu.style.display = open ? "none" : "flex";
        };
        this.moreMenu.className = "lse-menu lse-more-menu";
        const transfer = document.createElement("button");
        transfer.type = "button";
        transfer.className = "lse-menu-item";
        transfer.textContent = "导入 / 导出";
        transfer.onclick = (event) => {
            event.stopPropagation();
            this.moreMenu.style.display = "none";
            if (!this.scene) return;
            openSceneTransfer(() => sceneText(this.scene as SceneData), (scene) => this.actions.replaceScene(scene));
        };
        const removeScene = document.createElement("button");
        removeScene.type = "button";
        removeScene.className = "lse-menu-item lse-menu-danger";
        removeScene.textContent = "删除场景";
        removeScene.onclick = (event) => {
            event.stopPropagation();
            this.moreMenu.style.display = "none";
            askDeleteScene(() => this.actions.deleteScene());
        };
        this.moreMenu.append(transfer, removeScene);
        const moreWrap = document.createElement("div");
        moreWrap.className = "lse-more";
        moreWrap.append(this.more, this.moreMenu);
        const head = document.createElement("div");
        head.className = "lse-head";
        const title = document.createElement("span");
        title.className = "lse-title";
        title.textContent = "场景";
        const center = document.createElement("div");
        center.className = "lse-head-center";
        const actionsBar = document.createElement("div");
        actionsBar.className = "lse-head-actions";
        actionsBar.append(moreWrap, this.edit, this.classic, this.save);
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
        this.root.style.display = "none";
        document.addEventListener("pointerdown", (event) => {
            const target = event.target as Node;
            if (!this.addMenu.contains(target) && target !== this.addMenu.previousElementSibling) {
                this.addMenu.style.display = "none";
            }
            if (!this.moreMenu.contains(target) && target !== this.more) {
                this.moreMenu.style.display = "none";
            }
        });
        document.addEventListener("pointermove", (event) => this.onDragMove(event));
        document.addEventListener("pointerup", (event) => this.onDragEnd(event));
    }

    setEditing(editing: boolean, admin: boolean): void {
        this.editing = editing;
        this.root.style.display = editing ? "" : "none";
        this.edit.textContent = editing ? "退出编辑" : "编辑场景";
        this.edit.style.display = admin ? "" : "none";
        this.save.style.display = editing ? "" : "none";
        this.more.style.display = editing ? "" : "none";
        this.root.classList.toggle("lse-on", editing);
        if (!editing) {
            this.moreMenu.style.display = "none";
            dismissConfirm();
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

    showSheetStep(): void {
        this.setupStep = "sheet";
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
            scene.env ? "env" : "",
            (scene.envMaps ?? []).map((item) => `${item.name}:${item.url}`).join(","),
            (scene.textures ?? []).map((item) => `${item.wrap}:${item.url}`).join(","),
            ...scene.nodes.map((node) => `${node.id}:${node.parent ?? ""}:${node.kind}:${node.role}:${node.url}:${node.shape ?? ""}:${node.light ?? ""}:${node.name ?? ""}:${node.materialType ?? ""}:${node.textStyle?.text ?? ""}`),
            selected ?? "",
        ].join("|");
        if (listKey !== this.listKey) {
            this.listKey = listKey;
            this.renderList(scene, selected);
        }
        const node = scene.nodes.find((item) => item.id === selected);
        const hasRoom = scene.nodes.some((item) => isRoomKind(item.kind));
        const inspectorKey = this.setupStep ? `setup:${this.setupStep}`
            : !selected ? `settings:${scene.mode ?? "free"}:${hasRoom ? 1 : 0}:${scene.pitch ?? ""}:${scene.fov ?? ""}:${declSig(scene.env ?? "", ENV_RESERVED)}:${urlSig(scene.envMaps)}:${(scene.textures ?? []).map((item) => `${item.wrap}:${item.url}`).join(",")}`
            : selected === SPAWN_ID ? `spawn:${scene.spawn ? 1 : 0}`
            : node ? `${node.id}:${node.role}:${node.frontClosed ? 1 : 0}:${node.frontColor ?? ""}:${node.shape ?? ""}:${node.light ?? ""}:${node.url}:${node.farUrl ?? ""}:${node.farDistance ?? ""}:${node.facing}:${node.name ?? ""}:${node.materialType ?? ""}:${declSig(node.shader ?? "", reservedFor(node.kind))}:${urlSig(node.maps)}:${(scene.textures ?? []).map((item) => `${item.wrap}:${item.url}`).join(",")}:${node.blocks?.length ?? 0}:${node.corners?.map((point) => `${point.u.toFixed(3)},${point.v.toFixed(3)}`).join(";") ?? ""}` : "missing";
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
            this.fillAddMenu();
            this.addMenu.style.display = this.addMenu.style.display === "none" ? "flex" : "none";
        }, "primary");
        this.addMenu.className = "lse-menu";
        this.fillAddMenu();
        wrap.append(add, this.addMenu);
        return wrap;
    }

    private fillAddMenu(): void {
        const profile = modeOf(this.scene?.mode);
        this.addMenu.replaceChildren();
        for (const [kind, label, note] of ADD_KINDS) {
            if (!canAdd(profile.id, kind)) continue;
            const item = document.createElement("button");
            item.type = "button";
            item.className = "lse-menu-item";
            const name = document.createElement("span");
            name.textContent = label;
            const meta = document.createElement("small");
            meta.textContent = profile.flatEdit && kind === "image" ? "叠在背景图上"
                : profile.flatEdit && kind === "text" ? "叠在背景上，字排进框里"
                : note;
            item.append(name, meta);
            item.onclick = (event) => {
                event.stopPropagation();
                this.addMenu.style.display = "none";
                this.promptAdd(kind);
            };
            this.addMenu.appendChild(item);
        }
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
        } else if (kind === "post") {
            fields.push(hint("添加后自带粉色染色示例。它染整幅左侧画面，播放时连角色一起。多个后处理按列表从上往下叠。"));
            fields.push(button("添加", () => this.actions.addPost(), "primary"));
        } else if (kind === "text") {
            const area = document.createElement("textarea");
            area.className = "lse-text";
            area.placeholder = "输入文字";
            area.value = "文字";
            area.oninput = () => {
                const next = cleanText(area.value);
                if (area.value !== next) area.value = next;
            };
            fields.push(area);
            fields.push(hint("字体和原作图形设置是同一套。添加后可以改粗体、斜体、对齐、颜色和描边。字会在文字框里自动换行。"));
            fields.push(button("添加", () => this.actions.addText(area.value), "primary"));
        } else if (kind === "model") {
            const url = input("模型网址");
            const role = roleSelect("prop");
            fields.push(labeled("网址", url), labeled("用途", role));
            fields.push(button("添加", () => this.actions.addModel(url.value.trim(), role.value as NodeRole), "primary"));
        } else {
            const chosen = { url: "" };
            const slot = this.imageSlot("", (url) => {
                chosen.url = url;
                if ((kind === "roomBox" || kind === "fixedRoom") && url) this.actions.addRoom(url, kind);
            }, kind === "skybox" ? "添加全景图" : isRoomKind(kind) ? "添加背景图" : "添加图片", "从房间、背景、衣服、地图或图标里选，或填一个新地址");
            fields.push(slot);
            if (kind === "image") {
                if (modeOf(this.scene?.mode).flatEdit) {
                    fields.push(hint("画在背景图上，压在角色下面。位置和大小按背景图计算。"));
                    fields.push(button("添加", () => this.actions.addImage(chosen.url, "prop"), "primary"));
                } else {
                    const role = roleSelect("prop");
                    fields.push(labeled("用途", role));
                    fields.push(button("添加", () => this.actions.addImage(chosen.url, role.value as NodeRole), "primary"));
                }
            } else if (kind === "roomBox") {
                fields.push(hint("接下来标远处墙面的左上、左下、右上、右下。图会折成房间，近边开口。"));
                fields.push(button("配置房间盒", () => this.actions.addRoom(chosen.url, "roomBox"), "primary"));
            } else if (kind === "fixedRoom") {
                fields.push(hint("接下来标地面的左上、右上、右下、左下。背景图会原样铺满画面。"));
                fields.push(button("配置房间背景", () => this.actions.addRoom(chosen.url, "fixedRoom"), "primary"));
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
            detail: scene.env ? "环境着色器" : "",
            depth: 0,
            parentId: null,
            index: 0,
            hasChildren: true,
            selected: false,
        }));
        if (!sceneOpen) return;
        if (!modeOf(scene.mode).flatEdit) this.list.append(this.row({
            id: SPAWN_ID,
            kind: "spawn",
            title: "入口",
            detail: scene.spawn ? "已放置" : "整块地面",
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
            const base = custom ? kindTitle
                : item.node.kind === "roomBox" ? "开口"
                : item.node.kind === "fixedRoom" ? "地面"
                : item.node.kind === "sheet" ? "铺满背景"
                : item.node.kind === "skybox" ? "全景"
                : item.node.kind === "light" ? "朝下"
                : ROLE_LABEL[item.node.role];
            const detail = item.node.kind === "text" ? textDetail(item.node)
                : item.node.kind === "post" ? "整幅画面"
                : item.node.materialType === "shader" ? `${base} · 自定义Shader`
                : item.node.materialType === "pbr" ? `${base} · PBR`
                : base;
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
            const body = [
                hint(spawn
                    ? "绿框是入口，包住一块地面。没进过地图的人在框里横排，排不下再换下一排。缩放 X、Z 是宽和深，旋转决定横排朝向。按当前地面重放会重新包住整块地面。"
                    : "还没单独保存入口。绿框包着当前整块地面，没位置的人就在这块地面上排。要缩小范围，先按当前地面放置，再改大小。"),
                button(spawn ? "按当前地面重放" : "按当前地面放置", () => this.actions.placeSpawn(), "primary"),
            ];
            body.push(button("按入口重排没位置的人", () => this.actions.resetLineup(), "primary"));
            body.push(hint("没有地图位置的人，包括没用插件的，按现在的入口从左到右排，排不下再换下一排。已经有位置的人不动。"));
            if (spawn) body.push(button("清除入口", () => this.actions.clearSpawn()));
            const fields = spawn
                ? [this.transformVectors(SPAWN_ID, { x: spawn.x, y: spawn.y, z: spawn.z }, spawn.rotation, spawn.scale), section("入口", ...body)]
                : [section("入口", ...body)];
            this.inspector.append(...fields);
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
        if (this.setupStep === "sheet") return this.sheetForm(true);
        const cards = MODE_ORDER.map((id) => this.choiceCard(MODES[id].label, MODES[id].summary, () => this.actions.setSceneMode(id)));
        return section("选择场景模式", hint("创建之后，点左侧「场景」还能改。"), ...cards);
    }

    private sceneSettings(scene: SceneData): HTMLElement {
        const profile = modeOf(scene.mode);
        const labels = Object.fromEntries(MODE_ORDER.map((id) => [id, MODES[id].label])) as Record<SceneMode, string>;
        const select = choice(labels, profile.id);
        select.onchange = () => this.actions.setSceneMode(select.value as SceneMode);
        const fields: HTMLElement[] = [
            labeled("场景模式", select),
            hint(profile.hint),
        ];
        if (profile.background === "fixedRoom" && !scene.nodes.some((node) => node.kind === "fixedRoom")) {
            fields.push(hint("固定视角要加一个房间背景。"), this.backgroundForm(false));
        }
        if (profile.background === "sheet" && !scene.nodes.some((node) => node.kind === "sheet")) {
            fields.push(hint("先放一张背景图。"), this.sheetForm(false));
        }
        const env = this.envShader(scene);
        const enabled = Boolean(scene.env?.trim());
        env.hidden = !enabled;
        const toggle = document.createElement("input");
        toggle.type = "checkbox";
        toggle.checked = enabled;
        toggle.onchange = () => {
            env.hidden = !toggle.checked;
            if (!toggle.checked) this.actions.setEnv("");
        };
        const useEnv = document.createElement("label");
        useEnv.className = "lse-check";
        useEnv.append(toggle, document.createTextNode("使用环境着色器"));
        if (profile.ownsView) fields.push(useEnv);
        const wrap = document.createElement("div");
        wrap.style.display = "contents";
        wrap.append(section("场景设置", ...fields), ...(profile.ownsView ? [env] : []));
        return wrap;
    }

    private envShader(scene: SceneData): HTMLElement {
        return section(
            "环境着色器",
            this.shaderCode(scene.env ?? "", (text) => this.actions.setEnv(text), { label: "填入示例", text: ENV_SAMPLE }),
            this.shaderParams(scene.env ?? "", ENV_RESERVED, () => this.scene?.envMaps ?? [], (maps) => this.actions.setEnvMaps(maps)),
        );
    }

    private shaderCode(value: string, onCommit: (text: string) => void, fill?: { label: string; text: string }): HTMLElement {
        const area = document.createElement("textarea");
        area.className = "lse-code";
        area.spellcheck = false;
        area.wrap = "off";
        area.placeholder = "片段着色器";
        area.value = value;
        const count = hint(`${area.value.length} / ${MAX_ENV_SHADER}`);
        const commit = (): void => {
            if (area.value.length > MAX_ENV_SHADER) area.value = area.value.slice(0, MAX_ENV_SHADER);
            count.textContent = `${area.value.length} / ${MAX_ENV_SHADER}`;
            onCommit(area.value);
        };
        area.oninput = () => {
            count.textContent = `${area.value.length} / ${MAX_ENV_SHADER}`;
        };
        area.onchange = commit;
        const actions = document.createElement("div");
        actions.className = "lse-seg";
        const fillIn = fill
            ? button(fill.label, () => {
                area.value = fill.text;
                commit();
            })
            : null;
        actions.append(
            button("应用", commit, "primary"),
            ...(fillIn ? [fillIn] : []),
            button("清空", () => {
                area.value = "";
                commit();
            }),
        );
        const guide = button("编写指南", () => {
            if (!openShaderGuide()) this.message("浏览器拦住了指南窗口，允许本页弹出窗口后再试");
        });
        const wrap = document.createElement("div");
        wrap.className = "lse-facing";
        wrap.append(guide, area, count, actions);
        return wrap;
    }

    private shaderParams(source: string, reserved: ReadonlySet<string>, read: () => ShaderParam[], onChange: (params: ShaderParam[]) => void): HTMLElement {
        const decls = shaderDecls(source, reserved);
        const save = (name: string, patch: ShaderParam): void => {
            const params = read();
            const next = decls.flatMap((decl) => {
                const prev = params.find((item) => item.name === decl.name);
                const merged = decl.name === name ? { ...prev, ...patch, name } : prev;
                return storedParam(decl, merged);
            });
            onChange(next);
        };
        const current = read();
        const rows = decls.map((decl) => {
            const saved = current.find((item) => item.name === decl.name);
            const card = document.createElement("div");
            card.className = "lse-map";
            const title = document.createElement("b");
            title.textContent = decl.label || decl.name;
            card.append(title);
            if (decl.label) card.append(hint(decl.name));
            card.append(this.paramControl(decl, saved, (patch) => save(decl.name, patch)));
            return card;
        });
        const box = document.createElement("div");
        box.className = "lse-facing";
        box.append(
            hint(decls.length
                ? "参数来自着色器里的 uniform。同一行 // 后面是别名，数值还可以再写 [最小, 最大]，配上后旁边出现滑动条。float、int、vec2 是数值，vec3 是颜色，vec4 带透明度，sampler2D 是贴图。"
                : "在着色器里声明 uniform，点应用后会出现在这里。同一行 // 后面写别名，数值范围写成 [0, 1]。"),
            ...rows,
        );
        return box;
    }

    private paramControl(decl: ShaderDecl, saved: ShaderParam | undefined, onChange: (patch: ShaderParam) => void): HTMLElement {
        if (decl.kind === "sampler2D") {
            return this.imageSlot(saved?.url ?? "", (url) => onChange({ name: decl.name, url }), "添加贴图", "从房间、背景、衣服、地图或图标里选，或填一个新地址", true);
        }
        if (decl.kind === "vec3" || decl.kind === "vec4") {
            const rgb = (saved?.color ?? "#ffffff").slice(0, 7);
            const color = colorInput(/^#[0-9a-fA-F]{6}$/.test(rgb) ? rgb : "#ffffff");
            const bar = decl.kind === "vec4" ? rangeInput(alphaOf(saved?.color)) : null;
            const commit = (nextRgb: string, nextAlpha: number): void => {
                const body = /^#[0-9a-fA-F]{6}$/.test(nextRgb) ? nextRgb : "#ffffff";
                onChange({ name: decl.name, color: decl.kind === "vec4" ? `${body}${alphaHex(nextAlpha)}` : body });
            };
            color.oninput = () => commit(color.value, bar ? Number(bar.value) : 1);
            if (!bar) return color;
            bar.oninput = () => commit(color.value, Number(bar.value));
            const wrap = document.createElement("div");
            wrap.className = "lse-facing";
            wrap.append(color, labeled("透明度", bar));
            return wrap;
        }
        const count = decl.kind === "vec2" ? 2 : 1;
        const numbers: HTMLInputElement[] = [];
        const commit = (): void => {
            const value: number[] = [];
            for (const field of numbers) {
                const parsed = liveNumber(field.value, decl.kind === "int");
                if (parsed == null) return;
                value.push(parsed);
            }
            onChange({ name: decl.name, value });
        };
        const fields = Array.from({ length: count }, (_, index) => {
            const row = numberRow(decl, saved?.value?.[index] ?? 0, commit);
            numbers.push(row.field);
            return count === 1 ? row.box : labeled(index === 0 ? "X" : "Y", row.box);
        });
        if (count === 1) return fields[0] ?? document.createElement("div");
        const wrap = document.createElement("div");
        wrap.className = "lse-facing";
        wrap.append(...fields);
        return wrap;
    }

    private sheetForm(setup: boolean): HTMLElement {
        const chosen = { url: "" };
        const open = (url: string): void => {
            chosen.url = url;
            if (url) this.actions.addSheet(url);
        };
        const fields = [
            this.imageSlot("", open, "添加背景图", "从房间、背景、衣服、地图或图标里选，或填一个新地址"),
            hint("按原版背景的铺法画在左侧。角色仍是横排。"),
            button("放上背景图", () => this.actions.addSheet(chosen.url), "primary"),
        ];
        if (setup) {
            requestAnimationFrame(() => {
                if (this.setupStep !== "sheet") return;
                void pickImage("", this.roomImages(), this.scene?.textures ?? []).then((picked) => {
                    if (!picked) return;
                    this.actions.setTexture(picked.url, picked.wrap);
                    open(picked.url);
                });
            });
        }
        return section(setup ? "背景图" : "添加背景图", ...fields);
    }

    private backgroundForm(setup: boolean): HTMLElement {
        const chosen = { url: "" };
        const openRoom = (url: string): void => {
            chosen.url = url;
            if (url) this.actions.addRoom(url, "fixedRoom");
        };
        const fields = [
            this.imageSlot("", openRoom, "添加背景图", "从房间、背景、衣服、地图或图标里选，或填一个新地址"),
            hint("选好背景图会直接进入地面和身高配置。"),
            button("配置房间背景", () => this.actions.addRoom(chosen.url, "fixedRoom"), "primary"),
        ];
        if (setup) {
            requestAnimationFrame(() => {
                if (this.setupStep !== "background") return;
                void pickImage("", this.roomImages(), this.scene?.textures ?? []).then((picked) => {
                    if (!picked) return;
                    this.actions.setTexture(picked.url, picked.wrap);
                    openRoom(picked.url);
                });
            });
        }
        if (setup) fields.push(button("稍后再放背景", () => this.actions.finishSetup()));
        return section("房间背景", ...fields);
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
            note.textContent = `${WRAP_LABEL[textureWrap(this.scene?.textures, current)]} · 点击更换`;
        };
        main.onclick = () => {
            void pickImage(current, this.roomImages(), this.scene?.textures ?? []).then((next) => {
                if (!next) return;
                this.actions.setTexture(next.url, next.wrap);
                current = next.url;
                onChange(next.url);
                paint();
            });
        };
        paint();
        return wrap;
    }

    private transformSection(node: SceneNode): HTMLElement {
        const wrap = document.createElement("div");
        wrap.style.display = "contents";
        if (node.kind === "post") {
            wrap.append(this.nameSection(node));
            return wrap;
        }
        if (modeOf(this.scene?.mode).flatEdit && (node.kind === "image" || node.kind === "sheet" || node.kind === "text")) {
            wrap.append(this.nameSection(node), ...(node.kind === "image" || node.kind === "text" ? [this.flatPlacement(node)] : []));
            return wrap;
        }
        wrap.append(this.nameSection(node), this.transformVectors(node.id, node.position, node.rotation, node.scale));
        return wrap;
    }

    private flatPlacement(node: SceneNode): HTMLElement {
        return section(
            "在背景上",
            hint(node.kind === "text"
                ? "0 到 1，按整张背景计算。拖文字移动，八个方块改文字框，字会在框里重排。上方圆点旋转。"
                : "0 到 1，按整张背景计算。拖图片移动，八个方块改大小，上方圆点旋转。"),
            this.pairFields(node.id, "中心", "position", "左右", "x", node.position.x, "上下", "y", node.position.y),
            this.pairFields(node.id, "大小", "scale", "宽", "x", node.scale.x, "高", "y", node.scale.y),
            labeled("旋转", this.numberInput(node.id, "rotation", "z", node.rotation.z, true, "1")),
        );
    }

    private pairFields(id: string, label: string, part: TransformPart, aName: string, a: Axis, aValue: number, bName: string, b: Axis, bValue: number): HTMLElement {
        const row = document.createElement("div");
        row.className = "lse-vec";
        const name = document.createElement("span");
        name.textContent = label;
        const left = document.createElement("label");
        left.className = `lse-axis ${a}`;
        const leftMark = document.createElement("i");
        leftMark.textContent = aName;
        left.append(leftMark, this.numberInput(id, part, a, aValue, false, "0.01"));
        const right = document.createElement("label");
        right.className = `lse-axis ${b}`;
        const rightMark = document.createElement("i");
        rightMark.textContent = bName;
        right.append(rightMark, this.numberInput(id, part, b, bValue, false, "0.01"));
        row.append(name, left, right);
        return row;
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
        if (node.kind === "post") {
            return section(
                "后处理",
                hint("uScene 是当前画面。播放时连角色和名字一起染。背景模式编辑时染的是整张背景，角色还没画上。最后一行写 linearToOutputTexel。"),
                this.shaderCode(node.shader ?? "", (text) => this.actions.setShader(node.id, text), { label: "填入示例", text: POST_FRAGMENT }),
                this.shaderParams(node.shader ?? "", reservedFor(node.kind), () => node.maps ?? [], (maps) => this.actions.setShaderMaps(node.id, maps)),
            );
        }
        if (node.kind === "mesh") return section("基本体", ...this.meshFields(node));
        if (node.kind === "light") return section("灯光", ...this.lightFields(node));
        if (node.kind === "text") {
            const fields = [...this.textFields(node)];
            if (!modeOf(this.scene?.mode).flatEdit) fields.push(this.facingField(node));
            return section("文字", ...fields);
        }
        const fields: HTMLElement[] = [];
        if (node.kind === "model") {
            const url = input("模型网址");
            url.value = node.url;
            url.onchange = () => this.actions.setUrl(node.id, url.value.trim());
            fields.push(labeled("网址", url));
        } else {
            fields.push(this.imageSlot(node.url, (url) => this.actions.setUrl(node.id, url), node.kind === "skybox" ? "添加全景图" : node.kind === "sheet" || isRoomKind(node.kind) ? "添加背景图" : "添加图片", "点击更换"));
        }
        if (isRoomKind(node.kind)) fields.push(...this.roomFields(node), ...this.surfaceFields(node));
        else if (node.kind === "skybox") fields.push(hint("全景图绕旋转的 Y 轴转动。"));
        else if (node.kind === "sheet") {
            fields.push(hint("按原版背景的铺法画在左侧。角色仍是横排。自定义 Shader 和房间背景同一套，直接采 vUv。"));
            fields.push(...this.surfaceFields(node));
        } else if (node.kind === "image" && modeOf(this.scene?.mode).flatEdit) fields.push(hint("画在整张背景上，播放时压在角色下面。"), ...this.surfaceFields(node));
        else if (node.kind === "image") fields.push(this.facingField(node), ...this.objectFields(node), ...this.surfaceFields(node));
        else fields.push(...this.objectFields(node), ...this.surfaceFields(node));
        return section(KIND_LABEL[node.kind], ...fields);
    }

    private facingField(node: SceneNode): HTMLElement {
        const fixed = modeOf(this.scene?.mode).imageFacing === "billboard";
        const shown = fixed && node.facing !== "plane" ? "camera" : node.facing;
        const select = fixed
            ? choice({ plane: "面片", camera: "面向相机" } as Record<"plane" | "camera", string>, shown === "upright" ? "camera" : shown)
            : choice({ plane: "面片", camera: "始终面向相机", upright: "始终水平面向相机" }, node.facing);
        select.onchange = () => this.actions.setFacing(node.id, select.value as ImageFacing);
        const box = document.createElement("div");
        box.className = "lse-facing";
        box.append(
            labeled("朝向", select),
            hint(fixed
                ? "面片用上面的旋转。面向相机和房间里的人一样，正对画面，不跟着自己的位置转。铺在地上的图不转向。"
                : "面片用上面的旋转。始终面向相机会连同上下一起转。水平面向只左右转，图片仍然立着。铺在地上的图不转向。"),
        );
        return box;
    }

    private textFields(node: SceneNode): HTMLElement[] {
        const look = normalizeTextLook(node.textStyle ?? defaultTextLook());
        const area = document.createElement("textarea");
        area.className = "lse-text";
        area.placeholder = "输入文字";
        area.value = look.text;
        const count = hint(`${Array.from(area.value).length} / ${MAX_TEXT}`);
        const font = choice(TEXT_FONT_LABEL, look.font);
        const color = colorInput(look.color);
        const align = choice({ left: "居左", center: "居中", right: "居右" }, look.align);
        const bold = document.createElement("input");
        bold.type = "checkbox";
        bold.checked = look.bold;
        const italic = document.createElement("input");
        italic.type = "checkbox";
        italic.checked = look.italic;
        const strokeOn = document.createElement("input");
        strokeOn.type = "checkbox";
        strokeOn.checked = look.stroke !== "";
        const stroke = colorInput(look.stroke || "#000000");
        stroke.disabled = !strokeOn.checked;
        const publish = (): void => {
            const next = cleanText(area.value);
            if (area.value !== next) {
                const pos = area.selectionStart ?? next.length;
                area.value = next;
                area.selectionStart = area.selectionEnd = Math.min(pos, next.length);
            }
            count.textContent = `${Array.from(area.value).length} / ${MAX_TEXT}`;
            stroke.disabled = !strokeOn.checked;
            this.actions.setTextLook(node.id, {
                text: area.value,
                font: font.value as TextFont,
                color: color.value,
                align: align.value as TextAlign,
                bold: bold.checked,
                italic: italic.checked,
                stroke: strokeOn.checked ? stroke.value : "",
            });
        };
        area.oninput = publish;
        font.onchange = publish;
        color.onchange = publish;
        align.onchange = publish;
        bold.onchange = publish;
        italic.onchange = publish;
        strokeOn.onchange = publish;
        stroke.onchange = publish;
        const styleRow = document.createElement("div");
        styleRow.className = "lse-seg";
        styleRow.append(checkLabel("粗体", bold), checkLabel("斜体", italic));
        return [
            area,
            count,
            labeled("字体", font),
            labeled("颜色", color),
            labeled("对齐", align),
            styleRow,
            checkLabel("描边", strokeOn),
            labeled("描边颜色", stroke),
            hint(modeOf(this.scene?.mode).flatEdit
                ? "字体和原作图形设置是同一套。对齐、颜色和描边按衣服上的动态文字来画，先填字色再描边。粗体和斜体加在这个字体上。字在框里自动换行，放不下就缩小。"
                : "字体和原作图形设置是同一套。对齐、颜色和描边按衣服上的动态文字来画，先填字色再描边。缩放的宽和高会改文字框，字跟着重排。"),
        ];
    }

    private meshFields(node: SceneNode): HTMLElement[] {
        const shape = choice(SHAPE_LABEL, node.shape ?? "box");
        shape.onchange = () => this.actions.setShape(node.id, shape.value as MeshShape);
        return [
            labeled("形状", shape),
            ...this.objectFields(node),
            this.imageSlot(node.url, (url) => this.actions.setUrl(node.id, url), "添加贴图", "可以留空。没有贴图时用颜色。", true),
            ...this.surfaceFields(node),
        ];
    }

    private materialMode(node: SceneNode): MaterialType {
        return node.materialType === "pbr" || node.materialType === "shader" ? node.materialType : "image";
    }

    private surfaceFields(node: SceneNode): HTMLElement[] {
        const type = this.materialMode(node);
        const select = choice({ image: "图片", pbr: "PBR", shader: "自定义Shader" }, type);
        select.onchange = () => this.actions.setMaterialType(node.id, select.value as MaterialType);
        const fields: HTMLElement[] = [labeled("材质", select)];
        if (type === "shader") {
            const room = node.kind === "fixedRoom" || node.kind === "sheet";
            fields.push(
                this.shaderCode(
                    node.shader ?? "",
                    (text) => this.actions.setShader(node.id, text),
                    room ? { label: "恢复默认", text: BACKDROP_FRAGMENT } : { label: "填入示例", text: OBJECT_SAMPLE },
                ),
                this.shaderParams(node.shader ?? "", reservedFor(node.kind), () => node.maps ?? [], (maps) => this.actions.setShaderMaps(node.id, maps)),
            );
            return fields;
        }
        if (node.kind === "mesh" || node.kind === "image") fields.push(...this.materialFields(node, type === "pbr"));
        else if (node.kind === "model") fields.push(hint(type === "pbr" ? "使用模型文件里的材质，并参与灯光。" : "只保留模型的贴图和颜色，不受灯光影响。"));
        else fields.push(hint(type === "pbr" ? "这张背景图按 PBR 受光。场景里没有灯时会发暗。" : "只显示这张背景图，不受灯光影响。"));
        return fields;
    }

    private materialFields(node: SceneNode, pbr: boolean): HTMLElement[] {
        const material = node.material ?? { color: node.kind === "image" ? "#ffffff" : "#d9d3c7", roughness: node.kind === "image" ? 1 : 0.6, metalness: 0, emissive: "#000000" };
        const color = colorInput(material.color);
        const emissive = colorInput(material.emissive);
        const roughness = rangeInput(material.roughness);
        const metalness = rangeInput(material.metalness);
        const publish = () => this.actions.setMaterial(node.id, {
            color: color.value,
            roughness: pbr ? Number(roughness.value) : material.roughness,
            metalness: pbr ? Number(metalness.value) : material.metalness,
            emissive: pbr ? emissive.value : material.emissive,
        });
        color.onchange = publish;
        const fields = [labeled(node.kind === "image" || node.url ? "染色" : "颜色", color)];
        if (!pbr) {
            fields.push(hint("只显示颜色和贴图，不受灯光影响。"));
            return fields;
        }
        emissive.onchange = publish;
        roughness.oninput = publish;
        metalness.oninput = publish;
        fields.push(
            labeled("粗糙度", roughness),
            labeled("金属度", metalness),
            labeled("自发光", emissive),
            hint("按粗糙度、金属度和灯光计算。场景里没有灯时会发暗。"),
        );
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
        const count = node.blocks?.length ?? 0;
        const fields = [
            button(node.kind === "fixedRoom" ? "重新配置房间背景" : "重新配置房间盒", () => this.actions.reconfigureRoom(node.id)),
            hint(node.kind === "fixedRoom"
                ? (count
                    ? `地面、房间大小和禁行都在重新配置里。当前 ${count} 块禁行。`
                    : "地面四角、房间大小和禁行都在重新配置里。背景图按原比例显示。")
                : "四个点标的是远处墙面。近边是开口。"),
        ];
        if (node.kind === "fixedRoom") fields.push(...this.farFields(node));
        return fields;
    }

    private farFields(node: SceneNode): HTMLElement[] {
        const distance = document.createElement("input");
        distance.type = "number";
        distance.min = String(FAR_DISTANCE_MIN);
        distance.max = String(FAR_DISTANCE_MAX);
        distance.step = "1";
        distance.value = String(clampFarDistance(node.farDistance ?? DEFAULT_FAR_DISTANCE));
        distance.onchange = () => this.actions.setFarDistance(node.id, Number(distance.value));
        return [
            this.imageSlot(node.farUrl ?? "", (url) => this.actions.setFar(node.id, url), "添加远景", "窗户透明的地方露出这一层"),
            labeled("距离", distance),
            hint("距离是这层景物离相机有多远，单位米。相机停在原地，着色器用机位到房间焦点的距离去除这个数。人走路只挪画面，不改变这个比。地面那张图仍然整段跟着人。图要比窗口宽出一圈。"),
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

    private numberInput(id: string, part: TransformPart, axis: Axis, value: number, degrees: boolean, step = "0.1"): HTMLInputElement {
        const el = document.createElement("input");
        el.type = "number";
        el.step = step;
        el.autocomplete = "off";
        el.value = formatNum(degrees ? value * 180 / Math.PI : value);
        el.title = axis.toUpperCase();
        const commit = (): void => {
            const next = liveNumber(el.value, false);
            if (next == null) return;
            this.actions.setTransform(id, part, axis, degrees ? next * Math.PI / 180 : next);
        };
        el.oninput = commit;
        el.onchange = commit;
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

function textureWrap(list: { url: string; wrap: WrapMode }[] | undefined, url: string): WrapMode {
    return list?.find((item) => sameAsset(item.url, url))?.wrap ?? "repeat";
}

function textDetail(node: SceneNode): string {
    const line = (node.textStyle?.text ?? "").split("\n").map((item) => item.trim()).find(Boolean) ?? "";
    const chars = Array.from(line);
    return chars.length ? chars.slice(0, 16).join("") : "空";
}

function checkLabel(text: string, box: HTMLInputElement): HTMLElement {
    const label = document.createElement("label");
    label.className = "lse-check";
    const name = document.createElement("span");
    name.textContent = text;
    label.append(box, name);
    return label;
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

let confirmOpen: { close: () => void } | null = null;

function dismissConfirm(): void {
    confirmOpen?.close();
}

function askDeleteScene(onConfirm: () => void): void {
    dismissConfirm();
    const back = document.createElement("div");
    back.className = "lse-confirm-back";
    const box = document.createElement("div");
    box.className = "lse-confirm";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    const title = document.createElement("h2");
    title.textContent = "删除场景";
    const note = document.createElement("p");
    note.textContent = "会清掉插件写在这个房间里的场景数据，然后回到横排。";
    const row = document.createElement("div");
    row.className = "lse-confirm-row";
    const close = (): void => {
        back.remove();
        document.removeEventListener("keydown", onKey);
        if (confirmOpen?.close === close) confirmOpen = null;
    };
    const onKey = (event: KeyboardEvent): void => {
        if (event.key === "Escape") close();
    };
    const cancel = button("取消", close);
    const ok = button("删除", () => {
        close();
        onConfirm();
    }, "danger");
    ok.classList.add("lse-confirm-danger");
    row.append(cancel, ok);
    box.append(title, note, row);
    back.append(box);
    back.addEventListener("pointerdown", (event) => {
        if (event.target === back) close();
    });
    document.addEventListener("keydown", onKey);
    document.body.append(back);
    confirmOpen = { close };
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

/** 正在输入的半截数字先不提交，避免把画面打成 0。 */
function liveNumber(text: string, integer: boolean): number | null {
    const raw = text.trim();
    if (!/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return null;
    return integer ? Math.round(parsed) : parsed;
}

function declSig(source: string, reserved: ReadonlySet<string>): string {
    return shaderDecls(source, reserved).map((decl) => `${decl.kind}:${decl.name}:${decl.label}:${decl.min ?? ""}:${decl.max ?? ""}`).join(",");
}

function numberRow(decl: ShaderDecl, current: number, commit: () => void): { box: HTMLElement; field: HTMLInputElement } {
    const field = document.createElement("input");
    field.type = "number";
    field.step = decl.kind === "int" ? "1" : "any";
    field.value = String(current);
    field.oninput = commit;
    field.onchange = commit;
    const ranged = decl.min != null && decl.max != null;
    if (!ranged) return { box: field, field };
    const min = decl.min ?? 0;
    const max = decl.max ?? 1;
    const bar = document.createElement("input");
    bar.type = "range";
    bar.min = String(min);
    bar.max = String(max);
    bar.step = decl.kind === "int" ? "1" : String((max - min) / 1000);
    bar.value = String(Math.min(max, Math.max(min, current)));
    const pull = (raw: number): number => decl.kind === "int" ? Math.round(raw) : raw;
    bar.oninput = () => {
        field.value = String(pull(Number(bar.value)));
        commit();
    };
    field.oninput = () => {
        const parsed = Number(field.value);
        if (!Number.isFinite(parsed)) return;
        bar.value = String(Math.min(max, Math.max(min, parsed)));
    };
    const box = document.createElement("div");
    box.className = "lse-num";
    box.append(field, bar);
    return { box, field };
}

function urlSig(params: ShaderParam[] | undefined): string {
    return (params ?? []).map((item) => `${item.name}:${item.url ?? ""}`).join(",");
}

function storedParam(decl: ShaderDecl, param: ShaderParam | undefined): ShaderParam[] {
    if (!param) return [];
    if (decl.kind === "sampler2D") {
        const url = param.url?.trim() ?? "";
        return url ? [{ name: decl.name, url }] : [];
    }
    if (decl.kind === "vec3" || decl.kind === "vec4") {
        const color = param.color?.toLowerCase() ?? "";
        if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(color)) return [];
        return [{ name: decl.name, color: decl.kind === "vec4" && color.length === 7 ? `${color}ff` : color }];
    }
    const count = decl.kind === "vec2" ? 2 : 1;
    const value = Array.from({ length: count }, (_, index) => {
        const entry = param.value?.[index];
        return typeof entry === "number" && Number.isFinite(entry) ? entry : 0;
    });
    if (value.every((entry) => entry === 0)) return [];
    return [{ name: decl.name, value }];
}

function alphaOf(color: string | undefined): number {
    if (!color || !/^#[0-9a-fA-F]{8}$/.test(color)) return 1;
    return parseInt(color.slice(7, 9), 16) / 255;
}

function alphaHex(alpha: number): string {
    const byte = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
    return byte.toString(16).padStart(2, "0");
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
