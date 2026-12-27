import { describe, expect, it } from "vitest";
import { cssKey, scopedCss } from "./css";

describe("脚本样式的作用域", () => {
    // 窗口标识是 实体\0面板，\0 直接写进选择器会被 CSS 解析换成 U+FFFD，样式一条都不生效。
    it("标识里的分隔符不会留在选择器里", () => {
        const key = "node\u0000ddz";
        const css = scopedCss(".face{background:#ffffff}", key);
        expect(css).not.toContain("\u0000");
        expect(css).toContain(`[data-key="${cssKey(key)}"]`);
        expect(css).toContain(".face{background:#ffffff}");
    });

    it("同一标识算出的名字稳定，不同面板不会撞车", () => {
        expect(cssKey("node\u0000ddz")).toBe(cssKey("node\u0000ddz"));
        expect(cssKey("node\u0000ddz")).not.toBe(cssKey("node\u0000ttt"));
    });

    it("牌面样式能过消毒，排版属性仍被挡住", () => {
        const css = scopedCss(".face{background:#ffffff;position:fixed}.red{color:#cc2a22}", "e\u0000k");
        expect(css).toContain("background:#ffffff");
        expect(css).toContain("color:#cc2a22");
        expect(css).not.toContain("position:fixed");
    });
});
