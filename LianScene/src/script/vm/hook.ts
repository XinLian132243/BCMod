import type { ScriptBigDataCall, ScriptMessageCall, ScriptUiCall } from "../host/types";

export function hookCall(hook: string, entry?: number, ui?: ScriptUiCall, message?: ScriptMessageCall, bigData?: ScriptBigDataCall): string {
    if (hook === "onUi" && ui) return `onUi(${JSON.stringify(ui.id)}, ${JSON.stringify(ui.value)})`;
    if (hook === "onMessage" && message) return `onMessage(${Number(message.from)}, ${JSON.stringify(message.params ?? {})})`;
    if (hook === "onBigData" && bigData) return `onBigData(${Number(bigData.from)}, ${JSON.stringify(bigData.key)}, ${JSON.stringify(bigData.text)})`;
    if (hook === "onPlayerJoin" || hook === "onPlayerLeave") return `${hook}(${Number(entry ?? 0)})`;
    if (hook === "uiTree") return "uiTree()";
    if (entry == null) return `${hook}()`;
    return `${hook}(${Number(entry)})`;
}
