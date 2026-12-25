import { isRecord } from "../document/json";
import { MAX_SCRIPT_TEXT } from "../types";

const DANGEROUS = new Set(["__proto__", "constructor", "prototype"]);

export interface JsonCleanOptions {
    maxKeys?: number;
    maxItems?: number;
    maxDepth?: number;
    maxText?: number;
    maxName?: number;
    blockDangerous?: boolean;
}

/** 把脚本能带的值收成可同步的 JSON。超出层数、长度或危险键的部分丢掉。 */
export function cleanJsonValue(value: unknown, depth: number, options: JsonCleanOptions = {}): unknown {
    const maxItems = options.maxItems ?? 32;
    const maxDepth = options.maxDepth ?? 4;
    const maxText = options.maxText ?? MAX_SCRIPT_TEXT;
    const maxName = options.maxName ?? 32;
    const blockDangerous = options.blockDangerous !== false;
    if (value == null) return null;
    if (typeof value === "boolean") return value;
    if (typeof value === "number") return Number.isFinite(value) ? value : undefined;
    if (typeof value === "string") return value.slice(0, maxText);
    if (depth >= maxDepth) return undefined;
    if (Array.isArray(value)) {
        return value.slice(0, maxItems).map((item) => cleanJsonValue(item, depth + 1, options)).filter((item) => item !== undefined);
    }
    if (!isRecord(value)) return undefined;
    const next: Record<string, unknown> = {};
    let count = 0;
    for (const [key, item] of Object.entries(value)) {
        if (count >= maxItems) break;
        const name = key.trim().slice(0, maxName);
        if (!name || (blockDangerous && DANGEROUS.has(name))) continue;
        const clean = cleanJsonValue(item, depth + 1, options);
        if (clean === undefined) continue;
        next[name] = clean;
        count += 1;
    }
    return next;
}

export function cleanJsonObject(value: unknown, maxKeys: number, options: JsonCleanOptions = {}): Record<string, unknown> | undefined {
    if (!isRecord(value)) return undefined;
    const blockDangerous = options.blockDangerous !== false;
    const data: Record<string, unknown> = {};
    let count = 0;
    for (const [key, item] of Object.entries(value)) {
        if (count >= maxKeys) break;
        const name = key.trim().slice(0, options.maxName ?? 32);
        if (!name || (blockDangerous && DANGEROUS.has(name))) continue;
        const clean = cleanJsonValue(item, 0, options);
        if (clean === undefined) continue;
        data[name] = clean;
        count += 1;
    }
    return Object.keys(data).length ? data : undefined;
}
