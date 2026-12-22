import { scriptDecls } from "../document/scripts";
import { t } from "../locale";
import { checkScript, loadScriptVm, scanForbidden } from "../scene/scriptVm";
import { MAX_SCRIPT, MAX_SCRIPT_PARAMS } from "../types";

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
    if (text.length > MAX_SCRIPT) {
        return { syntaxOk: false, syntax: t("picker.syntaxFail", { line: String(MAX_SCRIPT) }), fieldsOk: false, fields: "" };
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
        syntax: result.ok ? t("picker.syntaxOk") : t("picker.syntaxFail", { line: result.line || t("msg.compileFail") }),
        fieldsOk,
        fields: !fieldsOk
            ? t("picker.fieldsLimit", { max: MAX_SCRIPT_PARAMS })
            : decls.length
                ? t("picker.fieldsOk", { list: decls.map((decl) => decl.label || decl.name).join(", ") })
                : t("picker.fieldsNone"),
    };
}
