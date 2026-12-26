import { scriptDecls, type ScriptDecl } from "../document/scripts";
import { t } from "../locale";
import type { SceneNode, ScriptParam } from "../types";
import { openScriptGuide } from "./scriptGuide";

export function scriptParamPanel(
    node: SceneNode,
    source: string,
    locked: boolean,
    setMaps: (maps: ScriptParam[]) => void,
): HTMLElement {
    const decls = scriptDecls(source);
    const save = (name: string, patch: ScriptParam): void => {
        const current = node.scriptMaps ?? [];
        const next = decls.flatMap((decl) => {
            const prev = current.find((item) => item.name === decl.name);
            const merged = decl.name === name ? { ...prev, ...patch, name } : prev;
            return merged ? [merged] : [];
        }).filter((item) => item.value != null || item.text != null || item.values || item.texts);
        setMaps(next);
    };
    const rows = decls.flatMap((decl) => scriptParamRows(decl, node.scriptMaps?.find((item) => item.name === decl.name), (patch) => save(decl.name, patch), locked));
    const box = document.createElement("div");
    box.className = "lse-facing";
    box.append(...rows);
    return box;
}

export function scriptCodeField(
    source: string,
    locked: boolean,
    onCommit: (source: string) => void,
    url: string,
    onUrl: (url: string) => void,
    onBlocked: () => void,
): HTMLElement {
    const remote = Boolean(url.trim());
    const area = document.createElement("textarea");
    area.className = "lse-code";
    area.spellcheck = false;
    area.value = source;
    area.readOnly = remote || locked;
    const count = hint(`${area.value.length}`);
    const commit = (): void => {
        if (remote || locked) return;
        count.textContent = `${area.value.length}`;
        onCommit(area.value);
    };
    area.oninput = () => {
        count.textContent = `${area.value.length}`;
    };
    area.onchange = commit;
    const actions = document.createElement("div");
    actions.className = "lse-seg";
    actions.append(
        button(t("ui.apply"), commit, "primary"),
        button(t("ui.clear"), () => {
            area.value = "";
            commit();
        }),
    );
    const guide = button(t("ui.guide"), () => {
        if (!openScriptGuide()) onBlocked();
    });
    const wrap = document.createElement("div");
    wrap.className = "lse-facing";
    if (!source.trim()) {
        const field = input(t("ui.scriptUrlHint"));
        field.type = "url";
        field.value = url;
        field.onchange = () => onUrl(field.value);
        wrap.append(labeled(t("ui.shaderUrl"), field));
    }
    wrap.append(guide, area, count, actions);
    if (remote) wrap.append(hint(t("ui.scriptUrlReadonly")));
    return wrap;
}

export function scriptSig(source: string): string {
    return scriptDecls(source).map((decl) => `${decl.kind}:${decl.name}:${decl.label}:${decl.length ?? ""}:${decl.min ?? ""}:${decl.max ?? ""}`).join(",");
}

function scriptParamRows(decl: ScriptDecl, saved: ScriptParam | undefined, onChange: (patch: ScriptParam) => void, locked: boolean): HTMLElement[] {
    if (decl.kind === "numbers" || decl.kind === "texts") {
        const length = decl.length ?? 1;
        return Array.from({ length }, (_, index) => {
            const row = scriptParamRow(`${decl.label || decl.name} ${index + 1}`, `${decl.name}[${index}]`);
            if (decl.kind === "numbers") {
                const current = saved?.values?.[index] ?? decl.numbers?.[index] ?? 0;
                row.control.append(scriptNumber(decl, current, locked, (value) => {
                    const values = Array.from({ length }, (__, at) => saved?.values?.[at] ?? decl.numbers?.[at] ?? 0);
                    values[index] = value;
                    onChange({ name: decl.name, values });
                }));
            } else {
                const field = input("");
                field.value = saved?.texts?.[index] ?? decl.texts?.[index] ?? "";
                field.readOnly = locked;
                field.oninput = () => {
                    const texts = Array.from({ length }, (__, at) => saved?.texts?.[at] ?? decl.texts?.[at] ?? "");
                    texts[index] = field.value;
                    onChange({ name: decl.name, texts });
                };
                row.control.append(field);
            }
            return row.row;
        });
    }
    const row = scriptParamRow(decl.label, decl.name);
    if (decl.kind === "number") {
        const current = saved?.value ?? decl.number ?? 0;
        row.control.append(scriptNumber(decl, current, locked, (value) => onChange({ name: decl.name, value })));
    } else {
        const field = input("");
        field.value = saved?.text ?? decl.text ?? "";
        field.readOnly = locked;
        field.oninput = () => onChange({ name: decl.name, text: field.value });
        row.control.append(field);
    }
    return [row.row];
}

function scriptParamRow(alias: string, name: string): { row: HTMLElement; control: HTMLElement } {
    const row = document.createElement("div");
    row.className = "lse-param";
    const aliasEl = document.createElement("span");
    aliasEl.className = "lse-param-alias";
    aliasEl.textContent = alias;
    aliasEl.title = alias;
    const nameEl = document.createElement("span");
    nameEl.className = "lse-param-name";
    nameEl.textContent = name;
    nameEl.title = name;
    const control = document.createElement("div");
    control.className = "lse-param-ctrl";
    row.append(aliasEl, nameEl, control);
    return { row, control };
}

function scriptNumber(decl: ScriptDecl, current: number, locked: boolean, onChange: (value: number) => void): HTMLElement {
    const field = document.createElement("input");
    field.type = "number";
    field.step = "any";
    field.value = String(current);
    field.readOnly = locked;
    const commit = (): void => {
        const parsed = Number(field.value);
        if (!Number.isFinite(parsed)) return;
        onChange(parsed);
    };
    field.oninput = commit;
    field.onchange = commit;
    if (decl.min == null || decl.max == null) return field;
    const bar = document.createElement("input");
    bar.type = "range";
    bar.min = String(decl.min);
    bar.max = String(decl.max);
    bar.step = String((decl.max - decl.min) / 1000);
    bar.value = String(Math.min(decl.max, Math.max(decl.min, current)));
    bar.disabled = locked;
    bar.oninput = () => {
        field.value = bar.value;
        commit();
    };
    const box = document.createElement("div");
    box.className = "lse-num";
    box.append(field, bar);
    return box;
}

function hint(text: string): HTMLElement {
    const el = document.createElement("div");
    el.className = "lse-hint";
    el.textContent = text;
    return el;
}

function labeled(name: string, field: HTMLElement): HTMLElement {
    const wrap = document.createElement("label");
    wrap.className = "lse-field";
    const title = document.createElement("span");
    title.textContent = name;
    wrap.append(title, field);
    return wrap;
}

function input(placeholder: string): HTMLInputElement {
    const el = document.createElement("input");
    el.placeholder = placeholder;
    return el;
}

function button(text: string, onClick: () => void, variant: "ghost" | "primary" | "danger" = "ghost"): HTMLButtonElement {
    const el = document.createElement("button");
    el.type = "button";
    el.className = variant === "ghost" ? "lse-btn" : `lse-btn lse-btn-${variant}`;
    el.textContent = text;
    el.onclick = (event) => {
        event.stopPropagation();
        onClick();
    };
    return el;
}
