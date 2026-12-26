import { resolvedScriptValue, scriptDecls, topLevelFlags } from "../../document/scripts";
import { commentIndex, lineAlias } from "../../document/scriptText";
import type { ScriptParam } from "../../types";

export function withOverrides(source: string, maps: ScriptParam[] | undefined): string {
    const decls = scriptDecls(source);
    if (!decls.length) return source;
    const lines = source.split(/\r?\n/);
    const top = topLevelFlags(lines);
    const used = new Set<string>();
    const next = lines.map((line, index) => {
        if (!top[index]) return line;
        const { code } = lineAlias(line);
        const found = /^\s*(?:let|var|const)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(code);
        const name = found?.[1] ?? "";
        const decl = decls.find((item) => item.name === name);
        if (!decl || used.has(name)) return line;
        used.add(name);
        const saved = maps?.find((item) => item.name === name);
        const value = JSON.stringify(resolvedScriptValue(decl, saved));
        const slash = commentIndex(line);
        const comment = slash >= 0 ? ` ${line.slice(slash)}` : "";
        return `var ${name} = ${value};${comment}`;
    });
    return next.join("\n");
}
