import { describe, expect, it } from "vitest";
import json from "../../../docs/samples/nodes/samples.json";
import { insertGroup, insertProblem } from "./insertGroup";
import { readSamples, SAMPLE_BASE } from "../samples";

// 范例列表可以是空的。测试只检查实有的条目。
const raw = json as unknown as { id: string; nodes: unknown[] }[];

// 测试里范例脚本按普通模块加载，拿不到正文，这里换成一段占位正文。
const scripts = [{ id: "count", source: "function onClick() { LSPlayer.getData('count'); }" }];
// vite 的 glob 列出范例图片目录里实有的文件。目录可以是空的。
const files = Object.keys((import.meta as unknown as { glob(pattern: string): Record<string, unknown> }).glob("../../../docs/samples/nodes/assets/*"));

describe("节点范例", () => {
    const samples = readSamples(raw, SAMPLE_BASE, scripts);

    it("每条范例都能读入，节点一个不少", () => {
        expect(samples.length).toBe(raw.length);
        for (const entry of raw) {
            const sample = samples.find((item) => item.id === `sample:${entry.id}`);
            expect(sample, entry.id).toBeTruthy();
            expect(sample!.nodes.length, entry.id).toBe(entry.nodes.length);
            expect(sample!.name, entry.id).not.toBe("");
            expect(sample!.note, entry.id).not.toBe("");
            expect(sample!.folder, entry.id).not.toBe("");
        }
    });

    it("图片网址按范例目录补全，文件都在", () => {
        for (const sample of samples) {
            for (const asset of sample.assets) {
                if (asset.kind !== "image") continue;
                expect(asset.url?.startsWith(SAMPLE_BASE)).toBe(true);
                const name = asset.url!.slice(SAMPLE_BASE.length);
                expect(files.some((file) => file.endsWith(`/nodes/${name}`)), name).toBe(true);
            }
        }
    });

    it("脚本范例带上扩展自带的正文", () => {
        const scriptId = "36dc4ae0-7fff-41ed-8605-1e08a4e08441";
        const entry = {
            id: "counter",
            name: { zh: "计数器", en: "Counter" },
            note: { zh: "说明", en: "Note" },
            mode: "free",
            assets: [{ id: scriptId, kind: "script", name: "计数", sample: "count" }],
            nodes: [{
                id: "4b5f9424-5156-4926-a68d-f6ea05fb8591", kind: "mesh", shape: "box", role: "prop", script: scriptId,
                position: { x: 0, y: 0, z: 0 }, rotation: { x: 0, y: 0, z: 0 }, scale: { x: 1, y: 1, z: 1 }, facing: "plane",
            }],
        };
        const counter = readSamples([entry], SAMPLE_BASE, scripts)[0]!;
        const script = counter.assets.find((item) => item.kind === "script");
        expect(script?.source).toContain("LSPlayer");
    });

    it("能放进对应模式的空场景", () => {
        for (const sample of samples) {
            const target = { v: 1 as const, mode: sample.mode, nodes: [], assets: [] };
            expect(insertProblem(sample, target), sample.id).toBeNull();
            const result = insertGroup(sample, target);
            expect(result.nodes.length).toBe(sample.nodes.length);
        }
    });
});
