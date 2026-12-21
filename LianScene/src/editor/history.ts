import { cloneBook } from "../document/book";
import type { RoomBook } from "../types";

/** 一次可撤销的编辑。房间文档是当时的深拷贝，并记下正在看的场景和节点。 */
export interface EditSnapshot {
    book: RoomBook;
    currentId: string;
    selected: string | null;
}

const LIMIT = 80;

/** 编辑历史。撤销把当前状态放进重做栈，反撤销再拿回来。 */
export class EditHistory {
    private past: EditSnapshot[] = [];
    private future: EditSnapshot[] = [];

    get canUndo(): boolean {
        return this.past.length > 0;
    }

    get canRedo(): boolean {
        return this.future.length > 0;
    }

    push(snapshot: EditSnapshot): void {
        this.past.push(snapshot);
        if (this.past.length > LIMIT) this.past.shift();
        this.future = [];
    }

    undo(current: EditSnapshot): EditSnapshot | null {
        const previous = this.past.pop();
        if (!previous) return null;
        this.future.push(current);
        return previous;
    }

    redo(current: EditSnapshot): EditSnapshot | null {
        const next = this.future.pop();
        if (!next) return null;
        this.past.push(current);
        return next;
    }

    clear(): void {
        this.past = [];
        this.future = [];
    }
}

export function snapshotOf(book: RoomBook, currentId: string, selected: string | null): EditSnapshot {
    return { book: cloneBook(book), currentId, selected };
}
