import rainyNight from "../../docs/samples/scenes/室内雨夜-indoor-rain.json";
import seaTrain from "../../docs/samples/scenes/海上列车-sea-train.json";
import { cloneScene } from "../document/nodes";
import { parseScene } from "../document/parse";
import { useEnglish } from "../locale";
import type { SceneData, SceneMode } from "../types";

/**
 * 官方场景范例。文件在 docs/samples/scenes，文件名是 中文-英文，图片在同目录的 assets 下。
 * 相对网址按这个地址补全。
 */
export const SCENE_SAMPLE_BASE = "https://xinlian132243.github.io/BCMod/LianScene/docs/samples/scenes/";

export const SCENE_SAMPLE_PREFIX = "scene-sample:";

export interface SceneSample {
    id: string;
    name: string;
    note: string;
    scene: SceneData;
    /** 这份范例能用的场景模式。 */
    modes: SceneMode[];
    /** 列表缩略图。没有时留空。 */
    preview: string;
}

type Text = string | { zh?: string; en?: string };

interface SceneSampleEntry {
    id: string;
    name: Text;
    note: Text;
    preview?: string;
    modes: SceneMode[];
    scene: unknown;
}

const ENTRIES: SceneSampleEntry[] = [
    {
        id: "indoor-rain",
        name: { zh: "室内雨夜", en: "Indoor rainy night" },
        note: {
            zh: "固定视角室内。玻璃雨、远景城市和间歇闪电都画在环境着色器里。",
            en: "A fixed-view room. Glass rain, the city, and lightning are drawn by the environment shader.",
        },
        preview: "assets/indoor-rain.jpg",
        modes: ["2d", "fixed"],
        scene: rainyNight,
    },
    {
        id: "sea-train",
        name: { zh: "海上列车", en: "Sea train" },
        note: {
            zh: "海面远景画在背景着色器里，镜头左右移动时海面跟得比车厢慢。吊环会晃，阳光和泛光会跟着遮挡一起变化。",
            en: "The moving sea is drawn by the background shader and lags behind the carriage when the view slides sideways. Hand rings sway, and sunlight and bloom change with the passing shade.",
        },
        preview: "assets/sea-train.jpg",
        modes: ["2d", "fixed"],
        scene: seaTrain,
    },
];

function pickText(value: Text): string {
    if (typeof value === "string") return value;
    const en = value.en ?? "";
    const zh = value.zh ?? "";
    return useEnglish() ? en || zh : zh || en;
}

function sampleUrl(url: string, base: string): string {
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
    return new URL(url.replace(/^\.\//, ""), base).href;
}

function withSampleUrls(value: unknown, base: string): unknown {
    if (!value || typeof value !== "object") return value;
    const scene = JSON.parse(JSON.stringify(value)) as { assets?: unknown };
    if (!Array.isArray(scene.assets)) return scene;
    scene.assets = scene.assets.map((item) => {
        if (!item || typeof item !== "object") return item;
        const asset = { ...(item as Record<string, unknown>) };
        if (typeof asset.url === "string" && asset.url.trim()) asset.url = sampleUrl(asset.url.trim(), base);
        return asset;
    });
    return scene;
}

/** 读入场景范例。坏的条目跳过。 */
export function readSceneSamples(list: SceneSampleEntry[] = ENTRIES, base = SCENE_SAMPLE_BASE): SceneSample[] {
    const out: SceneSample[] = [];
    for (const entry of list) {
        if (!entry.id) continue;
        const scene = parseScene(withSampleUrls(entry.scene, base));
        if (!scene) continue;
        out.push({
            id: `${SCENE_SAMPLE_PREFIX}${entry.id}`,
            name: pickText(entry.name),
            note: pickText(entry.note),
            scene,
            modes: entry.modes.filter((mode) => mode === "2d" || mode === "fixed" || mode === "free"),
            preview: entry.preview ? sampleUrl(entry.preview, base) : "",
        });
    }
    return out;
}

/** 按模式取出范例场景。背景模式把固定视角的房间图改成背景图，雨夜着色器仍留着。 */
export function sceneSampleFor(sample: SceneSample, mode: SceneMode): SceneData | null {
    if (!sample.modes.includes(mode)) return null;
    if (mode === sample.scene.mode || (!sample.scene.mode && mode === "free")) return cloneScene(sample.scene);
    if (mode !== "2d" || sample.scene.mode !== "fixed") return null;
    const next = cloneScene(sample.scene);
    next.mode = "2d";
    delete next.spawn;
    delete next.pitch;
    delete next.fov;
    for (const node of next.nodes) {
        if (node.kind !== "fixedRoom") continue;
        node.kind = "sheet";
        node.role = "prop";
        delete node.corners;
        delete node.nearHeight;
        delete node.farHeight;
        delete node.roomScale;
        delete node.frontClosed;
        delete node.frontColor;
        delete node.farDistance;
        delete node.blocks;
    }
    return next;
}

export function sceneSamplesFor(mode: SceneMode, list = readSceneSamples()): SceneSample[] {
    return list.filter((sample) => sample.modes.includes(mode));
}

export function isSceneSampleId(id: string): boolean {
    return id.startsWith(SCENE_SAMPLE_PREFIX);
}
