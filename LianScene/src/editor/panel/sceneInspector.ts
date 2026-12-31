import { sceneText } from "../../document/codec";
import { kindLabel, t } from "../../locale";
import { MODE_ORDER, modeOf, MODES } from "../../scene/modes";
import { ENV_RESERVED } from "../../scene/shaderPlate";
import type { RoomBook, SceneData, SceneMode, SceneSlot } from "../../types";
import { nextAssetName } from "../assetPicker";
import type { EditorActions } from "../panel";
import { pickImage } from "../picker";
import { openSceneTransfer } from "../transfer";
import type { NodeInspector } from "./nodeInspector";
import { button, choice, ENV_SAMPLE, hint, input, labeled, section } from "./widgets";

/** 场景设置要的外部能力。只在数据源允许场景级和多场景操作时挂出来。 */
export interface SceneInspectorHost {
    book(): RoomBook | null;
    scene(): SceneData | null;
    currentId(): string | null;
    setupStep(): "mode" | "background" | "sheet" | null;
    actions(): EditorActions;
    message(text: string): void;
    inspector(): NodeInspector;
    openAsset(id: string): void;
}

/** 多场景、分享权限、场景模式、环境着色器和首次配置。 */
export class SceneInspector {
    constructor(private readonly host: SceneInspectorHost) {}

    setupForm(): HTMLElement {
        if (this.host.setupStep() === "background") return this.backgroundForm(true);
        if (this.host.setupStep() === "sheet") return this.sheetForm(true);
        const cards = MODE_ORDER.map((id) => this.choiceCard(MODES[id].label, MODES[id].summary, () => this.host.actions().setSceneMode(id)));
        return section(t("ui.chooseMode"), hint(t("ui.chooseModeHint")), this.newSceneForm(), ...cards);
    }

    /** 房间设置窗口的一页。场景、分享、规则各自一页，不再堆在一起。 */
    bookPage(tab: "scenes" | "share" | "rules"): HTMLElement {
        const wrap = document.createElement("div");
        wrap.style.display = "contents";
        if (tab === "share") wrap.append(this.shareSettings());
        else if (tab === "rules") wrap.append(this.roomRules());
        else wrap.append(this.sceneList(), this.newSceneForm());
        return wrap;
    }

    private sceneList(): HTMLElement {
        const fields: HTMLElement[] = [hint(t("ui.bookHint"))];
        const book = this.host.book();
        for (const slot of book?.scenes ?? []) {
            const name = slot.name?.trim() || t("ui.scene");
            const mark = slot.id === book?.main ? t("ui.mainScene") : t("ui.switchScene");
            fields.push(button(`${name} · ${mark}`, () => this.host.actions().selectScene(slot.id), slot.id === this.host.currentId() ? "primary" : "ghost"));
        }
        return section(t("ui.roomScenes"), ...fields);
    }

    private shareSettings(): HTMLElement {
        const book = this.host.book();
        const perm = book?.sharePerm === "admin" || book?.sharePerm === "anyone" ? book.sharePerm : "whitelist";
        const kinds = book?.shareKinds ?? ["image", "model", "mesh", "text", "post"];
        const permPick = choice({
            whitelist: t("ui.shareWhitelist"),
            admin: t("ui.shareAdmin"),
            anyone: t("ui.shareAnyone"),
        }, perm);
        permPick.classList.add("lse-keep");
        permPick.onchange = () => this.host.actions().setSharePerm(permPick.value as "whitelist" | "admin" | "anyone");
        const kindFields = (["image", "model", "mesh", "text", "post"] as const).map((kind) => {
            const box = document.createElement("input");
            box.type = "checkbox";
            box.checked = kinds.includes(kind);
            box.classList.add("lse-keep");
            box.onchange = () => this.host.actions().setShareKind(kind, box.checked);
            return labeled(kindLabel(kind), box);
        });
        const library = document.createElement("input");
        library.type = "checkbox";
        library.checked = book?.shareLibrary !== false;
        library.classList.add("lse-keep");
        library.onchange = () => this.host.actions().setShareLibrary(library.checked);
        const scripts = document.createElement("input");
        scripts.type = "checkbox";
        scripts.checked = book?.shareScripts !== false;
        scripts.classList.add("lse-keep");
        scripts.onchange = () => this.host.actions().setShareScripts(scripts.checked);
        return section(
            t("ui.shareSettings"),
            labeled(t("ui.sharePerm"), permPick),
            ...kindFields,
            labeled(t("ui.shareLibrary"), library),
            labeled(t("ui.shareScripts"), scripts),
        );
    }

    /** 房间规则。现在只有按拘束限制移动。 */
    private roomRules(): HTMLElement {
        const bind = document.createElement("input");
        bind.type = "checkbox";
        bind.checked = this.host.book()?.bindMove === true;
        bind.classList.add("lse-keep");
        bind.onchange = () => this.host.actions().setBindMove(bind.checked);
        return section(t("ui.bookTabRules"), labeled(t("ui.bindMove"), bind));
    }

    private newSceneForm(): HTMLElement {
        const name = input(t("ui.sceneName"));
        const url = input(t("ui.sceneUrlHint"));
        url.type = "url";
        const source = document.createElement("div");
        source.className = "lse-source";
        let fromUrl = false;
        const emptyBtn = button(t("ui.emptyScene"), () => {
            fromUrl = false;
            paint();
        });
        emptyBtn.classList.add("lse-keep");
        const urlBtn = button(t("ui.urlScene"), () => {
            fromUrl = true;
            paint();
        });
        urlBtn.classList.add("lse-keep");
        source.append(emptyBtn, urlBtn);
        const urlField = labeled(t("ui.sceneJsonUrl"), url);
        const urlNote = hint(t("ui.sceneUrlNote"));
        const paint = (): void => {
            emptyBtn.classList.toggle("on", !fromUrl);
            urlBtn.classList.toggle("on", fromUrl);
            urlField.hidden = !fromUrl;
            urlNote.hidden = !fromUrl;
        };
        paint();
        return section(
            t("ui.newScene"),
            labeled(t("ui.name"), name),
            source,
            urlField,
            urlNote,
            hint(t("ui.newSceneHint")),
            (() => {
                const create = button(t("ui.newScene"), () => {
                    if (fromUrl && !url.value.trim()) {
                        this.host.message(t("ui.needSceneUrl"));
                        return;
                    }
                    this.host.actions().addScene(name.value, fromUrl ? url.value : "");
                }, "primary");
                create.classList.add("lse-keep");
                name.classList.add("lse-keep");
                url.classList.add("lse-keep");
                return create;
            })(),
        );
    }

    slotSettings(slot: SceneSlot): HTMLElement {
        const name = input(t("ui.sceneName"));
        name.value = slot.name ?? "";
        name.readOnly = Boolean(slot.url);
        name.onchange = () => this.host.actions().setSceneName(slot.id, name.value);
        const fields: HTMLElement[] = [labeled(t("ui.name"), name)];
        if (slot.url) {
            const url = input(t("ui.sceneUrlHint"));
            url.type = "url";
            url.value = slot.url;
            url.readOnly = true;
            fields.push(labeled(t("ui.sceneJsonUrl"), url), hint(t("ui.urlSceneReadonly")));
        }
        if (this.host.book()?.main === slot.id) fields.push(hint(t("ui.mainSceneNow")));
        else {
            const mainBtn = button(t("ui.setMainScene"), () => this.host.actions().setMainScene(slot.id), "primary");
            mainBtn.classList.add("lse-keep");
            fields.push(mainBtn);
        }
        const transferBtn = button(t("ui.transfer"), () => {
            if (!this.host.scene()) return;
            openSceneTransfer(() => sceneText(this.host.scene() as SceneData), (scene) => this.host.actions().replaceScene(scene));
        });
        transferBtn.classList.add("lse-keep");
        fields.push(transferBtn);
        if ((this.host.book()?.scenes.length ?? 0) > 1) {
            const del = button(t("ui.deleteThisScene"), () => this.host.actions().removeSceneSlot(slot.id), "danger");
            del.classList.add("lse-keep");
            fields.push(del);
        }
        return section(t("ui.sceneSlot"), ...fields);
    }

    sceneSettings(scene: SceneData): HTMLElement {
        const profile = modeOf(scene.mode);
        const labels = Object.fromEntries(MODE_ORDER.map((id) => [id, MODES[id].label])) as Record<SceneMode, string>;
        const select = choice(labels, profile.id);
        select.onchange = () => this.host.actions().setSceneMode(select.value as SceneMode);
        const fields: HTMLElement[] = [
            labeled(t("ui.sceneMode"), select),
            hint(profile.hint),
        ];
        if (profile.background === "fixedRoom" && !scene.nodes.some((node) => node.kind === "fixedRoom")) {
            fields.push(hint(t("ui.needFixed")), this.backgroundForm(false));
        }
        if (profile.background === "sheet" && !scene.nodes.some((node) => node.kind === "sheet")) {
            fields.push(hint(t("ui.needSheet")), this.sheetForm(false));
        }
        const env = this.envShader(scene);
        const enabled = Boolean(scene.env?.trim() || scene.envUrl);
        env.hidden = !enabled;
        const toggle = document.createElement("input");
        toggle.type = "checkbox";
        toggle.checked = enabled;
        toggle.onchange = () => {
            env.hidden = !toggle.checked;
            if (!toggle.checked) {
                this.host.actions().setEnvUrl("");
                this.host.actions().setEnv("");
            }
        };
        const useEnv = document.createElement("label");
        useEnv.className = "lse-check";
        useEnv.append(toggle, document.createTextNode(t("ui.useEnv")));
        if (profile.ownsView) fields.push(useEnv);
        const wrap = document.createElement("div");
        wrap.style.display = "contents";
        wrap.append(section(t("ui.sceneSettings"), ...fields), ...(profile.ownsView ? [env] : []));
        return wrap;
    }

    private envShader(scene: SceneData): HTMLElement {
        const look = this.host.inspector().shaderProfile("env");
        return section(
            t("ui.envShader"),
            this.host.inspector().shaderSlot(scene.envUrl ?? "", scene.env ?? "", scene.envRef, { ...look, sample: ENV_SAMPLE }, (url, source, name, assetId) => this.host.actions().bindEnvShader(url, source, name, assetId)),
            this.host.inspector().shaderParams(scene.env ?? "", ENV_RESERVED, () => this.host.scene()?.envMaps ?? [], (maps) => this.host.actions().setEnvMaps(maps)),
        );
    }

    private sheetForm(setup: boolean): HTMLElement {
        const chosen = { url: "", name: "" };
        const open = (url: string, name?: string): void => {
            chosen.url = url;
            chosen.name = name ?? "";
            if (url) {
                this.host.actions().addSheet(url);
                if (chosen.name) this.host.actions().namePickedAsset("image", url, "", chosen.name);
            }
        };
        const fields = [
            this.host.inspector().imageSlot("", open, t("ui.addBackdrop"), t("ui.pickImage")),
            hint(t("ui.sheetPlayHint")),
            button(t("ui.placeSheet"), () => {
                this.host.actions().addSheet(chosen.url);
                if (chosen.name) this.host.actions().namePickedAsset("image", chosen.url, "", chosen.name);
            }, "primary"),
        ];
        if (setup) {
            requestAnimationFrame(() => {
                if (this.host.setupStep() !== "sheet") return;
                void pickImage("", this.host.inspector().libraryImages(), this.host.scene()?.textures ?? [], nextAssetName(this.host.scene()?.assets, "image"), false, (id) => this.host.openAsset(id)).then((picked) => {
                    if (!picked) return;
                    this.host.actions().setTexture(picked.url, picked.wrap);
                    open(picked.url, picked.created ? picked.name : undefined);
                });
            });
        }
        return section(setup ? t("kind.sheet") : t("ui.addBackdrop"), ...fields);
    }

    private backgroundForm(setup: boolean): HTMLElement {
        const chosen = { url: "", name: "" };
        const openRoom = (url: string, name?: string): void => {
            chosen.url = url;
            chosen.name = name ?? "";
            if (url) {
                this.host.actions().addRoom(url, "fixedRoom");
                if (chosen.name) this.host.actions().namePickedAsset("image", url, "", chosen.name);
            }
        };
        const fields = [
            this.host.inspector().imageSlot("", openRoom, t("ui.addBackdrop"), t("ui.pickImage")),
            hint(t("ui.fixedEnter")),
            button(t("ui.configFixed"), () => {
                this.host.actions().addRoom(chosen.url, "fixedRoom");
                if (chosen.name) this.host.actions().namePickedAsset("image", chosen.url, "", chosen.name);
            }, "primary"),
        ];
        if (setup) {
            requestAnimationFrame(() => {
                if (this.host.setupStep() !== "background") return;
                void pickImage("", this.host.inspector().libraryImages(), this.host.scene()?.textures ?? [], nextAssetName(this.host.scene()?.assets, "image"), false, (id) => this.host.openAsset(id)).then((picked) => {
                    if (!picked) return;
                    this.host.actions().setTexture(picked.url, picked.wrap);
                    openRoom(picked.url, picked.created ? picked.name : undefined);
                });
            });
        }
        if (setup) fields.push(button(t("ui.skipBackdrop"), () => this.host.actions().finishSetup()));
        return section(t("kind.fixedRoom"), ...fields);
    }

    private choiceCard(title: string, note: string, onClick: () => void): HTMLButtonElement {
        const el = document.createElement("button");
        el.type = "button";
        el.className = "lse-choice";
        const name = document.createElement("b");
        name.textContent = title;
        const meta = document.createElement("small");
        meta.textContent = note;
        el.append(name, meta);
        el.onclick = (event) => {
            event.stopPropagation();
            onClick();
        };
        return el;
    }
}
