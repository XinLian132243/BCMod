import path from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const root = path.dirname(fileURLToPath(import.meta.url));
const zstdWeb = path.join(root, "node_modules", "@bokuweb", "zstd-wasm", "dist", "web");

export default defineConfig({
    plugins: [{
        name: "script-sample-text",
        transform(code, id) {
            const file = id.replace(/\\/g, "/");
            if (!file.includes("/docs/samples/scripts/") || !file.endsWith(".js")) return null;
            return { code: `export default ${JSON.stringify(code)};`, map: null };
        },
    }],
    resolve: {
        alias: {
            "zstd-wasm/module": path.join(zstdWeb, "module.js"),
            "zstd-wasm/compress": path.join(zstdWeb, "simple", "compress.js"),
            "zstd-wasm/decompress": path.join(zstdWeb, "simple", "decompress.js"),
            "zstd-wasm/binary": path.join(root, "src", "script", "vm", "zstdWasmStub.ts"),
        },
    },
});
