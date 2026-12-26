import rawSamples from "../../docs/samples/nodes/samples.json";
import { SCRIPT_SAMPLES } from "../document/scriptSamples";
import { useEnglish } from "../locale";
import { parseFavorite, type Favorite } from "./favorites";

/**
 * 官方节点范例。文件在 docs/samples/nodes/samples.json，图片在同目录的 assets 下，
 * 跟着仓库发到 GitHub Pages。资产里的相对网址按这个地址补全。
 */
export const SAMPLE_BASE = "https://xinlian132243.github.io/BCMod/LianScene/docs/samples/nodes/";

/** 范例 id 都带这个前缀，和本地收藏的 GUID 分开。 */
export const SAMPLE_PREFIX = "sample:";

export interface NodeSample extends Favorite {
    /** 列表和详情上的一句说明。 */
    note: string;
}

type Text = string | { zh?: string; en?: string };

function pickText(value: unknown): string {
    if (typeof value === "string") return value;
    if (!value || typeof value !== "object") return "";
    const text = value as { zh?: unknown; en?: unknown };
    const en = typeof text.en === "string" ? text.en : "";
    const zh = typeof text.zh === "string" ? text.zh : "";
    return useEnglish() ? en || zh : zh || en;
}

/** 相对网址按范例目录补全，已经带协议的保持原样。 */
function sampleUrl(url: string, base: string): string {
    if (/^[a-z][a-z0-9+.-]*:/i.test(url)) return url;
    return new URL(url.replace(/^\.\//, ""), base).href;
}

/** 脚本资产写 sample 时，用扩展里自带的同名范例脚本正文。 */
function sampleAsset(value: unknown, base: string, scripts: { id: string; source: string }[]): unknown {
    if (!value || typeof value !== "object") return value;
    const asset = { ...(value as Record<string, unknown>) };
    if (typeof asset.url === "string" && asset.url.trim()) asset.url = sampleUrl(asset.url.trim(), base);
    if (asset.kind === "script" && typeof asset.sample === "string") {
        const script = scripts.find((item) => item.id === asset.sample);
        if (script) asset.source = script.source;
    }
    delete asset.sample;
    return asset;
}

/** 读入范例。坏的条目跳过，不影响其余。 */
export function readSamples(list: unknown = rawSamples, base = SAMPLE_BASE, scripts: { id: string; source: string }[] = SCRIPT_SAMPLES): NodeSample[] {
    if (!Array.isArray(list)) return [];
    const out: NodeSample[] = [];
    for (const raw of list) {
        if (!raw || typeof raw !== "object") continue;
        const entry = raw as { id?: unknown; name?: Text; note?: Text; folder?: Text; mode?: unknown; nodes?: unknown; assets?: unknown };
        if (typeof entry.id !== "string" || !entry.id) continue;
        const assets = Array.isArray(entry.assets) ? entry.assets.map((item) => sampleAsset(item, base, scripts)) : [];
        // 文件夹和名字一样按界面语言取，用 / 分层。
        const item = parseFavorite({ id: `${SAMPLE_PREFIX}${entry.id}`, name: pickText(entry.name), folder: pickText(entry.folder), mode: entry.mode, nodes: entry.nodes, assets, savedAt: 0 });
        if (!item) continue;
        out.push({ ...item, note: pickText(entry.note) });
    }
    return out;
}

export function isSampleId(id: string): boolean {
    return id.startsWith(SAMPLE_PREFIX);
}
