/** 新建内联着色器时，按引擎同一套顶点约定做语法检查，并扫出自定义字段。 */

import { Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderer } from "three";
import { labelSep, t } from "../locale";
import { ENV_VERTEX, ensureUv, OBJECT_RESERVED, OBJECT_VERTEX, PLATE_VERTEX, shaderDecls, type ShaderDecl } from "../scene/shaderPlate";
import { MAX_SHADER_PARAMS, MAX_SHADER_TEXTURES } from "../types";
import { askNotice } from "./confirmDialog";

export type ShaderProfile = "env" | "object" | "plate" | "post";

export interface ShaderLook {
    profile: ShaderProfile;
    reserved: ReadonlySet<string>;
}

export interface ShaderCheck {
    syntaxOk: boolean;
    syntax: string;
    fieldsOk: boolean;
    fields: string;
    decls: ShaderDecl[];
    /** 编译器原文。通过时为空。 */
    log: string;
}

interface ProgramDiagnostics {
    runnable: boolean;
    programLog: string;
    vertexShader: { log: string };
    fragmentShader: { log: string };
}

interface ProgramHandle {
    getUniforms(): unknown;
    diagnostics?: ProgramDiagnostics;
}

let renderer: WebGLRenderer | null = null;

function gl(): WebGLRenderer {
    if (renderer) return renderer;
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 8;
    renderer = new WebGLRenderer({ canvas, antialias: false, alpha: true });
    renderer.debug.checkShaderErrors = true;
    return renderer;
}

function vertexOf(profile: ShaderProfile): string {
    if (profile === "env") return ENV_VERTEX;
    if (profile === "object") return OBJECT_VERTEX;
    return PLATE_VERTEX;
}

function cleanLog(log: string): string {
    return log.replace(/\u0000/g, "").trim();
}

function clipLog(log: string): string {
    return cleanLog(log).split("\n").map((item) => item.trim()).find(Boolean)?.slice(0, 180) ?? "";
}

function diagnosticsLog(program: ProgramHandle | undefined): string {
    const diag = program?.diagnostics;
    if (!diag || diag.runnable) return "";
    return cleanLog([diag.fragmentShader.log, diag.vertexShader.log, diag.programLog]
        .map((item) => item.trim())
        .filter(Boolean)
        .join("\n"));
}

/** 用引擎同一套编译路径检查片段着色器。Three 要等程序真正取用后才写出错误日志。 */
export async function checkShader(source: string, profile: ShaderProfile, reserved: ReadonlySet<string>): Promise<ShaderCheck> {
    const text = source.trim();
    const decls = text ? shaderDecls(text, reserved) : [];
    const counted = text ? countDecls(text, reserved) : { params: 0, textures: 0 };
    const textures = counted.textures;
    let fieldsOk = true;
    let fields = t("picker.fieldsNone");
    if (!text) {
        fieldsOk = false;
        fields = t("picker.fieldsEmpty");
    } else if (counted.params > MAX_SHADER_PARAMS) {
        fieldsOk = false;
        fields = t("picker.fieldsLimit", { max: MAX_SHADER_PARAMS });
    } else if (textures > MAX_SHADER_TEXTURES) {
        fieldsOk = false;
        fields = t("picker.fieldsTexLimit", { max: MAX_SHADER_TEXTURES });
    } else if (decls.length) {
        fields = decls.map((item) => `${item.label || item.name} · ${item.kind}`).join(labelSep());
    }

    if (!text) {
        return { syntaxOk: false, syntax: t("picker.syntaxEmpty"), fieldsOk, fields, decls, log: "" };
    }

    let gpu: WebGLRenderer;
    try {
        gpu = gl();
    } catch (error) {
        const log = error instanceof Error ? error.message : t("msg.compileFail");
        return {
            syntaxOk: false,
            syntax: t("picker.syntaxFail", { line: clipLog(log) || t("msg.compileFail") }),
            fieldsOk,
            fields: fieldsOk ? t("picker.fieldsOk", { list: fields }) : fields,
            decls,
            log,
        };
    }

    let log = "";
    const previous = gpu.debug.onShaderError;
    gpu.debug.onShaderError = (context, program, vertex, fragment) => {
        log = cleanLog([context.getShaderInfoLog(fragment), context.getShaderInfoLog(vertex), context.getProgramInfoLog(program as unknown as WebGLProgram)]
            .filter((item) => item && item.trim())
            .join("\n"));
    };
    const material = new ShaderMaterial({
        vertexShader: vertexOf(profile),
        fragmentShader: ensureUv(text),
    });
    const mesh = new Mesh(new PlaneGeometry(1, 1), material);
    const scene = new Scene();
    scene.add(mesh);
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0, 1);
    try {
        await gpu.compileAsync(scene, camera);
        gpu.render(scene, camera);
        const program = (gpu.properties.get(material) as { currentProgram?: ProgramHandle }).currentProgram;
        program?.getUniforms();
        if (!log) log = diagnosticsLog(program);
    } catch (error) {
        log = error instanceof Error ? error.message : t("msg.compileFail");
    }
    gpu.debug.onShaderError = previous;
    material.dispose();
    mesh.geometry.dispose();

    const line = clipLog(log);
    return {
        syntaxOk: !line,
        syntax: line ? t("picker.syntaxFail", { line }) : t("picker.syntaxOk"),
        fieldsOk,
        fields: fieldsOk ? t("picker.fieldsOk", { list: fields }) : fields,
        decls,
        log,
    };
}

/** 按每一处用法检查。空源码表示清掉自定义着色器，不当失败。 */
export async function checkShaderLooks(source: string, looks: readonly ShaderLook[]): Promise<ShaderCheck | null> {
    if (!source.trim()) return null;
    const list = looks.length ? looks : [{ profile: "object" as const, reserved: OBJECT_RESERVED }];
    let last: ShaderCheck | null = null;
    for (const look of list) {
        last = await checkShader(source, look.profile, look.reserved);
        if (!last.syntaxOk || !last.fieldsOk) return last;
    }
    return last;
}

/** 编译或字段检查没过时弹出原文。 */
export async function reportShaderCheck(result: ShaderCheck): Promise<void> {
    const failed = !result.syntaxOk ? result.syntax : result.fields;
    await askNotice({
        title: result.syntaxOk ? t("msg.shaderFieldsTitle") : t("msg.shaderCompileTitle"),
        body: t("msg.shaderKeepPrevious"),
        detail: result.log.trim() || failed,
    });
}

function countDecls(source: string, reserved: ReadonlySet<string>): { params: number; textures: number } {
    const seen = new Set<string>();
    let params = 0;
    let textures = 0;
    for (const line of source.split(/\r?\n/)) {
        const code = line.replace(/\/\/.*$/, "").replace(/\/\*.*?\*\//g, "").trim();
        const found = /^\s*uniform\s+(?:(?:lowp|mediump|highp)\s+)?(sampler2D|float|int|vec2|vec3|vec4)\s+([A-Za-z_][A-Za-z0-9_]*)\s*;\s*$/.exec(code);
        const name = found?.[2] ?? "";
        if (!found || !name || reserved.has(name) || seen.has(name)) continue;
        seen.add(name);
        params += 1;
        if (found[1] === "sampler2D") textures += 1;
    }
    return { params, textures };
}
