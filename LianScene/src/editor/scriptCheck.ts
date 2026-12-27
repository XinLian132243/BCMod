import { scriptDecls } from "../document/scripts";
import { t } from "../locale";
import { checkScript, loadScriptVm, scanForbidden } from "../script/vm";
import { MAX_SCRIPT_PARAMS } from "../types";

export interface ScriptCheckView {
    syntaxOk: boolean;
    syntax: string;
    fieldsOk: boolean;
    fields: string;
}

export async function checkScriptSource(source: string): Promise<ScriptCheckView> {
    const text = source.trim();
    if (!text) {
        return { syntaxOk: false, syntax: t("picker.scriptEmpty"), fieldsOk: false, fields: t("picker.fieldsEmpty") };
    }
    const banned = scanForbidden(text);
    if (banned) {
        return { syntaxOk: false, syntax: t("picker.syntaxFail", { line: banned }), fieldsOk: false, fields: "" };
    }
    await loadScriptVm();
    const result = checkScript(text);
    const decls = scriptDecls(text);
    const fieldsOk = decls.length <= MAX_SCRIPT_PARAMS;
    return {
        syntaxOk: result.ok,
        syntax: result.ok ? t("picker.syntaxOk") : t("picker.syntaxFail", { line: scriptCheckLine(result.line) }),
        fieldsOk,
        fields: !fieldsOk
            ? t("picker.fieldsLimit", { max: MAX_SCRIPT_PARAMS })
            : decls.length
                ? t("picker.fieldsOk", { list: decls.map((decl) => decl.label || decl.name).join(", ") })
                : t("picker.fieldsNone"),
    };
}

function scriptCheckLine(line: string): string {
    if (line.startsWith("lib:")) return t("msg.scriptLib", { lib: line.slice(4) });
    return line || t("msg.compileFail");
}
