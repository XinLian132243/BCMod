/** 动作扩展里会改站位的动作。像素偏移按对方插件的绘制设置，再换成场景里的米。 */

export interface ActivityMovePlan {
    mover: number;
    anchor: number;
    kind: "side" | "behind" | "front";
}

/** 满身高 1.75 米、画布 500 像素宽，用来把插件的画面偏移换成米。 */
const PIXEL = 0.875 / 500;

const HUG_IN = new Set(["钻进怀里", "钻入怀里"]);
const HUG_HOLD = new Set(["抱入怀中", "抱在怀里"]);
const SIDE = new Set(["拉到身边", "拉近"]);
const BEHIND = new Set(["移动到身后", "躲到身后"]);

const SOURCE_KEYS = ["SourceCharacter", "SourceCharacterName"];
const TARGET_KEYS = ["TargetCharacter", "DestinationCharacter", "TargetCharacterName", "DestinationCharacterName"];

export function activityName(content: string): string {
    const raw = content.trim();
    // 原作发出的是 ChatOther-ItemTorso-钻进怀里 这种标签，名字在最后一段。
    const tagged = /^(?:Label-)?Chat(?:Self|Other)-[^-]+-(.+)$/.exec(raw);
    if (tagged) return tagged[1];
    return raw.startsWith("Activity") ? raw.slice("Activity".length) : raw;
}

export function planActivityMove(data: {
    Type?: string;
    Content?: string;
    Sender?: number;
    Dictionary?: readonly unknown[] | null;
}): ActivityMovePlan | null {
    if (data.Type !== "Activity" && data.Type !== "Action") return null;
    const name = dictText(data.Dictionary, "ActivityName") ?? activityName(String(data.Content ?? ""));
    const source = dictMember(data.Dictionary, SOURCE_KEYS) ?? (typeof data.Sender === "number" ? data.Sender : null);
    const target = dictMember(data.Dictionary, TARGET_KEYS);
    if (source == null || target == null || source === target) return null;
    if (HUG_IN.has(name)) return { mover: source, anchor: target, kind: "front" };
    if (HUG_HOLD.has(name)) return { mover: source, anchor: target, kind: "behind" };
    if (SIDE.has(name)) return { mover: target, anchor: source, kind: "side" };
    if (BEHIND.has(name)) return { mover: source, anchor: target, kind: "behind" };
    return null;
}

/** 按对方插件的站位，算出要走过去的点。behind 是镜头看向场景的水平方向，身后沿这个方向再往前一点。 */
export function activitySpot(
    kind: ActivityMovePlan["kind"],
    anchor: { x: number; z: number; yaw: number },
    behind?: { x: number; z: number } | null,
): { x: number; z: number } {
    const fx = Math.sin(anchor.yaw);
    const fz = Math.cos(anchor.yaw);
    const lx = -fz;
    const lz = fx;
    if (kind === "side") {
        // 拉到身边：被拉的人在左 75 像素，拉的人在右 75 像素。
        const gap = 150 * PIXEL;
        return { x: anchor.x + lx * gap, z: anchor.z + lz * gap };
    }
    // 钻进怀里站身前，抱入怀中和移动到身后站身后。固定视角只改深度，X 与对方对齐。
    const gap = 80 * PIXEL;
    const dir = behindDir(behind, anchor.yaw);
    const sign = kind === "front" ? -1 : 1;
    return { x: anchor.x + dir.x * gap * sign, z: anchor.z + dir.z * gap * sign };
}

function behindDir(behind: { x: number; z: number } | null | undefined, yaw: number): { x: number; z: number } {
    if (behind) {
        const len = Math.hypot(behind.x, behind.z);
        if (len > 1e-6) return { x: behind.x / len, z: behind.z / len };
    }
    return { x: -Math.sin(yaw), z: -Math.cos(yaw) };
}

function dictText(dictionary: readonly unknown[] | null | undefined, key: string): string | null {
    if (!Array.isArray(dictionary)) return null;
    for (const item of dictionary) {
        if (!item || typeof item !== "object") continue;
        const value = (item as Record<string, unknown>)[key];
        if (typeof value === "string" && value.trim()) return value.trim();
    }
    return null;
}

function dictMember(dictionary: readonly unknown[] | null | undefined, keys: string[]): number | null {
    if (!Array.isArray(dictionary)) return null;
    for (const item of dictionary) {
        if (!item || typeof item !== "object") continue;
        const entry = item as Record<string, unknown>;
        // 新字典是 { SourceCharacter: 2 } / { TargetCharacter: 5 }，旧字典才带 Tag 和 MemberNumber。
        for (const key of keys) {
            if (typeof entry[key] === "number" && Number.isFinite(entry[key])) return entry[key] as number;
        }
        if (typeof entry.Tag !== "string" || !keys.includes(entry.Tag)) continue;
        if (typeof entry.MemberNumber === "number" && Number.isFinite(entry.MemberNumber)) return entry.MemberNumber;
    }
    return null;
}
