import variant from "@jitl/quickjs-singlefile-browser-release-sync";
import {
    newQuickJSWASMModuleFromVariant,
    type QuickJSWASMModule,
} from "quickjs-emscripten";

let loading: Promise<QuickJSWASMModule> | null = null;
let moduleRef: QuickJSWASMModule | null = null;

export function loadScriptVm(): Promise<QuickJSWASMModule> {
    if (moduleRef) return Promise.resolve(moduleRef);
    if (!loading) {
        loading = newQuickJSWASMModuleFromVariant(variant).then((mod) => {
            moduleRef = mod;
            return mod;
        });
    }
    return loading;
}

export function scriptVmReady(): boolean {
    return moduleRef !== null;
}

export function scriptModule(): QuickJSWASMModule | null {
    return moduleRef;
}
