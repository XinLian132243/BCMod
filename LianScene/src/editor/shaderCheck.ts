/** 新建内联着色器时，按引擎同一套顶点约定做语法检查，并扫出自定义字段。 */

import { Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, WebGLRenderer } from "three";
import { labelSep, t } from "../locale";
import { ENV_VERTEX, ensureUv, OBJECT_VERTEX, PLATE_VERTEX, shaderDecls, type ShaderDecl } from "../scene/shaderPlate";
import { MAX_SHADER_PARAMS, MAX_SHADER_TEXTURES } from "../types";

export type ShaderProfile = "env" | "object" | "plate" | "post";

export interface ShaderCheck {
    syntaxOk: boolean;
    syntax: string;
    fieldsOk: boolean;
    fields: string;
    decls: ShaderDecl[];
}

let renderer: WebGLRenderer | null = null;

function gl(): WebGLRenderer {
    if (renderer) return renderer;
    const canvas = document.createElement("canvas");
    canvas.width = 8;
    canvas.height = 8;
    renderer = new WebGLRenderer({ canvas, antialias: false, alpha: true });
    return renderer;
}

function vertexOf(profile: ShaderProfile): string {
    if (profile === "env") return ENV_VERTEX;
    if (profile === "object") return OBJECT_VERTEX;
    return PLATE_VERTEX;
}

/** 用引擎同一套编译路径检查片段着色器。 */
export function checkShader(source: string, profile: ShaderProfile, reserved: ReadonlySet<string>): ShaderCheck {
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
        return { syntaxOk: false, syntax: t("picker.syntaxEmpty"), fieldsOk, fields, decls };
    }

    const gpu = gl();
    let log = "";
    const previous = gpu.debug.onShaderError;
    gpu.debug.onShaderError = (context, program, _vertex, fragment) => {
        log = [context.getShaderInfoLog(fragment), context.getProgramInfoLog(program as unknown as WebGLProgram)]
            .filter((item) => item && item.trim())
            .join("\n")
            .trim();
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
        gpu.compile(scene, camera);
    } catch (error) {
        log = error instanceof Error ? error.message : t("msg.compileFail");
    }
    gpu.debug.onShaderError = previous;
    material.dispose();
    mesh.geometry.dispose();

    const line = log.split("\n").map((item) => item.trim()).find(Boolean) ?? "";
    return {
        syntaxOk: !line,
        syntax: line ? t("picker.syntaxFail", { line: line.slice(0, 180) }) : t("picker.syntaxOk"),
        fieldsOk,
        fields: fieldsOk ? t("picker.fieldsOk", { list: fields }) : fields,
        decls,
    };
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
