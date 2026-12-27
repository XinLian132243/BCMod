import { shouldInterruptAfterDeadline } from "quickjs-emscripten";
import { scriptDecls } from "../../document/scripts";
import { emptySnapshot, type ScriptRunHost } from "../host/types";
import { dropNodeCrypto } from "../host/crypto";
import { errorLine, scanForbidden } from "./guard";
import { idleBudget, inject } from "./inject";
import { MEMORY_BYTES, TIME_MS } from "./limits";
import { scriptModule } from "./load";
import { resolveUses } from "./uses";

export interface ScriptCheck {
    ok: boolean;
    line: string;
    decls: ReturnType<typeof scriptDecls>;
}

export function checkScript(source: string): ScriptCheck {
    const text = source.trim();
    const decls = text ? scriptDecls(text) : [];
    if (!text) return { ok: false, line: "empty", decls };
    const banned = scanForbidden(text);
    if (banned) return { ok: false, line: banned, decls };
    const uses = resolveUses(text);
    if (!uses.ok) return { ok: false, line: uses.error, decls };
    const moduleRef = scriptModule();
    if (!moduleRef) return { ok: false, line: "vm", decls };
    const vm = moduleRef.newContext();
    try {
        vm.runtime.setMemoryLimit(MEMORY_BYTES);
        vm.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + TIME_MS));
        inject(vm, { host: stubHost(), budget: idleBudget(), node: "check" });
        for (const lib of uses.libs) {
            const loadedLib = vm.evalCode(lib.source, `lib/${lib.name}@${lib.version}.js`);
            if (loadedLib.error) {
                const dumped = vm.dump(loadedLib.error);
                loadedLib.error.dispose();
                return { ok: false, line: errorLine(dumped), decls };
            }
            loadedLib.value.dispose();
        }
        const result = vm.evalCode(text, "script.js");
        if (result.error) {
            const dumped = vm.dump(result.error);
            result.error.dispose();
            return { ok: false, line: errorLine(dumped), decls };
        }
        result.value.dispose();
        return { ok: true, line: "", decls };
    } finally {
        dropNodeCrypto("check");
        vm.dispose();
    }
}

function stubHost(): ScriptRunHost {
    const bag: Record<string, unknown> = {};
    return {
        snapshot: emptySnapshot(),
        sceneEntities: () => [],
        sceneBook: () => null,
        characterLooks: () => [],
        characterLianScene: () => null,
        characterData: () => null,
        walkTo: () => undefined,
        setPose: () => undefined,
        toast: () => undefined,
        showUi: () => undefined,
        updateUi: () => undefined,
        closeUi: () => undefined,
        patchUi: () => undefined,
        shownUi: () => false,
        lineUi: () => undefined,
        linesUi: () => undefined,
        clearCanvas: () => undefined,
        confirmUi: () => undefined,
        localBag: () => bag,
        setLocalBag: () => undefined,
        setData: () => true,
        deleteData: () => true,
        getData: () => null,
        setBigData: () => false,
        getBigData: () => "",
        getMemberBigData: () => "",
        requestBigData: () => false,
        deleteBigData: () => undefined,
        addLocalAsset: () => null,
        updateLocalAsset: () => false,
        removeLocalAsset: () => undefined,
        localAssets: () => [],
        addLocal: () => null,
        updateLocal: () => false,
        removeLocal: () => undefined,
        localList: () => [],
    };
}
