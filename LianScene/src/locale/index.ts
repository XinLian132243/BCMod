import type { LightType, MeshShape, NodeKind, NodeRole, WrapMode } from "../types";
import { messages, type MessageKey } from "./text";

export type { MessageKey };

/** 游戏当前语言。只看已经生效的 TranslationLanguage。 */
function gameLanguage(): string {
    const live = (globalThis as { TranslationLanguage?: unknown }).TranslationLanguage;
    const code = typeof live === "string" ? live.trim() : "";
    return code || "CN";
}

/** 游戏语言是简体或繁体时用中文，其余语言用英文。 */
export function useEnglish(): boolean {
    const code = gameLanguage();
    return code !== "CN" && code !== "TW";
}

/** 排序用的语言标记。 */
export function uiLocale(): string {
    return useEnglish() ? "en" : "zh";
}

/** 同一张图上的多个称呼。中文用顿号，英文用逗号。 */
export function labelSep(): string {
    return useEnglish() ? ", " : "、";
}

export function t(key: MessageKey, vars?: Record<string, string | number>): string {
    const row = messages[key];
    const text = useEnglish() ? row.en : row.zh;
    if (!vars) return text;
    return text.replace(/\{([A-Za-z0-9_]+)\}/g, (all, name: string) => {
        const value = vars[name];
        return value === undefined ? all : String(value);
    });
}

const KIND_KEY: Record<NodeKind, MessageKey> = {
    image: "kind.image",
    model: "kind.model",
    roomBox: "kind.roomBox",
    fixedRoom: "kind.fixedRoom",
    sheet: "kind.sheet",
    skybox: "kind.skybox",
    mesh: "kind.mesh",
    light: "kind.light",
    text: "kind.text",
    post: "kind.post",
};

const SHAPE_KEY: Record<MeshShape, MessageKey> = {
    box: "shape.box",
    plane: "shape.plane",
    sphere: "shape.sphere",
};

const LIGHT_KEY: Record<LightType, MessageKey> = {
    point: "light.point",
    directional: "light.directional",
    spot: "light.spot",
};

const WRAP_KEY: Record<WrapMode, MessageKey> = {
    repeat: "wrap.repeat",
    clamp: "wrap.clamp",
    mirror: "wrap.mirror",
};

const ROLE_KEY: Record<NodeRole, MessageKey> = {
    ground: "role.ground",
    wall: "role.wall",
    prop: "role.prop",
    byNormal: "role.byNormal",
};

export function kindLabel(kind: NodeKind): string {
    return t(KIND_KEY[kind]);
}

export function shapeLabels(): Record<MeshShape, string> {
    return { box: t(SHAPE_KEY.box), plane: t(SHAPE_KEY.plane), sphere: t(SHAPE_KEY.sphere) };
}

export function lightLabels(): Record<LightType, string> {
    return { point: t(LIGHT_KEY.point), directional: t(LIGHT_KEY.directional), spot: t(LIGHT_KEY.spot) };
}

export function wrapLabel(mode: WrapMode): string {
    return t(WRAP_KEY[mode]);
}

export function roleLabels(): Record<NodeRole, string> {
    return {
        ground: t(ROLE_KEY.ground),
        wall: t(ROLE_KEY.wall),
        prop: t(ROLE_KEY.prop),
        byNormal: t(ROLE_KEY.byNormal),
    };
}

export function catalogLabel(group: "emo" | "map", id: string): string {
    return textOf(group, id) ?? id;
}

/** 表情和地图分类的显示名。名单里没有的返回空。 */
export function textOf(group: "emo" | "map", id: string): string | undefined {
    const key = `${group}.${id}` as MessageKey;
    return key in messages ? t(key) : undefined;
}
