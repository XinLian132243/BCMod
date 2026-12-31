import { t } from "../../locale";
import type { RoomBook, SceneData } from "../../types";
import type { EditorActions } from "../panel";
import type { SceneInspector } from "./sceneInspector";
import { button } from "./widgets";

export type BookTab = "scenes" | "share" | "rules";

/** 房间设置窗口要的外部能力。内容仍由 SceneInspector 生成。 */
export interface BookWindowHost {
    book(): RoomBook | null;
    scene(): SceneData | null;
    actions(): EditorActions;
    sceneInspector(): SceneInspector;
    /** ⋯ 菜单里的房间设置按钮，开关时跟着高亮。 */
    button: HTMLButtonElement;
    anchor(): DOMRect;
    bindDrag(handle: HTMLElement, target: HTMLElement): void;
    resizeHandle(target: HTMLElement, minW: number, minH: number): HTMLElement;
}

const TABS: BookTab[] = ["scenes", "share", "rules"];

const TAB_TEXT = {
    scenes: "ui.bookTabScenes",
    share: "ui.bookTabShare",
    rules: "ui.bookTabRules",
} as const;

/** 房间设置。场景、分享、规则分三页，不再挤在检查器里。 */
export class BookWindow {
    readonly root = document.createElement("div");
    private readonly bar = document.createElement("div");
    private readonly tabBar = document.createElement("div");
    private readonly title = document.createElement("span");
    private readonly body = document.createElement("div");
    private readonly tabs = new Map<BookTab, HTMLButtonElement>();
    private readonly close: HTMLButtonElement;
    private open = false;
    private tab: BookTab = "scenes";
    private key = "";

    constructor(private readonly host: BookWindowHost) {
        this.root.className = "lse-lib lse-book";
        this.bar.className = "lse-lib-bar";
        this.tabBar.className = "lse-lib-tabs";
        this.title.className = "lse-lib-title";
        this.body.className = "lse-lib-body lse-book-body";
        for (const tab of TABS) {
            const el = button("", () => this.chooseTab(tab));
            this.tabs.set(tab, el);
            this.tabBar.append(el);
        }
        this.close = button("✕", () => { if (this.open) this.toggle(); });
        this.close.classList.add("lse-win-x");
        this.bar.append(this.tabBar, this.title, this.close);
        this.root.append(this.bar, this.body, host.resizeHandle(this.root, 300, 260));
        host.bindDrag(this.bar, this.root);
        document.body.append(this.root);
        this.paintText();
    }

    paintText(): void {
        this.title.textContent = t("ui.bookSettings");
        this.close.title = t("fav.close");
        for (const tab of TABS) this.tabs.get(tab)!.textContent = t(TAB_TEXT[tab]);
    }

    isOpen(): boolean {
        return this.open;
    }

    owns(node: Node): boolean {
        return this.root.contains(node);
    }

    toggle(): void {
        this.open = !this.open;
        this.root.classList.toggle("on", this.open);
        this.host.button.classList.toggle("on", this.open);
        if (!this.open) {
            this.body.replaceChildren();
            this.key = "";
            return;
        }
        if (!this.root.style.left) {
            const rect = this.host.anchor();
            this.root.style.left = `${Math.min(window.innerWidth - 400, rect.right + 12)}px`;
            this.root.style.top = `${rect.top}px`;
        }
        this.key = "";
        this.render();
    }

    /** 离开编辑时收起并清空。 */
    reset(): void {
        this.open = false;
        this.root.classList.remove("on");
        this.host.button.classList.remove("on");
        this.body.replaceChildren();
        this.key = "";
    }

    /** 撤销换过整份草稿后按新数据重画。 */
    forget(): void {
        this.key = "";
    }

    private chooseTab(tab: BookTab): void {
        if (this.tab === tab) return;
        this.tab = tab;
        this.key = "";
        this.render();
    }

    /** 输入框正在用时不重画，否则打字会被打断。 */
    sync(): void {
        if (!this.open) return;
        if (this.body.contains(document.activeElement)) return;
        this.render();
    }

    private render(): void {
        const book = this.host.book();
        if (!book) {
            this.body.replaceChildren();
            this.key = "";
            return;
        }
        const next = this.stamp(book);
        if (next === this.key) return;
        this.key = next;
        for (const [tab, el] of this.tabs) el.classList.toggle("on", tab === this.tab);
        this.body.replaceChildren(this.host.sceneInspector().bookPage(this.tab));
    }

    private stamp(book: RoomBook): string {
        return [
            this.tab,
            book.main,
            book.scenes.map((slot) => `${slot.id}:${slot.name ?? ""}`).join(","),
            book.sharePerm ?? "",
            (book.shareKinds ?? []).join(","),
            book.shareLibrary ? 1 : 0,
            book.shareScripts ? 1 : 0,
            book.bindMove ? 1 : 0,
        ].join("|");
    }
}
