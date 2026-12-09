/** 图片上的点，u/v 都是 0 到 1，v 向下增大。 */
export interface ImagePoint {
    u: number;
    v: number;
}

export interface Vec3 {
    x: number;
    y: number;
    z: number;
}

export type NodeKind = "image" | "model" | "roomBox" | "skybox" | "mesh" | "light";
export type NodeRole = "ground" | "wall" | "prop" | "byNormal";
export type MeshShape = "box" | "plane" | "sphere";
export type LightType = "directional" | "point" | "spot";
export type SceneMode = "fixed" | "free";
/** 图片怎么朝向。面片用节点旋转；面向相机会跟着镜头转；水平面向只左右转，仍然立在地上。 */
export type ImageFacing = "plane" | "camera" | "upright";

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
    billboard: boolean;
    /** 仅图片。缺省是面片。旧数据 billboard 为 true 时当作面向相机。 */
    facing?: ImageFacing;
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
    /** 远处墙面四角：左上、左下、右上、右下。 */
    corners?: ImagePoint[];
    /** 第六面（近边）是否封上。封上时用纯色，不用背景图。 */
    frontClosed?: boolean;
    frontColor?: string;
    /** 父节点 id。没有则挂在场景根上。同一父节点下的顺序就是数组顺序。 */
    parent?: string;
}

export interface ScenePose {
    x: number;
    y: number;
    z: number;
    yaw: number;
}

/** 入口。朝向用 rotation.y，并写进 yaw，方便旧数据只读 yaw。 */
export interface SceneSpawn {
    x: number;
    y: number;
    z: number;
    yaw: number;
    rotation: Vec3;
    scale: Vec3;
}

/** 相机俯角范围（弧度）。最低 5°，再高会几乎垂直往下看。 */
export const PITCH_MIN = 5 * Math.PI / 180;
export const PITCH_MAX = 0.78;
/** 固定视角缺省俯角。旧场景没写这个角时用它。 */
export const DEFAULT_FIXED_PITCH = 0.32;

export interface SceneData {
    v: 1;
    /** 缺省按自由场景处理，避免旧房间被锁住视角。 */
    mode?: SceneMode;
    /** 固定视角的相机俯角，弧度。缺省用 DEFAULT_FIXED_PITCH。 */
    pitch?: number;
    nodes: SceneNode[];
    spawn?: SceneSpawn;
}

export const MAX_NODES = 32;
export const MAX_LIGHTS = 8;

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

/** 远处墙面：左上、左下、右上、右下。 */
export function defaultCorners(): ImagePoint[] {
    return [
        { u: 0.32, v: 0.18 },
        { u: 0.24, v: 0.58 },
        { u: 0.68, v: 0.18 },
        { u: 0.76, v: 0.58 },
    ];
}
