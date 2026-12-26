/**
 * 收藏夹的文件夹。文件夹是一条路径，比如「家具/桌椅」，用 / 分层，空字符串是最外层。
 * 收藏自己记着所在路径；空文件夹另存一份名单，免得没放东西就消失。
 */
export const FOLDERS_KEY = "LianScene.favoriteFolders";
export const MAX_FOLDER_DEPTH = 4;
export const MAX_FOLDER_NAME = 24;
export const MAX_FOLDERS = 200;

export interface FolderStore {
    read(): string | null;
    write(text: string): void;
}

export const browserFolderStore: FolderStore = {
    read: () => {
        try {
            return globalThis.localStorage?.getItem(FOLDERS_KEY) ?? null;
        } catch {
            return null;
        }
    },
    write: (text) => {
        globalThis.localStorage.setItem(FOLDERS_KEY, text);
    },
};

/** 整理成规范路径：去掉每层两头空白和空层，层数和每层字数有上限。不合格的层截断。 */
export function cleanFolder(value: unknown): string {
    if (typeof value !== "string") return "";
    return value
        .split("/")
        .map((part) => part.trim().slice(0, MAX_FOLDER_NAME))
        .filter(Boolean)
        .slice(0, MAX_FOLDER_DEPTH)
        .join("/");
}

/** 最后一层的名字。 */
export function folderName(path: string): string {
    return path.slice(path.lastIndexOf("/") + 1);
}

/** 上一层路径。最外层的上一层是空字符串。 */
export function parentFolder(path: string): string {
    const at = path.lastIndexOf("/");
    return at < 0 ? "" : path.slice(0, at);
}

/** path 等于 root 或在 root 里面。 */
export function insideFolder(path: string, root: string): boolean {
    return path === root || path.startsWith(`${root}/`);
}

/** 连同全部上层一起列出，比如 a/b/c 得到 a、a/b、a/b/c。 */
export function withParents(path: string): string[] {
    const parts = path.split("/").filter(Boolean);
    return parts.map((_, index) => parts.slice(0, index + 1).join("/"));
}

export function readFolders(store: FolderStore = browserFolderStore): string[] {
    const text = store.read();
    if (!text) return [];
    try {
        const list = JSON.parse(text) as unknown;
        if (!Array.isArray(list)) return [];
        return [...new Set(list.map(cleanFolder).filter(Boolean))].slice(0, MAX_FOLDERS);
    } catch {
        return [];
    }
}

/** 写名单。写失败返回 false。 */
export function writeFolders(list: string[], store: FolderStore = browserFolderStore): boolean {
    try {
        store.write(JSON.stringify([...new Set(list.map(cleanFolder).filter(Boolean))].slice(0, MAX_FOLDERS)));
        return true;
    } catch {
        return false;
    }
}

/** 把 path 里以 from 开头的部分换成 to。不在 from 里面的原样返回。 */
export function movePath(path: string, from: string, to: string): string {
    if (!insideFolder(path, from)) return path;
    return cleanFolder(`${to}${path.slice(from.length)}`);
}

/** 树上的一层：子文件夹和直接放在这里的条目。 */
export interface FolderNode<T> {
    path: string;
    name: string;
    folders: FolderNode<T>[];
    items: T[];
    /** 这一层和所有子层里的条目总数。 */
    total: number;
}

/**
 * 按路径把条目挂成树。folders 是另外登记的文件夹（可以是空的）。
 * sort 为真时文件夹按名字排，否则按第一次出现的顺序。条目保持原顺序。
 */
export function folderTree<T>(items: T[], folderOf: (item: T) => string, folders: string[] = [], sort = true): FolderNode<T> {
    const root: FolderNode<T> = { path: "", name: "", folders: [], items: [], total: 0 };
    const byPath = new Map<string, FolderNode<T>>([["", root]]);
    const ensure = (path: string): FolderNode<T> => {
        let node = byPath.get(path);
        if (node) return node;
        const parent = ensure(parentFolder(path));
        node = { path, name: folderName(path), folders: [], items: [], total: 0 };
        parent.folders.push(node);
        byPath.set(path, node);
        return node;
    };
    for (const path of folders) {
        const clean = cleanFolder(path);
        if (clean) ensure(clean);
    }
    for (const item of items) ensure(cleanFolder(folderOf(item))).items.push(item);
    const finish = (node: FolderNode<T>): number => {
        if (sort) node.folders.sort((a, b) => a.name.localeCompare(b.name));
        node.total = node.items.length + node.folders.reduce((sum, child) => sum + finish(child), 0);
        return node.total;
    };
    finish(root);
    return root;
}

/** 树里全部文件夹路径，按树的顺序。 */
export function folderPaths<T>(tree: FolderNode<T>): string[] {
    const out: string[] = [];
    const walk = (node: FolderNode<T>): void => {
        for (const child of node.folders) {
            out.push(child.path);
            walk(child);
        }
    };
    walk(tree);
    return out;
}
