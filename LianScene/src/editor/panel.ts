import { sceneText } from "../document/codec";
import { descendantOf } from "../document/nodes";
import { roomUpdateBytes } from "../sync/packet";
import { BACKDROP_FRAGMENT } from "../scene/roomBox";
import { clampFarDistance, DEFAULT_FAR_DISTANCE, FAR_DISTANCE_MAX, FAR_DISTANCE_MIN, isEntityKind, isRoomKind, MAX_ENV_SHADER, MAX_ROOM_PACKET_BYTES, type AssetKind, type ImageFacing, type LightType, type MaterialType, type MeshMaterial, type MeshShape, type NodeKind, type NodeRole, type RoomBook, type SceneAsset, type SceneData, type SceneMode, type SceneNode, type SceneSlot, type ScriptParam, type ShaderParam, type TextAlign, type TextFont, type TextLook, type Vec3, type WrapMode } from "../types";
import { nextNodeName } from "../document/nodes";
import { onlineAsset } from "../assetUrl";
import { addTrustedHost, previewUrl, trustDomain } from "../sync/hostTrust";
import { askTrust } from "./trustDialog";
import { dismissPicker, imageCaption, pickImage, type ImageRef } from "./picker";
import { assetCaption, assetSlot, dismissAssetPicker, findAsset, libraryScripts, libraryShaders, nextAssetName, pickModel, pickScript, pickShader, shaderCaption, type ShaderPickOptions } from "./assetPicker";
import { scriptDecls, type ScriptDecl } from "../document/scripts";
import { openScriptGuide } from "./scriptGuide";
import type { ShaderProfile } from "./shaderCheck";
import { canAdd, MODE_ORDER, modeOf, MODES } from "../scene/modes";
import { ENV_RESERVED, reservedFor, shaderDecls, type ShaderDecl } from "../scene/shaderPlate";
import { cleanText, defaultTextLook, MAX_TEXT, normalizeTextLook, TEXT_FONT_LABEL } from "../scene/textPlate";
import { openShaderGuide } from "./shaderGuide";
import { dismissSceneTransfer, openSceneTransfer } from "./transfer";
import { kindLabel, lightLabels, roleLabels, shapeLabels, t, type MessageKey } from "../locale";
import { postFragment } from "../scene/postPass";

export const SPAWN_ID = "__spawn";
const LIST_ROOT = "__list";

type Axis = "x" | "y" | "z";
type TransformPart = "position" | "rotation" | "scale";
const ADD_KIND_IDS = ["image", "text", "post", "model", "roomBox", "fixedRoom", "skybox", "mesh", "light"] as const;
type AddKind = (typeof ADD_KIND_IDS)[number];
const ADD_NOTE: Record<AddKind, MessageKey> = {
    image: "add.image",
    text: "add.text",
    post: "add.post",
    model: "add.model",
    roomBox: "add.roomBox",
    fixedRoom: "add.fixedRoom",
    skybox: "add.skybox",
    mesh: "add.mesh",
    light: "add.light",
};
const ASSET_TAB: Record<AssetKind, MessageKey> = {
    image: "ui.assetImage",
    model: "ui.assetModel",
    shader: "ui.assetShader",
    script: "ui.assetScript",
};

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
    addSheet(url: string): void;
    setShader(id: string, source: string): void;
    setShaderUrl(id: string, url: string): void;
    bindNodeShader(id: string, url: string, source: string, name?: string): void;
    bindEnvShader(url: string, source: string, name?: string): void;
    setShaderMaps(id: string, maps: ShaderParam[]): void;
    bindNodeScript(id: string, url: string, source: string, name?: string): void;
    setScriptMaps(id: string, maps: ScriptParam[]): void;
    setAssetScript(id: string, source: string): void;
    setAssetScriptUrl(id: string, url: string): void;
    addText(text: string): void;
    addPost(): void;
    setTextLook(id: string, look: TextLook): void;
    undo(): void;
    redo(): void;
    retryAsset(url: string): void;
    deleteAsset(url: string): void;
    assetRefs(url: string): string[];
}

export interface EditorAsset {
    url: string;
    label: string;
    state: "loading" | "ready" | "failed" | "blocked";
}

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
.lse-head-left{display:flex;align-items:center;gap:6px;justify-self:start;min-width:0}
.lse-head-left .lse-btn{padding:4px 8px}
.lse-usage{margin-left:8px;letter-spacing:0;font-weight:550;color:#c8c2b8}
.lse-usage.over{color:#ff7a7a}
.lse-head-center{display:flex;justify-content:center;align-items:center}
.lse-head-actions{display:flex;gap:6px;justify-self:end}
.lse-confirm-back{position:fixed;inset:0;z-index:110000;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.55)}
.lse-confirm{width:min(420px,100%);display:flex;flex-direction:column;gap:12px;padding:16px;background:#16161a;border:1px solid rgba(255,255,255,.08);border-radius:14px;box-shadow:0 24px 64px rgba(0,0,0,.45);color:#ece8e1}
.lse-confirm-list{margin:0;padding:0 0 0 18px;max-height:220px;overflow:auto;color:#c8c2b8}
.lse-confirm h2{margin:0;font-size:14px;font-weight:650}
.lse-confirm p{margin:0;color:#c8c2b8}
.lse-confirm-row{display:flex;justify-content:flex-end;gap:8px}
.lse-confirm-danger{color:#ff7a7a;font-weight:650}
.lse-btn{border:1px solid rgba(255,255,255,.18);border-radius:7px;padding:5px 10px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.lse-btn:hover{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.28)}
.lse-btn-primary{background:#e7b15a;color:#241c10;font-weight:650;border-color:transparent}
.lse-btn-primary:hover{background:#f0c27a;border-color:transparent}
.lse-btn.on{background:#7ee0d6;color:#102422;border-color:transparent}
.lse-btn-danger{color:#f0b4ae;padding:2px 7px;border-color:rgba(240,180,174,.35)}
.lse-btn-danger:hover{background:rgba(220,80,70,.18);border-color:rgba(240,180,174,.55)}
.lse-body{display:none;min-height:0;flex:1}
.lse-on .lse-body{display:flex}
.lse-list-col{width:232px;min-width:232px;display:flex;flex-direction:column;gap:8px;padding:10px;border-right:1px solid rgba(255,255,255,.06);background:#131316}
.lse-list{overflow:auto;flex:1;min-height:120px;max-height:calc(100vh - 180px);display:flex;flex-direction:column}
.lse-assets{display:none;flex-direction:column;gap:2px;max-height:148px;overflow:auto;padding-top:6px;border-top:1px solid rgba(255,255,255,.06)}
.lse-assets.on{display:flex}
.lse-assets-title{color:#a8a39a;font-size:12px}
.lse-asset{display:flex;align-items:center;gap:6px;padding:3px 0}
.lse-asset-name{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lse-asset-state{flex:0 0 auto;color:#9a958c;font-size:12px}
.lse-asset.bad .lse-asset-state{color:#ff7a7a}
.lse-retry,.lse-drop{flex:0 0 auto;padding:2px 6px;border:1px solid rgba(255,255,255,.16);border-radius:5px;font:12px/1.4 inherit;cursor:pointer}
.lse-retry{background:#c43838;color:#fff;border-color:transparent}
.lse-drop{background:#3a3a44;color:#ece8e1}
.lse-inspector{flex:1;min-width:0;overflow:auto;max-height:calc(100vh - 148px);display:flex;flex-direction:column;gap:8px;padding:8px}
.lse-status{min-height:18px;padding:6px 12px 8px;color:#a8a39a;font-size:12px}
.lse-status:empty{display:none}
.lse-add{position:relative;display:flex;gap:6px}
.lse-add>.lse-btn{flex:1;min-width:0}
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
.lse-text{width:100%;min-height:56px;resize:vertical;border:1px solid rgba(255,255,255,.16);border-radius:7px;padding:6px;background:#070709;color:#f7f4ee;caret-color:#f7f4ee;font:13px/1.45 "Segoe UI",sans-serif;white-space:pre-wrap}
.lse-stage{position:fixed;z-index:20;display:none;flex-direction:column;box-sizing:border-box;background:#101014;border:1px solid rgba(255,255,255,.16);border-radius:12px;box-shadow:0 18px 48px rgba(0,0,0,.5), inset 0 0 0 1px rgba(255,255,255,.04);overflow:hidden;color:#ece8e1;font:13px/1.4 "Segoe UI",sans-serif}
.lse-stage *{box-sizing:border-box}
.lse-stage .lse-btn{font:inherit}
.lse-stage-bar{height:40px;flex:0 0 40px;display:flex;align-items:center;gap:8px;padding:0 8px 0 6px;background:#24242b;border-bottom:1px solid rgba(255,255,255,.08);user-select:none}
.lse-stage-bar .lse-title{margin-left:auto;font-size:12px;letter-spacing:.06em}
.lse-stage-body{position:relative;flex:1;min-height:0;background:#0c0c10}
.lse-tools{display:flex;gap:4px}
.lse-tools .lse-btn{padding:4px 10px;border-radius:7px;background:rgba(255,255,255,.04)}
.lse-tools .lse-btn.on{background:#7ee0d6;color:#102422;border-color:transparent}
.lse-row-text{min-width:0;display:flex;flex-direction:row;align-items:baseline;gap:6px}
.lse-row-text b{font-size:12px;font-weight:550;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-row-text span{color:#a8a39a;font-size:10px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-empty{padding:8px 4px;color:#a8a39a}
.lse-section{display:flex;flex-direction:column;gap:6px;padding:8px;border:1px solid rgba(255,255,255,.12);border-radius:8px;background:#121216}
.lse-kicker{font-size:11px;font-weight:650;letter-spacing:.08em;color:#a8a39a}
.lse-hint{color:#a8a39a;font-size:12px}
.lse-field{display:grid;grid-template-columns:52px minmax(0,1fr);gap:6px;align-items:center}
.lse-field>span{color:#c8c2b8}
.lse input,.lse select{width:100%;border:1px solid rgba(255,255,255,.16);border-radius:7px;padding:4px 6px;background-color:#070709;color:#f7f4ee;color-scheme:dark;-webkit-text-fill-color:#f7f4ee;caret-color:#f7f4ee;font:inherit}
.lse input[type="number"]{appearance:textfield;-webkit-appearance:none;background-color:#070709}
.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]),.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):hover,.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):focus,.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):active,.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):valid,.lse input:not([type="checkbox"]):not([type="color"]):not([type="range"]):invalid,.lse select,.lse select:hover,.lse select:focus,.lse select:active{background-color:#070709 !important;color:#f7f4ee !important;-webkit-text-fill-color:#f7f4ee !important;caret-color:#f7f4ee;box-shadow:0 0 0 1000px #070709 inset !important;-webkit-box-shadow:0 0 0 1000px #070709 inset !important}
.lse input:focus,.lse select:focus{outline:2px solid rgba(231,177,90,.45);border-color:transparent}
.lse input:-webkit-autofill,.lse input:-webkit-autofill:hover,.lse input:-webkit-autofill:focus,.lse input:-webkit-autofill:active,.lse input:autofill{background-color:#070709 !important;color:#f7f4ee !important;-webkit-text-fill-color:#f7f4ee !important;caret-color:#f7f4ee;box-shadow:0 0 0 1000px #070709 inset !important;-webkit-box-shadow:0 0 0 1000px #070709 inset !important;transition:background-color 99999s ease-out 0s}
.lse-vec{display:grid;grid-template-columns:36px repeat(3,minmax(0,1fr));gap:4px;align-items:center}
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
.lse-slot-main{flex:1;min-width:0;display:flex;align-items:center;gap:8px;padding:6px;border:1px dashed rgba(255,255,255,.2);border-radius:8px;background:#101013;color:inherit;font:inherit;text-align:left;cursor:pointer}
.lse-slot-main:hover,.lse-slot-main:focus{border-color:rgba(231,177,90,.8);outline:none}
.lse-slot-main.has{border-style:solid;border-color:rgba(255,255,255,.12)}
.lse-slot-frame{width:52px;height:52px;flex:0 0 auto;border-radius:6px;display:grid;place-items:center;background:#0c0c10;overflow:hidden;color:#a8a39a;font-size:22px;line-height:1}
.lse-slot-frame img{width:100%;height:100%;object-fit:contain}
.lse-slot-meta{min-width:0;display:flex;flex-direction:column;gap:2px}
.lse-slot-meta b{font-size:13px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-slot-meta small{color:#a8a39a;font-size:12px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-slot-clear{align-self:center;flex:0 0 auto;width:28px;height:28px;padding:0}
.lse-slot-trust{align-self:center;flex:0 0 auto;padding:4px 8px}
.lse-facing{display:flex;flex-direction:column;gap:6px}
.lse-map{display:flex;flex-direction:column;gap:8px;padding:8px;border:1px solid rgba(255,255,255,.08);border-radius:8px}
.lse-param{display:grid;grid-template-columns:minmax(52px,.7fr) minmax(64px,.8fr) minmax(0,1.6fr);gap:8px;align-items:center}
.lse-param-alias,.lse-param-name{min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.lse-param-alias{font-weight:650}
.lse-param-name{color:#a8a39a;font:12px/1.3 ui-monospace,Consolas,monospace}
.lse-param-ctrl{min-width:0;display:flex;align-items:center;gap:8px}
.lse-param-ctrl>*{min-width:0;flex:1}
.lse-param .lse-slot-frame{width:36px;height:36px;font-size:18px}
.lse-param .lse-slot-main{padding:4px}
.lse-param .lse-facing{gap:6px}
.lse-num{display:grid;grid-template-columns:88px minmax(0,1fr);gap:8px;align-items:center}
.lse-num input[type=range]{padding:0}
.lse-map-head{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:8px;align-items:center}
.lse-code{width:100%;min-height:220px;resize:vertical;border:1px solid rgba(255,255,255,.16);border-radius:7px;padding:8px;background:#070709;color:#f7f4ee;caret-color:#f7f4ee;font:12px/1.45 ui-monospace,Consolas,monospace;white-space:pre;overflow:auto}
.lse-code:focus{outline:2px solid rgba(231,177,90,.45);border-color:transparent}
.lse-code-sample{margin:0;padding:8px;border-radius:7px;background:#070709;color:#d9d3c7;font:12px/1.45 ui-monospace,Consolas,monospace;white-space:pre-wrap;overflow:auto}
.lse-locked .lse-inspector input,.lse-locked .lse-inspector select,.lse-locked .lse-inspector textarea,.lse-locked .lse-inspector .lse-btn,.lse-locked .lse-inspector .lse-slot-main,.lse-locked .lse-inspector .lse-choice,.lse-locked .lse-inspector .lse-check{opacity:.48;color:#9a958c;-webkit-text-fill-color:#9a958c;cursor:not-allowed}
.lse-locked .lse-inspector .lse-keep,.lse-locked .lse-inspector .lse-keep *{opacity:1;color:inherit;-webkit-text-fill-color:inherit;cursor:pointer}
.lse-locked .lse-add>.lse-btn-primary{opacity:.48;cursor:not-allowed}
.lse-locked .lse-row .lse-btn-danger{opacity:.48}
.lse-lib{position:fixed;z-index:100001;display:none;flex-direction:column;width:min(460px,calc(100vw - 24px));height:min(640px,calc(100vh - 24px));box-sizing:border-box;background:#16161a;color:#ece8e1;border:1px solid rgba(255,255,255,.08);border-radius:12px;box-shadow:0 16px 40px rgba(0,0,0,.35);font:13px/1.4 "Segoe UI",sans-serif;overflow:hidden}
.lse-lib *{box-sizing:border-box}
.lse-lib input,.lse-lib select,.lse-lib textarea{width:100%;border:1px solid rgba(255,255,255,.16);border-radius:7px;padding:6px 8px;background-color:#070709;color:#f7f4ee;color-scheme:dark;-webkit-text-fill-color:#f7f4ee;caret-color:#f7f4ee;font:inherit}
.lse-lib input:not([type="checkbox"]):not([type="color"]):not([type="range"]),.lse-lib input:not([type="checkbox"]):not([type="color"]):not([type="range"]):hover,.lse-lib input:not([type="checkbox"]):not([type="color"]):not([type="range"]):focus,.lse-lib select,.lse-lib select:hover,.lse-lib select:focus,.lse-lib textarea,.lse-lib textarea:hover,.lse-lib textarea:focus{background-color:#070709 !important;color:#f7f4ee !important;-webkit-text-fill-color:#f7f4ee !important;caret-color:#f7f4ee;box-shadow:0 0 0 1000px #070709 inset !important;-webkit-box-shadow:0 0 0 1000px #070709 inset !important}
.lse-lib input:focus,.lse-lib select:focus,.lse-lib textarea:focus{outline:2px solid rgba(231,177,90,.45);border-color:transparent}
.lse-lib.on{display:flex}
.lse-lib-bar{height:40px;flex:0 0 40px;display:flex;align-items:center;gap:6px;padding:0 8px;background:#1d1d22;border-bottom:1px solid rgba(255,255,255,.06);cursor:grab;user-select:none;touch-action:none}
.lse-lib-bar:active{cursor:grabbing}
.lse-lib-tabs{display:flex;gap:4px}
.lse-lib-tabs .lse-btn{padding:4px 8px}
.lse-lib-tabs .lse-btn.on{background:#7ee0d6;color:#102422;border-color:transparent}
.lse-lib-title{margin-left:auto;font-size:12px;letter-spacing:.06em;color:#a8a39a}
.lse-lib-body{flex:1;min-height:0;overflow:auto;padding:10px;display:grid;grid-template-columns:repeat(auto-fill,minmax(112px,1fr));gap:8px;align-content:start}
.lse-lib-card{display:flex;flex-direction:column;gap:6px;padding:8px;border:1px solid rgba(255,255,255,.08);border-radius:8px;background:#101013;min-width:0;cursor:pointer}
.lse-lib-card.on{border-color:#e7b15a;box-shadow:0 0 0 1px rgba(231,177,90,.45)}
.lse-lib-add{border-style:dashed;border-color:rgba(255,255,255,.28);background:transparent}
.lse-lib-add:hover{border-color:rgba(126,224,214,.7)}
.lse-lib-add .lse-lib-frame{background:transparent;color:#c8c2b8;font-size:32px;line-height:1}
.lse-lib-kinds{display:flex;flex-direction:column;gap:6px}
.lse-lib-detail{flex:0 0 auto;max-height:46%;overflow:auto;padding:10px;border-top:1px solid rgba(255,255,255,.06);display:flex;flex-direction:column;gap:8px}
.lse-lib-actions{display:flex;gap:6px;align-items:center}
.lse-lib-drop{margin-left:auto}
.lse-lib-frame{height:84px;border-radius:6px;display:grid;place-items:center;background:#0c0c10;overflow:hidden;color:#a8a39a;font-size:12px}
.lse-lib-frame img{width:100%;height:100%;object-fit:contain}
.lse-lib-frame pre{margin:0;padding:6px;width:100%;height:100%;overflow:hidden;color:#d9d3c7;font:10px/1.35 ui-monospace,Consolas,monospace;white-space:pre-wrap}
.lse-lib-card b{font-size:12px;font-weight:650;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-lib-card small{color:#a8a39a;font-size:11px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-lib-empty{grid-column:1/-1;color:#a8a39a;padding:12px 4px}
.lse-resize{position:absolute;right:0;bottom:0;width:16px;height:16px;cursor:nwse-resize;z-index:4;touch-action:none}
.lse-resize::after{content:"";position:absolute;right:4px;bottom:4px;width:8px;height:8px;border-right:2px solid rgba(255,255,255,.38);border-bottom:2px solid rgba(255,255,255,.38)}
.lse-source{display:flex;gap:6px}
.lse-source .lse-btn{flex:1}
.lse-source .lse-btn.on{background:#7ee0d6;color:#102422;border-color:transparent}
`;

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
    private readonly libraryBtn = document.createElement("button");
    private readonly library = document.createElement("div");
    private readonly libraryBar = document.createElement("div");
    private readonly libraryTabs = document.createElement("div");
    private readonly libraryTitle = document.createElement("span");
    private readonly libraryBody = document.createElement("div");
    private readonly libraryDetail = document.createElement("div");
    private libraryOpen = false;
    private libraryKind: AssetKind | "all" = "all";
    private librarySelected: string | null = null;
    private libraryKey = "";
    private libraryDetailKey = "";
    private readonly libraryTabButtons = new Map<AssetKind | "all", HTMLButtonElement>();
    private readonly transfer = document.createElement("button");
    private readonly removeScene = document.createElement("button");
    private readonly stageTitle = document.createElement("span");
    private readonly editorBody = document.createElement("div");
    private readonly list = document.createElement("div");
    private readonly assets = document.createElement("div");
    private assetKey = "";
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
    private book: RoomBook | null = null;
    private currentId: string | null = null;
    private locked = false;
    private usageDirty = true;
    private usageDue = 0;

    constructor(private readonly actions: EditorActions) {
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
        this.moreMenu.append(this.transfer, this.removeScene);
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
        this.libraryBtn.onclick = () => this.toggleLibrary();
        const headLeft = document.createElement("div");
        headLeft.className = "lse-head-left";
        headLeft.append(this.title, this.libraryBtn, this.usage);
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
        listColumn.append(this.addBar(), this.list, this.assets);
        this.editorBody.className = "lse-body";
        this.editorBody.append(listColumn, this.inspector);
        this.list.className = "lse-list";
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
        this.library.className = "lse-lib";
        this.libraryBar.className = "lse-lib-bar";
        this.libraryTabs.className = "lse-lib-tabs";
        this.libraryTitle.className = "lse-lib-title";
        this.libraryBody.className = "lse-lib-body";
        this.libraryDetail.className = "lse-lib-detail";
        for (const kind of ["all", "image", "model", "shader", "script"] as const) {
            const tab = button("", () => this.chooseLibraryKind(kind));
            this.libraryTabButtons.set(kind, tab);
            this.libraryTabs.append(tab);
        }
        this.libraryBar.append(this.libraryTabs, this.libraryTitle);
        this.library.append(this.libraryBar, this.libraryBody, this.libraryDetail, this.resizeHandle(this.library, 320, 280));
        this.paintChrome();
        this.bindWindowDrag(head, this.root);
        this.bindWindowDrag(this.libraryBar, this.library);
        document.body.append(this.root, this.stage, this.library);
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
        this.inspector.addEventListener("pointerdown", (event) => this.blockLockedEdit(event), true);
        this.inspector.addEventListener("focusin", (event) => this.blockLockedEdit(event), true);
        document.addEventListener("pointermove", (event) => this.onDragMove(event));
        document.addEventListener("pointerup", (event) => this.onDragEnd(event));
    }

    /** 标题栏这些字只建一次。打开编辑时按当前语言再写一遍。 */
    private paintChrome(): void {
        this.more.title = t("ui.more");
        this.save.textContent = t("ui.save");
        this.undoBtn.textContent = t("ui.undo");
        this.redoBtn.textContent = t("ui.redo");
        this.transfer.textContent = t("ui.transfer");
        this.removeScene.textContent = t("ui.deleteScene");
        this.titleLabel.textContent = t("ui.scene");
        if (this.addBtn) this.addBtn.textContent = t("ui.addNode");
        this.libraryBtn.textContent = t("ui.assetLibrary");
        this.libraryTitle.textContent = t("ui.assetLibrary");
        this.libraryTabButtons.get("all")!.textContent = t("ui.assetAll");
        this.libraryTabButtons.get("image")!.textContent = t("ui.assetImage");
        this.libraryTabButtons.get("model")!.textContent = t("ui.assetModel");
        this.libraryTabButtons.get("shader")!.textContent = t("ui.assetShader");
        this.libraryTabButtons.get("script")!.textContent = t("ui.assetScript");
        this.stageTitle.textContent = t("ui.preview");
        this.toolButtons.get("translate")!.textContent = t("ui.move");
        this.toolButtons.get("rotate")!.textContent = t("ui.rotate");
        this.toolButtons.get("scale")!.textContent = t("ui.scale");
    }

    setEditing(editing: boolean, admin: boolean): void {
        this.editing = editing;
        this.root.style.display = editing ? "" : "none";
        if (editing) {
            this.paintChrome();
            this.usageDirty = true;
            this.usageDue = performance.now() + 1000;
        }
        this.edit.textContent = editing ? t("ui.leaveEdit") : t("ui.edit");
        this.edit.style.display = admin ? "" : "none";
        this.save.style.display = editing ? "" : "none";
        this.more.style.display = editing ? "" : "none";
        this.libraryBtn.style.display = editing ? "" : "none";
        this.root.classList.toggle("lse-on", editing);
        if (!editing) {
            this.usage.textContent = "";
            this.usage.classList.remove("over");
            this.usageDirty = true;
            this.usageDue = 0;
            this.moreMenu.style.display = "none";
            dismissConfirm();
            this.listKey = "";
            this.inspectorKey = "";
            this.assetKey = "";
            this.assets.replaceChildren();
            this.assets.classList.remove("on");
            this.libraryOpen = false;
            this.library.classList.remove("on");
            this.libraryBtn.classList.remove("on");
            this.libraryKey = "";
            this.libraryDetailKey = "";
            this.librarySelected = null;
            this.libraryBody.replaceChildren();
            this.libraryDetail.replaceChildren();
            this.holdInspector = false;
            this.anchorReady = false;
            this.liveInputs.clear();
            this.setupStep = null;
            this.locked = false;
            this.root.classList.remove("lse-locked");
            dismissPicker();
            dismissAssetPicker();
            dismissSceneTransfer();
        }
    }

    setClassic(classic: boolean): void {
        this.classic.textContent = classic ? t("ui.showScene") : t("ui.classic");
        this.classic.style.display = this.editing ? "none" : "";
    }

    beginSetup(): void {
        this.setupStep = "mode";
        this.inspectorKey = "";
        this.holdInspector = false;
    }

    showModeStep(): void {
        this.beginSetup();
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

    private toggleLibrary(): void {
        this.libraryOpen = !this.libraryOpen;
        this.library.classList.toggle("on", this.libraryOpen);
        this.libraryBtn.classList.toggle("on", this.libraryOpen);
        if (!this.libraryOpen) return;
        if (!this.library.style.left) {
            const rect = this.root.getBoundingClientRect();
            this.library.style.left = `${Math.min(window.innerWidth - 440, rect.right + 12)}px`;
            this.library.style.top = `${rect.top}px`;
        }
        this.libraryKey = "";
        this.libraryDetailKey = "";
        this.paintLibrary();
    }

    private chooseLibraryKind(kind: AssetKind | "all"): void {
        this.libraryKind = kind;
        this.libraryKey = "";
        this.paintLibrary();
    }

    private paintLibrary(): void {
        if (!this.libraryOpen) return;
        for (const [kind, tab] of this.libraryTabButtons) tab.classList.toggle("on", kind === this.libraryKind);
        const assets = (this.scene?.assets ?? []).filter((item) => this.libraryKind === "all" || item.kind === this.libraryKind);
        if (this.librarySelected && !assets.some((item) => item.id === this.librarySelected) && !(this.scene?.assets ?? []).some((item) => item.id === this.librarySelected)) {
            this.librarySelected = null;
        }
        const key = `${this.libraryKind}|${this.librarySelected ?? ""}|${this.locked ? 1 : 0}|${assets.map((item) => `${item.id}:${item.kind}:${item.name ?? ""}:${item.url ?? ""}:${item.wrap ?? ""}:${item.source?.length ?? 0}`).join(";")}`;
        if (key !== this.libraryKey) {
            this.libraryKey = key;
            this.libraryBody.replaceChildren();
            if (!this.locked) this.libraryBody.append(this.libraryAddCard());
            if (assets.length === 0) {
                const empty = document.createElement("div");
                empty.className = "lse-lib-empty";
                empty.textContent = t("ui.assetEmpty");
                this.libraryBody.append(empty);
            } else {
                for (const asset of assets) this.libraryBody.append(this.libraryCard(asset));
            }
        }
        this.paintLibraryDetail();
    }

    private libraryCard(asset: SceneAsset): HTMLElement {
        const card = document.createElement("div");
        card.className = asset.id === this.librarySelected ? "lse-lib-card on" : "lse-lib-card";
        const frame = document.createElement("div");
        frame.className = "lse-lib-frame";
        const title = document.createElement("b");
        const note = document.createElement("small");
        if (asset.kind === "image" && asset.url) {
            const preview = previewUrl(asset.url);
            if (preview) {
                const img = document.createElement("img");
                img.alt = "";
                img.src = preview;
                frame.append(img);
            } else frame.textContent = t("dock.untrusted");
            title.textContent = assetCaption(asset, imageCaption(asset.url, []));
            note.textContent = t("ui.assetImage");
            card.title = asset.name || asset.url;
        } else if (asset.kind === "model") {
            frame.textContent = t("kind.model");
            title.textContent = assetCaption(asset, asset.url ? imageCaption(asset.url, []) : t("kind.model"));
            note.textContent = t("ui.assetModel");
            card.title = asset.name || asset.url || "";
        } else {
            const source = asset.kind === "script" ? this.scriptAssetSource(asset) : this.shaderAssetSource(asset);
            if (source) {
                const pre = document.createElement("pre");
                pre.textContent = source.slice(0, 180);
                frame.append(pre);
            } else frame.textContent = asset.kind === "script" ? t("ui.assetScript") : t("kind.post");
            title.textContent = assetCaption(asset, shaderCaption(asset.url, source));
            note.textContent = asset.kind === "script" ? t("ui.assetScript") : t("ui.assetShader");
            card.title = asset.name || asset.url || source.slice(0, 240);
        }
        card.append(frame, title, note);
        card.onclick = () => {
            this.librarySelected = asset.id;
            this.libraryKey = "";
            this.libraryDetailKey = "";
            this.paintLibrary();
        };
        return card;
    }

    private libraryAddCard(): HTMLElement {
        const card = document.createElement("div");
        card.className = "lse-lib-card lse-lib-add";
        card.title = t("ui.assetAdd");
        const frame = document.createElement("div");
        frame.className = "lse-lib-frame";
        frame.textContent = "+";
        const title = document.createElement("b");
        title.textContent = t("picker.create");
        const note = document.createElement("small");
            note.textContent = this.libraryKind === "all" ? t("ui.assetAdd") : t(ASSET_TAB[this.libraryKind]);
        card.append(frame, title, note);
        card.onclick = () => this.openLibraryCreate();
        return card;
    }

    private openLibraryCreate(): void {
        if (this.locked) {
            this.message(t("msg.urlSceneReadonly"));
            return;
        }
        if (this.libraryKind === "all") {
            this.librarySelected = null;
            this.libraryDetailKey = "";
            this.paintLibraryKindPick();
            return;
        }
        this.createLibraryAsset(this.libraryKind);
    }

    private paintLibraryKindPick(): void {
        this.libraryDetailKey = "create-kind";
        this.libraryDetail.replaceChildren();
        const wrap = document.createElement("div");
        wrap.className = "lse-lib-kinds";
        wrap.append(hint(t("ui.assetAddKind")));
        for (const kind of ["image", "model", "shader", "script"] as const) {
            wrap.append(button(t("ui.newKind", { kind: t(ASSET_TAB[kind]) }), () => this.createLibraryAsset(kind)));
        }
        this.libraryDetail.append(wrap);
    }

    private createLibraryAsset(kind: AssetKind): void {
        if (this.locked) {
            this.message(t("msg.urlSceneReadonly"));
            return;
        }
        if (kind === "image") {
            void pickImage("", this.libraryImages(), this.scene?.textures ?? [], nextAssetName(this.scene?.assets, "image"), true).then((picked) => {
                if (!picked?.url) return;
                const id = this.actions.addLibraryAsset("image", picked.url, "", picked.wrap, picked.created ? (picked.name ?? "") : "");
                this.selectLibraryAsset(id);
            });
            return;
        }
        if (kind === "model") {
            const models = (this.scene?.assets ?? []).filter((item) => item.kind === "model");
            void pickModel("", models, true).then((picked) => {
                if (!picked?.url) return;
                const id = this.actions.addLibraryAsset("model", picked.url, "", "repeat", picked.created ? (picked.name ?? "") : "");
                this.selectLibraryAsset(id);
            });
            return;
        }
        if (kind === "script") {
            void pickScript({
                library: this.scriptLibrary(),
                startCreate: true,
            }).then((picked) => {
                if (!picked) return;
                const id = this.actions.addLibraryAsset("script", picked.url ?? "", picked.source ?? "", "repeat", picked.created ? (picked.name ?? "") : "");
                this.selectLibraryAsset(id);
            });
            return;
        }
        const look = this.shaderProfile("mesh");
        void pickShader({
            library: this.shaderLibrary(),
            reserved: look.reserved,
            profile: look.profile,
            startCreate: true,
        }).then((picked) => {
            if (!picked) return;
            const id = this.actions.addLibraryAsset("shader", picked.url ?? "", picked.source ?? "", "repeat", picked.created ? (picked.name ?? "") : "");
            this.selectLibraryAsset(id);
        });
    }

    private selectLibraryAsset(id: string): void {
        if (!id) return;
        this.librarySelected = id;
        this.libraryKey = "";
        this.libraryDetailKey = "";
        this.paintLibrary();
    }

    private paintLibraryDetail(): void {
        if (this.libraryDetail.contains(document.activeElement)) return;
        if (this.libraryDetailKey === "create-kind" && !this.librarySelected) return;
        const asset = this.scene?.assets?.find((item) => item.id === this.librarySelected) ?? null;
        const source = asset?.kind === "shader" ? this.shaderAssetSource(asset) : asset?.kind === "script" ? this.scriptAssetSource(asset) : "";
        const key = asset ? `${asset.id}:${asset.kind}:${asset.name ?? ""}:${asset.url ?? ""}:${asset.wrap ?? ""}:${source.length}:${this.locked ? 1 : 0}` : "none";
        if (key === this.libraryDetailKey) return;
        this.libraryDetailKey = key;
        this.libraryDetail.replaceChildren();
        if (!asset) {
            this.libraryDetail.append(hint(t("ui.pickAsset")));
            return;
        }
        const fields: HTMLElement[] = [];
        const assetName = input(t("ui.assetName"));
        assetName.value = asset.name ?? "";
        assetName.maxLength = 24;
        assetName.readOnly = this.locked;
        assetName.onchange = () => this.actions.setAssetName(asset.id, assetName.value);
        fields.push(labeled(t("ui.assetName"), assetName));
        if (asset.kind !== "shader" && asset.kind !== "script") {
            const url = input(t("ui.url"));
            url.type = "url";
            url.value = asset.url ?? "";
            url.readOnly = this.locked;
            url.onchange = () => this.actions.setAssetUrl(asset.id, url.value);
            fields.push(labeled(t("ui.url"), url));
        }
        if (asset.kind === "image") {
            const wrap = choice({ repeat: t("wrap.repeat"), clamp: t("wrap.clamp"), mirror: t("wrap.mirror") }, asset.wrap ?? "repeat");
            wrap.disabled = this.locked;
            wrap.onchange = () => this.actions.setAssetWrap(asset.id, wrap.value as WrapMode);
            fields.push(labeled(t("ui.wrapMode"), wrap));
        }
        if (asset.kind === "shader") {
            fields.push(this.shaderCode(
                source,
                (text) => this.actions.setAssetShader(asset.id, text),
                undefined,
                asset.url ?? "",
                (url) => this.actions.setAssetShaderUrl(asset.id, url),
            ));
        }
        if (asset.kind === "script") {
            fields.push(this.scriptCode(
                source,
                (text) => this.actions.setAssetScript(asset.id, text),
                asset.url ?? "",
                (url) => this.actions.setAssetScriptUrl(asset.id, url),
            ));
        }
        const actions = document.createElement("div");
        actions.className = "lse-lib-actions";
        if (asset.url) {
            actions.append(button(t("ui.openUrl"), () => this.openAssetUrl(asset.url ?? ""), "primary"));
        }
        if (asset.url && !previewUrl(asset.url)) {
            const domain = trustDomain(asset.url);
            if (domain) {
                actions.append(button(t("dock.trust"), () => {
                    askTrust(domain, () => {
                        addTrustedHost(domain);
                        this.libraryKey = "";
                        this.libraryDetailKey = "";
                        this.paintLibrary();
                    });
                }));
            }
        }
        if (!this.locked) {
            const drop = button(t("ui.delete"), () => {
                const refs = this.actions.libraryAssetRefs(asset.id);
                askDropLibraryAsset(refs, () => {
                    this.actions.dropLibraryAsset(asset.id);
                    this.librarySelected = null;
                    this.libraryKey = "";
                    this.libraryDetailKey = "";
                    this.paintLibrary();
                });
            }, "danger");
            drop.classList.add("lse-lib-drop");
            actions.append(drop);
        }
        this.libraryDetail.append(section(t("ui.assetProps"), ...fields, ...(actions.childNodes.length ? [actions] : [])));
        if (!this.locked) return;
        for (const field of Array.from(this.libraryDetail.querySelectorAll("input, select, textarea"))) {
            if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.readOnly = true;
            if (field instanceof HTMLSelectElement) field.disabled = true;
        }
    }

    private shaderAssetSource(asset: SceneAsset): string {
        if (asset.source?.trim()) return asset.source;
        if (this.scene?.envRef === asset.id) return this.scene.env ?? "";
        return this.scene?.nodes.find((node) => node.shaderRef === asset.id)?.shader ?? "";
    }

    private scriptAssetSource(asset: SceneAsset): string {
        if (asset.source?.trim()) return asset.source;
        return this.scene?.nodes.find((node) => node.script === asset.id)?.scriptSource ?? "";
    }

    private openAssetUrl(url: string): void {
        const href = onlineAsset(url.trim());
        if (!href) return;
        const opened = window.open(href, "_blank");
        if (!opened) {
            this.message(t("ui.popupBlocked"));
            return;
        }
        opened.opener = null;
    }

    private chooseTool(mode: "translate" | "rotate" | "scale"): void {
        this.toolMode = mode;
        this.actions.setMode(mode);
        for (const [key, item] of this.toolButtons) item.classList.toggle("on", key === mode);
    }

    setHistory(canUndo: boolean, canRedo: boolean): void {
        this.undoBtn.disabled = !canUndo;
        this.redoBtn.disabled = !canRedo;
    }

    /** 撤销换过整份草稿后，让列表和检查器按新数据重画。 */
    forgetInspector(): void {
        this.listKey = "";
        this.inspectorKey = "";
        this.libraryKey = "";
        this.libraryDetailKey = "";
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
        const used = roomUpdateBytes(book);
        const kb = used / 1000;
        const shown = kb >= 10 ? kb.toFixed(0) : kb.toFixed(1);
        const text = `${shown} / ${MAX_ROOM_PACKET_BYTES / 1000} KB`;
        if (this.usage.textContent !== text) this.usage.textContent = text;
        this.usage.classList.toggle("over", used > MAX_ROOM_PACKET_BYTES);
        this.usage.title = t("ui.packet", { used, max: MAX_ROOM_PACKET_BYTES });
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

    sync(book: RoomBook | null, scene: SceneData | null, currentId: string | null, selected: string | null): void {
        this.book = book;
        this.currentId = currentId;
        this.scene = scene;
        if (!this.editing || !book || !scene) return;
        const currentSlot = book.scenes.find((item) => item.id === currentId);
        this.locked = Boolean(currentSlot?.url);
        this.root.classList.toggle("lse-locked", this.locked);
        this.showUsage(book);
        this.tree = scene.nodes;
        this.paintLibrary();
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
            this.renderList(scene, selected);
        }
        const node = scene.nodes.find((item) => item.id === selected);
        const hasRoom = scene.nodes.some((item) => isRoomKind(item.kind));
        const slot = book.scenes.find((item) => item.id === selected);
        const inspectorKey = this.setupStep ? `setup:${this.setupStep}`
            : !selected ? `book:${book.main}:${book.scenes.length}`
            : slot ? `slot:${slot.id}:${slot.name ?? ""}:${slot.url ?? ""}:${book.main}:${scene.mode ?? "free"}:${hasRoom ? 1 : 0}:${scene.pitch ?? ""}:${scene.fov ?? ""}:${scene.envUrl ?? ""}:${declSig(scene.env ?? "", ENV_RESERVED)}:${urlSig(scene.envMaps)}:${(scene.textures ?? []).map((item) => `${item.wrap}:${item.url}`).join(",")}:${(scene.assets ?? []).map((item) => `${item.id}:${item.name ?? ""}`).join(",")}`
            : selected === SPAWN_ID ? `spawn:${scene.spawn ? 1 : 0}`
            : node ? `${node.id}:${node.role}:${node.frontClosed ? 1 : 0}:${node.frontColor ?? ""}:${node.shape ?? ""}:${node.light ?? ""}:${node.url}:${node.farUrl ?? ""}:${node.farDistance ?? ""}:${node.facing}:${node.name ?? ""}:${node.materialType ?? ""}:${node.shaderUrl ?? ""}:${node.script ?? ""}:${declSig(node.shader ?? "", reservedFor(node.kind))}:${scriptSig(node.scriptSource ?? "")}:${urlSig(node.maps)}:${(scene.textures ?? []).map((item) => `${item.wrap}:${item.url}`).join(",")}:${(scene.assets ?? []).map((item) => `${item.id}:${item.name ?? ""}`).join(",")}:${node.blocks?.length ?? 0}:${node.corners?.map((point) => `${point.u.toFixed(3)},${point.v.toFixed(3)}`).join(";") ?? ""}` : "missing";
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
        const add = button(t("ui.addNode"), () => {
            if (this.locked) {
                this.message(t("msg.urlSceneReadonly"));
                return;
            }
            this.fillAddMenu();
            this.addMenu.style.display = this.addMenu.style.display === "none" ? "flex" : "none";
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
        this.addMenu.className = "lse-menu";
        this.fillAddMenu();
        wrap.append(add, addScene, this.addMenu);
        return wrap;
    }

    private fillAddMenu(): void {
        const profile = modeOf(this.scene?.mode);
        this.addMenu.replaceChildren();
        for (const kind of ADD_KIND_IDS) {
            if (!canAdd(profile.id, kind)) continue;
            const item = document.createElement("button");
            item.type = "button";
            item.className = "lse-menu-item";
            const name = document.createElement("span");
            name.textContent = kindLabel(kind);
            const meta = document.createElement("small");
            meta.textContent = profile.flatEdit && kind === "image" ? t("add.imageFlat")
                : profile.flatEdit && kind === "text" ? t("add.textFlat")
                : t(ADD_NOTE[kind]);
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
            const shape = choice(shapeLabels(), "box");
            const role = roleSelect("prop");
            fields.push(labeled(t("ui.shape"), shape), labeled(t("ui.role"), role));
            fields.push(button(t("ui.add"), () => this.actions.addMesh(shape.value as MeshShape, role.value as NodeRole), "primary"));
        } else if (kind === "light") {
            const light = choice(lightLabels(), "point");
            fields.push(labeled(t("ui.type"), light));
            fields.push(button(t("ui.add"), () => this.actions.addLight(light.value as LightType), "primary"));
        } else if (kind === "post") {
            fields.push(button(t("ui.add"), () => this.actions.addPost(), "primary"));
        } else if (kind === "text") {
            const area = document.createElement("textarea");
            area.className = "lse-text";
            area.placeholder = t("ui.textPlaceholder");
            area.value = t("kind.text");
            area.oninput = () => {
                const next = cleanText(area.value);
                if (area.value !== next) area.value = next;
            };
            fields.push(area);
            fields.push(button(t("ui.add"), () => this.actions.addText(area.value), "primary"));
        } else if (kind === "model") {
            const chosen = { url: "", name: "" };
            fields.push(this.modelSlot("", (url, name) => {
                chosen.url = url;
                chosen.name = name ?? "";
            }));
            const role = roleSelect("prop");
            fields.push(labeled(t("ui.role"), role));
            fields.push(button(t("ui.add"), () => {
                this.actions.addModel(chosen.url, role.value as NodeRole);
                if (chosen.name) this.actions.namePickedAsset("model", chosen.url, "", chosen.name);
            }, "primary"));
        } else {
            const chosen = { url: "", name: "" };
            const slot = this.imageSlot("", (url, name) => {
                chosen.url = url;
                chosen.name = name ?? "";
                if ((kind === "roomBox" || kind === "fixedRoom") && url) {
                    this.actions.addRoom(url, kind);
                    if (chosen.name) this.actions.namePickedAsset("image", url, "", chosen.name);
                }
            }, kind === "skybox" ? t("ui.addPanorama") : isRoomKind(kind) ? t("ui.addBackdrop") : t("ui.addImage"), t("ui.pickImage"));
            fields.push(slot);
            if (kind === "image") {
                if (modeOf(this.scene?.mode).flatEdit) {
                    fields.push(button(t("ui.add"), () => {
                        this.actions.addImage(chosen.url, "prop");
                        if (chosen.name) this.actions.namePickedAsset("image", chosen.url, "", chosen.name);
                    }, "primary"));
                } else {
                    const role = roleSelect("prop");
                    fields.push(labeled(t("ui.role"), role));
                    fields.push(button(t("ui.add"), () => {
                        this.actions.addImage(chosen.url, role.value as NodeRole);
                        if (chosen.name) this.actions.namePickedAsset("image", chosen.url, "", chosen.name);
                    }, "primary"));
                }
            } else if (kind === "roomBox") {
                fields.push(button(t("ui.configRoomBox"), () => {
                    this.actions.addRoom(chosen.url, "roomBox");
                    if (chosen.name) this.actions.namePickedAsset("image", chosen.url, "", chosen.name);
                }, "primary"));
            } else if (kind === "fixedRoom") {
                fields.push(button(t("ui.configFixed"), () => {
                    this.actions.addRoom(chosen.url, "fixedRoom");
                    if (chosen.name) this.actions.namePickedAsset("image", chosen.url, "", chosen.name);
                }, "primary"));
            } else {
                fields.push(button(t("ui.addSky"), () => {
                    this.actions.addSky(chosen.url);
                    if (chosen.name) this.actions.namePickedAsset("image", chosen.url, "", chosen.name);
                }, "primary"));
            }
        }
        this.inspector.append(section(t("ui.newKind", { kind: kindLabel(kind) }), ...fields));
    }

    private renderList(scene: SceneData, selected: string | null): void {
        this.list.replaceChildren();
        const book = this.book;
        if (!book) return;
        book.scenes.forEach((slot, index) => {
            const current = slot.id === this.currentId;
            const open = current && !this.collapsed.has(slot.id);
            const main = slot.id === book.main;
            this.list.append(this.row({
                id: slot.id,
                kind: "slot",
                title: slot.name?.trim() || t("ui.scene"),
                detail: [main ? t("ui.mainScene") : "", current ? t("ui.editingNow") : "", slot.url ? t("ui.sceneUrl") : ""].filter(Boolean).join(" · "),
                depth: 0,
                parentId: null,
                index,
                hasChildren: current,
                selected: selected === slot.id,
            }));
            if (!open) return;
            this.renderSceneNodes(scene, selected);
        });
    }

    private renderSceneNodes(scene: SceneData, selected: string | null): void {
        if (!modeOf(scene.mode).flatEdit) this.list.append(this.row({
            id: SPAWN_ID,
            kind: "spawn",
            title: t("ui.entrance"),
            detail: scene.spawn ? t("ui.placed") : t("ui.wholeFloor"),
            depth: 1,
            parentId: this.currentId,
            index: 0,
            hasChildren: false,
            selected: selected === SPAWN_ID,
        }));
        if (scene.nodes.length === 0) {
            const empty = document.createElement("div");
            empty.className = "lse-empty";
            empty.textContent = t("ui.noNodes");
            this.list.appendChild(empty);
        }
        for (const item of flatten(scene.nodes, null, 1, this.collapsed)) {
            this.list.append(this.nodeRow(item, selected));
        }
    }

    private nodeRow(item: ReturnType<typeof flatten>[number], selected: string | null): HTMLElement {
            const kindTitle = item.node.kind === "mesh" ? shapeLabels()[item.node.shape ?? "box"]
                : item.node.kind === "light" ? lightLabels()[item.node.light ?? "point"]
                : kindLabel(item.node.kind);
            const custom = item.node.name?.trim() ?? "";
            const base = custom ? kindTitle
                : item.node.kind === "roomBox" ? t("ui.opening")
                : item.node.kind === "fixedRoom" ? t("ui.floor")
                : item.node.kind === "sheet" ? t("ui.fillsBackdrop")
                : item.node.kind === "skybox" ? t("ui.panorama")
                : item.node.kind === "light" ? t("ui.aimDown")
                : roleLabels()[item.node.role];
            const detail = item.node.kind === "text" ? textDetail(item.node)
                : item.node.kind === "post" ? t("ui.wholePicture")
                : item.node.materialType === "shader" ? t("ui.customShader", { base })
                : item.node.materialType === "pbr" ? `${base} · PBR`
                : base;
            const title = custom || kindTitle;
            return this.row({
                id: item.node.id,
                kind: item.node.kind,
                title,
                detail,
                depth: item.depth,
                parentId: item.node.parent ?? null,
                index: item.index,
                hasChildren: item.hasChildren,
                selected: item.node.id === selected,
            });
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
            if (item.kind === "slot") this.actions.selectScene(item.id);
            else this.actions.select(item.id);
        };
        if (item.id !== SPAWN_ID && item.kind !== "slot" && !this.locked) {
            main.addEventListener("pointerdown", (event) => {
                if (event.button !== 0) return;
                this.press = { id: item.id, x: event.clientX, y: event.clientY };
                this.dragId = null;
            });
        }
        row.append(twist, main);
        const del = button("×", () => {
            this.holdInspector = false;
            this.anchorReady = false;
            if (item.kind === "slot") {
                if ((this.book?.scenes.length ?? 0) <= 1) askDeleteScene(() => this.actions.deleteScene());
                else this.actions.removeSceneSlot(item.id);
                return;
            }
            if (this.locked) {
                this.message(t("msg.urlSceneReadonly"));
                return;
            }
            this.actions.remove(item.id);
        }, "danger");
        del.title = t("ui.delete");
        del.setAttribute("aria-label", t("ui.delete"));
        row.append(del);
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
            if (this.book?.scenes.some((slot) => slot.id === id)) {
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
            return { parentId: null, index: this.tree.filter((node) => !node.parent).length, mode: "after", marker: LIST_ROOT };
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
        this.liveInputs.clear();
        this.inspector.replaceChildren();
        if (!selected) {
            if (this.setupStep) this.inspector.append(this.setupForm());
            else this.inspector.append(this.bookSettings());
            return;
        }
        const slot = this.book?.scenes.find((item) => item.id === selected);
        if (slot) {
            this.inspector.append(this.slotSettings(slot), this.sceneSettings(scene));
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
                ? [this.transformVectors(SPAWN_ID, { x: spawn.x, y: spawn.y, z: spawn.z }, spawn.rotation, spawn.scale), section(t("ui.entrance"), ...body)]
                : [section(t("ui.entrance"), ...body)];
            this.inspector.append(...fields);
            return;
        }
        const node = scene.nodes.find((item) => item.id === selected);
        if (!node) {
            this.inspector.append(hint(t("ui.nodeGone")));
            return;
        }
        this.inspector.append(this.transformSection(node), this.detailSection(node));
        if (isEntityKind(node.kind)) this.inspector.append(this.functionSection(node));
    }

    private setupForm(): HTMLElement {
        if (this.setupStep === "background") return this.backgroundForm(true);
        if (this.setupStep === "sheet") return this.sheetForm(true);
        const cards = MODE_ORDER.map((id) => this.choiceCard(MODES[id].label, MODES[id].summary, () => this.actions.setSceneMode(id)));
        return section(t("ui.chooseMode"), hint(t("ui.chooseModeHint")), this.newSceneForm(), ...cards);
    }

    private bookSettings(): HTMLElement {
        const wrap = document.createElement("div");
        wrap.style.display = "contents";
        const fields: HTMLElement[] = [hint(t("ui.bookHint"))];
        if (this.book) {
            for (const slot of this.book.scenes) {
                const name = slot.name?.trim() || t("ui.scene");
                const mark = slot.id === this.book.main ? t("ui.mainScene") : t("ui.switchScene");
                fields.push(button(`${name} · ${mark}`, () => this.actions.selectScene(slot.id), slot.id === this.currentId ? "primary" : "ghost"));
            }
        }
        wrap.append(section(t("ui.roomScenes"), ...fields), this.newSceneForm());
        return wrap;
    }

    private newSceneForm(): HTMLElement {
        const name = input(t("ui.sceneName"));
        const url = input(t("ui.sceneUrlHint"));
        url.type = "url";
        const source = document.createElement("div");
        source.className = "lse-source";
        let fromUrl = false;
        const emptyBtn = button(t("ui.emptyScene"), () => {
            fromUrl = false;
            paint();
        });
        emptyBtn.classList.add("lse-keep");
        const urlBtn = button(t("ui.urlScene"), () => {
            fromUrl = true;
            paint();
        });
        urlBtn.classList.add("lse-keep");
        source.append(emptyBtn, urlBtn);
        const urlField = labeled(t("ui.sceneJsonUrl"), url);
        const urlNote = hint(t("ui.sceneUrlNote"));
        const paint = (): void => {
            emptyBtn.classList.toggle("on", !fromUrl);
            urlBtn.classList.toggle("on", fromUrl);
            urlField.hidden = !fromUrl;
            urlNote.hidden = !fromUrl;
        };
        paint();
        return section(
            t("ui.newScene"),
            labeled(t("ui.name"), name),
            source,
            urlField,
            urlNote,
            hint(t("ui.newSceneHint")),
            (() => {
                const create = button(t("ui.newScene"), () => {
                    if (fromUrl && !url.value.trim()) {
                        this.message(t("ui.needSceneUrl"));
                        return;
                    }
                    this.actions.addScene(name.value, fromUrl ? url.value : "");
                }, "primary");
                create.classList.add("lse-keep");
                name.classList.add("lse-keep");
                url.classList.add("lse-keep");
                return create;
            })(),
        );
    }

    private slotSettings(slot: SceneSlot): HTMLElement {
        const name = input(t("ui.sceneName"));
        name.value = slot.name ?? "";
        name.readOnly = Boolean(slot.url);
        name.onchange = () => this.actions.setSceneName(slot.id, name.value);
        const fields: HTMLElement[] = [labeled(t("ui.name"), name)];
        if (slot.url) {
            const url = input(t("ui.sceneUrlHint"));
            url.type = "url";
            url.value = slot.url;
            url.readOnly = true;
            fields.push(labeled(t("ui.sceneJsonUrl"), url), hint(t("ui.urlSceneReadonly")));
        }
        if (this.book?.main === slot.id) fields.push(hint(t("ui.mainSceneNow")));
        else {
            const mainBtn = button(t("ui.setMainScene"), () => this.actions.setMainScene(slot.id), "primary");
            mainBtn.classList.add("lse-keep");
            fields.push(mainBtn);
        }
        const transferBtn = button(t("ui.transfer"), () => {
            if (!this.scene) return;
            openSceneTransfer(() => sceneText(this.scene as SceneData), (scene) => this.actions.replaceScene(scene));
        });
        transferBtn.classList.add("lse-keep");
        fields.push(transferBtn);
        if ((this.book?.scenes.length ?? 0) > 1) {
            const del = button(t("ui.deleteThisScene"), () => this.actions.removeSceneSlot(slot.id), "danger");
            del.classList.add("lse-keep");
            fields.push(del);
        }
        return section(t("ui.sceneSlot"), ...fields);
    }

    private sceneSettings(scene: SceneData): HTMLElement {
        const profile = modeOf(scene.mode);
        const labels = Object.fromEntries(MODE_ORDER.map((id) => [id, MODES[id].label])) as Record<SceneMode, string>;
        const select = choice(labels, profile.id);
        select.onchange = () => this.actions.setSceneMode(select.value as SceneMode);
        const fields: HTMLElement[] = [
            labeled(t("ui.sceneMode"), select),
            hint(profile.hint),
        ];
        if (profile.background === "fixedRoom" && !scene.nodes.some((node) => node.kind === "fixedRoom")) {
            fields.push(hint(t("ui.needFixed")), this.backgroundForm(false));
        }
        if (profile.background === "sheet" && !scene.nodes.some((node) => node.kind === "sheet")) {
            fields.push(hint(t("ui.needSheet")), this.sheetForm(false));
        }
        const env = this.envShader(scene);
        const enabled = Boolean(scene.env?.trim() || scene.envUrl);
        env.hidden = !enabled;
        const toggle = document.createElement("input");
        toggle.type = "checkbox";
        toggle.checked = enabled;
        toggle.onchange = () => {
            env.hidden = !toggle.checked;
            if (!toggle.checked) {
                this.actions.setEnvUrl("");
                this.actions.setEnv("");
            }
        };
        const useEnv = document.createElement("label");
        useEnv.className = "lse-check";
        useEnv.append(toggle, document.createTextNode(t("ui.useEnv")));
        if (profile.ownsView) fields.push(useEnv);
        const wrap = document.createElement("div");
        wrap.style.display = "contents";
        wrap.append(section(t("ui.sceneSettings"), ...fields), ...(profile.ownsView ? [env] : []));
        return wrap;
    }

    private envShader(scene: SceneData): HTMLElement {
        const look = this.shaderProfile("env");
        return section(
            t("ui.envShader"),
            this.shaderSlot(scene.envUrl ?? "", scene.env ?? "", { ...look, sample: ENV_SAMPLE }, (url, source, name) => this.actions.bindEnvShader(url, source, name)),
            this.shaderParams(scene.env ?? "", ENV_RESERVED, () => this.scene?.envMaps ?? [], (maps) => this.actions.setEnvMaps(maps)),
        );
    }

    private shaderCode(value: string, onCommit: (text: string) => void, fill?: { label: string; text: string }, url = "", onUrl?: (url: string) => void): HTMLElement {
        const remote = Boolean(url.trim());
        const area = document.createElement("textarea");
        area.className = "lse-code";
        area.spellcheck = false;
        area.wrap = "off";
        area.placeholder = t("ui.shaderPlaceholder");
        area.value = value;
        area.readOnly = remote;
        const count = hint(`${area.value.length} / ${MAX_ENV_SHADER}`);
        const commit = (): void => {
            if (remote) {
                this.message(t("msg.shaderUrlReadonly"));
                return;
            }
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
            button(t("ui.apply"), commit, "primary"),
            ...(fillIn ? [fillIn] : []),
            button(t("ui.clear"), () => {
                area.value = "";
                commit();
            }),
        );
        const guide = button(t("ui.guide"), () => {
            if (!openShaderGuide()) this.message(t("ui.popupBlocked"));
        });
        const wrap = document.createElement("div");
        wrap.className = "lse-facing";
        if (onUrl && !value.trim()) wrap.append(this.shaderUrlField(url, onUrl));
        wrap.append(guide, area, count, actions);
        if (remote) wrap.append(hint(t("ui.shaderUrlReadonly")));
        return wrap;
    }

    private shaderUrlField(url: string, onUrl: (url: string) => void): HTMLElement {
        const field = input(t("ui.shaderUrlHint"));
        field.type = "url";
        field.value = url;
        field.onchange = () => onUrl(field.value);
        const box = document.createElement("div");
        box.append(labeled(t("ui.shaderUrl"), field));
        if (url && !previewUrl(url)) {
            const domain = trustDomain(url);
            if (domain) {
                const trust = button(t("dock.trust"), () => {
                    askTrust(domain, () => {
                        addTrustedHost(domain);
                    });
                }, "primary");
                box.append(trust);
            }
        }
        return box;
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
            const row = document.createElement("div");
            row.className = "lse-param";
            const alias = document.createElement("span");
            alias.className = "lse-param-alias";
            alias.textContent = decl.label;
            alias.title = decl.label;
            const name = document.createElement("span");
            name.className = "lse-param-name";
            name.textContent = decl.name;
            name.title = decl.name;
            const control = document.createElement("div");
            control.className = "lse-param-ctrl";
            control.append(this.paramControl(decl, saved, (patch) => save(decl.name, patch)));
            row.append(alias, name, control);
            return row;
        });
        const box = document.createElement("div");
        box.className = "lse-facing";
        box.append(...rows);
        return box;
    }

    private paramControl(decl: ShaderDecl, saved: ShaderParam | undefined, onChange: (patch: ShaderParam) => void): HTMLElement {
        if (decl.kind === "sampler2D") {
            return this.imageSlot(saved?.url ?? "", (url, name) => {
                onChange({ name: decl.name, url });
                if (name && url) this.actions.namePickedAsset("image", url, "", name);
            }, t("ui.addTexture"), t("ui.pickImage"), true);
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
            wrap.className = "lse-param-ctrl";
            wrap.append(color, bar);
            bar.title = t("ui.opacity");
            bar.setAttribute("aria-label", t("ui.opacity"));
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
        wrap.className = "lse-param-ctrl";
        wrap.append(...fields);
        return wrap;
    }

    private sheetForm(setup: boolean): HTMLElement {
        const chosen = { url: "", name: "" };
        const open = (url: string, name?: string): void => {
            chosen.url = url;
            chosen.name = name ?? "";
            if (url) {
                this.actions.addSheet(url);
                if (chosen.name) this.actions.namePickedAsset("image", url, "", chosen.name);
            }
        };
        const fields = [
            this.imageSlot("", open, t("ui.addBackdrop"), t("ui.pickImage")),
            hint(t("ui.sheetPlayHint")),
            button(t("ui.placeSheet"), () => {
                this.actions.addSheet(chosen.url);
                if (chosen.name) this.actions.namePickedAsset("image", chosen.url, "", chosen.name);
            }, "primary"),
        ];
        if (setup) {
            requestAnimationFrame(() => {
                if (this.setupStep !== "sheet") return;
                void pickImage("", this.libraryImages(), this.scene?.textures ?? [], nextAssetName(this.scene?.assets, "image")).then((picked) => {
                    if (!picked) return;
                    this.actions.setTexture(picked.url, picked.wrap);
                    open(picked.url, picked.created ? picked.name : undefined);
                });
            });
        }
        return section(setup ? t("kind.sheet") : t("ui.addBackdrop"), ...fields);
    }

    private backgroundForm(setup: boolean): HTMLElement {
        const chosen = { url: "", name: "" };
        const openRoom = (url: string, name?: string): void => {
            chosen.url = url;
            chosen.name = name ?? "";
            if (url) {
                this.actions.addRoom(url, "fixedRoom");
                if (chosen.name) this.actions.namePickedAsset("image", url, "", chosen.name);
            }
        };
        const fields = [
            this.imageSlot("", openRoom, t("ui.addBackdrop"), t("ui.pickImage")),
            hint(t("ui.fixedEnter")),
            button(t("ui.configFixed"), () => {
                this.actions.addRoom(chosen.url, "fixedRoom");
                if (chosen.name) this.actions.namePickedAsset("image", chosen.url, "", chosen.name);
            }, "primary"),
        ];
        if (setup) {
            requestAnimationFrame(() => {
                if (this.setupStep !== "background") return;
                void pickImage("", this.libraryImages(), this.scene?.textures ?? [], nextAssetName(this.scene?.assets, "image")).then((picked) => {
                    if (!picked) return;
                    this.actions.setTexture(picked.url, picked.wrap);
                    openRoom(picked.url, picked.created ? picked.name : undefined);
                });
            });
        }
        if (setup) fields.push(button(t("ui.skipBackdrop"), () => this.actions.finishSetup()));
        return section(t("kind.fixedRoom"), ...fields);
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
        return this.libraryImages();
    }

    private libraryImages(): ImageRef[] {
        const items: ImageRef[] = [];
        for (const asset of this.scene?.assets ?? []) {
            if (asset.kind !== "image" || !asset.url) continue;
            items.push({ url: asset.url, label: assetCaption(asset, imageCaption(asset.url, [])) });
        }
        return items;
    }

    private shaderLibrary(): SceneAsset[] {
        return libraryShaders(this.scene?.assets, (asset) => {
            if (this.scene?.envRef === asset.id) return this.scene.env ?? "";
            return this.scene?.nodes.find((node) => node.shaderRef === asset.id)?.shader ?? "";
        });
    }

    private scriptLibrary(): SceneAsset[] {
        return libraryScripts(this.scene?.assets, (asset) => this.scriptAssetSource(asset));
    }

    private shaderProfile(kind: SceneNode["kind"] | "env"): { profile: ShaderProfile; reserved: ReadonlySet<string> } {
        if (kind === "env") return { profile: "env", reserved: ENV_RESERVED };
        if (kind === "post") return { profile: "post", reserved: reservedFor("post") };
        if (kind === "fixedRoom" || kind === "sheet") return { profile: "plate", reserved: reservedFor(kind) };
        return { profile: "object", reserved: reservedFor(kind) };
    }

    private imageSlot(url: string, onChange: (url: string, name?: string) => void, emptyTitle: string, emptyNote: string, allowClear = true): HTMLElement {
        let current = url;
        const host = document.createElement("div");
        const paint = (): void => {
            const filled = current.length > 0;
            const src = filled ? previewUrl(current) : null;
            let frameNode: HTMLElement | undefined;
            let frameText = filled ? t("ui.noPreview") : undefined;
            let note = filled ? t("ui.clickChange") : emptyNote;
            let trust = false;
            if (filled && !src) {
                frameText = t("dock.untrusted");
                note = t("corner.untrusted");
                trust = true;
            } else if (filled && src) {
                const img = document.createElement("img");
                img.alt = "";
                img.src = src;
                img.onerror = () => {
                    img.replaceWith(document.createTextNode(t("ui.noPreview")));
                };
                frameNode = img;
            }
            host.replaceChildren(assetSlot({
                filled,
                title: filled ? imageCaption(current, this.libraryImages()) : emptyTitle,
                note,
                hint: current || emptyTitle,
                frameText,
                frameNode,
                allowClear,
                trust,
                onOpen: () => {
                    void pickImage(current, this.libraryImages(), this.scene?.textures ?? [], nextAssetName(this.scene?.assets, "image")).then((next) => {
                        if (!next) return;
                        this.actions.setTexture(next.url, next.wrap);
                        current = next.url;
                        onChange(next.url, next.created ? next.name : undefined);
                        paint();
                    });
                },
                onClear: () => {
                    current = "";
                    onChange("");
                    paint();
                },
                onTrust: () => {
                    const domain = trustDomain(current);
                    if (!domain) return;
                    askTrust(domain, () => {
                        addTrustedHost(domain);
                        paint();
                    });
                },
            }));
        };
        paint();
        return host;
    }

    private modelSlot(url: string, onChange: (url: string, name?: string) => void): HTMLElement {
        let current = url;
        const host = document.createElement("div");
        const paint = (): void => {
            const filled = current.length > 0;
            const asset = findAsset(this.scene?.assets, "model", current);
            host.replaceChildren(assetSlot({
                filled,
                title: filled ? assetCaption(asset, imageCaption(current, [])) : t("ui.addModel"),
                note: filled ? t("ui.clickChange") : t("ui.pickModel"),
                hint: current || t("ui.addModel"),
                frameText: filled ? t("kind.model") : undefined,
                onOpen: () => {
                    const models = (this.scene?.assets ?? []).filter((item) => item.kind === "model");
                    void pickModel(current, models).then((next) => {
                        if (!next) return;
                        current = next.url;
                        onChange(next.url, next.created ? next.name : undefined);
                        paint();
                    });
                },
                onClear: () => {
                    current = "";
                    onChange("");
                    paint();
                },
            }));
        };
        paint();
        return host;
    }

    private shaderSlot(
        url: string,
        source: string,
        options: Omit<ShaderPickOptions, "currentUrl" | "currentSource" | "library">,
        onPick: (url: string, source: string, name?: string) => void,
    ): HTMLElement {
        const filled = Boolean(url.trim() || source.trim());
        const asset = findAsset(this.scene?.assets, "shader", url, source);
        return assetSlot({
            filled,
            title: filled ? assetCaption(asset, shaderCaption(url, source)) : t("ui.addShader"),
            note: filled ? t("ui.clickChange") : t("ui.pickShader"),
            hint: filled ? assetCaption(asset, shaderCaption(url, source)) : t("ui.addShader"),
            frameText: filled ? t("ui.assetShader") : undefined,
            onOpen: () => {
                void pickShader({
                    ...options,
                    currentUrl: url,
                    currentSource: source,
                    library: this.shaderLibrary(),
                }).then((next) => {
                    if (!next) return;
                    onPick(next.url ?? "", next.source ?? "", next.created ? next.name : undefined);
                });
            },
            onClear: () => onPick("", ""),
        });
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
            t("ui.transform"),
            this.pairFields(node.id, t("ui.center"), "position", t("ui.x"), "x", node.position.x, t("ui.y"), "y", node.position.y),
            this.pairFields(node.id, t("ui.size"), "scale", t("ui.width"), "x", node.scale.x, t("ui.height"), "y", node.scale.y),
            labeled(t("ui.rotate"), this.numberInput(node.id, "rotation", "z", node.rotation.z, true, "1")),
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
        const fallback = nextNodeName(this.scene?.nodes ?? [], kindLabel(node.kind), node.id);
        const field = input(fallback);
        field.maxLength = 24;
        field.value = node.name ?? "";
        field.autocomplete = "off";
        field.onchange = () => this.actions.setName(node.id, field.value.trim());
        const box = document.createElement("section");
        box.className = "lse-section";
        box.append(labeled(t("ui.name"), field));
        return box;
    }

    private transformVectors(id: string, position: Vec3, rotation: Vec3, scale: Vec3): HTMLElement {
        return section(
            t("ui.transform"),
            this.vecFields(id, t("ui.position"), "position", position, false),
            this.vecFields(id, t("ui.rotate"), "rotation", rotation, true),
            this.vecFields(id, t("ui.scale"), "scale", scale, false),
        );
    }

    private detailSection(node: SceneNode): HTMLElement {
        if (node.kind === "post") {
            const look = this.shaderProfile("post");
            return section(
                kindLabel(node.kind),
                this.shaderSlot(node.shaderUrl ?? "", node.shader ?? "", { ...look, sample: postFragment() }, (url, source, name) => this.actions.bindNodeShader(node.id, url, source, name)),
                this.shaderParams(node.shader ?? "", reservedFor(node.kind), () => node.maps ?? [], (maps) => this.actions.setShaderMaps(node.id, maps)),
            );
        }
        if (node.kind === "mesh") return section(kindLabel(node.kind), ...this.meshFields(node));
        if (node.kind === "light") return section(kindLabel(node.kind), ...this.lightFields(node));
        if (node.kind === "text") {
            const fields = [...this.textFields(node)];
            if (!modeOf(this.scene?.mode).flatEdit) fields.push(this.facingField(node));
            return section(kindLabel(node.kind), ...fields);
        }
        const fields: HTMLElement[] = [];
        if (node.kind === "model") {
            fields.push(this.modelSlot(node.url, (url, name) => this.actions.setUrl(node.id, url, name)));
        } else {
            fields.push(this.imageSlot(node.url, (url, name) => this.actions.setUrl(node.id, url, name), node.kind === "skybox" ? t("ui.addPanorama") : node.kind === "sheet" || isRoomKind(node.kind) ? t("ui.addBackdrop") : t("ui.addImage"), t("ui.clickChange")));
        }
        if (isRoomKind(node.kind)) fields.push(...this.roomFields(node), ...this.surfaceFields(node));
        else if (node.kind === "sheet") fields.push(...this.surfaceFields(node));
        else if (node.kind === "image" && modeOf(this.scene?.mode).flatEdit) fields.push(...this.surfaceFields(node));
        else if (node.kind === "image") fields.push(this.facingField(node), ...this.objectFields(node), ...this.surfaceFields(node));
        else if (node.kind !== "skybox") fields.push(...this.objectFields(node), ...this.surfaceFields(node));
        return section(kindLabel(node.kind), ...fields);
    }

    private functionSection(node: SceneNode): HTMLElement {
        const asset = node.script ? this.scene?.assets?.find((item) => item.id === node.script) : undefined;
        const source = node.scriptSource ?? asset?.source ?? "";
        const url = asset?.url ?? "";
        const slot = assetSlot({
            filled: Boolean(node.script),
            title: node.script ? assetCaption(asset, shaderCaption(url, source)) : t("ui.addScript"),
            note: node.script ? t("ui.clickChange") : t("ui.pickScript"),
            hint: node.script ? assetCaption(asset, shaderCaption(url, source)) : t("ui.addScript"),
            frameText: node.script ? t("ui.assetScript") : undefined,
            onOpen: () => {
                void pickScript({
                    currentUrl: url,
                    currentSource: source,
                    library: this.scriptLibrary(),
                }).then((picked) => {
                    if (!picked) return;
                    this.actions.bindNodeScript(node.id, picked.url ?? "", picked.source ?? "", picked.created ? picked.name : undefined);
                });
            },
            onClear: () => this.actions.bindNodeScript(node.id, "", ""),
        });
        const fields: HTMLElement[] = [slot];
        if (source.trim()) fields.push(this.scriptParams(node, source));
        return section(t("ui.function"), ...fields);
    }

    private scriptParams(node: SceneNode, source: string): HTMLElement {
        const decls = scriptDecls(source);
        const save = (name: string, patch: ScriptParam): void => {
            const current = node.scriptMaps ?? [];
            const next = decls.flatMap((decl) => {
                const prev = current.find((item) => item.name === decl.name);
                const merged = decl.name === name ? { ...prev, ...patch, name } : prev;
                return merged ? [merged] : [];
            }).filter((item) => item.value != null || item.text != null || item.values || item.texts);
            this.actions.setScriptMaps(node.id, next);
        };
        const rows = decls.flatMap((decl) => this.scriptParamRows(decl, node.scriptMaps?.find((item) => item.name === decl.name), (patch) => save(decl.name, patch)));
        const box = document.createElement("div");
        box.className = "lse-facing";
        box.append(...rows);
        return box;
    }

    private scriptParamRows(decl: ScriptDecl, saved: ScriptParam | undefined, onChange: (patch: ScriptParam) => void): HTMLElement[] {
        if (decl.kind === "numbers" || decl.kind === "texts") {
            const length = decl.length ?? 1;
            return Array.from({ length }, (_, index) => {
                const row = this.scriptParamRow(`${decl.label || decl.name} ${index + 1}`, `${decl.name}[${index}]`);
                if (decl.kind === "numbers") {
                    const current = saved?.values?.[index] ?? decl.numbers?.[index] ?? 0;
                    row.control.append(this.scriptNumber(decl, current, (value) => {
                        const values = Array.from({ length }, (__, at) => saved?.values?.[at] ?? decl.numbers?.[at] ?? 0);
                        values[index] = value;
                        onChange({ name: decl.name, values });
                    }));
                } else {
                    const field = input("");
                    field.value = saved?.texts?.[index] ?? decl.texts?.[index] ?? "";
                    field.oninput = () => {
                        const texts = Array.from({ length }, (__, at) => saved?.texts?.[at] ?? decl.texts?.[at] ?? "");
                        texts[index] = field.value;
                        onChange({ name: decl.name, texts });
                    };
                    row.control.append(field);
                }
                return row.row;
            });
        }
        const row = this.scriptParamRow(decl.label, decl.name);
        if (decl.kind === "number") {
            const current = saved?.value ?? decl.number ?? 0;
            row.control.append(this.scriptNumber(decl, current, (value) => onChange({ name: decl.name, value })));
        } else {
            const field = input("");
            field.value = saved?.text ?? decl.text ?? "";
            field.oninput = () => onChange({ name: decl.name, text: field.value });
            row.control.append(field);
        }
        return [row.row];
    }

    private scriptParamRow(alias: string, name: string): { row: HTMLElement; control: HTMLElement } {
        const row = document.createElement("div");
        row.className = "lse-param";
        const aliasEl = document.createElement("span");
        aliasEl.className = "lse-param-alias";
        aliasEl.textContent = alias;
        aliasEl.title = alias;
        const nameEl = document.createElement("span");
        nameEl.className = "lse-param-name";
        nameEl.textContent = name;
        nameEl.title = name;
        const control = document.createElement("div");
        control.className = "lse-param-ctrl";
        row.append(aliasEl, nameEl, control);
        return { row, control };
    }

    private scriptNumber(decl: ScriptDecl, current: number, onChange: (value: number) => void): HTMLElement {
        const field = document.createElement("input");
        field.type = "number";
        field.step = "any";
        field.value = String(current);
        const commit = (): void => {
            const parsed = Number(field.value);
            if (!Number.isFinite(parsed)) return;
            onChange(parsed);
        };
        field.oninput = commit;
        field.onchange = commit;
        if (decl.min == null || decl.max == null) return field;
        const bar = document.createElement("input");
        bar.type = "range";
        bar.min = String(decl.min);
        bar.max = String(decl.max);
        bar.step = String((decl.max - decl.min) / 1000);
        bar.value = String(Math.min(decl.max, Math.max(decl.min, current)));
        bar.oninput = () => {
            field.value = bar.value;
            commit();
        };
        const box = document.createElement("div");
        box.className = "lse-num";
        box.append(field, bar);
        return box;
    }

    private scriptCode(source: string, onCommit: (source: string) => void, url: string, onUrl: (url: string) => void): HTMLElement {
        const remote = Boolean(url.trim());
        const area = document.createElement("textarea");
        area.className = "lse-code";
        area.spellcheck = false;
        area.value = source;
        area.readOnly = remote || this.locked;
        const commit = (): void => {
            if (remote || this.locked) return;
            onCommit(area.value);
        };
        area.onchange = commit;
        const actions = document.createElement("div");
        actions.className = "lse-seg";
        actions.append(button(t("ui.apply"), commit, "primary"));
        const guide = button(t("ui.guide"), () => {
            if (!openScriptGuide()) this.message(t("ui.popupBlocked"));
        });
        const wrap = document.createElement("div");
        wrap.className = "lse-facing";
        if (!source.trim()) {
            const field = input(t("ui.scriptUrlHint"));
            field.type = "url";
            field.value = url;
            field.onchange = () => onUrl(field.value);
            wrap.append(labeled(t("ui.shaderUrl"), field));
        }
        wrap.append(guide, area, actions);
        if (remote) wrap.append(hint(t("ui.scriptUrlReadonly")));
        return wrap;
    }

    private facingField(node: SceneNode): HTMLElement {
        const fixed = modeOf(this.scene?.mode).imageFacing === "billboard";
        const shown = fixed && node.facing !== "plane" ? "camera" : node.facing;
        const select = fixed
            ? choice({ camera: t("ui.faceCamera"), plane: t("ui.facePlane") } as Record<"camera" | "plane", string>, shown === "upright" ? "camera" : shown)
            : choice({ plane: t("ui.facePlane"), camera: t("ui.faceAlways"), upright: t("ui.faceUpright") }, node.facing);
        select.onchange = () => this.actions.setFacing(node.id, select.value as ImageFacing);
        const box = document.createElement("div");
        box.className = "lse-facing";
        box.append(labeled(t("ui.facing"), select));
        return box;
    }

    private textFields(node: SceneNode): HTMLElement[] {
        const look = normalizeTextLook(node.textStyle ?? defaultTextLook());
        const area = document.createElement("textarea");
        area.className = "lse-text";
        area.placeholder = t("ui.textPlaceholder");
        area.value = look.text;
        const count = hint(`${Array.from(area.value).length} / ${MAX_TEXT}`);
        const font = choice(TEXT_FONT_LABEL, look.font);
        const color = colorInput(look.color);
        const align = choice({ left: t("ui.alignLeft"), center: t("ui.alignCenter"), right: t("ui.alignRight") }, look.align);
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
        styleRow.append(checkLabel(t("ui.bold"), bold), checkLabel(t("ui.italic"), italic));
        return [
            area,
            count,
            labeled(t("ui.font"), font),
            labeled(t("ui.color"), color),
            labeled(t("ui.align"), align),
            styleRow,
            checkLabel(t("ui.outline"), strokeOn),
            labeled(t("ui.outlineColor"), stroke),
        ];
    }

    private meshFields(node: SceneNode): HTMLElement[] {
        const shape = choice(shapeLabels(), node.shape ?? "box");
        shape.onchange = () => this.actions.setShape(node.id, shape.value as MeshShape);
        return [
            labeled(t("ui.shape"), shape),
            ...this.objectFields(node),
            this.imageSlot(node.url, (url, name) => this.actions.setUrl(node.id, url, name), t("ui.addTexture"), t("ui.textureOptional"), true),
            ...this.surfaceFields(node),
        ];
    }

    private materialMode(node: SceneNode): MaterialType {
        return node.materialType === "pbr" || node.materialType === "shader" ? node.materialType : "image";
    }

    private surfaceFields(node: SceneNode): HTMLElement[] {
        const type = this.materialMode(node);
        const select = choice({ image: t("kind.image"), pbr: t("ui.matPbr"), shader: t("ui.matShader") }, type);
        select.onchange = () => this.actions.setMaterialType(node.id, select.value as MaterialType);
        const fields: HTMLElement[] = [labeled(t("ui.material"), select)];
        if (type === "shader") {
            const room = node.kind === "fixedRoom" || node.kind === "sheet";
            const look = this.shaderProfile(node.kind);
            fields.push(this.shaderSlot(
                node.shaderUrl ?? "",
                node.shader ?? "",
                { ...look, sample: room ? BACKDROP_FRAGMENT : OBJECT_SAMPLE },
                (url, source, name) => this.actions.bindNodeShader(node.id, url, source, name),
            ));
            fields.push(this.shaderParams(node.shader ?? "", reservedFor(node.kind), () => node.maps ?? [], (maps) => this.actions.setShaderMaps(node.id, maps)));
            return fields;
        }
        if (node.kind === "mesh" || node.kind === "image") fields.push(...this.materialFields(node, type === "pbr"));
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
        const fields = [labeled(node.kind === "image" || node.url ? t("alias.tint") : t("ui.color"), color)];
        if (!pbr) return fields;
        emissive.onchange = publish;
        roughness.oninput = publish;
        metalness.oninput = publish;
        fields.push(
            labeled(t("ui.roughness"), roughness),
            labeled(t("ui.metalness"), metalness),
            labeled(t("ui.emissive"), emissive),
        );
        return fields;
    }

    private lightFields(node: SceneNode): HTMLElement[] {
        const type = node.light ?? "point";
        const light = choice(lightLabels(), type);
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
            labeled(t("ui.type"), light),
            labeled(t("ui.color"), color),
            labeled(t("ui.intensity"), intensity),
        ];
        if (type === "point" || type === "spot") fields.push(labeled(t("ui.distance"), distance));
        if (type === "spot") fields.push(labeled(t("ui.angle"), angle));
        return fields;
    }

    private objectFields(node: SceneNode): HTMLElement[] {
        const role = roleSelect(node.role);
        role.onchange = () => this.actions.setRole(node.id, role.value as NodeRole);
        return [labeled(t("ui.role"), role)];
    }

    private roomFields(node: SceneNode): HTMLElement[] {
        const count = node.blocks?.length ?? 0;
        const fields: HTMLElement[] = [
            button(node.kind === "fixedRoom" ? t("ui.reconfigFixed") : t("ui.reconfigBox"), () => this.actions.reconfigureRoom(node.id)),
        ];
        if (node.kind === "fixedRoom" && count) fields.push(hint(t("ui.blockNow", { count })));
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
            this.imageSlot(node.farUrl ?? "", (url, name) => this.actions.setFar(node.id, url, name), t("ui.addFar"), t("ui.farSlot")),
            labeled(t("ui.distance"), distance),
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
    kind: NodeKind | "spawn" | "scene" | "slot";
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

function textDetail(node: SceneNode): string {
    const line = (node.textStyle?.text ?? "").split("\n").map((item) => item.trim()).find(Boolean) ?? "";
    const chars = Array.from(line);
    return chars.length ? chars.slice(0, 16).join("") : t("ui.emptyText");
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
    for (const [value, label] of Object.entries(roleLabels()) as [NodeRole, string][]) {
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

function askDropAsset(refs: string[], onConfirm: () => void): void {
    askConfirm(t("ui.dropAsset"), t("ui.dropAssetBody"), t("ui.delete"), onConfirm, refs);
}

function askDropLibraryAsset(refs: string[], onConfirm: () => void): void {
    askConfirm(
        t("ui.dropLibraryAsset"),
        refs.length ? t("ui.dropLibraryAssetBody") : t("ui.dropLibraryAssetNone"),
        t("ui.delete"),
        onConfirm,
        refs,
    );
}

function askDeleteScene(onConfirm: () => void): void {
    askConfirm(t("ui.deleteScene"), t("ui.deleteBody"), t("ui.delete"), onConfirm);
}

function askConfirm(titleText: string, body: string, okText: string, onConfirm: () => void, refs: string[] = []): void {
    dismissConfirm();
    const back = document.createElement("div");
    back.className = "lse-confirm-back";
    const box = document.createElement("div");
    box.className = "lse-confirm";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    const title = document.createElement("h2");
    title.textContent = titleText;
    const note = document.createElement("p");
    note.textContent = body;
    const list = document.createElement("ul");
    list.className = "lse-confirm-list";
    for (const line of refs) {
        const item = document.createElement("li");
        item.textContent = line;
        list.append(item);
    }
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
    const cancel = button(t("ui.cancel"), close);
    const ok = button(okText, () => {
        close();
        onConfirm();
    }, "danger");
    ok.classList.add("lse-confirm-danger");
    row.append(cancel, ok);
    box.append(title, note);
    if (refs.length > 0) box.append(list);
    box.append(row);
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

function scriptSig(source: string): string {
    return scriptDecls(source).map((decl) => `${decl.kind}:${decl.name}:${decl.label}:${decl.length ?? ""}:${decl.min ?? ""}:${decl.max ?? ""}`).join(",");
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
