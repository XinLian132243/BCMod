/** 找出字符串外面的 //，避免把网址里的斜杠当成注释。 */
export function commentIndex(line: string): number {
    let quote = "";
    for (let i = 0; i < line.length - 1; i++) {
        const ch = line[i] ?? "";
        if (quote) {
            if (ch === "\\") {
                i += 1;
                continue;
            }
            if (ch === quote) quote = "";
            continue;
        }
        if (ch === "\"" || ch === "'") {
            quote = ch;
            continue;
        }
        if (ch === "/" && line[i + 1] === "/") return i;
    }
    return -1;
}

export function lineAlias(line: string, block = false): { code: string; label: string } {
    const slash = commentIndex(line);
    if (slash >= 0) return { code: line.slice(0, slash), label: line.slice(slash + 2).trim() };
    if (!block) return { code: line, label: "" };
    const found = /\/\*\s*([\s\S]*?)\s*\*\//.exec(line);
    if (found && found.index != null) {
        const code = `${line.slice(0, found.index)} ${line.slice(found.index + found[0].length)}`;
        return { code, label: (found[1] ?? "").trim() };
    }
    return { code: line, label: "" };
}

/** 去掉块注释和行注释，供禁词和钩子扫描。 */
export function stripComments(source: string): string {
    return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/.*$/gm, " ");
}
