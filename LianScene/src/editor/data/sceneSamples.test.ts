import { describe, expect, it } from "vitest";
import { livePluginUrl, PAGES_PLUGIN_ROOT } from "../../assetUrl";
import { readSceneSamples, sceneSampleFor, SCENE_SAMPLE_BASE } from "../sceneSamples";

const files = Object.keys((import.meta as unknown as { glob(pattern: string): Record<string, unknown> }).glob("../../../docs/samples/scenes/assets/*"));

describe("场景范例", () => {
    const samples = readSceneSamples();

    it("室内雨夜能读成固定视角场景", () => {
        const sample = samples.find((item) => item.id === "scene-sample:indoor-rain");
        expect(sample).toBeTruthy();
        expect(sample!.scene.mode).toBe("fixed");
        expect(sample!.scene.nodes.some((node) => node.kind === "fixedRoom")).toBe(true);
        expect(sample!.scene.envRef).toBeTruthy();
        expect(sample!.modes).toEqual(["2d", "fixed"]);
        expect(sample!.name).not.toBe("");
        expect(sample!.note).not.toBe("");
        const backdrop = sceneSampleFor(sample!, "2d");
        expect(backdrop?.mode).toBe("2d");
        expect(backdrop?.nodes.some((node) => node.kind === "sheet")).toBe(true);
        expect(backdrop?.envRef).toBe(sample!.scene.envRef);
        expect(sceneSampleFor(sample!, "free")).toBeNull();
    });

    it("海上列车能读成固定视角场景", () => {
        const sample = samples.find((item) => item.id === "scene-sample:sea-train");
        expect(sample).toBeTruthy();
        expect(sample!.scene.mode).toBe("fixed");
        expect(sample!.scene.nodes.some((node) => node.kind === "fixedRoom" && node.materialType === "shader")).toBe(true);
        expect(sample!.scene.nodes.some((node) => node.kind === "post")).toBe(true);
        expect(sample!.scene.envRef).toBeTruthy();
        expect(sample!.scene.envMaps?.some((item) => item.name === "uBgMap")).toBe(true);
        expect(sample!.scene.env?.includes("uCenter.x")).toBe(true);
        expect(sample!.scene.env?.includes("fitOrigin")).toBe(true);
        expect(sample!.scene.envMaps?.some((item) => item.name === "uBgAspect")).toBe(true);
        expect(sample!.scene.envMaps?.some((item) => item.name === "uParallax")).toBe(true);
        const room = sample!.scene.nodes.find((node) => node.kind === "fixedRoom");
        expect(room?.maps?.some((item) => item.name === "uBgMap")).toBe(false);
        expect(room?.shader?.includes("uBgMap")).toBe(false);
        expect(sample!.modes).toEqual(["2d", "fixed"]);
        const backdrop = sceneSampleFor(sample!, "2d");
        expect(backdrop?.nodes.some((node) => node.kind === "sheet" && node.materialType === "shader")).toBe(true);
        expect(backdrop?.nodes.some((node) => node.kind === "post")).toBe(true);
    });

    it("本地插件根目录会把发布地址改到本地", () => {
        const hosted = (globalThis as { LianSceneRoot?: string }).LianSceneRoot;
        (globalThis as { LianSceneRoot?: string }).LianSceneRoot = "http://127.0.0.1:8090/";
        try {
            expect(livePluginUrl(`${PAGES_PLUGIN_ROOT}docs/samples/scenes/assets/night.jpeg`)).toBe("http://127.0.0.1:8090/docs/samples/scenes/assets/night.jpeg");
        } finally {
            if (hosted) (globalThis as { LianSceneRoot?: string }).LianSceneRoot = hosted;
            else delete (globalThis as { LianSceneRoot?: string }).LianSceneRoot;
        }
    });

    it("图片网址按范例目录补全，文件都在", () => {
        for (const sample of samples) {
            for (const asset of sample.scene.assets ?? []) {
                if (asset.kind !== "image" || !asset.url) continue;
                expect(asset.url.startsWith(SCENE_SAMPLE_BASE)).toBe(true);
                const name = decodeURIComponent(asset.url.slice(SCENE_SAMPLE_BASE.length));
                expect(files.some((file) => file.endsWith(`/${name}`) || file.endsWith(name)), name).toBe(true);
            }
            if (sample.preview) {
                expect(sample.preview.startsWith(SCENE_SAMPLE_BASE)).toBe(true);
                const name = decodeURIComponent(sample.preview.slice(SCENE_SAMPLE_BASE.length));
                expect(files.some((file) => file.endsWith(`/${name}`) || file.endsWith(name)), name).toBe(true);
            }
        }
    });
});
