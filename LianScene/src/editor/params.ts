import { MAX_SHADER_PARAMS, isRoomKind, type NodeKind, type ShaderParam } from "../types";

/** 着色器参数写回场景前先收干净。空的不留。 */
export function assignParams(params: ShaderParam[] | undefined): ShaderParam[] | undefined {
    const next = cleanParams(params ?? []);
    return next.length ? next : undefined;
}

export function withDefaults(params: ShaderParam[], defaults: ShaderParam[]): ShaderParam[] {
    const next = params.map((item) => ({ ...item, value: item.value ? [...item.value] : undefined }));
    for (const item of defaults) {
        if (next.some((saved) => saved.name === item.name)) continue;
        next.push({ ...item, value: item.value ? [...item.value] : undefined });
    }
    return next;
}

export function cleanParams(params: ShaderParam[]): ShaderParam[] {
    const next: ShaderParam[] = [];
    const seen = new Set<string>();
    for (const item of params) {
        if (next.length >= MAX_SHADER_PARAMS) break;
        const name = item.name.trim().slice(0, 32);
        if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) || seen.has(name)) continue;
        const url = item.url?.trim().slice(0, 500) ?? "";
        const color = item.color && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$/.test(item.color) ? item.color.toLowerCase() : "";
        const value = (item.value ?? []).filter((entry) => Number.isFinite(entry)).slice(0, 4).map((entry) => Math.min(1e6, Math.max(-1e6, entry)));
        if (!url && !color && !value.length) continue;
        seen.add(name);
        const param: ShaderParam = { name };
        if (url) param.url = url;
        if (color) param.color = color;
        if (value.length) param.value = value;
        next.push(param);
    }
    return next;
}

export function shadable(kind: NodeKind): boolean {
    return kind === "image" || kind === "model" || kind === "sheet" || isRoomKind(kind) || kind === "mesh" || kind === "post";
}
