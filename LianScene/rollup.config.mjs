import resolve from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";
import typescript from "@rollup/plugin-typescript";

export default {
    input: "src/main.ts",
    output: {
        file: "dist/assets/main.js",
        format: "es",
        sourcemap: true,
        inlineDynamicImports: true,
    },
    plugins: [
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
                const path = id.replace(/\\/g, "/");
                if (!path.includes("/docs/samples/scripts/") || !path.endsWith(".js")) return null;
                return { code: `export default ${JSON.stringify(code)};`, map: { mappings: "" } };
            },
        },
        resolve(),
        commonjs(),
        typescript({
            tsconfig: "./tsconfig.json",
            compilerOptions: { noEmit: false, declaration: false, sourceMap: true },
        }),
    ],
};
