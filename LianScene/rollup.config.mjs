import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import resolve from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";
import typescript from "@rollup/plugin-typescript";

const root = path.dirname(fileURLToPath(import.meta.url));
const zstdWeb = path.join(root, "node_modules", "@bokuweb", "zstd-wasm", "dist", "web");
const zstdIds = new Map([
    ["zstd-wasm/module", path.join(zstdWeb, "module.js")],
    ["zstd-wasm/compress", path.join(zstdWeb, "simple", "compress.js")],
    ["zstd-wasm/decompress", path.join(zstdWeb, "simple", "decompress.js")],
    ["zstd-wasm/binary", path.join(zstdWeb, "zstd.wasm")],
]);

function resolveZstd() {
    return {
        name: "resolve-zstd",
        resolveId(id) {
            return zstdIds.get(id) ?? null;
        },
    };
}

function wasmInline() {
    return {
        name: "wasm-inline",
        load(id) {
            if (!id.endsWith(".wasm")) return null;
            const bytes = fs.readFileSync(id);
            const raw = JSON.stringify(bytes.toString("base64"));
            return `const raw = atob(${raw});
const bytes = new Uint8Array(raw.length);
for (let i = 0; i < raw.length; i++) bytes[i] = raw.charCodeAt(i);
export default bytes;`;
        },
    };
}

// 内置脚本库 src/script/lib/*.js?raw 按文本打进包里，和 vite 的 ?raw 写法一致。
function rawText() {
    return {
        name: "raw-text",
        resolveId(id, importer) {
            if (!id.endsWith("?raw") || !importer) return null;
            return path.resolve(path.dirname(importer), id.slice(0, -4)) + "?raw";
        },
        load(id) {
            if (!id.endsWith("?raw")) return null;
            const text = fs.readFileSync(id.slice(0, -4), "utf8");
            return { code: `export default ${JSON.stringify(text)};`, map: { mappings: "" } };
        },
    };
}

// npm run release 产出发布到 GitHub Pages 的单文件，放在仓库 Source/LianScene 下，不带 sourcemap。
const release = process.env.RELEASE === "true";

export default {
    input: "src/main.ts",
    output: {
        file: release ? "../Source/LianScene/main.js" : "dist/assets/main.js",
        format: "es",
        sourcemap: !release,
        inlineDynamicImports: true,
    },
    plugins: [
        rawText(),
        resolveZstd(),
        wasmInline(),
        {
            name: "markdown-text",
            transform(code, id) {
                if (!id.endsWith(".md")) return null;
                return { code: `export default ${JSON.stringify(code)};`, map: { mappings: "" } };
            },
        },
        {
            name: "script-sample-text",
            transform(code, id) {
                const file = id.replace(/\\/g, "/");
                if (!file.includes("/docs/samples/scripts/") || !file.endsWith(".js")) return null;
                return { code: `export default ${JSON.stringify(code)};`, map: { mappings: "" } };
            },
        },
        {
            // 节点范例 docs/samples/nodes/samples.json 整份打进包里。
            name: "json-data",
            transform(code, id) {
                if (!id.endsWith(".json")) return null;
                return { code: `export default ${JSON.stringify(JSON.parse(code))};`, map: { mappings: "" } };
            },
        },
        resolve(),
        commonjs(),
        typescript({
            tsconfig: "./tsconfig.json",
            compilerOptions: { noEmit: false, declaration: false, sourceMap: !release },
        }),
    ],
};
