import { findLib, libId, type ScriptLib } from "../lib";

export interface ScriptUses {
    ok: boolean;
    error: string;
    libs: ScriptLib[];
}

const cache = new Map<string, ScriptUses>();
const USE_LINE = /^\s*\/\/\s*@use\s+([A-Za-z][A-Za-z0-9-]*)@(\d+)\s*$/;

/** 只认文件开头连续注释和空行里的 `// @use 名字@版本`。 */
export function parseUses(source: string): string[] {
    const ids: string[] = [];
    const lines = source.split(/\r?\n/);
    for (const line of lines) {
        const text = line.trim();
        if (!text) continue;
        if (!text.startsWith("//")) break;
        const found = USE_LINE.exec(line);
        if (found) ids.push(`${found[1]}@${found[2]}`);
    }
    return ids;
}

export function resolveUses(source: string): ScriptUses {
    const hit = cache.get(source);
    if (hit) return hit;
    const wanted = parseUses(source);
    const libs: ScriptLib[] = [];
    const seen = new Set<string>();
    const visiting = new Set<string>();
    const walk = (id: string): string => {
        if (seen.has(id)) return "";
        if (visiting.has(id)) return id;
        const item = findLib(id);
        if (!item) return id;
        visiting.add(id);
        for (const dep of item.deps) {
            const bad = walk(dep);
            if (bad) return bad;
        }
        visiting.delete(id);
        seen.add(id);
        libs.push(item);
        return "";
    };
    for (const id of wanted) {
        const bad = walk(id);
        if (bad) {
            const fail = { ok: false, error: `lib:${bad}`, libs: [] };
            cache.set(source, fail);
            return fail;
        }
    }
    const ok = { ok: true, error: "", libs };
    cache.set(source, ok);
    return ok;
}

export function libHookCall(libs: ScriptLib[], hook: string, entry?: number, message?: { from: number; params: unknown }): string {
    const lines: string[] = [];
    for (const item of libs) {
        if (!item.hooks.includes(hook)) continue;
        const global = item.globals[0];
        if (!global) continue;
        if (hook === "onMessage" && message) {
            lines.push(`${global}.onMessage(${Number(message.from)}, ${JSON.stringify(message.params ?? {})});`);
        } else if (hook === "onPlayerLeave") {
            lines.push(`${global}.onPlayerLeave(${Number(entry ?? 0)});`);
        } else {
            lines.push(`${global}.${hook}();`);
        }
    }
    return lines.join("");
}

export function libsHave(libs: ScriptLib[], hook: string): boolean {
    return libs.some((item) => item.hooks.includes(hook));
}

export function usesHash(libs: ScriptLib[]): string {
    return libs.map((item) => `${libId(item)}:${item.source.length}`).join(",");
}
