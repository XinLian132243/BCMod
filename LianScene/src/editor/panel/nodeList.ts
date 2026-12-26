import { descendantOf } from "../../document/nodes";
import { kindLabel, lightLabels, roleLabels, shapeLabels, t } from "../../locale";
import { modeOf } from "../../scene/modes";
import type { NodeKind, RoomBook, SceneData, SceneNode } from "../../types";
import type { EditCaps } from "../data/source";
import type { EditorActions } from "../panel";
import { askDeleteScene, button, cssEscape } from "./widgets";

export const SPAWN_ID = "__spawn";
const LIST_ROOT = "__list";

/** 节点树要的外部能力。数据都从当前数据源读。 */
export interface NodeListHost {
    book(): RoomBook | null;
    scene(): SceneData | null;
    currentId(): string | null;
    personal(): boolean;
    caps(): EditCaps;
    actions(): EditorActions;
    message(text: string): void;
    /** 折叠、展开后要求面板重画列表。 */
    repaint(): void;
    /** 点了别的行，检查器不用再留着添加表单。 */
    release(): void;
}

/** 左侧节点树：多场景、入口、节点，支持折叠和拖动改父子与顺序。 */
export class NodeList {
    readonly root = document.createElement("div");
    private readonly collapsed = new Set<string>();
    private press: { id: string; x: number; y: number } | null = null;
    private dragId: string | null = null;

    constructor(private readonly host: NodeListHost) {
        this.root.className = "lse-list";
        document.addEventListener("pointermove", (event) => this.onDragMove(event));
        document.addEventListener("pointerup", (event) => this.onDragEnd(event));
    }

    private get list(): HTMLElement {
        return this.root;
    }

    private nodes(): SceneNode[] {
        return this.host.scene()?.nodes ?? [];
    }

    render(scene: SceneData, selected: string | null): void {
        this.list.replaceChildren();
        const book = this.host.book();
        if (!book) return;
        if (this.host.personal()) {
            this.renderPersonalNodes(scene, selected);
            return;
        }
        book.scenes.forEach((slot, index) => {
            const current = slot.id === this.host.currentId();
            const open = current && !this.collapsed.has(slot.id);
            const main = slot.id === book.main;
            this.list.append(this.row({
                id: slot.id,
                kind: "slot",
                title: slot.name?.trim() || t("ui.scene"),
                detail: [main ? t("ui.mainScene") : "", current ? t("ui.editingNow") : "", slot.url ? t("ui.sceneUrl") : ""].filter(Boolean).join(" · "),
                depth: 0,
                parentId: null,
                index,
                hasChildren: current,
                selected: selected === slot.id,
            }));
            if (!open) return;
            this.renderSceneNodes(scene, selected);
        });
    }

    private renderSceneNodes(scene: SceneData, selected: string | null): void {
        if (!modeOf(scene.mode).flatEdit) this.list.append(this.row({
            id: SPAWN_ID,
            kind: "spawn",
            title: t("ui.entrance"),
            detail: scene.spawn ? t("ui.placed") : t("ui.wholeFloor"),
            depth: 1,
            parentId: this.host.currentId(),
            index: 0,
            hasChildren: false,
            selected: selected === SPAWN_ID,
        }));
        if (scene.nodes.length === 0) {
            const empty = document.createElement("div");
            empty.className = "lse-empty";
            empty.textContent = t("ui.noNodes");
            this.list.appendChild(empty);
        }
        for (const item of flatten(scene.nodes, null, 1, this.collapsed)) {
            this.list.append(this.nodeRow(item, selected));
        }
    }

    private renderPersonalNodes(scene: SceneData, selected: string | null): void {
        const mineNodes = scene.nodes.filter((node) => node.id.startsWith("mine:"));
        if (mineNodes.length === 0) {
            const empty = document.createElement("div");
            empty.className = "lse-empty";
            empty.textContent = t("ui.noMine");
            this.list.appendChild(empty);
            return;
        }
        for (const item of flatten(mineNodes, null, 0, this.collapsed)) {
            this.list.append(this.nodeRow(item, selected));
        }
    }

    private nodeRow(item: ReturnType<typeof flatten>[number], selected: string | null): HTMLElement {
            const kindTitle = item.node.kind === "mesh" ? shapeLabels()[item.node.shape ?? "box"]
                : item.node.kind === "light" ? lightLabels()[item.node.light ?? "point"]
                : kindLabel(item.node.kind);
            const custom = item.node.name?.trim() ?? "";
            const base = custom ? kindTitle
                : item.node.kind === "roomBox" ? t("ui.opening")
                : item.node.kind === "fixedRoom" ? t("ui.floor")
                : item.node.kind === "sheet" ? t("ui.fillsBackdrop")
                : item.node.kind === "skybox" ? t("ui.panorama")
                : item.node.kind === "light" ? t("ui.aimDown")
                : roleLabels()[item.node.role];
            const detail = item.node.kind === "text" ? textDetail(item.node)
                : item.node.kind === "post" ? t("ui.wholePicture")
                : item.node.materialType === "shader" ? t("ui.customShader", { base })
                : item.node.materialType === "pbr" ? `${base} · PBR`
                : base;
            const title = custom || kindTitle;
            return this.row({
                id: item.node.id,
                kind: item.node.kind,
                title,
                detail,
                depth: item.depth,
                parentId: item.node.parent ?? null,
                index: item.index,
                hasChildren: item.hasChildren,
                selected: item.node.id === selected,
            });
    }

    private row(item: TreeRow): HTMLElement {
        const row = document.createElement("div");
        row.className = item.selected ? "lse-row on" : "lse-row";
        row.dataset.id = item.id;
        row.dataset.parent = item.parentId ?? "";
        row.dataset.index = String(item.index);
        row.style.paddingLeft = `${6 + item.depth * 14}px`;
        const twist = document.createElement("button");
        twist.type = "button";
        twist.className = item.hasChildren ? "lse-twist" : "lse-twist spacer";
        twist.textContent = this.collapsed.has(item.id) ? "▸" : "▾";
        twist.onclick = (event) => {
            event.stopPropagation();
            if (!item.hasChildren) return;
            if (this.collapsed.has(item.id)) this.collapsed.delete(item.id);
            else this.collapsed.add(item.id);
            this.host.repaint();
        };
        const main = document.createElement("button");
        main.type = "button";
        main.className = "lse-row-main";
        const badge = document.createElement("span");
        badge.className = `lse-badge ${item.kind}`;
        badge.textContent = item.title.slice(0, 1);
        const text = document.createElement("span");
        text.className = "lse-row-text";
        const name = document.createElement("b");
        name.textContent = item.title;
        text.append(name);
        if (item.detail) {
            const meta = document.createElement("span");
            meta.textContent = item.detail;
            text.append(meta);
        }
        main.append(badge, text);
        main.onclick = () => {
            if (this.dragId) return;
            this.host.release();
            if (item.kind === "slot") this.host.actions().selectScene(item.id);
            else this.host.actions().select(item.id);
        };
        if (item.id !== SPAWN_ID && item.kind !== "slot" && this.host.caps().reorder && this.host.caps().canEditNode(item.id)) {
            main.addEventListener("pointerdown", (event) => {
                if (event.button !== 0) return;
                this.press = { id: item.id, x: event.clientX, y: event.clientY };
                this.dragId = null;
            });
        }
        row.append(twist, main);
        const del = button("×", () => {
            this.host.release();
            if (item.kind === "slot") {
                if ((this.host.book()?.scenes.length ?? 0) <= 1) askDeleteScene(() => this.host.actions().deleteScene());
                else this.host.actions().removeSceneSlot(item.id);
                return;
            }
            if (this.host.caps().locked && !item.id.startsWith("share:")) {
                this.host.message(t("msg.urlSceneReadonly"));
                return;
            }
            this.host.actions().remove(item.id);
        }, "danger");
        del.title = t("ui.delete");
        del.setAttribute("aria-label", t("ui.delete"));
        row.append(del);
        return row;
    }

    onDragMove(event: PointerEvent): void {
        if (!this.press) return;
        if (!this.dragId && Math.hypot(event.clientX - this.press.x, event.clientY - this.press.y) < 4) return;
        this.dragId = this.press.id;
        this.clearDrop();
        const row = this.list.querySelector<HTMLElement>(`.lse-row[data-id="${cssEscape(this.dragId)}"]`);
        row?.classList.add("dragging");
        const drop = this.dropAt(event.clientY);
        if (!drop) return;
        const target = this.list.querySelector<HTMLElement>(`.lse-row[data-id="${cssEscape(drop.marker)}"]`);
        target?.classList.add(drop.mode === "in" ? "drop-in" : drop.mode === "before" ? "drop-before" : "drop-after");
    }

    onDragEnd(event: PointerEvent): void {
        if (!this.press) return;
        const id = this.dragId;
        const drop = id ? this.dropAt(event.clientY) : null;
        this.press = null;
        this.dragId = null;
        this.clearDrop();
        if (!id || !drop) return;
        if (drop.parentId) this.collapsed.delete(drop.parentId);
        this.collapsed.delete(id);
        this.host.actions().moveNode(id, drop.parentId, drop.index);
    }

    private dropAt(y: number): { parentId: string | null; index: number; mode: "before" | "after" | "in"; marker: string } | null {
        const rows = Array.from(this.list.querySelectorAll<HTMLElement>(".lse-row"));
        for (const row of rows) {
            const rect = row.getBoundingClientRect();
            if (y < rect.top || y > rect.bottom) continue;
            const id = row.dataset.id ?? "";
            if (id === this.dragId) return null;
            if (id === SPAWN_ID) return { parentId: null, index: 0, mode: "before", marker: id };
            if (this.host.book()?.scenes.some((slot) => slot.id === id)) {
                const roots = this.nodes().filter((node) => !node.parent);
                return { parentId: null, index: roots.length, mode: "in", marker: id };
            }
            const parentId = row.dataset.parent || null;
            const index = Number(row.dataset.index);
            const t = (y - rect.top) / Math.max(1, rect.height);
            if (t < 0.28) return this.allow(parentId, index, "before", id);
            if (t > 0.72) return this.allow(parentId, index + 1, "after", id);
            return this.allow(id, this.nodes().filter((node) => node.parent === id).length, "in", id);
        }
        const bounds = this.list.getBoundingClientRect();
        if (y >= bounds.top && y <= bounds.bottom) {
            return { parentId: null, index: this.nodes().filter((node) => !node.parent).length, mode: "after", marker: LIST_ROOT };
        }
        return null;
    }

    private allow(parentId: string | null, index: number, mode: "before" | "after" | "in", marker: string): { parentId: string | null; index: number; mode: "before" | "after" | "in"; marker: string } | null {
        if (!this.dragId) return null;
        if (parentId === this.dragId || (parentId && descendantOf(this.nodes(), this.dragId, parentId))) return null;
        return { parentId, index, mode, marker };
    }

    private clearDrop(): void {
        for (const row of Array.from(this.list.querySelectorAll(".lse-row"))) {
            row.classList.remove("drop-in", "drop-before", "drop-after", "dragging");
        }
    }
}

interface TreeRow {
    id: string;
    kind: NodeKind | "spawn" | "scene" | "slot";
    title: string;
    detail: string;
    depth: number;
    parentId: string | null;
    index: number;
    hasChildren: boolean;
    selected: boolean;
}

function flatten(nodes: SceneNode[], parentId: string | null, depth: number, collapsed: Set<string>): { node: SceneNode; depth: number; index: number; hasChildren: boolean }[] {
    const rows: { node: SceneNode; depth: number; index: number; hasChildren: boolean }[] = [];
    const children = nodes.filter((node) => (node.parent ?? null) === parentId);
    children.forEach((node, index) => {
        const hasChildren = nodes.some((item) => item.parent === node.id);
        rows.push({ node, depth, index, hasChildren });
        if (hasChildren && !collapsed.has(node.id)) rows.push(...flatten(nodes, node.id, depth + 1, collapsed));
    });
    return rows;
}

function textDetail(node: SceneNode): string {
    const line = (node.textStyle?.text ?? "").split("\n").map((item) => item.trim()).find(Boolean) ?? "";
    const chars = Array.from(line);
    return chars.length ? chars.slice(0, 16).join("") : t("ui.emptyText");
}
