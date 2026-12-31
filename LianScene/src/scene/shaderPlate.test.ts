import { describe, expect, it } from "vitest";
import { applyShaderParams, bindingKey, defaultColor, defaultNum, hasSampler, shaderDecls } from "./shaderPlate";
import type { Texture } from "three";

const NONE = new Set<string>();

function declOf(line: string) {
    return shaderDecls(line, NONE)[0]!;
}

describe("着色器参数初始值", () => {
    it("数值写在注释的等号后面", () => {
        const decl = declOf("uniform float uAmount; // 浓度 [0, 1] = 0.65");
        expect(decl.label).toBe("浓度");
        expect(decl.min).toBe(0);
        expect(decl.max).toBe(1);
        expect(defaultNum(decl, 0)).toBe(0.65);
    });

    it("不写范围也能写初始值", () => {
        expect(defaultNum(declOf("uniform float uGain; // 增益 = 2.5"), 0)).toBe(2.5);
    });

    it("vec2 两个分量各写一个", () => {
        const decl = declOf("uniform vec2 uOffset; // 偏移 [-1, 1] = 0.2, -0.4");
        expect(defaultNum(decl, 0)).toBeCloseTo(0.2);
        expect(defaultNum(decl, 1)).toBeCloseTo(-0.4);
    });

    it("int 取整", () => {
        expect(defaultNum(declOf("uniform int uSteps; // 步数 [1, 8] = 3.7"), 0)).toBe(4);
    });

    it("颜色支持三位和八位写法", () => {
        expect(defaultColor(declOf("uniform vec3 uTint; // 染色 = #ffb8d1"))).toBe("#ffb8d1");
        expect(defaultColor(declOf("uniform vec3 uSky; // 天色 = #0af"))).toBe("#00aaff");
        expect(defaultColor(declOf("uniform vec4 uFade; // 淡出 = #11223380"))).toBe("#11223380");
    });

    it("没写初始值时仍是 0 和白色", () => {
        expect(defaultNum(declOf("uniform float uA; // 甲 [0, 1]"), 0)).toBe(0);
        expect(defaultColor(declOf("uniform vec3 uB; // 乙"))).toBe("#ffffff");
    });

    it("读不出来的初始值当没写，别名保持原样", () => {
        const decl = declOf("uniform float uA; // 甲 = 很多");
        expect(decl.def).toBeUndefined();
        expect(defaultNum(decl, 0)).toBe(0);
    });

    it("没存过取值时按初始值写进 uniform", () => {
        const source = "uniform float uAmount; // 浓度 [0, 1] = 0.65\nuniform vec3 uTint; // 染色 = #ff0000";
        const uniforms: Record<string, { value: unknown }> = {};
        applyShaderParams(uniforms, source, undefined, NONE, () => ({} as Texture));
        expect(uniforms.uAmount?.value).toBe(0.65);
        const tint = uniforms.uTint?.value as { r: number; g: number; b: number };
        expect(tint.r).toBeCloseTo(1);
        expect(tint.g).toBeCloseTo(0);
    });

    it("同一份源码复用上次的扫描结果，不再按行重跑正则", () => {
        const source = "uniform float uAmount; // 浓度 [0, 1] = 0.3";
        expect(shaderDecls(source, NONE)).toBe(shaderDecls(source, NONE));
    });

    it("源码改了要重新扫", () => {
        expect(declOf("uniform float uA;").name).toBe("uA");
        expect(declOf("uniform float uB;").name).toBe("uB");
    });

    it("存过的取值优先于初始值", () => {
        const source = "uniform float uAmount; // 浓度 [0, 1] = 0.65";
        const uniforms: Record<string, { value: unknown }> = {};
        applyShaderParams(uniforms, source, [{ name: "uAmount", value: [0.1] }], NONE, () => ({} as Texture));
        expect(uniforms.uAmount?.value).toBeCloseTo(0.1);
    });

    it("有没有贴图参数", () => {
        expect(hasSampler("uniform sampler2D uNight; // 夜景", NONE)).toBe(true);
        expect(hasSampler("uniform float uA;", NONE)).toBe(false);
    });

    it("取值变了绑定键跟着变", () => {
        expect(bindingKey("uniform float uA;", [{ name: "uA", value: [1] }], NONE)).not.toBe(
            bindingKey("uniform float uA;", [{ name: "uA", value: [2] }], NONE),
        );
    });
});
