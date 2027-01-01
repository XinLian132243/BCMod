/** 图片上的点。图片范围是 0 到 1，房间的点可以超出，v 向下增大。 */
export interface ImagePoint {
    u: number;
    v: number;
}

/** 背景图上的矩形。u/v 是左上角，v 向下增大。 */
export interface ImageRect {
    u: number;
    v: number;
    w: number;
    h: number;
}

export interface Vec3 {
    x: number;
    y: number;
    z: number;
}

export type NodeKind = "image" | "model" | "roomBox" | "fixedRoom" | "sheet" | "skybox" | "mesh" | "light" | "text" | "post";
/** 和原作图形设置里的字体是同一份名单。 */
export const TEXT_FONT_IDS = ["Arial", "TimesNewRoman", "Papyrus", "ComicSans", "Impact", "HelveticaNeue", "Verdana", "CenturyGothic", "Georgia", "CourierNew", "Copperplate"] as const;
export type TextFont = (typeof TEXT_FONT_IDS)[number];
export type TextAlign = "left" | "center" | "right";

/** 一块横排文字。描边为空表示不描。 */
export interface TextLook {
    text: string;
    font: TextFont;
    color: string;
    align: TextAlign;
    bold: boolean;
    italic: boolean;
    stroke: string;
}
export type NodeRole = "ground" | "wall" | "prop" | "byNormal";
export type MeshShape = "box" | "plane" | "sphere";
export type LightType = "directional" | "point" | "spot";
export type SceneMode = "fixed" | "free" | "2d";
/** 图片怎么朝向。面片用节点旋转；面向相机会跟着镜头转；水平面向只左右转，仍然立在地上。 */
export type ImageFacing = "plane" | "camera" | "upright";
/** 图片只显示贴图和颜色。PBR 参与灯光。自定义着色器用片段着色器代替前两者。 */
export type MaterialType = "image" | "pbr" | "shader";
/** 着色器贴图怎么铺。没写时是重复。 */
export type WrapMode = "repeat" | "clamp" | "mirror";

/**
 * 着色器里一个非内置 uniform 的取值。
 * 贴图写 url，数值写 value，颜色写 color。别名不存，每次从代码同一行的注释读。
 */
export interface ShaderParam {
    name: string;
    /** 贴图资源的 GUID。保存时写这项。 */
    tex?: string;
    /** sampler2D 的图。内存里由资源库解开。包裹方式跟这张图走。 */
    url?: string;
    /** float、int 用第 1 个，vec2 用前 2 个。 */
    value?: number[];
    /** vec3 是 #rrggbb，vec4 是 #rrggbbaa。 */
    color?: string;
}

/** 旧名字。贴图、数值和颜色都在这一份名单里。 */
export type ShaderMap = ShaderParam;

/** 一张图对应一种包裹方式。没写过的图按重复用。 */
export interface SceneTexture {
    url: string;
    wrap: WrapMode;
}

export type AssetKind = "image" | "model" | "shader" | "script";

/** 资产名称最长字数。和节点名称同一档。 */
export const MAX_ASSET_NAME = 24;

/** 场景资源库里的一条。节点和参数只引用 id。 */
export interface SceneAsset {
    id: string;
    kind: AssetKind;
    /** 资产库和引用槽上显示的名字。 */
    name?: string;
    /** 下载地址。内联着色器可以没有网址。 */
    url?: string;
    /** 仅贴图。没写时是重复。 */
    wrap?: WrapMode;
    /** 仅内联着色器或脚本正文。有网址时不写这项。 */
    source?: string;
}

/** 脚本变量覆盖值。数值写 value，文字写 text，数组写 values 或 texts。别名不存。 */
export interface ScriptParam {
    name: string;
    value?: number;
    text?: string;
    values?: number[];
    texts?: string[];
}

/** 基本体的材质。颜色都是 #rrggbb，粗糙度和金属度在 0 到 1。 */
export interface MeshMaterial {
    color: string;
    roughness: number;
    metalness: number;
    emissive: string;
}

export interface SceneNode {
    id: string;
    /** 左侧列表上的名称。新建时写成图片1 这样，留空也会回到这个名字。 */
    name?: string;
    kind: NodeKind;
    /** 贴图或模型资源的 GUID。保存时写这项。 */
    asset?: string;
    /** 内存里由资源库解开的网址。 */
    url: string;
    position: Vec3;
    rotation: Vec3;
    scale: Vec3;
    /** 仅图片。没写时是面片。 */
    facing: ImageFacing;
    role: NodeRole;
    shape?: MeshShape;
    material?: MeshMaterial;
    /** 灯光类型。 */
    light?: LightType;
    /** 灯光颜色，#rrggbb。 */
    color?: string;
    /** 灯光强度。 */
    intensity?: number;
    /** 点光和聚光的照射距离，0 表示不限制。 */
    distance?: number;
    /** 聚光张角，弧度。 */
    angle?: number;
    /** 地面四角：左上、右上、右下、左下。 */
    corners?: ImagePoint[];
    /**
     * 固定视角房间相对主角的大小。1 是默认身高。
     * 越大，房间越大，人在画面里越矮。
     * 配过最近和最远身高之后，播放按那两个身高的透视走，这个数只留作旧档。
     */
    roomScale?: number;
    /** 固定视角里，最近那个角上的立绘占背景图高度的比例。 */
    nearHeight?: number;
    /** 固定视角里，最远那个角上的立绘占背景图高度的比例。不能高于最近处。 */
    farHeight?: number;
    /** 地面上不能走的区域，按背景图上的矩形。 */
    blocks?: ImageRect[];
    /** 远景资源的 GUID。保存时写这项。 */
    far?: string;
    /** 固定视角窗户后面的远景。房间背景透明的地方露出它。 */
    farUrl?: string;
    /** 远景离相机的距离，米。着色器用它和固定机位的距离算视差。 */
    farDistance?: number;
    /** 第六面（近边）是否封上。封上时用纯色，不用背景图。 */
    frontClosed?: boolean;
    frontColor?: string;
    /** 父节点 id。没有则挂在场景根上。同一父节点下的顺序就是数组顺序。 */
    parent?: string;
    /** 图片、基本体、模型和房间盒使用。没写时按图片。 */
    materialType?: MaterialType;
    /** 着色器资源的 GUID。保存时写这项。 */
    shaderRef?: string;
    /** 着色器材质的片段着色器，原样编译。有 shaderUrl 时以网址下载的正文为准。 */
    shader?: string;
    /** 片段着色器源码的下载地址。 */
    shaderUrl?: string;
    /** 着色器里非内置 uniform 的取值。名单由代码扫描，这里只留改过的值。 */
    maps?: ShaderParam[];
    /** 后处理作用范围。不写按 all。 */
    postScope?: PostScope;
    /** 文字节点的内容和样式。 */
    textStyle?: TextLook;
    /** 实体挂上的脚本资源 GUID。一个实体只挂一个。 */
    script?: string;
    /** 内存里解开或下载后的脚本正文。保存时不写这项。 */
    scriptSource?: string;
    /** 脚本变量的覆盖值。没改过的用脚本初始值。 */
    scriptMaps?: ScriptParam[];
}

export interface ScenePose {
    x: number;
    y: number;
    z: number;
    yaw: number;
}

/**
 * 后处理染哪一层。
 * all 等角色画完再染整幅画面，要走一趟画布往返。
 * bg 在角色画上去之前染，全程在显卡上，比 all 省。
 */
export type PostScope = "all" | "bg";
export const POST_SCOPES: PostScope[] = ["all", "bg"];

export function postScopeOf(value: unknown): PostScope {
    return value === "bg" ? "bg" : "all";
}

export type SharePerm = "whitelist" | "admin" | "anyone";
export type ShareKind = "image" | "model" | "mesh" | "text" | "post";

export const SHARE_KINDS: ShareKind[] = ["image", "model", "mesh", "text", "post"];
export const MAX_SHARE_NODES = 16;
export const MAX_SHARE_ASSETS = 16;
/** 分享库解开后的 JSON 上限。超长直接忽略。 */
export const MAX_SHARE_JSON = 192_000;
/**
 * 一次 `ChatRoomCharacterMapDataUpdate` 整包上限。
 * 分享库按压缩后的长度计算。走路也会重发这份 MapData，所以比房间整包更严。
 */
export const MAX_SHARE_PACKET_BYTES = 64_000;
export const MAX_LOCAL_NODES = 16;
export const MAX_LOCAL_ASSETS = 16;

/** 房管撤销的分享项。合成时名单上的项直接忽略。 */
export interface ShareRevoke {
    member: number;
    assets?: string[];
    nodes?: string[];
}

/** 玩家分享或脚本本地的一条节点。 */
export interface OwnedNode {
    id: string;
    sceneId: string;
    name?: string;
    kind: ShareKind;
    asset?: string;
    position: Vec3;
    rotation: Vec3;
    scale: Vec3;
    facing?: ImageFacing;
    role?: NodeRole;
    shape?: MeshShape;
    material?: MeshMaterial;
    materialType?: MaterialType;
    shaderRef?: string;
    textStyle?: TextLook;
    maps?: ShaderParam[];
    script?: string;
    scriptMaps?: ScriptParam[];
}

/** 角色 MapData.LianScene。姿态、脚本 data 和分享库写在一起。分享库保存时收成 pack。 */
export interface CharacterLianScene extends ScenePose {
    data?: Record<string, unknown>;
    /** 压缩后的分享库。有这项时以它为准。 */
    pack?: string;
    /** 解开后的分享库哈希。 */
    hash?: string;
    assets?: SceneAsset[];
    share?: OwnedNode[];
}

/** 入口。朝向是 rotation.y。 */
export interface SceneSpawn {
    x: number;
    y: number;
    z: number;
    rotation: Vec3;
    scale: Vec3;
}

/** 自由视角俯角范围（弧度）。最低 5°，再高会几乎垂直往下看。 */
export const PITCH_MIN = 5 * Math.PI / 180;
export const PITCH_MAX = 0.78;
/** 固定视角俯角范围（弧度）。允许低机位微仰(-20°)、平视(0°)到俯视(55°)，只要地面在地平线下方。 */
export const FIXED_PITCH_MIN = -20 * Math.PI / 180;
export const FIXED_PITCH_MAX = 55 * Math.PI / 180;
/** 固定视角没写俯角时用这个值，大约 35°。 */
export const DEFAULT_FIXED_PITCH = 35 * Math.PI / 180;
export const FOV_MIN = 18;
export const FOV_MAX = 64;
export const DEFAULT_FOV = 50;
/** 旧档房间缩放（无 nearHeight/farHeight 时用作世界尺度兼容）。 */
export const ROOM_SCALE_MIN = 0.25;
export const ROOM_SCALE_MAX = 4;
export const DEFAULT_ROOM_SCALE = 1;
/** 配置时标准立绘窗口（1000px = 1.75m）占背景图高度的范围。 */
export const BODY_HEIGHT_MIN = 0.04;
export const BODY_HEIGHT_MAX = 2.0;

export function clampBodyHeight(value: number): number {
    if (!Number.isFinite(value)) return 0.2;
    return Math.min(BODY_HEIGHT_MAX, Math.max(BODY_HEIGHT_MIN, value));
}

/** 最近处的画面身高不能低于最远处。 */
export function orderBodyHeights(near: number, far: number): { near: number; far: number } {
    const farHeight = clampBodyHeight(far);
    const nearHeight = Math.max(clampBodyHeight(near), farHeight);
    return { near: nearHeight, far: farHeight };
}

export function isRoomKind(kind: NodeKind): boolean {
    return kind === "roomBox" || kind === "fixedRoom";
}

/** 背景图和房间背景铺在画面上，地面按这张图配置，不能再变换。 */
export function isLockedBackdrop(kind: NodeKind): boolean {
    return kind === "sheet" || kind === "fixedRoom";
}

export function clampRoomScale(value: number | undefined): number {
    if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_ROOM_SCALE;
    return Math.min(ROOM_SCALE_MAX, Math.max(ROOM_SCALE_MIN, value));
}

/** 窗外远景离相机的距离，米。 */
export const FAR_DISTANCE_MIN = 1;
export const FAR_DISTANCE_MAX = 500;
export const DEFAULT_FAR_DISTANCE = 40;

export function clampFarDistance(value: number | undefined): number {
    if (typeof value !== "number" || !Number.isFinite(value)) return DEFAULT_FAR_DISTANCE;
    return Math.min(FAR_DISTANCE_MAX, Math.max(FAR_DISTANCE_MIN, value));
}

/** 房间里的一个场景。线上只存压缩字符或网址，读入后再解成 scene。 */
export interface SceneSlot {
    id: string;
    /** 列表上的名字。空着就用「场景」。 */
    name?: string;
    /** 场景 JSON 的下载地址。 */
    url?: string;
    /** 压缩后的场景字符。不写原文长度。 */
    pack?: string;
    /** 解开或下载之后的场景。写回房间时不带这项。 */
    scene?: SceneData;
}

/** 房间上的多场景文档。旧房间只有一份场景时，读入后收成这里的一项。 */
export interface RoomBook {
    v: 1;
    /** 进入房间时显示的场景。 */
    main: string;
    scenes: SceneSlot[];
    /** 解开后的完整内容哈希。网址场景算的是下载后的正文，不是地址本身。 */
    hash?: string;
    /** 谁可以添加分享节点。缺省是房间白名单。 */
    sharePerm?: SharePerm;
    /** 允许的分享节点类型。缺省全部允许。 */
    shareKinds?: ShareKind[];
    /** 是否允许个人资产库。缺省允许。 */
    shareLibrary?: boolean;
    /** 是否允许分享节点挂脚本。缺省允许。 */
    shareScripts?: boolean;
    /** 房管撤销的分享项。 */
    shareRevoked?: ShareRevoke[];
    /**
     * 按拘束状态限制走动。缺省不限制。
     * 开了之后：缓慢时自己走降为 0.5 m/s，完全不能走时右键走不动。
     * 别人「移动TA」按最高速度，拖拽也照旧。
     */
    bindMove?: boolean;
}

/** 走路要减速还是干脆走不动。 */
export type MoveLimit = "free" | "slow" | "stuck";

/** 按原版的拘束效果判断。拿不到角色或没开限制时一律放行。 */
export function moveLimitOf(limited: boolean): MoveLimit {
    if (!limited || typeof Player === "undefined" || !Player) return "free";
    if (typeof Player.CanWalk === "function" && !Player.CanWalk()) return "stuck";
    if (typeof Player.IsSlow === "function" && Player.IsSlow()) return "slow";
    return "free";
}

export const MAX_SCENES = 16;
export const MAX_SCENE_NAME = 24;
export const MAX_SCENE_URL = 500;
/** 一份场景 JSON 下载上限。 */
export const MAX_SCENE_JSON = 512_000;

export interface SceneData {
    v: 1;
    /** 没写时是自由场景。2d 是原版横排，只换背景图。 */
    mode?: SceneMode;
    /** 房间参考相机的俯角，弧度。固定视角也用它。缺省用 DEFAULT_FIXED_PITCH。 */
    pitch?: number;
    /** 房间参考相机的视野角，度。固定视角锁在这个值。缺省 50。 */
    fov?: number;
    nodes: SceneNode[];
    spawn?: SceneSpawn;
    /** 资源库。贴图、模型、着色器都在这里，节点只引用 GUID。 */
    assets?: SceneAsset[];
    /** 环境着色器资源的 GUID。保存时写这项。 */
    envRef?: string;
    /**
     * 可选的环境片段着色器，原样编译。不写就用天空颜色或全景图。
     * 顶点着色器由场景提供，这里不要写 Shadertoy 的 mainImage。
     */
    env?: string;
    /** 环境着色器源码的下载地址。有地址时以网址下载的正文为准。 */
    envUrl?: string;
    /** 环境着色器里非内置 uniform 的取值。 */
    envMaps?: ShaderParam[];
    /** 每张图的包裹方式。同一地址只有一条。 */
    textures?: SceneTexture[];
}

/**
 * 房间场景保存上限。整段 `ChatRoomAdmin` 更新都算在里面，不单是场景 JSON。
 * 官方服务器一条 Socket 消息的上限是 180000 字节，这里留出余量。
 */
export const MAX_ROOM_PACKET_BYTES = 120_000;

export const MAX_NODES = 64;
export const MAX_LIGHTS = 8;
/** 环境着色器和对象着色器的正文上限。超长的部分在读入和保存时丢掉。 */
export const MAX_ENV_SHADER = 12000;
/** 一段着色器最多留这么多个参数。贴图、数值、颜色一起算。 */
export const MAX_SHADER_PARAMS = 24;
/** 一段着色器最多这么张额外贴图。再多的采样器用空白图。 */
export const MAX_SHADER_TEXTURES = 8;
export const MAX_SHADER_URL = 500;
/** 一份脚本最多扫这么多个可改参数。 */
export const MAX_SCRIPT_PARAMS = 24;
/** 数值数组或字符串数组最长这么多项。 */
export const MAX_SCRIPT_ARRAY = 16;
export const MAX_SCRIPT_URL = 500;
/** 当前玩家 LianScene.data 最多这么多项。 */
export const MAX_SCRIPT_DATA = 32;
/** 脚本数据、本机 local、Hidden 参数里单个字符串的上限。 */
export const MAX_SCRIPT_TEXT = 4000;
/** 本机 local 单个字符串上限。只存在本机，可以长过同步数据。 */
export const MAX_LOCAL_TEXT = 16000;
/** 一条 LianScene Hidden 消息 JSON 正文上限。脚本消息仍按聊天 Content 的 2000。 */
export const MAX_SCRIPT_MESSAGE = 2000;
/** 一项大数据同步原文上限。宿主先按统一压缩再分段，不走脚本消息的 2000。 */
export const MAX_SCRIPT_BIG = 16000;
/** 同一 hash 上，索取和按人补发最多这么多次。 */
export const MAX_BIG_RETRY = 4;

export function isEntityKind(kind: NodeKind): boolean {
    return kind === "image" || kind === "model" || kind === "mesh" || kind === "text";
}

export function isInlineSourceKind(kind: AssetKind): boolean {
    return kind === "shader" || kind === "script";
}

export function defaultMaterial(): MeshMaterial {
    return { color: "#d9d3c7", roughness: 0.6, metalness: 0, emissive: "#000000" };
}

/** 图片默认不染色，受光时偏哑光，避免把原图变成金属。 */
export function defaultImageMaterial(): MeshMaterial {
    return { color: "#ffffff", roughness: 1, metalness: 0, emissive: "#000000" };
}

export function isShareKind(kind: string): kind is ShareKind {
    return kind === "image" || kind === "model" || kind === "mesh" || kind === "text" || kind === "post";
}

export function emptyScene(): SceneData {
    return { v: 1, nodes: [], assets: [] };
}

export function newSceneId(): string {
    return `sc${Math.random().toString(36).slice(2, 10)}`;
}

/** 节点和资源共用的 GUID。 */
export function newGuid(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") return crypto.randomUUID();
    return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (ch) => {
        const n = Math.random() * 16 | 0;
        return (ch === "x" ? n : (n & 0x3 | 0x8)).toString(16);
    });
}

export function isGuid(value: string): boolean {
    return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
}

export function emptySlot(name?: string): SceneSlot {
    const slot: SceneSlot = { id: newSceneId(), scene: emptyScene() };
    const clean = name?.trim().slice(0, MAX_SCENE_NAME);
    if (clean) slot.name = clean;
    return slot;
}

export function emptyBook(): RoomBook {
    const slot = emptySlot();
    return { v: 1, main: slot.id, scenes: [slot] };
}

/** 地面四角：左上、右上、右下、左下。 */
export function defaultCorners(): ImagePoint[] {
    return [
        { u: 0.22, v: 0.46 },
        { u: 0.78, v: 0.46 },
        { u: 0.92, v: 0.92 },
        { u: 0.08, v: 0.92 },
    ];
}
