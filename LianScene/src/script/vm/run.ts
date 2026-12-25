import { shouldInterruptAfterDeadline } from "quickjs-emscripten";
import { createSendBudget } from "../../sync/chat";
import type { ScriptParam } from "../../types";
import type { ScriptBigDataCall, ScriptMenuItem, ScriptMessageCall, ScriptRunHost, ScriptUiCall } from "../host/types";
import { errorLine, scanForbidden, scriptHas } from "./guard";
import { hookCall } from "./hook";
import { inject } from "./inject";
import { MEMORY_BYTES, TIME_MS } from "./limits";
import { scriptModule } from "./load";
import { readMenus } from "./menus";
import { withOverrides } from "./override";

export function runScript(
    source: string,
    maps: ScriptParam[] | undefined,
    hook: string,
    host: ScriptRunHost,
    entry?: number,
    ui?: ScriptUiCall,
    message?: ScriptMessageCall,
    bigData?: ScriptBigDataCall,
): { ok: boolean; error: string; menus: ScriptMenuItem[]; value: unknown } {
    const moduleRef = scriptModule();
    if (!moduleRef) return { ok: false, error: "vm", menus: [], value: undefined };
    const banned = scanForbidden(source);
    if (banned) return { ok: false, error: banned, menus: [], value: undefined };
    const vm = moduleRef.newContext();
    const budget = createSendBudget();
    try {
        vm.runtime.setMemoryLimit(MEMORY_BYTES);
        vm.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + TIME_MS));
        inject(vm, host, budget);
        const loaded = vm.evalCode(withOverrides(source, maps), "script.js");
        if (loaded.error) {
            const dumped = vm.dump(loaded.error);
            loaded.error.dispose();
            return { ok: false, error: errorLine(dumped), menus: [], value: undefined };
        }
        loaded.value.dispose();
        const menus = hook === "menuItems" || hook === "onMenu" || hook === "onClick" ? readMenus(vm) : [];
        if (hook === "menuItems") return { ok: true, error: "", menus, value: undefined };
        if (!scriptHas(source, hook)) return { ok: true, error: "", menus, value: undefined };
        const call = vm.evalCode(hookCall(hook, entry, ui, message, bigData), "hook.js");
        if (call.error) {
            const dumped = vm.dump(call.error);
            call.error.dispose();
            return { ok: false, error: errorLine(dumped), menus, value: undefined };
        }
        const value = hook === "uiTree" ? vm.dump(call.value) : undefined;
        call.value.dispose();
        return { ok: true, error: "", menus, value };
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "script", menus: [], value: undefined };
    } finally {
        vm.dispose();
    }
}
