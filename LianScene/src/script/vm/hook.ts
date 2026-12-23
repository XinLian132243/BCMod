import type { ScriptMessageCall, ScriptUiCall } from "../host/types";

export function hookCall(hook: string, entry?: number, ui?: ScriptUiCall, message?: ScriptMessageCall): string {
    if (hook === "onUi" && ui) return `onUi(${JSON.stringify(ui.id)}, ${JSON.stringify(ui.value)})`;
    if (hook === "onMessage" && message) return `onMessage(${Number(message.from)}, ${JSON.stringify(message.params ?? {})})`;
    if (hook === "onPlayerJoin" || hook === "onPlayerLeave") return `${hook}(${Number(entry ?? 0)})`;
    if (hook === "uiTree") return "uiTree()";
    if (entry == null) return `${hook}()`;
    return `${hook}(${Number(entry)})`;
}
