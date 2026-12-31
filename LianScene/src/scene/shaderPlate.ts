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

/** 注释末尾 `= ` 写的初始值。数值用 value，颜色用 color。 */
export interface ShaderDefault {
    value?: number[];
    color?: string;
}

export interface ShaderDecl {
    kind: ShaderDeclKind;
    name: string;
    /** 同一行 // 或块注释里的别名，不含末尾的范围和初始值。空着就用变量名。 */
    label: string;
    /** 别名后面的 [最小, 最大]。两个数不相等才算配上。 */
    min?: number;
    max?: number;
    /** 这个参数没被改过时按它赋值，而不是 0 或白色。 */
    def?: ShaderDefault;
}

/** 这个节点的着色器里，哪些 uniform 留给引擎。 */
export function reservedFor(kind: NodeKind): ReadonlySet<string> {
    if (kind === "post") return POST_RESERVED;
    if (kind === "fixedRoom" || kind === "sheet") return BACKDROP_RESERVED;
    return OBJECT_RESERVED;
}

/** 按代码从上往下扫非内置 uniform。一行一个，注释就是别名。 */
/**
 * 扫描结果按源码缓存。同一份源码每帧都要扫，不缓存的话整段正文每帧都要按行跑一遍正则。
 * 保留名单是模块级常量，按它分桶。
 */
const declCache = new WeakMap<ReadonlySet<string>, Map<string, ShaderDecl[]>>();
/** 场景里的着色器远到不了这个数。只为挡住反复编辑正文时的无限增长。 */
const DECL_CACHE_MAX = 64;

export function shaderDecls(source: string, reserved: ReadonlySet<string>): ShaderDecl[] {
    let bucket = declCache.get(reserved);
    if (!bucket) {
        bucket = new Map();
        declCache.set(reserved, bucket);
    }
    const hit = bucket.get(source);
    if (hit) return hit;
    const built = scanDecls(source, reserved);
    if (bucket.size >= DECL_CACHE_MAX) bucket.clear();
    bucket.set(source, built);
    return built;
}

function scanDecls(source: string, reserved: ReadonlySet<string>): ShaderDecl[] {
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
        const def = parseDefault(kind, alias.def);
        decls.push({ kind, name, label: alias.label, min: alias.min, max: alias.max, ...(def ? { def } : {}) });
    }
    return decls;
}

/** 代码里已经删掉的参数丢掉，还在的取值留着。 */
export function keptParams(source: string, params: ShaderParam[] | undefined, reserved: ReadonlySet<string>): ShaderParam[] {
    const names = new Set(shaderDecls(source, reserved).map((decl) => decl.name));
    return (params ?? []).filter((item) => names.has(item.name));
}

/** 这段源码有没有贴图参数。有的话每帧都要重绑，等下载完成后换上真图。 */
export function hasSampler(source: string, reserved: ReadonlySet<string>): boolean {
    return shaderDecls(source, reserved).some((decl) => decl.kind === "sampler2D");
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
    // 参数条数乘以声明条数会很快，先按名字摊平。
    const saved = new Map<string, ShaderParam>();
    for (const item of params ?? []) saved.set(item.name, item);
    for (const decl of shaderDecls(source, reserved)) {
        names.push(decl.name);
        const param = saved.get(decl.name);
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
        if (!slot || typeof slot.value !== "number") uniforms[decl.name] = { value: readNum(decl, param, 0) };
        else slot.value = readNum(decl, param, 0);
        return;
    }
    if (decl.kind === "int") {
        const next = Math.round(readNum(decl, param, 0));
        if (!slot || typeof slot.value !== "number") uniforms[decl.name] = { value: next };
        else slot.value = next;
        return;
    }
    if (decl.kind === "vec2") {
        const value = slot?.value instanceof Vector2 ? slot.value : new Vector2();
        value.set(readNum(decl, param, 0), readNum(decl, param, 1));
        if (!slot || !(slot.value instanceof Vector2)) uniforms[decl.name] = { value };
        return;
    }
    if (decl.kind === "vec3") {
        const value = slot?.value instanceof Color ? slot.value : new Color();
        value.set(rgbOf(decl, param));
        if (!slot || !(slot.value instanceof Color)) uniforms[decl.name] = { value };
        return;
    }
    const value = slot?.value instanceof Vector4 ? slot.value : new Vector4(1, 1, 1, 1);
    scratch.set(rgbOf(decl, param));
    value.set(scratch.r, scratch.g, scratch.b, alphaOf(decl, param));
    if (!slot || !(slot.value instanceof Vector4)) uniforms[decl.name] = { value };
}

/** 没改过的参数按注释里的初始值。注释也没写才落到 0。 */
export function defaultNum(decl: ShaderDecl, index: number): number {
    const value = decl.def?.value?.[index] ?? decl.def?.value?.[0];
    return typeof value === "number" && Number.isFinite(value) ? value : 0;
}

/** 没改过的颜色按注释里的初始值。注释也没写才落到白色。 */
export function defaultColor(decl: ShaderDecl): string {
    const color = decl.def?.color ?? "";
    return /^#[0-9a-fA-F]{6}/.test(color) ? color : "#ffffff";
}

function readNum(decl: ShaderDecl, param: ShaderParam | undefined, index: number): number {
    const value = param?.value?.[index];
    if (typeof value !== "number" || !Number.isFinite(value)) return defaultNum(decl, index);
    return Math.min(1e6, Math.max(-1e6, value));
}

function rgbOf(decl: ShaderDecl, param: ShaderParam | undefined): string {
    const color = param?.color ?? "";
    return /^#[0-9a-fA-F]{6}/.test(color) ? color.slice(0, 7) : defaultColor(decl).slice(0, 7);
}

function alphaOf(decl: ShaderDecl, param: ShaderParam | undefined): number {
    const color = param?.color ?? "";
    if (/^#[0-9a-fA-F]{8}$/.test(color)) return parseInt(color.slice(7, 9), 16) / 255;
    if (color) return 1;
    const fallback = decl.def?.color ?? "";
    if (/^#[0-9a-fA-F]{8}$/.test(fallback)) return parseInt(fallback.slice(7, 9), 16) / 255;
    return 1;
}

const RANGE = /\[\s*(-?(?:\d+\.?\d*|\.\d+))\s*[,，]\s*(-?(?:\d+\.?\d*|\.\d+))\s*\]\s*$/;
/** 注释末尾的 `= 0.5`、`= 0.2, 0.8`、`= #ffb8d1`。等号前后的空格可有可无。 */
const DEFAULT_TAIL = /[=＝]\s*([^=＝]*)$/;

/**
 * 别名末尾的 [0, 1] 是滑动范围，再后面的 `= 值` 是初始值。
 * 两段都配不上时整段仍当别名。
 */
function splitAlias(raw: string): { label: string; min?: number; max?: number; def?: string } {
    const whole = raw.trim();
    const tail = DEFAULT_TAIL.exec(whole);
    const def = tail?.[1]?.trim();
    const text = (tail ? whole.slice(0, tail.index) : whole).trim();
    const found = RANGE.exec(text);
    if (!found) return { label: text.slice(0, 32), def };
    const min = Number(found[1]);
    const max = Number(found[2]);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min === max) return { label: text.slice(0, 32), def };
    const label = text.slice(0, found.index).trim().slice(0, 32);
    return { label, min: Math.min(min, max), max: Math.max(min, max), def };
}

/** 把注释里写的初始值读成这个类型认的形状。读不出来就当没写。 */
function parseDefault(kind: ShaderDeclKind, raw: string | undefined): ShaderDefault | undefined {
    const text = raw?.trim();
    if (!text || kind === "sampler2D") return undefined;
    if (kind === "vec3" || kind === "vec4") {
        const color = colorDefault(text, kind === "vec4");
        return color ? { color } : undefined;
    }
    const count = kind === "vec2" ? 2 : 1;
    const parts = text.split(/[\s,，]+/).filter(Boolean).slice(0, count);
    if (!parts.length) return undefined;
    const value: number[] = [];
    for (let i = 0; i < count; i++) {
        const parsed = Number(parts[i] ?? parts[parts.length - 1]);
        if (!Number.isFinite(parsed)) return undefined;
        value.push(kind === "int" ? Math.round(parsed) : Math.min(1e6, Math.max(-1e6, parsed)));
    }
    return { value };
}

/** `#rgb`、`#rrggbb`、`#rrggbbaa` 都收。vec3 丢掉透明度。 */
function colorDefault(text: string, keepAlpha: boolean): string {
    const body = text.replace(/^#/, "").toLowerCase();
    if (!/^[0-9a-f]+$/.test(body)) return "";
    const rgb = body.length === 3 ? [...body].map((ch) => `${ch}${ch}`).join("") : body.slice(0, 6);
    if (rgb.length !== 6) return "";
    if (!keepAlpha) return `#${rgb}`;
    const alpha = body.length === 8 ? body.slice(6, 8) : "ff";
    return `#${rgb}${alpha}`;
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
