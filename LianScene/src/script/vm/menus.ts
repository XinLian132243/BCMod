import type { QuickJSContext } from "quickjs-emscripten";
import type { ScriptMenuItem } from "../host/types";

export function readMenus(vm: QuickJSContext): ScriptMenuItem[] {
    const probe = vm.evalCode("typeof menuItems === 'function' ? menuItems() : []", "menu.js");
    if (probe.error) {
        probe.error.dispose();
        return [];
    }
    const dumped = vm.dump(probe.value);
    probe.value.dispose();
    if (!Array.isArray(dumped)) return [];
    const items: ScriptMenuItem[] = [];
    for (const item of dumped) {
        if (!item || typeof item !== "object") continue;
        const record = item as { label?: unknown; entry?: unknown };
        const label = typeof record.label === "string" ? record.label.trim() : "";
        if (!label) continue;
        const entry = typeof record.entry === "number" && Number.isFinite(record.entry) ? record.entry : items.length;
        items.push({ label, entry });
        if (items.length >= 16) break;
    }
    return items;
}
