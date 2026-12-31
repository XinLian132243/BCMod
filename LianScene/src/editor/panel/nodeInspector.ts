import { nextNodeName } from "../../document/nodes";
import { kindLabel, lightLabels, shapeLabels, t } from "../../locale";
import { BACKDROP_FRAGMENT } from "../../scene/roomBox";
import { modeOf } from "../../scene/modes";
import { postFragment } from "../../scene/postPass";
import { defaultColor, defaultNum, ENV_RESERVED, reservedFor, shaderDecls, type ShaderDecl } from "../../scene/shaderPlate";
import { cleanText, defaultTextLook, MAX_TEXT, normalizeTextLook, TEXT_FONT_LABEL } from "../../scene/textPlate";
import { addTrustedHost, previewUrl, trustDomain } from "../../sync/hostTrust";
import { clampFarDistance, DEFAULT_FAR_DISTANCE, FAR_DISTANCE_MAX, FAR_DISTANCE_MIN, isEntityKind, isLockedBackdrop, isRoomKind, MAX_ENV_SHADER, postScopeOf, type ImageFacing, type LightType, type MaterialType, type MeshShape, type NodeRole, type PostScope, type SceneAsset, type SceneData, type SceneNode, type ShaderParam, type TextAlign, type TextFont, type Vec3 } from "../../types";
import { assetCaption, assetSlot, findAsset, libraryScripts, libraryShaders, nextAssetName, pickModel, pickScript, pickShader, shaderCaption, type ShaderPickOptions } from "../assetPicker";
import type { EditorActions } from "../panel";
import { imageCaption, pickImage, type ImageRef } from "../picker";
import { scriptParamPanel, scriptSig } from "../scriptFields";
import { checkShaderLooks, reportShaderCheck, type ShaderLook, type ShaderProfile } from "../shaderCheck";
import { openShaderGuide } from "../shaderGuide";
import { askTrust } from "../trustDialog";
import { alphaHex, alphaOf, button, checkLabel, choice, colorInput, declSig, formatNum, hint, urlSig, input, labeled, liveNumber, numberRow, OBJECT_SAMPLE, rangeInput, roleSelect, section, storedParam } from "./widgets";

type Axis = "x" | "y" | "z";
type TransformPart = "position" | "rotation" | "scale";

/** 检查器只从这里读当前场景和权限，所以编辑窗口和收藏夹窗口都能挂一份。 */
export interface InspectorHost {
    scene(): SceneData | null;
    locked(): boolean;
    message(text: string): void;
    openLibraryAsset(id: string): void;
    /** 没有三维预览时不显示重新标定这类按钮。 */
    gizmo(): boolean;
    /** 名字输入框右边的按钮，比如加入收藏。 */
    nameExtra?(node: SceneNode): HTMLElement | null;
}

export class NodeInspector {
    readonly liveInputs = new Map<string, HTMLInputElement>();

    constructor(private readonly actions: EditorActions, private readonly host: InspectorHost) {}

    private get scene(): SceneData | null {
        return this.host.scene();
    }

    private get locked(): boolean {
        return this.host.locked();
    }

    private message(text: string): void {
        this.host.message(text);
    }

    private openLibraryAsset(id: string): void {
        this.host.openLibraryAsset(id);
    }

    /** 把一个节点的全部表单画进 target。scripts 为 false 时不显示功能脚本。 */
    render(target: HTMLElement, node: SceneNode, scripts: boolean): void {
        this.liveInputs.clear();
        target.replaceChildren(this.transformSection(node), this.detailSection(node));
        if (scripts && isEntityKind(node.kind)) target.append(this.functionSection(node));
    }

    /** 检查器重画用的键。只放会改变表单结构的字段，输入中的文字和数值不放进来，免得输入框失焦。 */
    static keyOf(scene: SceneData, node: SceneNode): string {
        return [
            node.id, node.kind, node.role, node.frontClosed ? 1 : 0, node.frontColor ?? "", node.shape ?? "", node.light ?? "",
            node.url, node.farUrl ?? "", node.farDistance ?? "", node.facing, node.materialType ?? "", node.shaderUrl ?? "", node.script ?? "",
            declSig(node.shader ?? "", reservedFor(node.kind)), scriptSig(node.scriptSource ?? ""), urlSig(node.maps),
            (scene.textures ?? []).map((item) => `${item.wrap}:${item.url}`).join(","),
            (scene.assets ?? []).map((item) => `${item.id}:${item.name ?? ""}`).join(","),
            node.name ?? "", node.parent ?? "", node.blocks?.length ?? 0,
            node.corners?.map((point) => `${point.u.toFixed(3)},${point.v.toFixed(3)}`).join(";") ?? "",
        ].join("|");
    }

    shaderAssetSource(asset: SceneAsset): string {
        if (asset.source?.trim()) return asset.source;
        if (this.scene?.envRef === asset.id) return this.scene.env ?? "";
        return this.scene?.nodes.find((node) => node.shaderRef === asset.id)?.shader ?? "";
    }

    scriptAssetSource(asset: SceneAsset): string {
        if (asset.source?.trim()) return asset.source;
        return this.scene?.nodes.find((node) => node.script === asset.id)?.scriptSource ?? "";
    }

    shaderCode(value: string, onCommit: (text: string) => void, fill?: { label: string; text: string }, url = "", onUrl?: (url: string) => void, looks: readonly ShaderLook[] = []): HTMLElement {
        const remote = Boolean(url.trim());
        const area = document.createElement("textarea");
        area.className = "lse-code";
        area.spellcheck = false;
        area.wrap = "off";
        area.placeholder = t("ui.shaderPlaceholder");
        area.value = value;
        area.readOnly = remote;
        const count = hint(`${area.value.length} / ${MAX_ENV_SHADER}`);
        let applying = false;
        const commit = (): void => {
            if (remote) {
                this.message(t("msg.shaderUrlReadonly"));
                return;
            }
            if (applying) return;
            if (area.value.length > MAX_ENV_SHADER) area.value = area.value.slice(0, MAX_ENV_SHADER);
            count.textContent = `${area.value.length} / ${MAX_ENV_SHADER}`;
            applying = true;
            void checkShaderLooks(area.value, looks).then(async (result) => {
                if (result && (!result.syntaxOk || !result.fieldsOk)) {
                    await reportShaderCheck(result);
                    return;
                }
                onCommit(area.value);
            }).finally(() => {
                applying = false;
            });
        };
        area.oninput = () => {
            count.textContent = `${area.value.length} / ${MAX_ENV_SHADER}`;
        };
        area.onchange = commit;
        const actions = document.createElement("div");
        actions.className = "lse-seg";
        const fillIn = fill
            ? button(fill.label, () => {
                area.value = fill.text;
                commit();
            })
            : null;
        actions.append(
            button(t("ui.apply"), commit, "primary"),
            ...(fillIn ? [fillIn] : []),
            button(t("ui.clear"), () => {
                area.value = "";
                commit();
            }),
        );
        const guide = button(t("ui.guide"), () => {
            if (!openShaderGuide()) this.message(t("ui.popupBlocked"));
        });
        const wrap = document.createElement("div");
        wrap.className = "lse-facing";
        if (onUrl && !value.trim()) wrap.append(this.shaderUrlField(url, onUrl));
        wrap.append(guide, area, count, actions);
        if (remote) wrap.append(hint(t("ui.shaderUrlReadonly")));
        return wrap;
    }

    shaderUrlField(url: string, onUrl: (url: string) => void): HTMLElement {
        const field = input(t("ui.shaderUrlHint"));
        field.type = "url";
        field.value = url;
        field.onchange = () => onUrl(field.value);
        const box = document.createElement("div");
        box.append(labeled(t("ui.shaderUrl"), field));
        if (url && !previewUrl(url)) {
            const domain = trustDomain(url);
            if (domain) {
                const trust = button(t("dock.trust"), () => {
                    askTrust(domain, () => {
                        addTrustedHost(domain);
                    });
                }, "primary");
                box.append(trust);
            }
        }
        return box;
    }

    /**
     * 着色器参数表。read 每次都要取当前存档里的取值：
     * 面板不重画时，闭包里的那份节点还是上次渲染的副本，拿它写回会把刚拖好的别的参数顶回旧值。
     */
    shaderParams(source: string, reserved: ReadonlySet<string>, read: () => ShaderParam[], onChange: (params: ShaderParam[]) => void): HTMLElement {
        const decls = shaderDecls(source, reserved);
        const save = (name: string, patch: ShaderParam): void => {
            const params = read();
            const next = decls.flatMap((decl) => {
                const prev = params.find((item) => item.name === decl.name);
                const merged = decl.name === name ? { ...prev, ...patch, name } : prev;
                return storedParam(decl, merged);
            });
            onChange(next);
        };
        const current = read();
        const rows = decls.map((decl) => {
            const saved = current.find((item) => item.name === decl.name);
            const row = document.createElement("div");
            row.className = "lse-param";
            const alias = document.createElement("span");
            alias.className = "lse-param-alias";
            alias.textContent = decl.label;
            alias.title = decl.label;
            const name = document.createElement("span");
            name.className = "lse-param-name";
            name.textContent = decl.name;
            name.title = decl.name;
            const control = document.createElement("div");
            control.className = "lse-param-ctrl";
            control.append(this.paramControl(decl, saved, (patch) => save(decl.name, patch)));
            row.append(alias, name, control);
            return row;
        });
        const box = document.createElement("div");
        box.className = "lse-facing";
        box.append(...rows);
        return box;
    }

    paramControl(decl: ShaderDecl, saved: ShaderParam | undefined, onChange: (patch: ShaderParam) => void): HTMLElement {
        if (decl.kind === "sampler2D") {
            return this.imageSlot(saved?.url ?? "", (url, name) => {
                onChange({ name: decl.name, url });
                if (name && url) this.actions.namePickedAsset("image", url, "", name);
            }, t("ui.addTexture"), t("ui.pickImage"), true);
        }
        if (decl.kind === "vec3" || decl.kind === "vec4") {
            // 没存过取值时按注释里的初始值，不是一律白色。
            const fallback = defaultColor(decl);
            const rgb = (saved?.color || fallback).slice(0, 7);
            const color = colorInput(/^#[0-9a-fA-F]{6}$/.test(rgb) ? rgb : "#ffffff");
            const bar = decl.kind === "vec4" ? rangeInput(alphaOf(saved?.color || fallback)) : null;
            const commit = (nextRgb: string, nextAlpha: number): void => {
                const body = /^#[0-9a-fA-F]{6}$/.test(nextRgb) ? nextRgb : "#ffffff";
                onChange({ name: decl.name, color: decl.kind === "vec4" ? `${body}${alphaHex(nextAlpha)}` : body });
            };
            color.oninput = () => commit(color.value, bar ? Number(bar.value) : 1);
            if (!bar) return color;
            bar.oninput = () => commit(color.value, Number(bar.value));
            const wrap = document.createElement("div");
            wrap.className = "lse-param-ctrl";
            wrap.append(color, bar);
            bar.title = t("ui.opacity");
            bar.setAttribute("aria-label", t("ui.opacity"));
            return wrap;
        }
        const count = decl.kind === "vec2" ? 2 : 1;
        const numbers: HTMLInputElement[] = [];
        const commit = (): void => {
            const value: number[] = [];
            for (const field of numbers) {
                const parsed = liveNumber(field.value, decl.kind === "int");
                if (parsed == null) return;
                value.push(parsed);
            }
            onChange({ name: decl.name, value });
        };
        const fields = Array.from({ length: count }, (_, index) => {
            const row = numberRow(decl, saved?.value?.[index] ?? defaultNum(decl, index), commit);
            numbers.push(row.field);
            return count === 1 ? row.box : labeled(index === 0 ? "X" : "Y", row.box);
        });
        if (count === 1) return fields[0] ?? document.createElement("div");
        const wrap = document.createElement("div");
        wrap.className = "lse-param-ctrl";
        wrap.append(...fields);
        return wrap;
    }

    roomImages(): ImageRef[] {
        return this.libraryImages();
    }

    libraryImages(): ImageRef[] {
        const items: ImageRef[] = [];
        for (const asset of this.scene?.assets ?? []) {
            if (asset.kind !== "image" || !asset.url) continue;
            items.push({ id: asset.id, url: asset.url, label: assetCaption(asset, imageCaption(asset.url, [])) });
        }
        return items;
    }

    shaderLibrary(): SceneAsset[] {
        return libraryShaders(this.scene?.assets, (asset) => {
            if (this.scene?.envRef === asset.id) return this.scene.env ?? "";
            return this.scene?.nodes.find((node) => node.shaderRef === asset.id)?.shader ?? "";
        });
    }

    scriptLibrary(): SceneAsset[] {
        return libraryScripts(this.scene?.assets, (asset) => this.scriptAssetSource(asset));
    }

    shaderProfile(kind: SceneNode["kind"] | "env"): { profile: ShaderProfile; reserved: ReadonlySet<string> } {
        if (kind === "env") return { profile: "env", reserved: ENV_RESERVED };
        if (kind === "post") return { profile: "post", reserved: reservedFor("post") };
        if (kind === "fixedRoom" || kind === "sheet") return { profile: "plate", reserved: reservedFor(kind) };
        return { profile: "object", reserved: reservedFor(kind) };
    }

    /** 这条着色器此刻被哪些节点和环境用着。没人用时按物体着色器检查。 */
    shaderLooks(assetId: string): ShaderLook[] {
        const looks: ShaderLook[] = [];
        const seen = new Set<string>();
        const add = (kind: SceneNode["kind"] | "env"): void => {
            const look = this.shaderProfile(kind);
            const key = `${look.profile}:${[...look.reserved].sort().join(",")}`;
            if (seen.has(key)) return;
            seen.add(key);
            looks.push(look);
        };
        if (this.scene?.envRef === assetId) add("env");
        for (const node of this.scene?.nodes ?? []) {
            if (node.shaderRef === assetId) add(node.kind);
        }
        if (!looks.length) add("mesh");
        return looks;
    }

    imageSlot(url: string, onChange: (url: string, name?: string) => void, emptyTitle: string, emptyNote: string, allowClear = true): HTMLElement {
        let current = url;
        const host = document.createElement("div");
        const paint = (): void => {
            const filled = current.length > 0;
            const src = filled ? previewUrl(current) : null;
            let frameNode: HTMLElement | undefined;
            let frameText = filled ? t("ui.noPreview") : undefined;
            let note = filled ? t("ui.clickChange") : emptyNote;
            let trust = false;
            if (filled && !src) {
                frameText = t("dock.untrusted");
                note = t("corner.untrusted");
                trust = true;
            } else if (filled && src) {
                const img = document.createElement("img");
                img.alt = "";
                img.src = src;
                img.onerror = () => {
                    img.replaceWith(document.createTextNode(t("ui.noPreview")));
                };
                frameNode = img;
            }
            host.replaceChildren(assetSlot({
                filled,
                title: filled ? imageCaption(current, this.libraryImages()) : emptyTitle,
                note,
                hint: current || emptyTitle,
                frameText,
                frameNode,
                allowClear,
                trust,
                onOpen: () => {
                    void pickImage(current, this.libraryImages(), this.scene?.textures ?? [], nextAssetName(this.scene?.assets, "image"), false, (id) => this.openLibraryAsset(id)).then((next) => {
                        if (!next) return;
                        this.actions.setTexture(next.url, next.wrap);
                        current = next.url;
                        onChange(next.url, next.created ? next.name : undefined);
                        paint();
                    });
                },
                onClear: () => {
                    current = "";
                    onChange("");
                    paint();
                },
                onTrust: () => {
                    const domain = trustDomain(current);
                    if (!domain) return;
                    askTrust(domain, () => {
                        addTrustedHost(domain);
                        paint();
                    });
                },
            }));
        };
        paint();
        return host;
    }

    modelSlot(url: string, onChange: (url: string, name?: string) => void): HTMLElement {
        let current = url;
        const host = document.createElement("div");
        const paint = (): void => {
            const filled = current.length > 0;
            const asset = findAsset(this.scene?.assets, "model", current);
            host.replaceChildren(assetSlot({
                filled,
                title: filled ? assetCaption(asset, imageCaption(current, [])) : t("ui.addModel"),
                note: filled ? t("ui.clickChange") : t("ui.pickModel"),
                hint: current || t("ui.addModel"),
                frameText: filled ? t("kind.model") : undefined,
                onOpen: () => {
                    const models = (this.scene?.assets ?? []).filter((item) => item.kind === "model");
                    void pickModel(current, models, false, (id) => this.openLibraryAsset(id)).then((next) => {
                        if (!next) return;
                        current = next.url;
                        onChange(next.url, next.created ? next.name : undefined);
                        paint();
                    });
                },
                onClear: () => {
                    current = "";
                    onChange("");
                    paint();
                },
            }));
        };
        paint();
        return host;
    }

    shaderSlot(
        url: string,
        source: string,
        assetId: string | undefined,
        options: Omit<ShaderPickOptions, "currentId" | "currentUrl" | "currentSource" | "library">,
        onPick: (url: string, source: string, name?: string, assetId?: string) => void,
    ): HTMLElement {
        const filled = Boolean(assetId || url.trim() || source.trim());
        const asset = this.scene?.assets?.find((item) => item.id === assetId && item.kind === "shader")
            ?? findAsset(this.scene?.assets, "shader", url, source);
        return assetSlot({
            filled,
            title: filled ? assetCaption(asset, shaderCaption(url, source)) : t("ui.addShader"),
            note: filled ? t("ui.clickChange") : t("ui.pickShader"),
            hint: filled ? assetCaption(asset, shaderCaption(url, source)) : t("ui.addShader"),
            frameText: filled ? t("ui.assetShader") : undefined,
            onOpen: () => {
                void pickShader({
                    ...options,
                    currentId: asset?.id,
                    currentUrl: url,
                    currentSource: source,
                    library: this.shaderLibrary(),
                    onEdit: (id) => this.openLibraryAsset(id),
                }).then((next) => {
                    if (!next) return;
                    onPick(next.url ?? "", next.source ?? "", next.created ? next.name : undefined, next.created ? undefined : next.id);
                });
            },
            onClear: () => onPick("", ""),
        });
    }

    transformSection(node: SceneNode): HTMLElement {
        const wrap = document.createElement("div");
        wrap.style.display = "contents";
        if (node.kind === "post") {
            wrap.append(this.nameSection(node));
            return wrap;
        }
        if (isLockedBackdrop(node.kind)) {
            wrap.append(this.nameSection(node), hint(t("ui.backdropFixed")));
            return wrap;
        }
        if (modeOf(this.scene?.mode).flatEdit && (node.kind === "image" || node.kind === "sheet" || node.kind === "text")) {
            wrap.append(this.nameSection(node), ...(node.kind === "image" || node.kind === "text" ? [this.flatPlacement(node)] : []));
            return wrap;
        }
        wrap.append(this.nameSection(node), this.transformVectors(node.id, node.position, node.rotation, node.scale));
        return wrap;
    }

    flatPlacement(node: SceneNode): HTMLElement {
        return section(
            t("ui.transform"),
            this.pairFields(node.id, t("ui.center"), "position", t("ui.x"), "x", node.position.x, t("ui.y"), "y", node.position.y),
            this.pairFields(node.id, t("ui.size"), "scale", t("ui.width"), "x", node.scale.x, t("ui.height"), "y", node.scale.y),
            labeled(t("ui.rotate"), this.numberInput(node.id, "rotation", "z", node.rotation.z, true, "1")),
        );
    }

    pairFields(id: string, label: string, part: TransformPart, aName: string, a: Axis, aValue: number, bName: string, b: Axis, bValue: number): HTMLElement {
        const row = document.createElement("div");
        row.className = "lse-vec";
        const name = document.createElement("span");
        name.textContent = label;
        const left = document.createElement("label");
        left.className = `lse-axis ${a}`;
        const leftMark = document.createElement("i");
        leftMark.textContent = aName;
        left.append(leftMark, this.numberInput(id, part, a, aValue, false, "0.01"));
        const right = document.createElement("label");
        right.className = `lse-axis ${b}`;
        const rightMark = document.createElement("i");
        rightMark.textContent = bName;
        right.append(rightMark, this.numberInput(id, part, b, bValue, false, "0.01"));
        row.append(name, left, right);
        return row;
    }

    nameSection(node: SceneNode): HTMLElement {
        const fallback = nextNodeName(this.scene?.nodes ?? [], kindLabel(node.kind), node.id);
        const field = input(fallback);
        field.maxLength = 24;
        field.value = node.name ?? "";
        field.autocomplete = "off";
        field.onchange = () => this.actions.setName(node.id, field.value.trim());
        const box = document.createElement("section");
        box.className = "lse-section";
        const extra = this.host.nameExtra?.(node) ?? null;
        if (!extra) {
            box.append(labeled(t("ui.name"), field));
            return box;
        }
        const row = document.createElement("div");
        row.className = "lse-name-row";
        row.append(field, extra);
        box.append(labeled(t("ui.name"), row));
        return box;
    }

    transformVectors(id: string, position: Vec3, rotation: Vec3, scale: Vec3): HTMLElement {
        return section(
            t("ui.transform"),
            this.vecFields(id, t("ui.position"), "position", position, false),
            this.vecFields(id, t("ui.rotate"), "rotation", rotation, true),
            this.vecFields(id, t("ui.scale"), "scale", scale, false),
        );
    }

    detailSection(node: SceneNode): HTMLElement {
        if (node.kind === "post") {
            const look = this.shaderProfile("post");
            return section(
                kindLabel(node.kind),
                this.postScopeField(node),
                this.shaderSlot(node.shaderUrl ?? "", node.shader ?? "", node.shaderRef, { ...look, sample: postFragment() }, (url, source, name, assetId) => this.actions.bindNodeShader(node.id, url, source, name, assetId)),
                this.shaderParams(node.shader ?? "", reservedFor(node.kind), () => this.liveMaps(node), (maps) => this.actions.setShaderMaps(node.id, maps)),
            );
        }
        if (node.kind === "mesh") return section(kindLabel(node.kind), ...this.meshFields(node));
        if (node.kind === "light") return section(kindLabel(node.kind), ...this.lightFields(node));
        if (node.kind === "text") {
            const fields = [...this.textFields(node)];
            if (!modeOf(this.scene?.mode).flatEdit) fields.push(this.facingField(node));
            return section(kindLabel(node.kind), ...fields);
        }
        const fields: HTMLElement[] = [];
        if (node.kind === "model") {
            fields.push(this.modelSlot(node.url, (url, name) => this.actions.setUrl(node.id, url, name)));
        } else {
            fields.push(this.imageSlot(node.url, (url, name) => this.actions.setUrl(node.id, url, name), node.kind === "skybox" ? t("ui.addPanorama") : node.kind === "sheet" || isRoomKind(node.kind) ? t("ui.addBackdrop") : t("ui.addImage"), t("ui.clickChange")));
        }
        if (isRoomKind(node.kind)) fields.push(...this.roomFields(node), ...this.surfaceFields(node));
        else if (node.kind === "sheet") fields.push(...this.surfaceFields(node));
        else if (node.kind === "image" && modeOf(this.scene?.mode).flatEdit) fields.push(...this.surfaceFields(node));
        else if (node.kind === "image") fields.push(this.facingField(node), ...this.objectFields(node), ...this.surfaceFields(node));
        else if (node.kind !== "skybox") fields.push(...this.objectFields(node), ...this.surfaceFields(node));
        return section(kindLabel(node.kind), ...fields);
    }

    functionSection(node: SceneNode): HTMLElement {
        const asset = node.script ? this.scene?.assets?.find((item) => item.id === node.script) : undefined;
        const source = node.scriptSource ?? asset?.source ?? "";
        const url = asset?.url ?? "";
        const slot = assetSlot({
            filled: Boolean(node.script),
            title: node.script ? assetCaption(asset, shaderCaption(url, source)) : t("ui.addScript"),
            note: node.script ? t("ui.clickChange") : t("ui.pickScript"),
            hint: node.script ? assetCaption(asset, shaderCaption(url, source)) : t("ui.addScript"),
            frameText: node.script ? t("ui.assetScript") : undefined,
            onOpen: () => {
                void pickScript({
                    currentId: node.script,
                    currentUrl: url,
                    currentSource: source,
                    library: this.scriptLibrary(),
                    onEdit: (id) => this.openLibraryAsset(id),
                }).then((picked) => {
                    if (!picked) return;
                    this.actions.bindNodeScript(node.id, picked.url ?? "", picked.source ?? "", picked.created ? picked.name : undefined, picked.created ? undefined : picked.id);
                });
            },
            onClear: () => this.actions.bindNodeScript(node.id, "", ""),
        });
        const fields: HTMLElement[] = [slot];
        if (source.trim()) fields.push(scriptParamPanel(node, source, this.locked, (maps) => this.actions.setScriptMaps(node.id, maps)));
        return section(t("ui.function"), ...fields);
    }

    /** 后处理染哪一层。只染背景那一档不经过画布往返，比整幅省。 */
    postScopeField(node: SceneNode): HTMLElement {
        const select = choice({ all: t("ui.postScopeAll"), bg: t("ui.postScopeBg") }, postScopeOf(node.postScope));
        select.onchange = () => this.actions.setPostScope(node.id, select.value as PostScope);
        const box = document.createElement("div");
        box.append(labeled(t("ui.postScope"), select));
        return box;
    }

    facingField(node: SceneNode): HTMLElement {
        const fixed = modeOf(this.scene?.mode).imageFacing === "billboard";
        const shown = fixed && node.facing !== "plane" ? "camera" : node.facing;
        const select = fixed
            ? choice({ camera: t("ui.faceCamera"), plane: t("ui.facePlane") } as Record<"camera" | "plane", string>, shown === "upright" ? "camera" : shown)
            : choice({ plane: t("ui.facePlane"), camera: t("ui.faceAlways"), upright: t("ui.faceUpright") }, node.facing);
        select.onchange = () => this.actions.setFacing(node.id, select.value as ImageFacing);
        const box = document.createElement("div");
        box.className = "lse-facing";
        box.append(labeled(t("ui.facing"), select));
        return box;
    }

    textFields(node: SceneNode): HTMLElement[] {
        const look = normalizeTextLook(node.textStyle ?? defaultTextLook());
        const area = document.createElement("textarea");
        area.className = "lse-text";
        area.placeholder = t("ui.textPlaceholder");
        area.value = look.text;
        const count = hint(`${Array.from(area.value).length} / ${MAX_TEXT}`);
        const font = choice(TEXT_FONT_LABEL, look.font);
        const color = colorInput(look.color);
        const align = choice({ left: t("ui.alignLeft"), center: t("ui.alignCenter"), right: t("ui.alignRight") }, look.align);
        const bold = document.createElement("input");
        bold.type = "checkbox";
        bold.checked = look.bold;
        const italic = document.createElement("input");
        italic.type = "checkbox";
        italic.checked = look.italic;
        const strokeOn = document.createElement("input");
        strokeOn.type = "checkbox";
        strokeOn.checked = look.stroke !== "";
        const stroke = colorInput(look.stroke || "#000000");
        stroke.disabled = !strokeOn.checked;
        const publish = (): void => {
            const next = cleanText(area.value);
            if (area.value !== next) {
                const pos = area.selectionStart ?? next.length;
                area.value = next;
                area.selectionStart = area.selectionEnd = Math.min(pos, next.length);
            }
            count.textContent = `${Array.from(area.value).length} / ${MAX_TEXT}`;
            stroke.disabled = !strokeOn.checked;
            this.actions.setTextLook(node.id, {
                text: area.value,
                font: font.value as TextFont,
                color: color.value,
                align: align.value as TextAlign,
                bold: bold.checked,
                italic: italic.checked,
                stroke: strokeOn.checked ? stroke.value : "",
            });
        };
        area.oninput = publish;
        font.onchange = publish;
        color.onchange = publish;
        align.onchange = publish;
        bold.onchange = publish;
        italic.onchange = publish;
        strokeOn.onchange = publish;
        stroke.onchange = publish;
        const styleRow = document.createElement("div");
        styleRow.className = "lse-seg";
        styleRow.append(checkLabel(t("ui.bold"), bold), checkLabel(t("ui.italic"), italic));
        return [
            area,
            count,
            labeled(t("ui.font"), font),
            labeled(t("ui.color"), color),
            labeled(t("ui.align"), align),
            styleRow,
            checkLabel(t("ui.outline"), strokeOn),
            labeled(t("ui.outlineColor"), stroke),
        ];
    }

    meshFields(node: SceneNode): HTMLElement[] {
        const shape = choice(shapeLabels(), node.shape ?? "box");
        shape.onchange = () => this.actions.setShape(node.id, shape.value as MeshShape);
        return [
            labeled(t("ui.shape"), shape),
            ...this.objectFields(node),
            this.imageSlot(node.url, (url, name) => this.actions.setUrl(node.id, url, name), t("ui.addTexture"), t("ui.textureOptional"), true),
            ...this.surfaceFields(node),
        ];
    }

    /** 这个节点此刻存着的着色器参数。面板里的 node 是上次渲染的副本，取值要回场景里拿。 */
    private liveMaps(node: SceneNode): ShaderParam[] {
        const live = this.scene?.nodes.find((item) => item.id === node.id);
        return (live ?? node).maps ?? [];
    }

    materialMode(node: SceneNode): MaterialType {
        return node.materialType === "pbr" || node.materialType === "shader" ? node.materialType : "image";
    }

    surfaceFields(node: SceneNode): HTMLElement[] {
        const type = this.materialMode(node);
        const select = choice({ image: t("kind.image"), pbr: t("ui.matPbr"), shader: t("ui.matShader") }, type);
        select.onchange = () => this.actions.setMaterialType(node.id, select.value as MaterialType);
        const fields: HTMLElement[] = [labeled(t("ui.material"), select)];
        if (type === "shader") {
            const room = node.kind === "fixedRoom" || node.kind === "sheet";
            const look = this.shaderProfile(node.kind);
            fields.push(this.shaderSlot(
                node.shaderUrl ?? "",
                node.shader ?? "",
                node.shaderRef,
                { ...look, sample: room ? BACKDROP_FRAGMENT : OBJECT_SAMPLE },
                (url, source, name, assetId) => this.actions.bindNodeShader(node.id, url, source, name, assetId),
            ));
            fields.push(this.shaderParams(node.shader ?? "", reservedFor(node.kind), () => this.liveMaps(node), (maps) => this.actions.setShaderMaps(node.id, maps)));
            return fields;
        }
        if (node.kind === "mesh" || node.kind === "image") fields.push(...this.materialFields(node, type === "pbr"));
        return fields;
    }

    materialFields(node: SceneNode, pbr: boolean): HTMLElement[] {
        const material = node.material ?? { color: node.kind === "image" ? "#ffffff" : "#d9d3c7", roughness: node.kind === "image" ? 1 : 0.6, metalness: 0, emissive: "#000000" };
        const color = colorInput(material.color);
        const emissive = colorInput(material.emissive);
        const roughness = rangeInput(material.roughness);
        const metalness = rangeInput(material.metalness);
        const publish = () => this.actions.setMaterial(node.id, {
            color: color.value,
            roughness: pbr ? Number(roughness.value) : material.roughness,
            metalness: pbr ? Number(metalness.value) : material.metalness,
            emissive: pbr ? emissive.value : material.emissive,
        });
        color.onchange = publish;
        const fields = [labeled(node.kind === "image" || node.url ? t("alias.tint") : t("ui.color"), color)];
        if (!pbr) return fields;
        emissive.onchange = publish;
        roughness.oninput = publish;
        metalness.oninput = publish;
        fields.push(
            labeled(t("ui.roughness"), roughness),
            labeled(t("ui.metalness"), metalness),
            labeled(t("ui.emissive"), emissive),
        );
        return fields;
    }

    lightFields(node: SceneNode): HTMLElement[] {
        const type = node.light ?? "point";
        const light = choice(lightLabels(), type);
        const color = colorInput(node.color ?? "#ffffff");
        const intensity = document.createElement("input");
        intensity.type = "number";
        intensity.min = "0";
        intensity.max = "40";
        intensity.step = "0.1";
        intensity.value = formatNum(node.intensity ?? 1);
        const distance = document.createElement("input");
        distance.type = "number";
        distance.min = "0";
        distance.max = "40";
        distance.step = "0.1";
        distance.value = formatNum(node.distance ?? 0);
        const angle = document.createElement("input");
        angle.type = "number";
        angle.min = "1";
        angle.max = "89";
        angle.step = "1";
        angle.value = formatNum((node.angle ?? Math.PI / 6) * 180 / Math.PI);
        const publish = () => this.actions.setLight(
            node.id,
            light.value as LightType,
            color.value,
            Number(intensity.value),
            Number(distance.value),
            Number(angle.value) * Math.PI / 180,
        );
        light.onchange = publish;
        color.onchange = publish;
        intensity.onchange = publish;
        distance.onchange = publish;
        angle.onchange = publish;
        const fields = [
            labeled(t("ui.type"), light),
            labeled(t("ui.color"), color),
            labeled(t("ui.intensity"), intensity),
        ];
        if (type === "point" || type === "spot") fields.push(labeled(t("ui.distance"), distance));
        if (type === "spot") fields.push(labeled(t("ui.angle"), angle));
        return fields;
    }

    objectFields(node: SceneNode): HTMLElement[] {
        const role = roleSelect(node.role);
        role.onchange = () => this.actions.setRole(node.id, role.value as NodeRole);
        return [labeled(t("ui.role"), role)];
    }

    roomFields(node: SceneNode): HTMLElement[] {
        const count = node.blocks?.length ?? 0;
        const fields: HTMLElement[] = this.host.gizmo()
            ? [button(node.kind === "fixedRoom" ? t("ui.reconfigFixed") : t("ui.reconfigBox"), () => this.actions.reconfigureRoom(node.id))]
            : [];
        if (node.kind === "fixedRoom" && count) fields.push(hint(t("ui.blockNow", { count })));
        if (node.kind === "fixedRoom") fields.push(...this.farFields(node));
        return fields;
    }

    farFields(node: SceneNode): HTMLElement[] {
        const distance = document.createElement("input");
        distance.type = "number";
        distance.min = String(FAR_DISTANCE_MIN);
        distance.max = String(FAR_DISTANCE_MAX);
        distance.step = "1";
        distance.value = String(clampFarDistance(node.farDistance ?? DEFAULT_FAR_DISTANCE));
        distance.onchange = () => this.actions.setFarDistance(node.id, Number(distance.value));
        return [
            this.imageSlot(node.farUrl ?? "", (url, name) => this.actions.setFar(node.id, url, name), t("ui.addFar"), t("ui.farSlot")),
            labeled(t("ui.distance"), distance),
        ];
    }

    vecFields(id: string, label: string, part: TransformPart, value: Vec3, degrees: boolean): HTMLElement {
        const row = document.createElement("div");
        row.className = "lse-vec";
        const name = document.createElement("span");
        name.textContent = label;
        row.append(name);
        for (const axis of ["x", "y", "z"] as const) {
            const axisLabel = document.createElement("label");
            axisLabel.className = `lse-axis ${axis}`;
            const mark = document.createElement("i");
            mark.textContent = axis.toUpperCase();
            axisLabel.append(mark, this.numberInput(id, part, axis, value[axis], degrees));
            row.append(axisLabel);
        }
        return row;
    }

    numberInput(id: string, part: TransformPart, axis: Axis, value: number, degrees: boolean, step = "0.1"): HTMLInputElement {
        const el = document.createElement("input");
        el.type = "number";
        el.step = step;
        el.autocomplete = "off";
        el.value = formatNum(degrees ? value * 180 / Math.PI : value);
        el.title = axis.toUpperCase();
        const commit = (): void => {
            const next = liveNumber(el.value, false);
            if (next == null) return;
            this.actions.setTransform(id, part, axis, degrees ? next * Math.PI / 180 : next);
        };
        el.oninput = commit;
        el.onchange = commit;
        this.liveInputs.set(`${part}.${axis}`, el);
        return el;
    }

    writeLive(position: Vec3, rotation: Vec3, scale: Vec3): void {
        const values: Record<TransformPart, Vec3> = { position, rotation, scale };
        for (const part of ["position", "rotation", "scale"] as const) {
            for (const axis of ["x", "y", "z"] as const) {
                const input = this.liveInputs.get(`${part}.${axis}`);
                if (!input || document.activeElement === input) continue;
                const raw = values[part][axis];
                const text = formatNum(part === "rotation" ? raw * 180 / Math.PI : raw);
                if (input.value !== text) input.value = text;
            }
        }
    }
}
