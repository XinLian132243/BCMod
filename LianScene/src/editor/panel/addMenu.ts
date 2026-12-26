import { kindLabel, lightLabels, shapeLabels, t, type MessageKey } from "../../locale";
import { canAdd, modeOf } from "../../scene/modes";
import { cleanText } from "../../scene/textPlate";
import { isRoomKind, type LightType, type MeshShape, type NodeRole, type SceneData } from "../../types";
import type { EditCaps } from "../data/source";
import type { EditorActions } from "../panel";
import type { NodeInspector } from "./nodeInspector";
import { button, choice, labeled, roleSelect, section } from "./widgets";

const ADD_KIND_IDS = ["image", "text", "post", "model", "roomBox", "fixedRoom", "skybox", "mesh", "light"] as const;
type AddKind = (typeof ADD_KIND_IDS)[number];
const ADD_NOTE: Record<AddKind, MessageKey> = {
    image: "add.image",
    text: "add.text",
    post: "add.post",
    model: "add.model",
    roomBox: "add.roomBox",
    fixedRoom: "add.fixedRoom",
    skybox: "add.skybox",
    mesh: "add.mesh",
    light: "add.light",
};

/** 添加菜单要的外部能力。 */
export interface AddMenuHost {
    scene(): SceneData | null;
    caps(): EditCaps;
    actions(): EditorActions;
    inspector(): NodeInspector;
    openFavorites(): void;
    /** 把添加表单放进检查器，并在选中变化前一直留着。 */
    showForm(key: string, form: HTMLElement): void;
}

/** 添加节点菜单。第一项是从收藏夹添加，其余按当前模式和数据源权限列出。 */
export class AddMenu {
    readonly menu = document.createElement("div");

    constructor(private readonly host: AddMenuHost) {
        this.menu.className = "lse-menu";
    }

    toggle(): void {
        this.fill();
        this.menu.style.display = this.menu.style.display === "flex" ? "none" : "flex";
    }

    hide(): void {
        this.menu.style.display = "none";
    }

    fill(): void {
        const profile = modeOf(this.host.scene()?.mode);
        this.menu.replaceChildren();
        const fromFav = document.createElement("button");
        fromFav.type = "button";
        fromFav.className = "lse-menu-item";
        const favName = document.createElement("span");
        favName.textContent = t("fav.fromMenu");
        const favMeta = document.createElement("small");
        favMeta.textContent = t("fav.fromMenuNote");
        fromFav.append(favName, favMeta);
        fromFav.onclick = (event) => {
            event.stopPropagation();
            this.menu.style.display = "none";
            this.host.openFavorites();
        };
        this.menu.appendChild(fromFav);
        for (const kind of ADD_KIND_IDS) {
            if (!canAdd(profile.id, kind)) continue;
            if (!this.host.caps().canAdd(kind)) continue;
            const item = document.createElement("button");
            item.type = "button";
            item.className = "lse-menu-item";
            const name = document.createElement("span");
            name.textContent = kindLabel(kind);
            const meta = document.createElement("small");
            meta.textContent = profile.flatEdit && kind === "image" ? t("add.imageFlat")
                : profile.flatEdit && kind === "text" ? t("add.textFlat")
                : t(ADD_NOTE[kind]);
            item.append(name, meta);
            item.onclick = (event) => {
                event.stopPropagation();
                this.menu.style.display = "none";
                this.prompt(kind);
            };
            this.menu.appendChild(item);
        }
    }

    private prompt(kind: AddKind): void {
        const fields: HTMLElement[] = [];
        if (kind === "mesh") {
            const shape = choice(shapeLabels(), "box");
            const role = roleSelect("prop");
            fields.push(labeled(t("ui.shape"), shape), labeled(t("ui.role"), role));
            fields.push(button(t("ui.add"), () => this.host.actions().addMesh(shape.value as MeshShape, role.value as NodeRole), "primary"));
        } else if (kind === "light") {
            const light = choice(lightLabels(), "point");
            fields.push(labeled(t("ui.type"), light));
            fields.push(button(t("ui.add"), () => this.host.actions().addLight(light.value as LightType), "primary"));
        } else if (kind === "post") {
            fields.push(button(t("ui.add"), () => this.host.actions().addPost(), "primary"));
        } else if (kind === "text") {
            const area = document.createElement("textarea");
            area.className = "lse-text";
            area.placeholder = t("ui.textPlaceholder");
            area.value = t("kind.text");
            area.oninput = () => {
                const next = cleanText(area.value);
                if (area.value !== next) area.value = next;
            };
            fields.push(area);
            fields.push(button(t("ui.add"), () => this.host.actions().addText(area.value), "primary"));
        } else if (kind === "model") {
            const chosen = { url: "", name: "" };
            fields.push(this.host.inspector().modelSlot("", (url, name) => {
                chosen.url = url;
                chosen.name = name ?? "";
            }));
            const role = roleSelect("prop");
            fields.push(labeled(t("ui.role"), role));
            fields.push(button(t("ui.add"), () => {
                this.host.actions().addModel(chosen.url, role.value as NodeRole);
                if (chosen.name) this.host.actions().namePickedAsset("model", chosen.url, "", chosen.name);
            }, "primary"));
        } else {
            const chosen = { url: "", name: "" };
            const slot = this.host.inspector().imageSlot("", (url, name) => {
                chosen.url = url;
                chosen.name = name ?? "";
                if ((kind === "roomBox" || kind === "fixedRoom") && url) {
                    this.host.actions().addRoom(url, kind);
                    if (chosen.name) this.host.actions().namePickedAsset("image", url, "", chosen.name);
                }
            }, kind === "skybox" ? t("ui.addPanorama") : isRoomKind(kind) ? t("ui.addBackdrop") : t("ui.addImage"), t("ui.pickImage"));
            fields.push(slot);
            if (kind === "image") {
                if (modeOf(this.host.scene()?.mode).flatEdit) {
                    fields.push(button(t("ui.add"), () => {
                        this.host.actions().addImage(chosen.url, "prop");
                        if (chosen.name) this.host.actions().namePickedAsset("image", chosen.url, "", chosen.name);
                    }, "primary"));
                } else {
                    const role = roleSelect("prop");
                    fields.push(labeled(t("ui.role"), role));
                    fields.push(button(t("ui.add"), () => {
                        this.host.actions().addImage(chosen.url, role.value as NodeRole);
                        if (chosen.name) this.host.actions().namePickedAsset("image", chosen.url, "", chosen.name);
                    }, "primary"));
                }
            } else if (kind === "roomBox") {
                fields.push(button(t("ui.configRoomBox"), () => {
                    this.host.actions().addRoom(chosen.url, "roomBox");
                    if (chosen.name) this.host.actions().namePickedAsset("image", chosen.url, "", chosen.name);
                }, "primary"));
            } else if (kind === "fixedRoom") {
                fields.push(button(t("ui.configFixed"), () => {
                    this.host.actions().addRoom(chosen.url, "fixedRoom");
                    if (chosen.name) this.host.actions().namePickedAsset("image", chosen.url, "", chosen.name);
                }, "primary"));
            } else {
                fields.push(button(t("ui.addSky"), () => {
                    this.host.actions().addSky(chosen.url);
                    if (chosen.name) this.host.actions().namePickedAsset("image", chosen.url, "", chosen.name);
                }, "primary"));
            }
        }
        this.host.showForm(`add:${kind}`, section(t("ui.newKind", { kind: kindLabel(kind) }), ...fields));
    }
}
