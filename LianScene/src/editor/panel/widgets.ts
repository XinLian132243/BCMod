import { askConfirm } from "../confirmDialog";
import { roleLabels, t } from "../../locale";
import { defaultNum, shaderDecls, type ShaderDecl } from "../../scene/shaderPlate";
import type { NodeRole, ShaderParam } from "../../types";

const ENV_DECLARATIONS = `uniform float uTime;
uniform vec2 uResolution;
varying vec2 vUv;
varying vec3 vDirection;`;

export const ENV_SAMPLE = `${ENV_DECLARATIONS}

void main() {
    vec3 dir = normalize(vDirection);
    float h = clamp(dir.y * 0.5 + 0.5, 0.0, 1.0);
    vec3 color = mix(vec3(0.07, 0.09, 0.16), vec3(0.55, 0.72, 0.92), h);
    color += 0.05 * sin(uTime + vUv.x * 6.2831);
    color *= 0.85 + 0.15 * (gl_FragCoord.x / uResolution.x);
    gl_FragColor = linearToOutputTexel(vec4(color, 1.0));
}`;

const OBJECT_DECLARATIONS = `uniform float uTime;
uniform vec2 uResolution;
uniform sampler2D uMap;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPosition;`;

export const OBJECT_SAMPLE = `${OBJECT_DECLARATIONS}

void main() {
    vec4 tex = texture2D(uMap, vUv);
    float light = 0.45 + 0.55 * clamp(vNormal.y, 0.0, 1.0);
    vec3 color = tex.rgb * light + 0.08 * sin(uTime + vWorldPosition.x);
    gl_FragColor = linearToOutputTexel(vec4(color, tex.a));
}`;

export function cssEscape(value: string): string {
    return value.replace(/[^a-zA-Z0-9_-]/g, "");
}

export function checkLabel(text: string, box: HTMLInputElement): HTMLElement {
    const label = document.createElement("label");
    label.className = "lse-check";
    const name = document.createElement("span");
    name.textContent = text;
    label.append(box, name);
    return label;
}

export function choice<T extends string>(labels: Record<T, string>, current: T): HTMLSelectElement {
    const select = document.createElement("select");
    for (const [value, label] of Object.entries(labels) as [T, string][]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        if (value === current) option.selected = true;
        select.appendChild(option);
    }
    return select;
}

export function colorInput(value: string): HTMLInputElement {
    const el = document.createElement("input");
    el.type = "color";
    el.value = toColor(value);
    return el;
}

export function rangeInput(value: number): HTMLInputElement {
    const el = document.createElement("input");
    el.type = "range";
    el.min = "0";
    el.max = "1";
    el.step = "0.05";
    el.value = String(Math.min(1, Math.max(0, value)));
    return el;
}

export function roleSelect(current: NodeRole): HTMLSelectElement {
    const select = document.createElement("select");
    for (const [value, label] of Object.entries(roleLabels()) as [NodeRole, string][]) {
        const option = document.createElement("option");
        option.value = value;
        option.textContent = label;
        if (value === current) option.selected = true;
        select.appendChild(option);
    }
    return select;
}

export function section(title: string, ...children: HTMLElement[]): HTMLElement {
    const box = document.createElement("section");
    box.className = "lse-section";
    const name = document.createElement("div");
    name.className = "lse-kicker";
    name.textContent = title;
    box.append(name, ...children);
    return box;
}

export function hint(text: string): HTMLElement {
    const el = document.createElement("div");
    el.className = "lse-hint";
    el.textContent = text;
    return el;
}

export function labeled(name: string, field: HTMLElement): HTMLElement {
    const wrap = document.createElement("label");
    wrap.className = "lse-field";
    const title = document.createElement("span");
    title.textContent = name;
    wrap.append(title, field);
    return wrap;
}

export function input(placeholder: string): HTMLInputElement {
    const el = document.createElement("input");
    el.placeholder = placeholder;
    return el;
}

export function askDropAsset(refs: string[], onConfirm: () => void): void {
    void askConfirm({
        title: t("ui.dropAsset"),
        body: t("ui.dropAssetBody"),
        okText: t("ui.delete"),
        lines: refs,
        danger: true,
    }).then((ok) => {
        if (ok) onConfirm();
    });
}

export function askDropLibraryAsset(refs: string[], onConfirm: () => void): void {
    void askConfirm({
        title: t("ui.dropLibraryAsset"),
        body: refs.length ? t("ui.dropLibraryAssetBody") : t("ui.dropLibraryAssetNone"),
        okText: t("ui.delete"),
        lines: refs,
        danger: true,
    }).then((ok) => {
        if (ok) onConfirm();
    });
}

export function askDeleteScene(onConfirm: () => void): void {
    void askConfirm({
        title: t("ui.deleteScene"),
        body: t("ui.deleteBody"),
        okText: t("ui.delete"),
        danger: true,
    }).then((ok) => {
        if (ok) onConfirm();
    });
}

export function button(text: string, onClick: () => void, variant: "ghost" | "primary" | "danger" = "ghost"): HTMLButtonElement {
    const el = document.createElement("button");
    el.type = "button";
    el.className = variant === "ghost" ? "lse-btn" : `lse-btn lse-btn-${variant}`;
    el.textContent = text;
    el.onclick = (event) => {
        event.stopPropagation();
        onClick();
    };
    return el;
}

/** 正在输入的半截数字先不提交，避免把画面打成 0。 */
export function liveNumber(text: string, integer: boolean): number | null {
    const raw = text.trim();
    if (!/^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(raw)) return null;
    const parsed = Number(raw);
    if (!Number.isFinite(parsed)) return null;
    return integer ? Math.round(parsed) : parsed;
}

export function declSig(source: string, reserved: ReadonlySet<string>): string {
    return shaderDecls(source, reserved)
        .map((decl) => `${decl.kind}:${decl.name}:${decl.label}:${decl.min ?? ""}:${decl.max ?? ""}:${decl.def?.color ?? ""}:${(decl.def?.value ?? []).join("/")}`)
        .join(",");
}

export function numberRow(decl: ShaderDecl, current: number, commit: () => void): { box: HTMLElement; field: HTMLInputElement } {
    const field = document.createElement("input");
    field.type = "number";
    field.step = decl.kind === "int" ? "1" : "any";
    field.value = String(current);
    field.oninput = commit;
    field.onchange = commit;
    const ranged = decl.min != null && decl.max != null;
    if (!ranged) return { box: field, field };
    const min = decl.min ?? 0;
    const max = decl.max ?? 1;
    const bar = document.createElement("input");
    bar.type = "range";
    bar.min = String(min);
    bar.max = String(max);
    bar.step = decl.kind === "int" ? "1" : String((max - min) / 1000);
    bar.value = String(Math.min(max, Math.max(min, current)));
    const pull = (raw: number): number => decl.kind === "int" ? Math.round(raw) : raw;
    bar.oninput = () => {
        field.value = String(pull(Number(bar.value)));
        commit();
    };
    field.oninput = () => {
        const parsed = Number(field.value);
        if (!Number.isFinite(parsed)) return;
        bar.value = String(Math.min(max, Math.max(min, parsed)));
    };
    const box = document.createElement("div");
    box.className = "lse-num";
    box.append(field, bar);
    return { box, field };
}

export function urlSig(params: ShaderParam[] | undefined): string {
    return (params ?? []).map((item) => `${item.name}:${item.url ?? ""}`).join(",");
}

export function storedParam(decl: ShaderDecl, param: ShaderParam | undefined): ShaderParam[] {
    if (!param) return [];
    if (decl.kind === "sampler2D") {
        const url = param.url?.trim() ?? "";
        return url ? [{ name: decl.name, url }] : [];
    }
    if (decl.kind === "vec3" || decl.kind === "vec4") {
        const color = param.color?.toLowerCase() ?? "";
        if (!/^#[0-9a-f]{6}([0-9a-f]{2})?$/.test(color)) return [];
        return [{ name: decl.name, color: decl.kind === "vec4" && color.length === 7 ? `${color}ff` : color }];
    }
    const count = decl.kind === "vec2" ? 2 : 1;
    const value = Array.from({ length: count }, (_, index) => {
        const entry = param.value?.[index];
        return typeof entry === "number" && Number.isFinite(entry) ? entry : defaultNum(decl, index);
    });
    // 和注释里的初始值一样就不写进存档，少占房间数据。没写初始值时等价于旧的「全 0 不存」。
    if (value.every((entry, index) => entry === defaultNum(decl, index))) return [];
    return [{ name: decl.name, value }];
}

export function alphaOf(color: string | undefined): number {
    if (!color || !/^#[0-9a-fA-F]{8}$/.test(color)) return 1;
    return parseInt(color.slice(7, 9), 16) / 255;
}

export function alphaHex(alpha: number): string {
    const byte = Math.round(Math.min(1, Math.max(0, alpha)) * 255);
    return byte.toString(16).padStart(2, "0");
}

export function toColor(value: string | undefined): string {
    return value && /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#d9d3c7";
}

export function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

export function formatNum(value: number): string {
    if (!Number.isFinite(value)) return "0";
    return String(Math.round(value * 100) / 100);
}
