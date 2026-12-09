import resolve from "@rollup/plugin-node-resolve";
import commonjs from "@rollup/plugin-commonjs";
import typescript from "@rollup/plugin-typescript";

export default {
    input: "src/main.ts",
    output: {
        file: "dist/assets/main.js",
        format: "es",
        sourcemap: true,
    },
    plugins: [
        resolve(),
        commonjs(),
        typescript({
            tsconfig: "./tsconfig.json",
            compilerOptions: { noEmit: false, declaration: false, sourceMap: true },
        }),
    ],
};
