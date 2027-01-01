import { t, type MessageKey } from "../locale";

export interface PersonChoice {
    member: number;
    name: string;
}

export type PersonAction = "open" | "move" | "info" | "whisper";

const ACTIONS: { id: PersonAction; label: MessageKey }[] = [
    { id: "open", label: "menu.open" },
    { id: "move", label: "menu.move" },
    { id: "info", label: "menu.info" },
    { id: "whisper", label: "menu.whisper" },
];

/** 点角色后的菜单。一个人时名字在上、功能在下。叠在一起时先选名字，功能向右展开。 */
export class PersonMenu {
    private readonly root = document.createElement("div");
    private readonly column = document.createElement("div");
    private readonly fly = document.createElement("div");
    private people: PersonChoice[] = [];

    constructor(private readonly onAction: (member: number, action: PersonAction) => void) {
        ensurePersonMenuStyle();
        this.root.className = "lse-people";
        this.column.className = "lse-people-col";
        this.fly.className = "lse-people-fly";
        this.root.append(this.column, this.fly);
        document.body.append(this.root);
        this.root.addEventListener("pointerdown", (event) => {
            event.preventDefault();
            event.stopPropagation();
        });
    }

    isOpen(): boolean {
        return this.root.style.display === "block";
    }

    contains(node: Node): boolean {
        return this.root.contains(node);
    }

    show(x: number, y: number, people: PersonChoice[]): void {
        this.people = people.filter((person) => person.name);
        if (!this.people.length) {
            this.hide();
            return;
        }
        this.paint();
        this.root.style.display = "block";
        if (this.people.length > 1) {
            const row = this.column.querySelector(".lse-people-pick");
            if (row instanceof HTMLButtonElement) this.openFly(this.people[0], row);
        }
        this.root.classList.remove("flip");
        this.alignInteract(x, y);
        this.updateFlip();
        if (this.root.classList.contains("flip")) this.alignInteract(x, y);
    }

    hide(): void {
        this.root.style.display = "none";
        this.fly.style.display = "none";
        this.people = [];
    }

    /** 实体菜单。标题在上，选项在下。 */
    showLabels(x: number, y: number, title: string, items: { label: string; pick: () => void }[]): void {
        this.people = [];
        this.column.replaceChildren();
        this.fly.style.display = "none";
        const name = document.createElement("div");
        name.className = "lse-people-name";
        name.textContent = title;
        this.column.append(name);
        for (const item of items) {
            const button = document.createElement("button");
            button.type = "button";
            button.textContent = item.label;
            button.onclick = (event) => {
                event.stopPropagation();
                this.hide();
                item.pick();
            };
            this.column.append(button);
        }
        this.root.style.display = "block";
        this.root.classList.remove("flip");
        this.alignInteract(x, y);
        this.updateFlip();
        if (this.root.classList.contains("flip")) this.alignInteract(x, y);
    }

    private paint(): void {
        this.column.replaceChildren();
        this.fly.style.display = "none";
        const only = this.people.length === 1 ? this.people[0] : null;
        if (only) {
            const name = document.createElement("div");
            name.className = "lse-people-name";
            name.textContent = only.name;
            this.column.append(name, ...this.actionButtons(only.member));
            return;
        }
        for (const person of this.people) {
            const row = document.createElement("button");
            row.type = "button";
            row.className = "lse-people-pick";
            const label = document.createElement("span");
            label.textContent = person.name;
            const mark = document.createElement("span");
            mark.className = "lse-people-more";
            mark.textContent = "›";
            row.append(label, mark);
            const open = () => this.openFly(person, row);
            row.onpointerenter = open;
            row.onclick = (event) => {
                event.stopPropagation();
                open();
            };
            this.column.append(row);
        }
    }

    private openFly(person: PersonChoice, row: HTMLButtonElement): void {
        const rows = this.column.querySelectorAll(".lse-people-pick");
        for (let i = 0; i < rows.length; i++) rows[i].classList.toggle("on", rows[i] === row);
        this.fly.replaceChildren(...this.actionButtons(person.member));
        this.fly.style.display = "flex";
        this.fly.style.top = `${row.offsetTop}px`;
        this.updateFlip();
    }

    /** 把「交互」的中心放到光标上，下一击就是点这项。 */
    private alignInteract(x: number, y: number): void {
        this.root.style.left = "0px";
        this.root.style.top = "0px";
        const button = this.root.querySelector("[data-action='open']");
        const width = this.root.offsetWidth;
        const height = this.root.offsetHeight;
        let left = x;
        let top = y;
        if (button instanceof HTMLElement) {
            const rootBox = this.root.getBoundingClientRect();
            const box = button.getBoundingClientRect();
            left = x - (box.left + box.width / 2 - rootBox.left);
            top = y - (box.top + box.height / 2 - rootBox.top);
        }
        this.root.style.left = `${Math.max(8, Math.min(left, window.innerWidth - width - 8))}px`;
        this.root.style.top = `${Math.max(8, Math.min(top, window.innerHeight - height - 8))}px`;
    }

    private updateFlip(): void {
        if (this.fly.style.display !== "flex") {
            this.root.classList.remove("flip");
            return;
        }
        const rect = this.root.getBoundingClientRect();
        const width = this.fly.offsetWidth || 132;
        this.root.classList.toggle("flip", rect.right + width > window.innerWidth - 8);
    }

    private actionButtons(member: number): HTMLButtonElement[] {
        const self = typeof Player !== "undefined" && member === Player.MemberNumber;
        return ACTIONS.filter((action) => action.id !== "move" || !self).map((action) => {
            const button = document.createElement("button");
            button.type = "button";
            button.dataset.action = action.id;
            button.textContent = t(action.label);
            button.addEventListener("pointerup", (event) => {
                if (event.button !== 0) return;
                event.stopPropagation();
                this.hide();
                this.onAction(member, action.id);
            });
            return button;
        });
    }
}

function ensurePersonMenuStyle(): void {
    if (document.getElementById("lian-scene-person-menu")) return;
    const style = document.createElement("style");
    style.id = "lian-scene-person-menu";
    style.textContent = `
.lse-people{position:fixed;z-index:100001;display:none;color:#ece8e1;font:13px/1.4 "Segoe UI",sans-serif}
.lse-people *{box-sizing:border-box}
.lse-people-col,.lse-people-fly{min-width:132px;max-width:220px;padding:4px;background:#16161a;border:1px solid rgba(255,255,255,.12);border-radius:8px;box-shadow:0 12px 32px rgba(0,0,0,.4)}
.lse-people-fly{position:absolute;left:calc(100% - 4px);display:none;flex-direction:column}
.lse-people.flip .lse-people-fly{left:auto;right:calc(100% - 4px)}
.lse-people-name{padding:6px 10px 4px;color:#fff;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lse-people button{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;padding:6px 10px;border:0;border-radius:6px;background:transparent;color:#ece8e1;font:inherit;text-align:left;cursor:pointer;white-space:nowrap}
.lse-people button span:first-child{min-width:0;overflow:hidden;text-overflow:ellipsis}
.lse-people-more{color:#a8a39a}
.lse-people button:hover,.lse-people button.on{background:#3a3a44}
`;
    document.head.append(style);
}
