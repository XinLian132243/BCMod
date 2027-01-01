import { kindLabel, t } from "../../locale";
import { previewUrl } from "../../sync/hostTrust";
import { normalizeTextLook } from "../../scene/textPlate";
import type { SceneData, SceneNode } from "../../types";
import { askChoice, askConfirm, askText } from "../confirmDialog";
import { FavoriteSource } from "../data/favoriteSource";
import type { NodeGroup } from "../data/insertGroup";
import { addFolder, moveFavorite, readFavorites, removeFavorite, removeFolder, renameFolder, saveFavorite, saveFavorites, type Favorite, type FavoriteError } from "../favorites";
import { exportNodes, importNodes, MAX_CLIP_ITEMS } from "../nodeClip";
import { cleanFolder, folderName, folderPaths, folderTree, insideFolder, parentFolder, readFolders, type FolderNode } from "../favoriteFolders";
import { readSamples, type NodeSample } from "../samples";
import { readSceneSamples, type SceneSample } from "../sceneSamples";
import { newGuid } from "../../types";
import { NodeInspector } from "./nodeInspector";
import { button, choice, hint, input, labeled } from "./widgets";

/** 收藏夹窗口要的外部能力：往当前编辑的场景里放、提示、拖动和缩放。 */
export interface FavoritesHost {
    message(text: string): void;
    /** 当前场景能不能放这一组。能放返回 null。 */
    problem(group: NodeGroup): string | null;
    insert(group: NodeGroup): boolean;
    /** 把范例场景作为新场景导入。成功返回 true。 */
    importScene(name: string, scene: SceneData): boolean;
    bindDrag(handle: HTMLElement, target: HTMLElement): void;
    resizeHandle(target: HTMLElement, minW: number, minH: number): HTMLElement;
    /** 窗口第一次打开时放在哪里。 */
    anchor(): DOMRect;
    /** 收藏夹里的条目变了，比如收藏按钮要重画。 */
    changed(): void;
}

export function favoriteError(error: FavoriteError | "empty"): string {
    if (error === "itemTooBig") return t("fav.itemTooBig");
    if (error === "totalTooBig") return t("fav.totalTooBig");
    if (error === "empty") return t("fav.empty");
    return t("fav.storage");
}

export class FavoritesWindow {
    readonly root = document.createElement("div");
    private readonly titleText = document.createElement("span");
    private readonly note = document.createElement("div");
    private readonly list = document.createElement("div");
    private readonly detail = document.createElement("div");
    private readonly head = document.createElement("div");
    private readonly tree = document.createElement("div");
    private readonly inspector = document.createElement("div");
    private readonly source: FavoriteSource;
    private readonly ins: NodeInspector;
    private items: Favorite[] = [];
    /** 范例随扩展打包，第一次切到范例页签时读。 */
    private samples: NodeSample[] | null = null;
    private sceneSamples: SceneSample[] | null = null;
    private pickedScene: SceneSample | null = null;
    private tab: "mine" | "samples" = "mine";
    private readonly tabButtons = new Map<"mine" | "samples", HTMLButtonElement>();
    /** 本地登记过的文件夹，包括还没放东西的。 */
    private folders: string[] = [];
    /** 收起的文件夹，两个页签各记各的。 */
    private readonly collapsed = { mine: new Set<string>(), samples: new Set<string>() };
    /** 正在拖的收藏或文件夹。 */
    private dragging: { kind: "item" | "folder"; id: string } | null = null;
    private open = false;
    private shownRevision = -1;
    private inspectorKey = "";
    private zoom: HTMLElement | null = null;

    constructor(private readonly host: FavoritesHost) {
        this.source = new FavoriteSource(() => this.paint(), (text) => host.message(text));
        this.ins = new NodeInspector(this.source.actions(), {
            scene: () => this.source.scene,
            locked: () => false,
            message: (text) => host.message(text),
            openLibraryAsset: () => undefined,
            gizmo: () => false,
        });
        this.root.className = "lse-lib lse-fav";
        const bar = document.createElement("div");
        bar.className = "lse-lib-bar";
        this.titleText.className = "lse-fav-title";
        const close = button("✕", () => void this.close());
        close.classList.add("lse-win-x");
        close.title = t("fav.close");
        const tabs = document.createElement("div");
        tabs.className = "lse-lib-tabs";
        for (const id of ["mine", "samples"] as const) {
            const tab = button("", () => void this.chooseTab(id));
            this.tabButtons.set(id, tab);
            tabs.append(tab);
        }
        bar.append(this.titleText, tabs, close);
        this.note.className = "lse-fav-note";
        const body = document.createElement("div");
        body.className = "lse-fav-body";
        this.list.className = "lse-fav-list";
        this.list.addEventListener("dragover", (event) => {
            if (!this.dragging || this.onSamples) return;
            event.preventDefault();
            this.markDrop(this.dropFolder(event.target));
        });
        this.list.addEventListener("dragleave", (event) => {
            if (event.target === this.list) this.markDrop(null);
        });
        this.list.addEventListener("drop", (event) => {
            if (!this.dragging || this.onSamples) return;
            event.preventDefault();
            const target = this.dropFolder(event.target);
            const drag = this.dragging;
            this.dragging = null;
            this.markDrop(null);
            void this.dropInto(drag, target);
        });
        this.detail.className = "lse-fav-detail";
        this.head.className = "lse-fav-head";
        this.tree.className = "lse-fav-tree";
        this.inspector.className = "lse-fav-inspector";
        this.detail.append(this.head, this.tree, this.inspector);
        body.append(this.list, this.detail);
        this.root.append(bar, this.note, body, host.resizeHandle(this.root, 480, 320));
        host.bindDrag(bar, this.root);
        document.body.append(this.root);
    }

    get isOpen(): boolean {
        return this.open;
    }

    /** 每次打开都重新读一次本地存储。 */
    show(tab?: "mine" | "samples"): void {
        if (tab) this.tab = tab;
        this.open = true;
        this.root.classList.add("on");
        if (!this.root.style.left) {
            const rect = this.host.anchor();
            this.root.style.left = `${Math.max(8, Math.min(window.innerWidth - 500, rect.right + 12))}px`;
            this.root.style.top = `${Math.max(8, rect.top)}px`;
        }
        this.paintTabs();
        this.reload();
    }

    toggle(): void {
        if (this.open) void this.close();
        else this.show();
    }

    /** 有未保存的改动时先问。取消时返回 false，窗口保持打开。 */
    async close(): Promise<boolean> {
        if (!this.open) return true;
        if (!(await this.settle())) return false;
        this.open = false;
        this.root.classList.remove("on");
        this.source.close();
        this.closeZoom();
        return true;
    }

    /** 关闭编辑器时也先问，免得丢掉没保存的改动。没有改动时直接返回 true。 */
    async settle(): Promise<boolean> {
        if (!this.source.dirty) return true;
        const picked = await askChoice({
            title: t("fav.dirtyTitle"),
            body: t("fav.dirtyBody"),
            choices: [
                { id: "discard", label: t("fav.dropChanges"), kind: "danger" },
                { id: "save", label: t("fav.saveFirst") },
            ],
        });
        if (picked === "discard") {
            this.source.discard();
            return true;
        }
        return picked === "save" ? this.saveNow() : false;
    }

    private saveNow(): boolean {
        const error = this.source.save();
        if (error) {
            this.host.message(favoriteError(error));
            return false;
        }
        this.host.message(t("fav.saved"));
        this.items = readFavorites();
        this.host.changed();
        this.shownRevision = -1;
        this.paint();
        return true;
    }

    /** 重新读本地存储。正在改的那条不覆盖。 */
    reload(): void {
        this.items = this.tab === "samples" ? this.sampleList() : readFavorites();
        this.folders = this.tab === "samples" ? [] : readFolders();
        if (this.tab !== "samples") this.pickedScene = null;
        const current = this.source.saved?.id;
        if (current && !this.source.dirty) {
            const fresh = this.items.find((item) => item.id === current);
            if (fresh) this.source.open(fresh);
            else this.source.close();
        }
        if (this.tab === "samples" && !this.source.saved && !this.pickedScene && this.sceneSampleList()[0]) {
            this.pickedScene = this.sceneSampleList()[0]!;
        }
        if (!this.source.saved && !this.pickedScene && this.items[0]) this.source.open(this.items[0]);
        this.shownRevision = -1;
        this.inspectorKey = "";
        this.paint();
    }

    private sampleList(): NodeSample[] {
        this.samples ??= readSamples();
        return this.samples;
    }

    private sceneSampleList(): SceneSample[] {
        this.sceneSamples ??= readSceneSamples();
        return this.sceneSamples;
    }

    private get onSamples(): boolean {
        return this.tab === "samples";
    }

    /** 切页签前先处理没保存的改动，切过去后选第一条。 */
    private async chooseTab(tab: "mine" | "samples"): Promise<void> {
        if (tab === this.tab) return;
        if (!(await this.settle())) return;
        this.tab = tab;
        this.source.close();
        this.pickedScene = null;
        this.paintTabs();
        this.reload();
    }

    private paintTabs(): void {
        this.tabButtons.get("mine")!.textContent = t("fav.tabMine");
        this.tabButtons.get("samples")!.textContent = t("fav.tabSamples");
        for (const [id, tab] of this.tabButtons) tab.classList.toggle("on", id === this.tab);
        this.note.textContent = this.onSamples ? t("fav.samplesNote") : t("fav.localNote");
    }

    /**
     * 导出到剪贴板。浏览器不让写剪贴板时弹出文本框，让人自己复制。
     * 收藏有未保存的改动时导出的是已保存的版本。
     */
    private async exportClip(items: Favorite[], label: string): Promise<void> {
        if (!items.length) return;
        const text = exportNodes(items);
        try {
            await navigator.clipboard.writeText(text);
            this.host.message(t("fav.exported", { name: label, count: items.length }));
        } catch {
            await askText({ title: t("fav.export"), body: t("fav.copyBlocked"), okText: t("fav.close"), value: text, multiline: true, maxLength: 2_000_000 });
        }
    }

    /**
     * 从剪贴板导入到 folder。浏览器不让读剪贴板，或剪贴板里不是节点时，弹出文本框让人贴进去。
     * 导入的条目进我的收藏，内容和已有收藏相同的跳过。
     */
    private async importClip(folder: string): Promise<void> {
        let text = "";
        try {
            text = await navigator.clipboard.readText();
        } catch {
            text = "";
        }
        let result = text.trim() ? importNodes(text, folder) : null;
        if (!result || !result.ok) {
            const body = !text.trim() ? t("fav.pasteBody") : `${this.importError(result!)} ${t("fav.pasteBody")}`;
            const pasted = await askText({ title: t("fav.import"), body, okText: t("fav.import"), placeholder: t("fav.pastePlaceholder"), multiline: true, maxLength: 2_000_000 });
            if (!pasted) return;
            result = importNodes(pasted, folder);
            if (!result.ok) {
                this.host.message(this.importError(result));
                return;
            }
        }
        const saved = saveFavorites(result.items);
        if (saved.error) {
            this.host.message(favoriteError(saved.error));
            return;
        }
        for (const path of new Set(saved.added.map((item) => item.folder).filter(Boolean))) addFolder(path);
        if (folder) this.closedFolders.delete(folder);
        this.host.message(t("fav.imported", { count: saved.added.length, same: saved.same, bad: result.skipped }));
        this.refreshMine();
        const first = saved.added[0];
        const fresh = first ? this.items.find((item) => item.id === first.id) : undefined;
        if (fresh && !this.source.dirty) void this.pick(fresh);
    }

    private importError(result: { ok: false; reason: "notJson" | "notNodes" | "empty" | "tooMany" }): string {
        if (result.reason === "tooMany") return t("fav.importTooMany", { max: MAX_CLIP_ITEMS });
        if (result.reason === "empty") return t("fav.importEmpty");
        return t("fav.importBad");
    }

    /** 文件夹里和子文件夹里的全部收藏，按列表顺序。 */
    private itemsIn(path: string): Favorite[] {
        return this.items.filter((item) => insideFolder(item.folder, path));
    }

    /** 范例另存一份进本地收藏。同样内容已经收藏过就不再存。 */
    private keepSample(item: Favorite): void {
        const mine = readFavorites();
        if (mine.some((entry) => entry.hash === item.hash)) {
            this.host.message(t("fav.sampleKnown"));
            return;
        }
        const error = saveFavorite({ ...item, id: newGuid(), savedAt: Date.now() });
        if (error) {
            this.host.message(favoriteError(error));
            return;
        }
        this.host.message(t("fav.sampleKept"));
        this.host.changed();
    }

    private async pick(item: Favorite): Promise<void> {
        if (this.source.saved?.id === item.id) return;
        if (!(await this.settle())) return;
        this.source.open(item);
        this.inspectorKey = "";
        this.paint();
    }

    /** 添加到场景用已保存的版本。有未保存改动时先问。 */
    private async insert(): Promise<void> {
        if (this.source.dirty) {
            const picked = await askChoice({
                title: t("fav.dirtyTitle"),
                body: t("fav.dirtyInsertBody"),
                choices: [
                    { id: "saved", label: t("fav.useSaved"), kind: "plain" },
                    { id: "save", label: t("fav.saveInsert") },
                ],
            });
            if (!picked) return;
            if (picked === "save" && !this.saveNow()) return;
        }
        const saved = this.source.saved;
        if (!saved) return;
        this.host.insert(saved);
    }

    private async drop(item: Favorite): Promise<void> {
        const ok = await askConfirm({ title: t("fav.remove"), body: t("fav.removeBody"), okText: t("ui.delete"), lines: [item.name || this.rootTitle(item)], danger: true });
        if (!ok) return;
        const error = removeFavorite(item.id);
        if (error) {
            this.host.message(favoriteError(error));
            return;
        }
        if (this.source.saved?.id === item.id) this.source.close();
        this.items = readFavorites();
        if (!this.source.saved && this.items[0]) this.source.open(this.items[0]);
        this.host.changed();
        this.shownRevision = -1;
        this.paint();
    }

    private rootTitle(item: Favorite): string {
        const root = item.nodes[0];
        return root?.name?.trim() || (root ? kindLabel(root.kind) : "");
    }

    /** 按数据源 revision 重画。输入框正在编辑时不重画检查器，免得失焦。 */
    paint(): void {
        if (!this.open) return;
        const dirty = this.source.dirty;
        const title = this.onSamples ? t("fav.samplesTitle") : t("fav.title");
        this.titleText.textContent = dirty ? `${title} · ${t("fav.dirty")}` : title;
        if (this.shownRevision !== this.source.revision) {
            this.shownRevision = this.source.revision;
            this.paintList();
            this.paintHead();
            this.paintTree();
        }
        this.paintInspector();
    }

    private paintList(): void {
        this.list.replaceChildren();
        if (!this.onSamples) {
            const tools = document.createElement("div");
            tools.className = "lse-fav-tools";
            tools.append(
                button(t("fav.newFolder"), () => void this.newFolder("")),
                button(t("fav.import"), () => void this.importClip("")),
            );
            this.list.append(tools);
        }
        const scenes = this.onSamples ? this.sceneSampleList() : [];
        if (scenes.length) {
            const title = document.createElement("div");
            title.className = "lse-kicker";
            title.textContent = t("fav.sceneSamples");
            this.list.append(title);
            for (const sample of scenes) this.list.append(this.sceneSampleCard(sample));
        }
        const tree = folderTree(this.items, (item) => item.folder, this.folders, !this.onSamples);
        if (!tree.total && !tree.folders.length) {
            if (!scenes.length) this.list.append(hint(this.onSamples ? t("fav.noSamples") : t("fav.none")));
            return;
        }
        if (this.onSamples) {
            const title = document.createElement("div");
            title.className = "lse-kicker";
            title.textContent = t("fav.nodeSamples");
            this.list.append(title);
        }
        this.paintFolder(tree, 0);
    }

    private get closedFolders(): Set<string> {
        return this.onSamples ? this.collapsed.samples : this.collapsed.mine;
    }

    /** 先列子文件夹，再列直接放在这一层的条目。 */
    private paintFolder(node: FolderNode<Favorite>, depth: number): void {
        for (const child of node.folders) {
            this.list.append(this.folderRow(child, depth));
            if (!this.closedFolders.has(child.path)) this.paintFolder(child, depth + 1);
        }
        for (const item of node.items) this.list.append(this.itemCard(item, depth));
    }

    private folderRow(node: FolderNode<Favorite>, depth: number): HTMLElement {
        const closed = this.closedFolders.has(node.path);
        const row = document.createElement("div");
        row.className = "lse-fav-folder";
        row.dataset.folder = node.path;
        row.style.marginLeft = `${depth * 12}px`;
        const twist = document.createElement("span");
        twist.className = "lse-fav-twist";
        twist.textContent = closed ? "▸" : "▾";
        const name = document.createElement("b");
        name.textContent = node.name;
        const count = document.createElement("small");
        count.textContent = String(node.total);
        row.append(twist, name, count);
        row.title = node.path;
        row.onclick = () => {
            if (closed) this.closedFolders.delete(node.path);
            else this.closedFolders.add(node.path);
            this.paintList();
        };
        if (this.onSamples) {
            // 范例文件夹只能整夹导出。
            const tools = document.createElement("span");
            tools.className = "lse-fav-folder-tools";
            const out = button("⇧", () => void this.exportClip(this.itemsIn(node.path), node.name));
            out.title = t("fav.exportFolder");
            out.setAttribute("aria-label", out.title);
            out.addEventListener("click", (event) => event.stopPropagation(), true);
            tools.append(out);
            row.append(tools);
            return row;
        }
        const tools = document.createElement("span");
        tools.className = "lse-fav-folder-tools";
        const tool = (label: string, title: string, run: () => void): HTMLButtonElement => {
            const btn = button(label, run);
            btn.title = title;
            btn.setAttribute("aria-label", title);
            btn.addEventListener("click", (event) => event.stopPropagation(), true);
            return btn;
        };
        tools.append(
            tool("⇧", t("fav.exportFolder"), () => void this.exportClip(this.itemsIn(node.path), node.name)),
            tool("⇩", t("fav.importHere"), () => void this.importClip(node.path)),
            tool("+", t("fav.subFolder"), () => void this.newFolder(node.path)),
            tool("✎", t("fav.renameFolder"), () => void this.renameFolderAt(node.path)),
            tool("×", t("fav.removeFolder"), () => void this.removeFolderAt(node)),
        );
        row.append(tools);
        this.makeDraggable(row, { kind: "folder", id: node.path });
        return row;
    }

    private itemCard(item: Favorite, depth: number): HTMLElement {
        const current = item.id === this.source.saved?.id;
        const problem = this.host.problem(item);
        const card = document.createElement("div");
        card.className = current ? "lse-lib-card on" : "lse-lib-card";
        if (problem) card.classList.add("bad");
        card.dataset.folder = item.folder;
        card.style.marginLeft = `${depth * 12}px`;
        if (problem) card.title = problem;
        const name = document.createElement("b");
        name.textContent = item.name || this.rootTitle(item);
        const meta = document.createElement("small");
        const root = item.nodes[0];
        meta.textContent = `${root ? kindLabel(root.kind) : ""} · ${t("fav.count", { count: item.nodes.length })}`;
        card.append(name, meta);
        if (problem) {
            const mark = document.createElement("small");
            mark.className = "lse-fav-bad";
            mark.textContent = t("fav.mismatch");
            card.append(mark);
        }
        if (current && this.source.dirty) {
            const mark = document.createElement("small");
            mark.className = "lse-fav-dirty";
            mark.textContent = t("fav.dirty");
            card.append(mark);
        }
        card.onclick = () => {
            this.pickedScene = null;
            void this.pick(item);
        };
        if (!this.onSamples) this.makeDraggable(card, { kind: "item", id: item.id });
        return card;
    }

    private makeDraggable(el: HTMLElement, drag: { kind: "item" | "folder"; id: string }): void {
        el.draggable = true;
        el.addEventListener("dragstart", (event) => {
            this.dragging = drag;
            event.dataTransfer?.setData("text/plain", drag.id);
            if (event.dataTransfer) event.dataTransfer.effectAllowed = "move";
            event.stopPropagation();
        });
        el.addEventListener("dragend", () => {
            this.dragging = null;
            this.markDrop(null);
        });
    }

    /** 落点所在的文件夹：文件夹行就是它自己，收藏卡片是它所在的文件夹，空白处是最外层。 */
    private dropFolder(target: EventTarget | null): string {
        const el = target instanceof Element ? target.closest<HTMLElement>("[data-folder]") : null;
        return el?.dataset.folder ?? "";
    }

    private markDrop(folder: string | null): void {
        for (const row of Array.from(this.list.querySelectorAll(".lse-fav-folder.drop"))) row.classList.remove("drop");
        this.list.classList.toggle("drop", folder === "");
        if (!folder) return;
        for (const row of Array.from(this.list.querySelectorAll<HTMLElement>(".lse-fav-folder"))) {
            if (row.dataset.folder === folder) row.classList.add("drop");
        }
    }

    private async dropInto(drag: { kind: "item" | "folder"; id: string }, folder: string): Promise<void> {
        if (drag.kind === "item") {
            const item = this.items.find((entry) => entry.id === drag.id);
            if (!item || item.folder === folder) return;
            const error = moveFavorite(drag.id, folder);
            if (error) this.host.message(favoriteError(error));
            this.closedFolders.delete(folder);
            this.refreshMine();
            return;
        }
        const to = folder ? `${folder}/${folderName(drag.id)}` : folderName(drag.id);
        this.moveFolder(drag.id, to);
    }

    private async newFolder(parent: string): Promise<void> {
        const name = await askText({ title: parent ? t("fav.subFolder") : t("fav.newFolder"), body: t("fav.folderBody"), okText: t("fav.create"), placeholder: t("fav.folder"), maxLength: 100 });
        const clean = cleanFolder(name);
        if (!clean) return;
        const path = cleanFolder(parent ? `${parent}/${clean}` : clean);
        if (!addFolder(path)) {
            this.host.message(t("fav.storage"));
            return;
        }
        if (parent) this.closedFolders.delete(parent);
        this.refreshMine();
    }

    private async renameFolderAt(path: string): Promise<void> {
        const name = await askText({ title: t("fav.renameFolder"), body: t("fav.folderBody"), okText: t("fav.save"), value: folderName(path), maxLength: 100 });
        const clean = cleanFolder(name);
        if (!clean) return;
        const up = parentFolder(path);
        this.moveFolder(path, up ? `${up}/${clean}` : clean);
    }

    /** 文件夹改名或挪到别的文件夹下。正在看的那条跟着改路径。 */
    private moveFolder(from: string, to: string): void {
        const dst = cleanFolder(to);
        if (dst === from) return;
        if (insideFolder(dst, from)) {
            this.host.message(t("fav.folderInside"));
            return;
        }
        const error = renameFolder(from, dst);
        if (error === "inside") this.host.message(t("fav.folderInside"));
        else if (error) this.host.message(favoriteError(error));
        this.closedFolders.delete(parentFolder(dst));
        this.refreshMine();
    }

    private async removeFolderAt(node: FolderNode<Favorite>): Promise<void> {
        let keep = true;
        if (node.total > 0) {
            const picked = await askChoice({
                title: t("fav.removeFolder"),
                body: t("fav.removeFolderBody", { name: node.path, count: node.total }),
                choices: [
                    { id: "all", label: t("fav.dropItems"), kind: "danger" },
                    { id: "keep", label: t("fav.keepItems") },
                ],
            });
            if (!picked) return;
            keep = picked === "keep";
            if (!keep && this.source.dirty && this.source.saved && insideFolder(this.source.saved.folder, node.path)) this.source.discard();
        }
        const error = removeFolder(node.path, keep);
        if (error) this.host.message(favoriteError(error));
        this.refreshMine();
    }

    /** 文件夹或收藏位置变了以后重读。正在改的那条不重开，只跟着改路径。 */
    private refreshMine(): void {
        this.items = readFavorites();
        this.folders = readFolders();
        const saved = this.source.saved;
        if (saved) {
            const fresh = this.items.find((item) => item.id === saved.id);
            if (!fresh) this.source.close();
            else saved.folder = fresh.folder;
        }
        if (!this.source.saved && this.items[0]) this.source.open(this.items[0]);
        this.host.changed();
        this.shownRevision = -1;
        this.paint();
    }

    /** 详情里换文件夹的下拉框。 */
    private folderPicker(item: Favorite): HTMLElement {
        const tree = folderTree(this.items, (entry) => entry.folder, this.folders);
        const options: Record<string, string> = { "": t("fav.rootFolder") };
        for (const path of folderPaths(tree)) options[path] = path;
        const pick = choice(options, item.folder);
        pick.onchange = () => {
            const error = moveFavorite(item.id, pick.value);
            if (error) this.host.message(favoriteError(error));
            this.refreshMine();
        };
        return labeled(t("fav.folder"), pick);
    }

    private paintHead(): void {
        this.head.replaceChildren();
        if (this.onSamples && this.pickedScene) {
            this.paintSceneSampleHead(this.pickedScene);
            return;
        }
        const saved = this.source.saved;
        const scene = this.source.scene;
        if (!saved || !scene) {
            const any = this.items.length || (this.onSamples && this.sceneSampleList().length);
            this.head.append(hint(any ? t("fav.pick") : this.onSamples ? t("fav.noSamples") : t("fav.none")));
            return;
        }
        if (this.onSamples) {
            this.paintSampleHead(saved as NodeSample, scene.nodes[0] ?? null);
            return;
        }
        const root = scene.nodes[0];
        const top = document.createElement("div");
        top.className = "lse-fav-top";
        const thumb = this.thumb(root ?? null);
        thumb.classList.add("lse-fav-thumb");
        thumb.onclick = () => this.openZoom(root ?? null);
        const info = document.createElement("div");
        info.className = "lse-fav-info";
        const name = input(t("fav.name"));
        name.maxLength = 40;
        name.value = saved.name;
        name.placeholder = this.rootTitle(saved);
        name.onchange = () => {
            const next = name.value.trim().slice(0, 40);
            if (next === saved.name) return;
            const error = this.source.save(next);
            if (error) this.host.message(favoriteError(error));
            else this.reload();
        };
        const time = document.createElement("small");
        time.textContent = t("fav.savedAt", { time: new Date(saved.savedAt).toLocaleString() });
        info.append(name, time, this.folderPicker(saved));
        top.append(thumb, info);
        const actions = document.createElement("div");
        actions.className = "lse-lib-actions";
        const save = button(t("fav.save"), () => void this.saveNow(), "primary");
        const discard = button(t("fav.discard"), () => this.source.discard());
        save.disabled = !this.source.dirty;
        discard.disabled = !this.source.dirty;
        const problem = this.host.problem(saved);
        const add = this.insertButton(problem, () => void this.insert());
        const drop = button(t("fav.remove"), () => void this.drop(saved), "danger");
        drop.classList.add("lse-lib-drop");
        const out = button(t("fav.export"), () => void this.exportClip([saved], saved.name || this.rootTitle(saved)));
        out.title = this.source.dirty ? t("fav.exportSaved") : "";
        actions.append(add, save, discard, out, drop);
        this.head.append(top, actions);
        if (problem) this.head.append(hint(problem));
    }

    private sceneSampleCard(sample: SceneSample): HTMLElement {
        const card = document.createElement("div");
        card.className = sample.id === this.pickedScene?.id ? "lse-lib-card on" : "lse-lib-card";
        const preview = sample.preview ? previewUrl(sample.preview) : null;
        if (preview) {
            const frame = document.createElement("div");
            frame.className = "lse-fav-card-preview";
            const image = document.createElement("img");
            image.src = preview;
            image.alt = sample.name;
            frame.append(image);
            card.append(frame);
        }
        const name = document.createElement("b");
        name.textContent = sample.name;
        const meta = document.createElement("small");
        meta.textContent = t("fav.sceneSamples");
        card.append(name, meta);
        card.onclick = () => {
            this.pickedScene = sample;
            this.source.close();
            this.shownRevision = -1;
            this.paint();
        };
        return card;
    }

    private paintSceneSampleHead(sample: SceneSample): void {
        const top = document.createElement("div");
        top.className = "lse-fav-top";
        const thumb = document.createElement("div");
        thumb.className = "lse-fav-thumb lse-lib-frame";
        const url = sample.preview ? previewUrl(sample.preview) : null;
        if (url) {
            const image = document.createElement("img");
            image.src = url;
            image.alt = sample.name;
            thumb.append(image);
            thumb.onclick = () => this.openPreview(url, sample.name);
        }
        const info = document.createElement("div");
        info.className = "lse-fav-info";
        const name = document.createElement("b");
        name.textContent = sample.name;
        const note = document.createElement("small");
        note.textContent = sample.note;
        info.append(name, note);
        top.append(thumb, info);
        const actions = document.createElement("div");
        actions.className = "lse-lib-actions";
        actions.append(button(t("fav.importScene"), () => this.host.importScene(sample.name, sample.scene), "primary"));
        this.head.append(top, actions);
    }

    private paintSampleHead(sample: NodeSample, root: SceneNode | null): void {
        const top = document.createElement("div");
        top.className = "lse-fav-top";
        const thumb = this.thumb(root);
        thumb.classList.add("lse-fav-thumb");
        thumb.onclick = () => this.openZoom(root);
        const info = document.createElement("div");
        info.className = "lse-fav-info";
        const name = document.createElement("b");
        name.textContent = sample.name || this.rootTitle(sample);
        const note = document.createElement("small");
        note.textContent = sample.note;
        info.append(name, note);
        top.append(thumb, info);
        const actions = document.createElement("div");
        actions.className = "lse-lib-actions";
        const problem = this.host.problem(sample);
        const add = this.insertButton(problem, () => this.host.insert(sample));
        actions.append(
            add,
            button(t("fav.keepSample"), () => this.keepSample(sample)),
            button(t("fav.export"), () => void this.exportClip([sample], sample.name || this.rootTitle(sample))),
        );
        this.head.append(top, actions);
        if (problem) this.head.append(hint(problem));
    }

    /** 能放时是「添加到场景」。放不进去时按钮变灰，文字改成「不符合」，点了也不会没反应。 */
    private insertButton(problem: string | null, onAdd: () => void): HTMLButtonElement {
        const add = button(problem ? t("fav.mismatch") : t("fav.insert"), () => {
            if (problem) return;
            onAdd();
        }, problem ? "ghost" : "primary");
        add.disabled = problem !== null;
        add.title = problem ?? "";
        return add;
    }

    /** 多个节点时列出组内节点树，点哪个编辑哪个。 */
    private paintTree(): void {
        this.tree.replaceChildren();
        if (this.pickedScene) return;
        const scene = this.source.scene;
        if (!scene || scene.nodes.length < 2) return;
        const depth = (node: SceneNode): number => {
            let count = 0;
            let current = node;
            while (current.parent && count < 32) {
                const parent = scene.nodes.find((item) => item.id === current.parent);
                if (!parent) break;
                current = parent;
                count += 1;
            }
            return count;
        };
        const title = document.createElement("div");
        title.className = "lse-kicker";
        title.textContent = t("fav.group");
        this.tree.append(title);
        for (const node of scene.nodes) {
            const row = document.createElement("button");
            row.type = "button";
            row.className = node.id === this.source.selected ? "lse-row-main lse-fav-node on" : "lse-row-main lse-fav-node";
            row.style.paddingLeft = `${6 + depth(node) * 14}px`;
            const badge = document.createElement("span");
            badge.className = `lse-badge ${node.kind}`;
            const label = node.name?.trim() || kindLabel(node.kind);
            badge.textContent = label.slice(0, 1);
            const text = document.createElement("span");
            text.textContent = label;
            row.append(badge, text);
            row.onclick = () => this.source.select(node.id);
            this.tree.append(row);
        }
    }

    private paintInspector(): void {
        const scene = this.source.scene;
        const node = scene?.nodes.find((item) => item.id === this.source.selected) ?? null;
        if (!scene || !node || this.onSamples) {
            if (this.inspectorKey !== "none") this.inspector.replaceChildren();
            this.inspectorKey = "none";
            return;
        }
        if (this.inspector.contains(document.activeElement)) return;
        const key = NodeInspector.keyOf(scene, node);
        if (key === this.inspectorKey) return;
        this.inspectorKey = key;
        this.ins.render(this.inspector, node, true);
    }

    /** 小缩略：图、背景、天空显示图；文字显示文字样式；其余显示类型和名字。没信任的网址不加载。 */
    private thumb(node: SceneNode | null): HTMLElement {
        const frame = document.createElement("div");
        frame.className = "lse-lib-frame";
        if (!node) return frame;
        const url = node.url?.trim() ?? "";
        if (url && node.kind !== "model") {
            const src = previewUrl(url);
            if (src) {
                const img = document.createElement("img");
                img.alt = "";
                img.src = src;
                img.onerror = () => img.replaceWith(document.createTextNode(t("ui.noPreview")));
                frame.append(img);
            } else frame.textContent = t("dock.untrusted");
            return frame;
        }
        if (node.kind === "text") {
            const look = normalizeTextLook(node.textStyle);
            const text = document.createElement("div");
            text.className = "lse-fav-text";
            text.textContent = look.text;
            text.style.color = look.color;
            text.style.textAlign = look.align;
            text.style.fontWeight = look.bold ? "700" : "400";
            text.style.fontStyle = look.italic ? "italic" : "normal";
            if (look.stroke) text.style.webkitTextStroke = `1px ${look.stroke}`;
            frame.append(text);
            return frame;
        }
        frame.textContent = node.name?.trim() ? `${kindLabel(node.kind)} · ${node.name.trim()}` : kindLabel(node.kind);
        return frame;
    }

    private openPreview(url: string, name: string): void {
        this.closeZoom();
        const back = document.createElement("div");
        back.className = "lse-fav-zoom";
        const frame = document.createElement("div");
        frame.className = "lse-lib-frame lse-fav-zoom-frame";
        const image = document.createElement("img");
        image.src = url;
        image.alt = name;
        frame.append(image);
        back.append(frame);
        const onKey = (event: KeyboardEvent): void => {
            if (event.key === "Escape") this.closeZoom();
        };
        back.onclick = () => this.closeZoom();
        document.addEventListener("keydown", onKey);
        document.body.append(back);
        this.zoom = back;
        this.zoomKey = onKey;
    }

    private openZoom(node: SceneNode | null): void {
        this.closeZoom();
        const back = document.createElement("div");
        back.className = "lse-fav-zoom";
        const big = this.thumb(node);
        big.classList.add("lse-fav-zoom-frame");
        back.append(big);
        const onKey = (event: KeyboardEvent): void => {
            if (event.key === "Escape") this.closeZoom();
        };
        back.onclick = () => this.closeZoom();
        document.addEventListener("keydown", onKey);
        document.body.append(back);
        this.zoom = back;
        this.zoomKey = onKey;
    }

    private zoomKey: ((event: KeyboardEvent) => void) | null = null;

    private closeZoom(): void {
        this.zoom?.remove();
        this.zoom = null;
        if (this.zoomKey) document.removeEventListener("keydown", this.zoomKey);
        this.zoomKey = null;
    }
}
