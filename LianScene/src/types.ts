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
    /** sampler2D 的图。包裹方式跟这张图走，不写在这里。 */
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

/** 基本体的材质。颜色都是 #rrggbb，粗糙度和金属度在 0 到 1。 */
export interface MeshMaterial {
    color: string;
    roughness: number;
    metalness: number;
    emissive: string;
}

export interface SceneNode {
    id: string;
    /** 左侧列表上的自定义名称。空着就用类型名。 */
    name?: string;
    kind: NodeKind;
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
     */
    roomScale?: number;
    /** 地面上不能走的区域，按背景图上的矩形。 */
    blocks?: ImageRect[];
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
    /** 着色器材质的片段着色器，原样编译。 */
    shader?: string;
    /** 着色器里非内置 uniform 的取值。名单由代码扫描，这里只留改过的值。 */
    maps?: ShaderParam[];
    /** 文字节点的内容和样式。 */
    textStyle?: TextLook;
}

export interface ScenePose {
    x: number;
    y: number;
    z: number;
    yaw: number;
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
/** 固定视角俯角。对准房间用，比自由视角更斜。 */
export const FIXED_PITCH_MIN = 25 * Math.PI / 180;
export const FIXED_PITCH_MAX = 55 * Math.PI / 180;
/** 固定视角没写俯角时用这个值，大约 35°。 */
export const DEFAULT_FIXED_PITCH = 35 * Math.PI / 180;
export const FOV_MIN = 18;
export const FOV_MAX = 64;
export const DEFAULT_FOV = 50;
/** 固定视角房间大小。1 时主角按 1.3 米画在场景里。 */
export const ROOM_SCALE_MIN = 0.25;
export const ROOM_SCALE_MAX = 4;
export const DEFAULT_ROOM_SCALE = 1;

export function isRoomKind(kind: NodeKind): boolean {
    return kind === "roomBox" || kind === "fixedRoom";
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
    /**
     * 可选的环境片段着色器，原样编译。不写就用天空颜色或全景图。
     * 顶点着色器由场景提供，这里不要写 Shadertoy 的 mainImage。
     */
    env?: string;
    /** 环境着色器里非内置 uniform 的取值。 */
    envMaps?: ShaderParam[];
    /** 每张图的包裹方式。同一地址只有一条。 */
    textures?: SceneTexture[];
}

export const MAX_NODES = 64;
export const MAX_LIGHTS = 8;
/** 环境着色器和对象着色器的正文上限。超长的部分在读入和保存时丢掉。 */
export const MAX_ENV_SHADER = 12000;
/** 一段着色器最多留这么多个参数。贴图、数值、颜色一起算。 */
export const MAX_SHADER_PARAMS = 24;
/** 一段着色器最多这么张额外贴图。再多的采样器用空白图。 */
export const MAX_SHADER_TEXTURES = 8;

export function defaultMaterial(): MeshMaterial {
    return { color: "#d9d3c7", roughness: 0.6, metalness: 0, emissive: "#000000" };
}

/** 图片默认不染色，受光时偏哑光，避免把原图变成金属。 */
export function defaultImageMaterial(): MeshMaterial {
    return { color: "#ffffff", roughness: 1, metalness: 0, emissive: "#000000" };
}

export function emptyScene(): SceneData {
    return { v: 1, nodes: [] };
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
