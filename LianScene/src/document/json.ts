import type { ImagePoint, ImageRect, MeshMaterial, Vec3 } from "../types";

export function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function num(value: unknown, fallback: number): number {
    return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

export function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

export function vec3(value: unknown, fallback: Vec3): Vec3 {
    if (!isRecord(value)) return { ...fallback };
    return { x: num(value.x, fallback.x), y: num(value.y, fallback.y), z: num(value.z, fallback.z) };
}

export function point(value: unknown): ImagePoint | null {
    if (!isRecord(value)) return null;
    const u = num(value.u, NaN);
    const v = num(value.v, NaN);
    if (!Number.isFinite(u) || !Number.isFinite(v)) return null;
    return { u: Math.min(2, Math.max(-1, u)), v: Math.min(2, Math.max(-1, v)) };
}

export function imageRect(value: unknown): ImageRect | null {
    if (!isRecord(value)) return null;
    const u = num(value.u, NaN);
    const v = num(value.v, NaN);
    const w = num(value.w, NaN);
    const h = num(value.h, NaN);
    if (![u, v, w, h].every((item) => Number.isFinite(item))) return null;
    if (w < 0.01 || h < 0.01) return null;
    return {
        u: Math.min(1, Math.max(0, u)),
        v: Math.min(1, Math.max(0, v)),
        w: Math.min(1, Math.max(0.01, w)),
        h: Math.min(1, Math.max(0.01, h)),
    };
}

export function hexColor(value: unknown, fallback: string): string {
    return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value) ? value.toLowerCase() : fallback;
}

export function parseMaterial(value: unknown, fallback: MeshMaterial): MeshMaterial {
    if (!isRecord(value)) return { ...fallback };
    return {
        color: hexColor(value.color, fallback.color),
        roughness: clamp(num(value.roughness, fallback.roughness), 0, 1),
        metalness: clamp(num(value.metalness, fallback.metalness), 0, 1),
        emissive: hexColor(value.emissive, fallback.emissive),
    };
}

export function slotName(value: unknown, max: number): string | undefined {
    if (typeof value !== "string") return undefined;
    const name = value.trim().slice(0, max);
    return name || undefined;
}

export function slotUrl(value: unknown, max: number): string | undefined {
    if (typeof value !== "string") return undefined;
    const url = value.trim().slice(0, max);
    return url || undefined;
}
