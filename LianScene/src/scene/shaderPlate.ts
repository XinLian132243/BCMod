import { Color, Vector2, Vector3, Vector4, type Texture } from "three";
import { MAX_SHADER_PARAMS, MAX_SHADER_TEXTURES, type NodeKind, type ShaderParam } from "../types";

/** 房间背景、2D 背景和叠图共用的取样约定：片段着色器只采 vUv。 */

export const PLATE_VERTEX = `varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const ENV_VERTEX = `varying vec2 vUv;
varying vec3 vDirection;
void main() {
    vUv = uv;
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vDirection = worldPosition.xyz - cameraPosition;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

export const OBJECT_VERTEX = `varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vWorldPosition;
void main() {
    vUv = uv;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 worldPosition = modelMatrix * vec4(position, 1.0);
    vWorldPosition = worldPosition.xyz;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** 叠在背景上的图片。没有自定义着色器时用这一份。 */
export const IMAGE_FRAGMENT = `uniform sampler2D uMap;
varying vec2 vUv;
void main() {
    gl_FragColor = linearToOutputTexel(texture2D(uMap, vUv));
}`;

/** 旧着色器没写 vUv 时补上，避免链接失败。 */
export function ensureUv(source: string): string {
    return source.includes("vUv") ? source : `varying vec2 vUv;\n${source}`;
}

/** 引擎自己写的 uniform。扫到这些名字时不出现在参数里。 */
export const OBJECT_RESERVED = new Set(["uMap", "uTime", "uClock", "uDate", "uResolution"]);
export const BACKDROP_RESERVED = new Set(["uMap", "uTime", "uClock", "uDate", "uResolution", "uLocked", "uZoom", "uCenter", "uFocus", "uDistance", "uRefMatrix", "uInvMatrix", "uFit"]);
export const ENV_RESERVED = new Set(["uTime", "uClock", "uDate", "uResolution", "uZoom", "uCenter", "uFocus"]);
export const POST_RESERVED = new Set(["uScene", "uTime", "uClock", "uDate", "uResolution"]);

/** 原作 CurrentTime 是校过的系统时间，单位毫秒。没有时退回本机时间。 */
function systemInstant(): Date {
    const now = typeof CurrentTime === "number" && Number.isFinite(CurrentTime) ? CurrentTime : Date.now();
    return new Date(now);
}

/**
 * 本地当天从零点起的秒。小数是这一秒里的时刻，一帧大约 0.016。
 * 日期放在 uDate，不和秒加在同一个 float 里。
 */
export function systemSeconds(instant = systemInstant()): number {
    return instant.getHours() * 3600 + instant.getMinutes() * 60 + instant.getSeconds() + instant.getMilliseconds() / 1000;
}

/** 本地年月日。三位都在 float 能精确表示的整数里。 */
export function systemDate(target: Vector3, instant = systemInstant()): Vector3 {
    return target.set(instant.getFullYear(), instant.getMonth() + 1, instant.getDate());
}

const UNIFORM_LINE = /^\s*uniform\s+(?:(?:lowp|mediump|highp)\s+)?(sampler2D|float|int|vec2|vec3|vec4)\s+([A-Za-z_][A-Za-z0-9_]*)\s*;\s*$/;
const scratch = new Color();

export type ShaderDeclKind = "sampler2D" | "float" | "int" | "vec2" | "vec3" | "vec4";

export interface ShaderDecl {
    kind: ShaderDeclKind;
    name: string;
    /** 同一行 // 或块注释里的别名，不含末尾的范围。空着就用变量名。 */
    label: string;
    /** 别名后面的 [最小, 最大]。两个数不相等才算配上。 */
    min?: number;
    max?: number;
}

/** 这个节点的着色器里，哪些 uniform 留给引擎。 */
export function reservedFor(kind: NodeKind): ReadonlySet<string> {
    if (kind === "post") return POST_RESERVED;
    if (kind === "fixedRoom" || kind === "sheet") return BACKDROP_RESERVED;
    return OBJECT_RESERVED;
}

/** 按代码从上往下扫非内置 uniform。一行一个，注释就是别名。 */
export function shaderDecls(source: string, reserved: ReadonlySet<string>): ShaderDecl[] {
    const decls: ShaderDecl[] = [];
    const seen = new Set<string>();
    for (const line of source.split(/\r?\n/)) {
        const { code, label } = lineAlias(line);
        const found = UNIFORM_LINE.exec(code);
        const kind = found?.[1] as ShaderDeclKind | undefined;
        const name = found?.[2] ?? "";
        if (!kind || !name || reserved.has(name) || seen.has(name)) continue;
        seen.add(name);
        if (decls.length >= MAX_SHADER_PARAMS) break;
        const alias = splitAlias(label);
        decls.push({ kind, name, label: alias.label, min: alias.min, max: alias.max });
    }
    return decls;
}

/** 代码里已经删掉的参数丢掉，还在的取值留着。 */
export function keptParams(source: string, params: ShaderParam[] | undefined, reserved: ReadonlySet<string>): ShaderParam[] {
    const names = new Set(shaderDecls(source, reserved).map((decl) => decl.name));
    return (params ?? []).filter((item) => names.has(item.name));
}

/** 取值或声明变了才需要重新绑。别名不影响着色器。 */
export function bindingKey(source: string, params: ShaderParam[] | undefined, reserved: ReadonlySet<string>): string {
    const decls = shaderDecls(source, reserved).map((decl) => `${decl.kind}:${decl.name}`).join(",");
    const saved = (params ?? []).map((item) => `${item.name}\0${item.url ?? ""}\0${item.color ?? ""}\0${(item.value ?? []).join(",")}`).join("\n");
    return `${decls}\0${saved}`;
}

/**
 * 把扫到的参数写进 uniforms。采样器交给 textureFor，空网址也要给一张图。
 * 返回这次绑上的名字，方便清掉已经删掉的 uniform。
 */
export function applyShaderParams(
    uniforms: Record<string, { value: unknown }>,
    source: string,
    params: ShaderParam[] | undefined,
    reserved: ReadonlySet<string>,
    textureFor: (name: string, url: string) => Texture,
): string[] {
    const names: string[] = [];
    let textures = 0;
    for (const decl of shaderDecls(source, reserved)) {
        names.push(decl.name);
        const param = params?.find((item) => item.name === decl.name);
        if (decl.kind === "sampler2D") {
            textures += 1;
            const url = textures <= MAX_SHADER_TEXTURES ? param?.url?.trim() ?? "" : "";
            const texture = textureFor(decl.name, url);
            const slot = uniforms[decl.name];
            if (slot) slot.value = texture;
            else uniforms[decl.name] = { value: texture };
            continue;
        }
        writeValue(uniforms, decl, param);
    }
    return names;
}

function writeValue(uniforms: Record<string, { value: unknown }>, decl: ShaderDecl, param: ShaderParam | undefined): void {
    const slot = uniforms[decl.name];
    if (decl.kind === "float") {
        if (!slot || typeof slot.value !== "number") uniforms[decl.name] = { value: readNum(param, 0, 0) };
        else slot.value = readNum(param, 0, 0);
        return;
    }
    if (decl.kind === "int") {
        const next = Math.round(readNum(param, 0, 0));
        if (!slot || typeof slot.value !== "number") uniforms[decl.name] = { value: next };
        else slot.value = next;
        return;
    }
    if (decl.kind === "vec2") {
        const value = slot?.value instanceof Vector2 ? slot.value : new Vector2();
        value.set(readNum(param, 0, 0), readNum(param, 1, 0));
        if (!slot || !(slot.value instanceof Vector2)) uniforms[decl.name] = { value };
        return;
    }
    if (decl.kind === "vec3") {
        const value = slot?.value instanceof Color ? slot.value : new Color();
        value.set(rgbOf(param));
        if (!slot || !(slot.value instanceof Color)) uniforms[decl.name] = { value };
        return;
    }
    const value = slot?.value instanceof Vector4 ? slot.value : new Vector4(1, 1, 1, 1);
    scratch.set(rgbOf(param));
    value.set(scratch.r, scratch.g, scratch.b, alphaOf(param));
    if (!slot || !(slot.value instanceof Vector4)) uniforms[decl.name] = { value };
}

function readNum(param: ShaderParam | undefined, index: number, fallback: number): number {
    const value = param?.value?.[index];
    if (typeof value !== "number" || !Number.isFinite(value)) return fallback;
    return Math.min(1e6, Math.max(-1e6, value));
}

function rgbOf(param: ShaderParam | undefined): string {
    const color = param?.color ?? "";
    return /^#[0-9a-fA-F]{6}/.test(color) ? color.slice(0, 7) : "#ffffff";
}

function alphaOf(param: ShaderParam | undefined): number {
    const color = param?.color ?? "";
    if (!/^#[0-9a-fA-F]{8}$/.test(color)) return 1;
    return parseInt(color.slice(7, 9), 16) / 255;
}

const RANGE = /\[\s*(-?(?:\d+\.?\d*|\.\d+))\s*[,，]\s*(-?(?:\d+\.?\d*|\.\d+))\s*\]\s*$/;

/** 别名末尾的 [0, 1] 是滑动范围。配不上就整段仍当别名。 */
function splitAlias(raw: string): { label: string; min?: number; max?: number } {
    const text = raw.trim();
    const found = RANGE.exec(text);
    if (!found) return { label: text.slice(0, 32) };
    const min = Number(found[1]);
    const max = Number(found[2]);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) return { label: text.slice(0, 32) };
    const label = text.slice(0, found.index).trim().slice(0, 32);
    return { label, min: Math.min(min, max), max: Math.max(min, max) };
}

function lineAlias(line: string): { code: string; label: string } {
    const slash = line.indexOf("//");
    if (slash >= 0) return { code: line.slice(0, slash), label: line.slice(slash + 2).trim() };
    const block = /\/\*\s*([\s\S]*?)\s*\*\//.exec(line);
    if (block && block.index != null) {
        const code = `${line.slice(0, block.index)} ${line.slice(block.index + block[0].length)}`;
        return { code, label: (block[1] ?? "").trim() };
    }
    return { code: line, label: "" };
}

export function writeTime(uniforms: { uTime?: { value: unknown }; uClock?: { value: unknown }; uDate?: { value: unknown } } | undefined, seconds: number): void {
    const elapsed = uniforms?.uTime;
    if (elapsed) elapsed.value = seconds;
    const instant = systemInstant();
    const clock = uniforms?.uClock;
    if (clock) clock.value = systemSeconds(instant);
    const date = uniforms?.uDate?.value;
    if (date instanceof Vector3) systemDate(date, instant);
}
