/** 标准化资产流程：引用槽点击添加/清空，弹窗里新建或从资产库选择。新类型在 ASSET_KINDS 里加一项。 */

import { t, type MessageKey } from "../locale";
import { nextNodeName } from "../document/nodes";
import { readAssetName } from "../document/assets";
import type { AssetKind, SceneAsset, WrapMode } from "../types";
import { dismissPicker, ensurePickerStyle, pickerAddCard, pickerEditButton, watchPicker } from "./picker";
import { SCRIPT_SAMPLE } from "../document/scripts";
import { SCRIPT_SAMPLES, type ScriptSample } from "../document/scriptSamples";
import { openShaderGuide } from "./shaderGuide";
import { openScriptGuide } from "./scriptGuide";
import { checkShader, reportShaderCheck, type ShaderCheck, type ShaderProfile } from "./shaderCheck";
import { checkScriptSource } from "./scriptCheck";

export interface AssetKindFlow {
    kind: AssetKind;
    dialog: MessageKey;
    add: MessageKey;
    pick: MessageKey;
    label: MessageKey;
}

/** 以后加资产类型，先在这里登记标题和空槽文案。 */
export const ASSET_KINDS: Record<AssetKind, AssetKindFlow> = {
    image: { kind: "image", dialog: "picker.dialog", add: "ui.addImage", pick: "ui.pickImage", label: "ui.assetImage" },
    model: { kind: "model", dialog: "picker.modelDialog", add: "ui.addModel", pick: "ui.pickModel", label: "ui.assetModel" },
    shader: { kind: "shader", dialog: "picker.shaderDialog", add: "ui.addShader", pick: "ui.pickShader", label: "ui.assetShader" },
    script: { kind: "script", dialog: "picker.scriptDialog", add: "ui.addScript", pick: "ui.pickScript", label: "ui.assetScript" },
};

export interface PickedAsset {
    id?: string;
    name?: string;
    url?: string;
    source?: string;
    wrap?: WrapMode;
    created: boolean;
}

export interface PickedModel {
    url: string;
    name?: string;
    created: boolean;
}

export interface PickedShader {
    id?: string;
    url?: string;
    source?: string;
    name?: string;
    created: boolean;
}

export interface ShaderPickOptions {
    currentId?: string;
    currentUrl?: string;
    currentSource?: string;
    library: SceneAsset[];
    reserved: ReadonlySet<string>;
    profile: ShaderProfile;
    sample?: string;
    startCreate?: boolean;
    onEdit?: (id: string) => void;
}

export interface AssetSlotView {
    filled: boolean;
    title: string;
    note: string;
    hint?: string;
    frameText?: string;
    frameNode?: HTMLElement;
    allowClear?: boolean;
    trust?: boolean;
    onOpen: () => void;
    onClear?: () => void;
    onTrust?: () => void;
}

type ModelTab = "library" | "create";
type ShaderTab = "library" | "create";
type ShaderCreate = "inline" | "url";

let open: { close: (value: null) => void } | null = null;

export function dismissAssetPicker(): void {
    open?.close(null);
}

watchPicker(() => dismissAssetPicker());

export function assetsOfKind(assets: SceneAsset[] | undefined, kind: AssetKind): SceneAsset[] {
    return (assets ?? []).filter((item) => item.kind === kind);
}

export function nextAssetName(assets: SceneAsset[] | undefined, kind: AssetKind): string {
    return nextNodeName((assets ?? []).filter((item) => item.kind === kind), t(ASSET_KINDS[kind].label));
}

export function assetCaption(asset: SceneAsset | undefined, fallback = ""): string {
    if (asset?.name?.trim()) return asset.name.trim();
    if (asset?.url?.trim()) return asset.url.trim();
    if (asset?.kind === "shader" || asset?.kind === "script") return shaderCaption(asset.url, asset.source);
    return fallback;
}

export function findAsset(assets: SceneAsset[] | undefined, kind: AssetKind, url: string, source = ""): SceneAsset | undefined {
    const list = assetsOfKind(assets, kind);
    if (url.trim()) return list.find((item) => (item.url ?? "").trim() === url.trim());
    if ((kind === "shader" || kind === "script") && source.trim()) return list.find((item) => !item.url && (item.source ?? "").trim() === source.trim());
    return undefined;
}

export function assetById(assets: SceneAsset[] | undefined, id: string | undefined): SceneAsset | undefined {
    if (!id) return undefined;
    return (assets ?? []).find((item) => item.id === id);
}

/** 引用槽：空着点添加，有内容点更换，右侧可清空。 */
export function assetSlot(view: AssetSlotView): HTMLElement {
    const wrap = document.createElement("div");
    wrap.className = "lse-slot";
    const main = document.createElement("button");
    main.type = "button";
    main.className = view.filled ? "lse-slot-main has" : "lse-slot-main";
    main.title = view.hint || view.title;
    const frame = document.createElement("span");
    frame.className = "lse-slot-frame";
    if (view.frameNode) frame.append(view.frameNode);
    else frame.textContent = view.filled ? (view.frameText ?? "") : "+";
    const meta = document.createElement("span");
    meta.className = "lse-slot-meta";
    const name = document.createElement("b");
    name.textContent = view.title;
    const note = document.createElement("small");
    note.textContent = view.note;
    meta.append(name, note);
    main.append(frame, meta);
    main.onclick = () => view.onOpen();
    wrap.append(main);
    if (view.trust && view.onTrust) {
        const trust = document.createElement("button");
        trust.type = "button";
        trust.className = "lse-btn lse-slot-trust";
        trust.textContent = t("dock.trust");
        trust.onclick = () => view.onTrust?.();
        wrap.append(trust);
    }
    if (view.allowClear !== false && view.filled && view.onClear) {
        const clear = document.createElement("button");
        clear.type = "button";
        clear.className = "lse-btn lse-slot-clear";
        clear.textContent = "×";
        clear.title = t("ui.clear");
        clear.setAttribute("aria-label", t("ui.clear"));
        clear.onclick = () => view.onClear?.();
        wrap.append(clear);
    }
    return wrap;
}

export function pickModel(current: string, library: SceneAsset[], startCreate = false, onEdit?: (id: string) => void): Promise<PickedModel | null> {
    dismissPicker();
    dismissAssetPicker();
    ensurePickerStyle();
    const models = library.filter((item) => item.kind === "model" && item.url);
    let tab: ModelTab = startCreate ? "create" : current && models.some((item) => item.url === current) ? "library" : models.length ? "library" : "create";
    let selected = current.trim();
    let paint = (): void => undefined;
    let paintFoot = (): void => undefined;

    const back = shell(t("picker.modelDialog"));
    const dialog = back.firstElementChild as HTMLElement;
    const tabs = tabBar([["library", t("picker.library")], ["create", t("picker.create")]], (id) => {
        tab = id as ModelTab;
        paint();
    });
    const grid = document.createElement("div");
    grid.className = "lsp-grid";
    const urlForm = document.createElement("div");
    urlForm.className = "lsp-url";
    const nameInput = nameField(nextAssetName(models, "model"));
    const urlInput = document.createElement("input");
    urlInput.placeholder = t("picker.modelUrl");
    urlInput.spellcheck = false;
    urlInput.maxLength = 500;
    urlInput.value = tab === "create" ? selected : "";
    const note = document.createElement("p");
    note.className = "lsp-note";
    note.textContent = t("ui.modelUrl");
    urlForm.append(nameInput.wrap, urlInput, note);
    const foot = document.createElement("div");
    foot.className = "lsp-foot";
    const picked = document.createElement("div");
    picked.className = "lsp-picked";
    const edit = pickerEditButton();
    const use = document.createElement("button");
    use.type = "button";
    use.className = "lsp-use";
    use.textContent = t("picker.useThis");
    foot.append(picked, edit, use);
    dialog.append(tabs, grid, urlForm, foot);
    document.body.append(back);

    return new Promise((resolve) => {
        const finish = (value: PickedModel | null): void => {
            if (open?.close !== closeNull) return;
            open = null;
            window.removeEventListener("keydown", onKey);
            back.remove();
            resolve(value);
        };
        const closeNull = (): void => finish(null);
        open = { close: closeNull };
        const onKey = (event: KeyboardEvent): void => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            finish(null);
        };
        window.addEventListener("keydown", onKey);
        back.addEventListener("pointerdown", (event) => {
            if (event.target === back) finish(null);
        });
        urlInput.oninput = () => {
            selected = urlInput.value.trim().slice(0, 500);
            paintFoot();
        };
        use.onclick = () => {
            if (tab === "library") {
                const asset = models.find((item) => item.url === selected);
                if (!asset?.url) return;
                finish({ url: asset.url, name: asset.name, created: false });
                return;
            }
            const url = urlInput.value.trim().slice(0, 500);
            if (!url) return;
            finish({ url, name: readAssetName(nameInput.input.value) || nextAssetName(models, "model"), created: true });
        };
        edit.onclick = () => {
            const asset = models.find((item) => item.url === selected);
            if (tab !== "library" || !asset?.id || !onEdit) return;
            finish(null);
            onEdit(asset.id);
        };

        paint = (): void => {
            for (const button of Array.from(tabs.querySelectorAll("button"))) {
                button.classList.toggle("on", button.dataset.id === tab);
            }
            grid.hidden = tab !== "library";
            urlForm.hidden = tab !== "create";
            if (tab === "library") {
                grid.replaceChildren();
                grid.append(pickerAddCard(() => {
                    tab = "create";
                    paint();
                }));
                if (!models.length) {
                    const empty = document.createElement("div");
                    empty.className = "lsp-empty";
                    empty.textContent = t("picker.roomEmpty");
                    grid.append(empty);
                }
                for (const asset of models) {
                    const card = document.createElement("button");
                    card.type = "button";
                    card.className = asset.url === selected ? "lsp-card on" : "lsp-card";
                    const thumb = document.createElement("div");
                    thumb.className = "lsp-thumb";
                    thumb.textContent = t("kind.model");
                    const name = document.createElement("b");
                    name.textContent = assetCaption(asset, asset.url ?? "");
                    card.append(thumb, name);
                    card.onclick = () => {
                        selected = asset.url ?? "";
                        paint();
                    };
                    card.ondblclick = () => {
                        selected = asset.url ?? "";
                        if (selected) finish({ url: selected, name: asset.name, created: false });
                    };
                    grid.append(card);
                }
            } else {
                nameInput.input.focus();
            }
            paintFoot();
        };

        paintFoot = (): void => {
            const url = tab === "create" ? urlInput.value.trim() : selected;
            use.disabled = !url;
            use.textContent = tab === "create" ? t("picker.saveAsset") : t("picker.useThis");
            const asset = tab === "library" ? models.find((item) => item.url === selected) : undefined;
            edit.hidden = !onEdit || !asset?.id;
            if (tab === "library") {
                picked.textContent = asset ? assetCaption(asset) : t("picker.noneChosen");
                return;
            }
            picked.textContent = url || t("picker.noneChosen");
        };

        paint();
    });
}

export function pickShader(options: ShaderPickOptions): Promise<PickedShader | null> {
    dismissPicker();
    dismissAssetPicker();
    ensurePickerStyle();
    const shaders = options.library.filter((item) => item.kind === "shader");
    let tab: ShaderTab = options.startCreate || !shaders.length ? "create" : "library";
    let createMode: ShaderCreate = options.currentUrl ? "url" : "inline";
    let selected: SceneAsset | null = shaders.find((item) => options.currentId && item.id === options.currentId)
        ?? shaders.find((item) => (options.currentUrl && item.url === options.currentUrl) || (!options.currentUrl && !options.currentId && item.source === options.currentSource))
        ?? null;
    let checked = "";
    let paint = (): void => undefined;
    let paintCheck = (): void => undefined;
    let paintFoot = (): void => undefined;

    const back = shell(t("picker.shaderDialog"));
    const dialog = back.firstElementChild as HTMLElement;
    const tabs = tabBar([["library", t("picker.library")], ["create", t("picker.create")]], (id) => {
        tab = id as ShaderTab;
        paint();
    });
    const grid = document.createElement("div");
    grid.className = "lsp-grid";

    const shaderForm = document.createElement("div");
    shaderForm.className = "lsp-shader";
    const nameInput = nameField(nextAssetName(shaders, "shader"));
    const modeBar = tabBar([["inline", t("picker.inline")], ["url", t("picker.fromUrl")]], (id) => {
        createMode = id as ShaderCreate;
        paint();
    });
    const urlInput = document.createElement("input");
    urlInput.placeholder = t("ui.shaderUrlHint");
    urlInput.spellcheck = false;
    urlInput.maxLength = 500;
    urlInput.value = options.currentUrl ?? "";
    const area = document.createElement("textarea");
    area.className = "lsp-code";
    area.spellcheck = false;
    area.placeholder = t("ui.shaderPlaceholder");
    area.value = options.currentSource ?? options.sample ?? "";
    const guide = document.createElement("button");
    guide.type = "button";
    guide.className = "lsp-tab";
    guide.textContent = t("ui.guide");
    guide.onclick = () => {
        if (!openShaderGuide()) picked.textContent = t("ui.popupBlocked");
    };
    const sample = options.sample
        ? (() => {
            const button = document.createElement("button");
            button.type = "button";
            button.className = "lsp-tab";
            button.textContent = t("ui.fillSample");
            button.onclick = () => {
                area.value = options.sample ?? "";
                checked = "";
                paintCheck();
            };
            return button;
        })()
        : null;
    const tools = document.createElement("div");
    tools.className = "lsp-tools";
    tools.append(guide, ...(sample ? [sample] : []));
    shaderForm.append(nameInput.wrap, modeBar, urlInput, tools, area);

    const checkBox = document.createElement("div");
    checkBox.className = "lsp-check";
    const syntaxLine = document.createElement("div");
    const fieldLine = document.createElement("div");
    checkBox.append(syntaxLine, fieldLine);

    const foot = document.createElement("div");
    foot.className = "lsp-foot";
    const picked = document.createElement("div");
    picked.className = "lsp-picked";
    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = "lsp-tab";
    checkBtn.textContent = t("picker.check");
    const edit = pickerEditButton();
    const use = document.createElement("button");
    use.type = "button";
    use.className = "lsp-use";
    use.textContent = t("picker.saveAsset");
    foot.append(picked, checkBtn, edit, use);
    dialog.append(tabs, grid, shaderForm, checkBox, foot);
    document.body.append(back);

    return new Promise((resolve) => {
        const finish = (value: PickedShader | null): void => {
            if (open?.close !== closeNull) return;
            open = null;
            window.removeEventListener("keydown", onKey);
            back.remove();
            resolve(value);
        };
        const closeNull = (): void => finish(null);
        open = { close: closeNull };
        const onKey = (event: KeyboardEvent): void => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            finish(null);
        };
        window.addEventListener("keydown", onKey);
        back.addEventListener("pointerdown", (event) => {
            if (event.target === back) finish(null);
        });
        area.oninput = () => {
            checked = "";
            paintCheck();
            paintFoot();
        };
        urlInput.oninput = () => paintFoot();
        nameInput.input.oninput = () => paintFoot();
        checkBtn.onclick = () => {
            void runCheck().then(() => paintFoot());
        };
        use.onclick = () => {
            void confirm();
        };
        edit.onclick = () => {
            if (tab !== "library" || !selected?.id || !options.onEdit) return;
            finish(null);
            options.onEdit(selected.id);
        };

        function createdName(): string {
            return readAssetName(nameInput.input.value) || nextAssetName(shaders, "shader");
        }

        let lastCheck: ShaderCheck | null = null;

        async function runCheck(): Promise<boolean> {
            const result = await checkShader(area.value, options.profile, options.reserved);
            lastCheck = result;
            syntaxLine.textContent = result.syntax;
            syntaxLine.className = result.syntaxOk ? "ok" : "bad";
            fieldLine.textContent = result.fields;
            fieldLine.className = result.fieldsOk ? "ok" : "bad";
            checked = result.syntaxOk && result.fieldsOk ? area.value : "";
            return Boolean(checked);
        }

        paintCheck = (): void => {
            if (tab !== "create" || createMode !== "inline") {
                syntaxLine.textContent = "";
                fieldLine.textContent = "";
                return;
            }
            if (!checked) {
                syntaxLine.className = "";
                fieldLine.className = "";
                syntaxLine.textContent = t("picker.needCheck");
                fieldLine.textContent = "";
            }
        };

        async function confirm(): Promise<void> {
            if (tab === "library") {
                if (!selected) return;
                finish({
                    id: selected.id,
                    url: selected.url,
                    source: selected.source,
                    name: selected.name,
                    created: false,
                });
                return;
            }
            const name = createdName();
            if (createMode === "url") {
                const url = urlInput.value.trim().slice(0, 500);
                if (!url) return;
                finish({ url, name, created: true });
                return;
            }
            if (checked !== area.value && !(await runCheck())) {
                paintFoot();
                if (lastCheck) await reportShaderCheck(lastCheck);
                return;
            }
            finish({ source: area.value, name, created: true });
        }

        paint = (): void => {
            for (const button of Array.from(tabs.querySelectorAll("button"))) {
                button.classList.toggle("on", button.dataset.id === tab);
            }
            for (const button of Array.from(modeBar.querySelectorAll("button"))) {
                button.classList.toggle("on", button.dataset.id === createMode);
            }
            grid.hidden = tab !== "library";
            shaderForm.hidden = tab !== "create";
            checkBox.hidden = tab !== "create" || createMode !== "inline";
            checkBtn.hidden = tab !== "create" || createMode !== "inline";
            urlInput.hidden = createMode !== "url";
            tools.hidden = createMode !== "inline";
            area.hidden = createMode !== "inline";
            modeBar.hidden = tab !== "create";
            nameInput.wrap.hidden = tab !== "create";
            if (tab === "library") {
                grid.replaceChildren();
                grid.append(pickerAddCard(() => {
                    tab = "create";
                    paint();
                }));
                if (!shaders.length) {
                    const empty = document.createElement("div");
                    empty.className = "lsp-empty";
                    empty.textContent = t("picker.roomEmpty");
                    grid.append(empty);
                }
                for (const asset of shaders) {
                    const card = document.createElement("button");
                    card.type = "button";
                    card.className = asset === selected ? "lsp-card on" : "lsp-card";
                    const thumb = document.createElement("div");
                    thumb.className = "lsp-thumb";
                    const source = asset.source?.trim() ?? "";
                    if (source) {
                        const pre = document.createElement("pre");
                        pre.textContent = source.slice(0, 120);
                        thumb.append(pre);
                    } else thumb.textContent = t("kind.post");
                    const name = document.createElement("b");
                    name.textContent = assetCaption(asset);
                    card.append(thumb, name);
                    card.onclick = () => {
                        selected = asset;
                        paint();
                    };
                    card.ondblclick = () => {
                        selected = asset;
                        confirm();
                    };
                    grid.append(card);
                }
            }
            paintCheck();
            paintFoot();
        };

        paintFoot = (): void => {
            if (tab === "library") {
                use.disabled = !selected;
                use.textContent = t("picker.useThis");
                edit.hidden = !options.onEdit || !selected?.id;
                picked.textContent = selected ? assetCaption(selected) : t("picker.noneChosen");
                return;
            }
            edit.hidden = true;
            use.textContent = t("picker.saveAsset");
            if (createMode === "url") {
                const url = urlInput.value.trim();
                use.disabled = !url;
                picked.textContent = url ? createdName() : t("picker.noneChosen");
                return;
            }
            use.disabled = !area.value.trim();
            picked.textContent = checked === area.value ? t("picker.syntaxOk") : t("picker.needCheck");
        };

        paint();
    });
}

function nameField(placeholder: string): { wrap: HTMLElement; input: HTMLInputElement } {
    const wrap = document.createElement("label");
    wrap.className = "lsp-name";
    const label = document.createElement("span");
    label.textContent = t("picker.assetName");
    const input = document.createElement("input");
    input.placeholder = placeholder;
    input.spellcheck = false;
    input.maxLength = 24;
    input.setAttribute("aria-label", t("picker.assetName"));
    wrap.append(label, input);
    return { wrap, input };
}

function shell(title: string): HTMLElement {
    const back = document.createElement("div");
    back.className = "lsp-back";
    const dialog = document.createElement("div");
    dialog.className = "lsp";
    dialog.role = "dialog";
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", title);
    const head = document.createElement("div");
    head.className = "lsp-head";
    const name = document.createElement("div");
    name.className = "lsp-title";
    name.textContent = title;
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "lsp-x";
    closeBtn.textContent = "×";
    closeBtn.onclick = () => open?.close(null);
    head.append(name, closeBtn);
    dialog.append(head);
    back.append(dialog);
    return back;
}

function tabBar(items: [string, string][], onPick: (id: string) => void): HTMLElement {
    const tabs = document.createElement("div");
    tabs.className = "lsp-tabs";
    for (const [id, label] of items) {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "lsp-tab";
        button.dataset.id = id;
        button.textContent = label;
        button.onclick = () => onPick(id);
        tabs.append(button);
    }
    return tabs;
}

export function shaderCaption(url: string | undefined, source: string | undefined): string {
    if (url?.trim()) return url.trim();
    const line = (source ?? "").split("\n").map((item) => item.trim()).find(Boolean) ?? "";
    return line.slice(0, 32) || t("ui.inlineShader");
}

export function libraryShaders(assets: SceneAsset[] | undefined, resolve: (asset: SceneAsset) => string): SceneAsset[] {
    return (assets ?? []).filter((item) => item.kind === "shader").map((item) => ({
        ...item,
        source: item.source?.trim() ? item.source : resolve(item),
    }));
}

export function libraryScripts(assets: SceneAsset[] | undefined, resolve: (asset: SceneAsset) => string): SceneAsset[] {
    return (assets ?? []).filter((item) => item.kind === "script").map((item) => ({
        ...item,
        source: item.source?.trim() ? item.source : resolve(item),
    }));
}

export interface PickedScript {
    id?: string;
    url?: string;
    source?: string;
    name?: string;
    created: boolean;
}

export interface ScriptPickOptions {
    currentId?: string;
    currentUrl?: string;
    currentSource?: string;
    library: SceneAsset[];
    startCreate?: boolean;
    onEdit?: (id: string) => void;
}

export function pickScript(options: ScriptPickOptions): Promise<PickedScript | null> {
    dismissPicker();
    dismissAssetPicker();
    ensurePickerStyle();
    const scripts = options.library.filter((item) => item.kind === "script");
    let tab: "library" | "create" | "samples" = options.startCreate || !scripts.length ? "create" : "library";
    let createMode: "inline" | "url" = options.currentUrl ? "url" : "inline";
    let selected: SceneAsset | null = scripts.find((item) => options.currentId && item.id === options.currentId)
        ?? scripts.find((item) => (options.currentUrl && item.url === options.currentUrl) || (!options.currentUrl && !options.currentId && item.source === options.currentSource))
        ?? null;
    let selectedSample: ScriptSample | null = null;
    let checked = "";
    let paint = (): void => undefined;
    let paintCheck = (): void => undefined;
    let paintFoot = (): void => undefined;

    const back = shell(t("picker.scriptDialog"));
    const dialog = back.firstElementChild as HTMLElement;
    const tabs = tabBar([["library", t("picker.library")], ["create", t("picker.create")], ["samples", t("picker.samples")]], (id) => {
        tab = id as "library" | "create" | "samples";
        paint();
    });
    const grid = document.createElement("div");
    grid.className = "lsp-grid";

    const form = document.createElement("div");
    form.className = "lsp-shader";
    const nameInput = nameField(nextAssetName(scripts, "script"));
    const modeBar = tabBar([["inline", t("picker.inline")], ["url", t("picker.fromUrl")]], (id) => {
        createMode = id as "inline" | "url";
        paint();
    });
    const urlInput = document.createElement("input");
    urlInput.placeholder = t("ui.scriptUrlHint");
    urlInput.spellcheck = false;
    urlInput.maxLength = 500;
    urlInput.value = options.currentUrl ?? "";
    const area = document.createElement("textarea");
    area.className = "lsp-code";
    area.spellcheck = false;
    area.placeholder = t("ui.scriptPlaceholder");
    area.value = options.currentSource ?? SCRIPT_SAMPLE;
    const guide = document.createElement("button");
    guide.type = "button";
    guide.className = "lsp-tab";
    guide.textContent = t("ui.guide");
    guide.onclick = () => {
        if (!openScriptGuide()) picked.textContent = t("ui.popupBlocked");
    };
    const sample = document.createElement("button");
    sample.type = "button";
    sample.className = "lsp-tab";
    sample.textContent = t("ui.fillSample");
    sample.onclick = () => {
        area.value = SCRIPT_SAMPLE;
        checked = "";
        paintCheck();
    };
    const tools = document.createElement("div");
    tools.className = "lsp-tools";
    tools.append(guide, sample);
    form.append(nameInput.wrap, modeBar, urlInput, tools, area);

    const checkBox = document.createElement("div");
    checkBox.className = "lsp-check";
    const syntaxLine = document.createElement("div");
    const fieldLine = document.createElement("div");
    checkBox.append(syntaxLine, fieldLine);

    const foot = document.createElement("div");
    foot.className = "lsp-foot";
    const picked = document.createElement("div");
    picked.className = "lsp-picked";
    const checkBtn = document.createElement("button");
    checkBtn.type = "button";
    checkBtn.className = "lsp-tab";
    checkBtn.textContent = t("picker.check");
    const edit = pickerEditButton();
    const use = document.createElement("button");
    use.type = "button";
    use.className = "lsp-use";
    use.textContent = t("picker.saveAsset");
    foot.append(picked, checkBtn, edit, use);
    dialog.append(tabs, grid, form, checkBox, foot);
    document.body.append(back);

    return new Promise((resolve) => {
        const finish = (value: PickedScript | null): void => {
            if (open?.close !== closeNull) return;
            open = null;
            window.removeEventListener("keydown", onKey);
            back.remove();
            resolve(value);
        };
        const closeNull = (): void => finish(null);
        open = { close: closeNull };
        const onKey = (event: KeyboardEvent): void => {
            if (event.key !== "Escape") return;
            event.preventDefault();
            finish(null);
        };
        window.addEventListener("keydown", onKey);
        back.addEventListener("pointerdown", (event) => {
            if (event.target === back) finish(null);
        });
        area.oninput = () => {
            checked = "";
            paintCheck();
            paintFoot();
        };
        urlInput.oninput = () => paintFoot();
        nameInput.input.oninput = () => paintFoot();
        checkBtn.onclick = () => {
            void runCheck().then(() => paintFoot());
        };
        use.onclick = () => {
            void confirm();
        };
        edit.onclick = () => {
            if (tab !== "library" || !selected?.id || !options.onEdit) return;
            finish(null);
            options.onEdit(selected.id);
        };

        function createdName(): string {
            return readAssetName(nameInput.input.value) || nextAssetName(scripts, "script");
        }

        async function runCheck(): Promise<boolean> {
            const result = await checkScriptSource(area.value);
            syntaxLine.textContent = result.syntax;
            syntaxLine.className = result.syntaxOk ? "ok" : "bad";
            fieldLine.textContent = result.fields;
            fieldLine.className = result.fieldsOk ? "ok" : "bad";
            checked = result.syntaxOk && result.fieldsOk ? area.value : "";
            return Boolean(checked);
        }

        paintCheck = (): void => {
            if (tab === "samples") {
                if (!checked) {
                    syntaxLine.textContent = "";
                    fieldLine.textContent = "";
                }
                return;
            }
            if (tab !== "create" || createMode !== "inline") {
                syntaxLine.textContent = "";
                fieldLine.textContent = "";
                return;
            }
            if (!checked) {
                syntaxLine.className = "";
                fieldLine.className = "";
                syntaxLine.textContent = t("picker.needCheck");
                fieldLine.textContent = "";
            }
        };

        async function confirm(): Promise<void> {
            if (tab === "library") {
                if (!selected) return;
                finish({
                    id: selected.id,
                    url: selected.url,
                    source: selected.source,
                    name: selected.name,
                    created: false,
                });
                return;
            }
            if (tab === "samples") {
                if (!selectedSample) return;
                area.value = selectedSample.source;
                if (!(await runCheck())) {
                    checkBox.hidden = false;
                    paintFoot();
                    return;
                }
                finish({ source: selectedSample.source, name: selectedSample.name, created: true });
                return;
            }
            const name = createdName();
            if (createMode === "url") {
                const url = urlInput.value.trim().slice(0, 500);
                if (!url) return;
                finish({ url, name, created: true });
                return;
            }
            if (checked !== area.value && !(await runCheck())) {
                paintFoot();
                return;
            }
            finish({ source: area.value, name, created: true });
        }

        paint = (): void => {
            for (const button of Array.from(tabs.querySelectorAll("button"))) {
                button.classList.toggle("on", button.dataset.id === tab);
            }
            for (const button of Array.from(modeBar.querySelectorAll("button"))) {
                button.classList.toggle("on", button.dataset.id === createMode);
            }
            grid.hidden = tab !== "library" && tab !== "samples";
            form.hidden = tab !== "create";
            checkBox.hidden = (tab !== "create" || createMode !== "inline") && tab !== "samples";
            checkBtn.hidden = tab !== "create" || createMode !== "inline";
            urlInput.hidden = createMode !== "url";
            tools.hidden = createMode !== "inline";
            area.hidden = createMode !== "inline";
            modeBar.hidden = tab !== "create";
            nameInput.wrap.hidden = tab !== "create";
            if (tab === "samples") {
                grid.replaceChildren();
                if (!SCRIPT_SAMPLES.length) {
                    const empty = document.createElement("div");
                    empty.className = "lsp-empty";
                    empty.textContent = t("picker.samplesEmpty");
                    grid.append(empty);
                }
                for (const sample of SCRIPT_SAMPLES) {
                    const card = document.createElement("button");
                    card.type = "button";
                    card.className = sample === selectedSample ? "lsp-card on" : "lsp-card";
                    const thumb = document.createElement("div");
                    thumb.className = "lsp-thumb";
                    const pre = document.createElement("pre");
                    pre.textContent = sample.source.slice(0, 120);
                    thumb.append(pre);
                    const name = document.createElement("b");
                    name.textContent = sample.name;
                    card.append(thumb, name);
                    card.onclick = () => {
                        selectedSample = sample;
                        checked = "";
                        paint();
                    };
                    card.ondblclick = () => {
                        selectedSample = sample;
                        void confirm();
                    };
                    grid.append(card);
                }
            }
            if (tab === "library") {
                grid.replaceChildren();
                grid.append(pickerAddCard(() => {
                    tab = "create";
                    paint();
                }));
                if (!scripts.length) {
                    const empty = document.createElement("div");
                    empty.className = "lsp-empty";
                    empty.textContent = t("picker.roomEmpty");
                    grid.append(empty);
                }
                for (const asset of scripts) {
                    const card = document.createElement("button");
                    card.type = "button";
                    card.className = asset === selected ? "lsp-card on" : "lsp-card";
                    const thumb = document.createElement("div");
                    thumb.className = "lsp-thumb";
                    const source = asset.source?.trim() ?? "";
                    if (source) {
                        const pre = document.createElement("pre");
                        pre.textContent = source.slice(0, 120);
                        thumb.append(pre);
                    } else thumb.textContent = t("ui.assetScript");
                    const name = document.createElement("b");
                    name.textContent = assetCaption(asset);
                    card.append(thumb, name);
                    card.onclick = () => {
                        selected = asset;
                        paint();
                    };
                    card.ondblclick = () => {
                        selected = asset;
                        void confirm();
                    };
                    grid.append(card);
                }
            }
            paintCheck();
            paintFoot();
        };

        paintFoot = (): void => {
            if (tab === "library") {
                use.disabled = !selected;
                use.textContent = t("picker.useThis");
                edit.hidden = !options.onEdit || !selected?.id;
                picked.textContent = selected ? assetCaption(selected) : t("picker.noneChosen");
                return;
            }
            edit.hidden = true;
            if (tab === "samples") {
                use.disabled = !selectedSample;
                use.textContent = t("picker.createInline");
                picked.textContent = selectedSample ? selectedSample.name : t("picker.noneChosen");
                return;
            }
            use.textContent = t("picker.saveAsset");
            if (createMode === "url") {
                const url = urlInput.value.trim();
                use.disabled = !url;
                picked.textContent = url ? createdName() : t("picker.noneChosen");
                return;
            }
            use.disabled = !area.value.trim();
            picked.textContent = checked === area.value ? t("picker.syntaxOk") : t("picker.needCheck");
        };

        paint();
    });
}
