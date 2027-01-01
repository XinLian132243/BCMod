import { describe, expect, it } from "vitest";
import { applyLook } from "./look";
import { markNarrow, NARROW_PANEL_PX, placeWindow, type LiveBox } from "./layout";
import type { UiNode } from "./schema";

/**
 * 这里只验证排版逻辑，不需要真浏览器。仓库里没有 DOM 测试环境，
 * 所以用一个够用的假元素：只要有 style、dataset 和 classList 就行。
 */
function fake(): HTMLElement {
    const classes = new Set<string>();
    return {
        style: {} as CSSStyleDeclaration,
        dataset: {} as DOMStringMap,
        classList: {
            add: (name: string) => classes.add(name),
            remove: (name: string) => classes.delete(name),
            contains: (name: string) => classes.has(name),
        },
    } as unknown as HTMLElement;
}

describe("窄面板适配", () => {
    it("窄于阈值时打标记，够宽时去掉", () => {
        const root = fake();
        markNarrow(root, NARROW_PANEL_PX - 40);
        expect(root.dataset.narrow).toBe("1");
        markNarrow(root, NARROW_PANEL_PX + 40);
        expect(root.dataset.narrow).toBeUndefined();
    });

    it("宽度为零时不打标记，避免首帧误判", () => {
        const root = fake();
        markNarrow(root, 0);
        expect(root.dataset.narrow).toBeUndefined();
    });

    // 侧栏那种固定像素轨道在窄屏要退化成单列；等分列的九宫格必须保持三列。
    it("只有固定像素轨道的网格会被标成可折叠", () => {
        const fixed = fake();
        applyLook(fixed, { type: "grid", tracks: "176px minmax(0,1fr)" } as UiNode);
        expect(fixed.dataset.fixed).toBe("1");

        const even = fake();
        applyLook(even, { type: "grid", cols: 3 } as UiNode);
        expect(even.dataset.fixed).toBeUndefined();

        const ratio = fake();
        applyLook(ratio, { type: "grid", tracks: "1fr 2fr" } as UiNode);
        expect(ratio.dataset.fixed).toBeUndefined();
    });

    // wide 是想要的宽度而不是死值，窄容器里要能缩。
    it("wide 允许收缩，不再写死最小宽度", () => {
        const el = fake();
        applyLook(el, { type: "button", id: "b", wide: 176 } as UiNode);
        expect(el.style.width).toBe("176px");
        expect(el.style.maxWidth).toBe("100%");
        expect(el.style.minWidth).toBeUndefined();
    });
});

function liveOf(tree: Partial<UiNode>): LiveBox {
    return {
        tree: { type: "panel", ...tree } as UiNode,
        root: fake() as HTMLDivElement,
        order: 1,
        dragX: null,
        dragY: null,
        sizeW: null,
        sizeH: null,
    };
}

describe("玩法窗口尺寸", () => {
    it("初始宽高按脚本写的比例", () => {
        const live = liveOf({ x: 0.05, y: 0.06, w: 0.5, h: 0.8 });
        placeWindow(live, { left: 0, top: 0, width: 1200, height: 800 });
        expect(live.root.style.width).toBe("600px");
        expect(live.root.style.height).toBe("640px");
    });

    it("拖过右下角之后按记下的尺寸", () => {
        const live = liveOf({ x: 0.05, y: 0.06, w: 0.5, h: 0.8 });
        live.sizeW = 0.7;
        live.sizeH = 0.6;
        placeWindow(live, { left: 0, top: 0, width: 1200, height: 800 });
        expect(live.root.style.width).toBe("840px");
        expect(live.root.style.height).toBe("480px");
    });
});
