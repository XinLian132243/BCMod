import { onlineAsset } from "../../assetUrl";
import { t, type MessageKey } from "../../locale";
import { addTrustedHost, previewUrl, trustDomain } from "../../sync/hostTrust";
import type { AssetKind, SceneAsset, SceneData, WrapMode } from "../../types";
import { assetCaption, nextAssetName, pickModel, pickScript, pickShader, shaderCaption } from "../assetPicker";
import type { EditorActions } from "../panel";
import { imageCaption, pickImage } from "../picker";
import { scriptCodeField } from "../scriptFields";
import { askTrust } from "../trustDialog";
import type { NodeInspector } from "./nodeInspector";
import { askDropLibraryAsset, button, choice, hint, input, labeled, section } from "./widgets";

const ASSET_TAB: Record<AssetKind, MessageKey> = {
    image: "ui.assetImage",
    model: "ui.assetModel",
    shader: "ui.assetShader",
    script: "ui.assetScript",
};

/** 资产库窗口要的外部能力。数据从当前数据源读，改动经 actions 写回。 */
export interface LibraryHost {
    scene(): SceneData | null;
    locked(): boolean;
    actions(): EditorActions;
    message(text: string): void;
    inspector(): NodeInspector;
    /** 标题栏上的资产库按钮，开关时跟着高亮。 */
    button: HTMLButtonElement;
    anchor(): DOMRect;
    bindDrag(handle: HTMLElement, target: HTMLElement): void;
    resizeHandle(target: HTMLElement, minW: number, minH: number): HTMLElement;
}

export class LibraryWindow {
    readonly root = document.createElement("div");
    private readonly bar = document.createElement("div");
    private readonly tabBar = document.createElement("div");
    private readonly title = document.createElement("span");
    private readonly body = document.createElement("div");
    private readonly detail = document.createElement("div");
    private readonly tabs = new Map<AssetKind | "all", HTMLButtonElement>();
    private open = false;
    private kind: AssetKind | "all" = "all";
    private selected: string | null = null;
    private key = "";
    private detailKey = "";
    private readonly close: HTMLButtonElement;

    constructor(private readonly host: LibraryHost) {
        this.root.className = "lse-lib";
        this.bar.className = "lse-lib-bar";
        this.tabBar.className = "lse-lib-tabs";
        this.title.className = "lse-lib-title";
        this.body.className = "lse-lib-body";
        this.detail.className = "lse-lib-detail";
        for (const kind of ["all", "image", "model", "shader", "script"] as const) {
            const tab = button("", () => this.chooseKind(kind));
            this.tabs.set(kind, tab);
            this.tabBar.append(tab);
        }
        this.close = button("✕", () => { if (this.open) this.toggle(); });
        this.close.classList.add("lse-win-x");
        this.bar.append(this.tabBar, this.title, this.close);
        this.root.append(this.bar, this.body, this.detail, host.resizeHandle(this.root, 320, 280));
        host.bindDrag(this.bar, this.root);
        document.body.append(this.root);
        this.paintText();
    }

    /** 按当前语言重写标题和页签。 */
    paintText(): void {
        this.title.textContent = t("ui.assetLibrary");
        this.close.title = t("fav.close");
        this.tabs.get("all")!.textContent = t("ui.assetAll");
        for (const kind of ["image", "model", "shader", "script"] as const) this.tabs.get(kind)!.textContent = t(ASSET_TAB[kind]);
    }

    /** 离开编辑时收起并清空。 */
    reset(): void {
        this.open = false;
        this.root.classList.remove("on");
        this.host.button.classList.remove("on");
        this.key = "";
        this.detailKey = "";
        this.selected = null;
        this.body.replaceChildren();
        this.detail.replaceChildren();
    }

    /** 撤销换过整份草稿后按新数据重画。 */
    forget(): void {
        this.key = "";
        this.detailKey = "";
    }

    toggle(): void {
        this.open = !this.open;
        this.root.classList.toggle("on", this.open);
        this.host.button.classList.toggle("on", this.open);
        if (!this.open) return;
        if (!this.root.style.left) {
            const rect = this.host.anchor();
            this.root.style.left = `${Math.min(window.innerWidth - 440, rect.right + 12)}px`;
            this.root.style.top = `${rect.top}px`;
        }
        this.key = "";
        this.detailKey = "";
        this.paint();
    }

    private chooseKind(kind: AssetKind | "all"): void {
        this.kind = kind;
        this.key = "";
        this.paint();
    }

    paint(): void {
        if (!this.open) return;
        for (const [kind, tab] of this.tabs) tab.classList.toggle("on", kind === this.kind);
        const assets = (this.host.scene()?.assets ?? []).filter((item) => this.kind === "all" || item.kind === this.kind);
        if (this.selected && !assets.some((item) => item.id === this.selected) && !(this.host.scene()?.assets ?? []).some((item) => item.id === this.selected)) {
            this.selected = null;
        }
        const key = `${this.kind}|${this.selected ?? ""}|${this.host.locked() ? 1 : 0}|${assets.map((item) => `${item.id}:${item.kind}:${item.name ?? ""}:${item.url ?? ""}:${item.wrap ?? ""}:${item.source?.length ?? 0}`).join(";")}`;
        if (key !== this.key) {
            this.key = key;
            this.body.replaceChildren();
            if (!this.host.locked()) this.body.append(this.addCard());
            if (assets.length === 0) {
                const empty = document.createElement("div");
                empty.className = "lse-lib-empty";
                empty.textContent = t("ui.assetEmpty");
                this.body.append(empty);
            } else {
                for (const asset of assets) this.body.append(this.card(asset));
            }
        }
        this.paintDetail();
    }

    private card(asset: SceneAsset): HTMLElement {
        const card = document.createElement("div");
        card.className = asset.id === this.selected ? "lse-lib-card on" : "lse-lib-card";
        const frame = document.createElement("div");
        frame.className = "lse-lib-frame";
        const title = document.createElement("b");
        const note = document.createElement("small");
        if (asset.kind === "image" && asset.url) {
            const preview = previewUrl(asset.url);
            if (preview) {
                const img = document.createElement("img");
                img.alt = "";
                img.src = preview;
                frame.append(img);
            } else frame.textContent = t("dock.untrusted");
            title.textContent = assetCaption(asset, imageCaption(asset.url, []));
            note.textContent = t("ui.assetImage");
            card.title = asset.name || asset.url;
        } else if (asset.kind === "model") {
            frame.textContent = t("kind.model");
            title.textContent = assetCaption(asset, asset.url ? imageCaption(asset.url, []) : t("kind.model"));
            note.textContent = t("ui.assetModel");
            card.title = asset.name || asset.url || "";
        } else {
            const source = asset.kind === "script" ? this.host.inspector().scriptAssetSource(asset) : this.host.inspector().shaderAssetSource(asset);
            if (source) {
                const pre = document.createElement("pre");
                pre.textContent = source.slice(0, 180);
                frame.append(pre);
            } else frame.textContent = asset.kind === "script" ? t("ui.assetScript") : t("kind.post");
            title.textContent = assetCaption(asset, shaderCaption(asset.url, source));
            note.textContent = asset.kind === "script" ? t("ui.assetScript") : t("ui.assetShader");
            card.title = asset.name || asset.url || source.slice(0, 240);
        }
        card.append(frame, title, note);
        card.onclick = () => {
            this.selected = asset.id;
            this.key = "";
            this.detailKey = "";
            this.paint();
        };
        return card;
    }

    private addCard(): HTMLElement {
        const card = document.createElement("div");
        card.className = "lse-lib-card lse-lib-add";
        card.title = t("ui.assetAdd");
        const frame = document.createElement("div");
        frame.className = "lse-lib-frame";
        frame.textContent = "+";
        const title = document.createElement("b");
        title.textContent = t("picker.create");
        const note = document.createElement("small");
            note.textContent = this.kind === "all" ? t("ui.assetAdd") : t(ASSET_TAB[this.kind]);
        card.append(frame, title, note);
        card.onclick = () => this.openCreate();
        return card;
    }

    private openCreate(): void {
        if (this.host.locked()) {
            this.host.message(t("msg.urlSceneReadonly"));
            return;
        }
        if (this.kind === "all") {
            this.selected = null;
            this.detailKey = "";
            this.paintKindPick();
            return;
        }
        this.create(this.kind);
    }

    private paintKindPick(): void {
        this.detailKey = "create-kind";
        this.detail.replaceChildren();
        const wrap = document.createElement("div");
        wrap.className = "lse-lib-kinds";
        wrap.append(hint(t("ui.assetAddKind")));
        for (const kind of ["image", "model", "shader", "script"] as const) {
            wrap.append(button(t("ui.newKind", { kind: t(ASSET_TAB[kind]) }), () => this.create(kind)));
        }
        this.detail.append(wrap);
    }

    private create(kind: AssetKind): void {
        if (this.host.locked()) {
            this.host.message(t("msg.urlSceneReadonly"));
            return;
        }
        if (kind === "image") {
            void pickImage("", this.host.inspector().libraryImages(), this.host.scene()?.textures ?? [], nextAssetName(this.host.scene()?.assets, "image"), true, (id) => this.openAsset(id)).then((picked) => {
                if (!picked?.url) return;
                const id = this.host.actions().addLibraryAsset("image", picked.url, "", picked.wrap, picked.created ? (picked.name ?? "") : "");
                this.select(id);
            });
            return;
        }
        if (kind === "model") {
            const models = (this.host.scene()?.assets ?? []).filter((item) => item.kind === "model");
            void pickModel("", models, true, (id) => this.openAsset(id)).then((picked) => {
                if (!picked?.url) return;
                const id = this.host.actions().addLibraryAsset("model", picked.url, "", "repeat", picked.created ? (picked.name ?? "") : "");
                this.select(id);
            });
            return;
        }
        if (kind === "script") {
            void pickScript({
                library: this.host.inspector().scriptLibrary(),
                startCreate: true,
                onEdit: (id) => this.openAsset(id),
            }).then((picked) => {
                if (!picked) return;
                const id = this.host.actions().addLibraryAsset("script", picked.url ?? "", picked.source ?? "", "repeat", picked.created ? (picked.name ?? "") : "");
                this.select(id);
            });
            return;
        }
        const look = this.host.inspector().shaderProfile("mesh");
        void pickShader({
            library: this.host.inspector().shaderLibrary(),
            reserved: look.reserved,
            profile: look.profile,
            startCreate: true,
            onEdit: (id) => this.openAsset(id),
        }).then((picked) => {
            if (!picked) return;
            const id = this.host.actions().addLibraryAsset("shader", picked.url ?? "", picked.source ?? "", "repeat", picked.created ? (picked.name ?? "") : "");
            this.select(id);
        });
    }

    private select(id: string): void {
        if (!id) return;
        this.selected = id;
        this.key = "";
        this.detailKey = "";
        this.paint();
    }

    openAsset(id: string): void {
        const asset = this.host.scene()?.assets?.find((item) => item.id === id);
        if (!asset) return;
        if (!this.open) this.toggle();
        this.kind = asset.kind;
        this.select(id);
        const card = this.body.querySelector(".lse-lib-card.on");
        card?.scrollIntoView({ block: "nearest" });
    }

    private paintDetail(): void {
        if (this.detail.contains(document.activeElement)) return;
        if (this.detailKey === "create-kind" && !this.selected) return;
        const asset = this.host.scene()?.assets?.find((item) => item.id === this.selected) ?? null;
        const source = asset?.kind === "shader" ? this.host.inspector().shaderAssetSource(asset) : asset?.kind === "script" ? this.host.inspector().scriptAssetSource(asset) : "";
        const key = asset ? `${asset.id}:${asset.kind}:${asset.name ?? ""}:${asset.url ?? ""}:${asset.wrap ?? ""}:${source.length}:${this.host.locked() ? 1 : 0}` : "none";
        if (key === this.detailKey) return;
        this.detailKey = key;
        this.detail.replaceChildren();
        if (!asset) {
            this.detail.append(hint(t("ui.pickAsset")));
            return;
        }
        const fields: HTMLElement[] = [];
        const assetName = input(t("ui.assetName"));
        assetName.value = asset.name ?? "";
        assetName.maxLength = 24;
        assetName.readOnly = this.host.locked();
        assetName.onchange = () => this.host.actions().setAssetName(asset.id, assetName.value);
        fields.push(labeled(t("ui.assetName"), assetName));
        if (asset.kind !== "shader" && asset.kind !== "script") {
            const url = input(t("ui.url"));
            url.type = "url";
            url.value = asset.url ?? "";
            url.readOnly = this.host.locked();
            url.onchange = () => this.host.actions().setAssetUrl(asset.id, url.value);
            fields.push(labeled(t("ui.url"), url));
        }
        if (asset.kind === "image") {
            const wrap = choice({ repeat: t("wrap.repeat"), clamp: t("wrap.clamp"), mirror: t("wrap.mirror") }, asset.wrap ?? "repeat");
            wrap.disabled = this.host.locked();
            wrap.onchange = () => this.host.actions().setAssetWrap(asset.id, wrap.value as WrapMode);
            fields.push(labeled(t("ui.wrapMode"), wrap));
        }
        if (asset.kind === "shader") {
            fields.push(this.host.inspector().shaderCode(
                source,
                (text) => this.host.actions().setAssetShader(asset.id, text),
                undefined,
                asset.url ?? "",
                (url) => this.host.actions().setAssetShaderUrl(asset.id, url),
                this.host.inspector().shaderLooks(asset.id),
            ));
        }
        if (asset.kind === "script") {
            fields.push(scriptCodeField(
                source,
                this.host.locked(),
                (text) => this.host.actions().setAssetScript(asset.id, text),
                asset.url ?? "",
                (url) => this.host.actions().setAssetScriptUrl(asset.id, url),
                () => this.host.message(t("ui.popupBlocked")),
            ));
        }
        const actions = document.createElement("div");
        actions.className = "lse-lib-actions";
        if (asset.url) {
            actions.append(button(t("ui.openUrl"), () => this.openAssetUrl(asset.url ?? ""), "primary"));
        }
        if (asset.url && !previewUrl(asset.url)) {
            const domain = trustDomain(asset.url);
            if (domain) {
                actions.append(button(t("dock.trust"), () => {
                    askTrust(domain, () => {
                        addTrustedHost(domain);
                        this.key = "";
                        this.detailKey = "";
                        this.paint();
                    });
                }));
            }
        }
        if (!this.host.locked()) {
            const drop = button(t("ui.delete"), () => {
                const refs = this.host.actions().libraryAssetRefs(asset.id);
                askDropLibraryAsset(refs, () => {
                    this.host.actions().dropLibraryAsset(asset.id);
                    this.selected = null;
                    this.key = "";
                    this.detailKey = "";
                    this.paint();
                });
            }, "danger");
            drop.classList.add("lse-lib-drop");
            actions.append(drop);
        }
        this.detail.append(section(t("ui.assetProps"), ...fields, ...(actions.childNodes.length ? [actions] : [])));
        if (!this.host.locked()) return;
        for (const field of Array.from(this.detail.querySelectorAll("input, select, textarea"))) {
            if (field instanceof HTMLInputElement || field instanceof HTMLTextAreaElement) field.readOnly = true;
            if (field instanceof HTMLSelectElement) field.disabled = true;
        }
    }

    private openAssetUrl(url: string): void {
        const href = onlineAsset(url.trim());
        if (!href) return;
        const opened = window.open(href, "_blank");
        if (!opened) {
            this.host.message(t("ui.popupBlocked"));
            return;
        }
        opened.opener = null;
    }
}
