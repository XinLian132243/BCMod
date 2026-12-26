import { canAdd as modeAllows, modeOf } from "../../scene/modes";
import { SHARE_KINDS, type NodeKind, type RoomBook, type SceneData } from "../../types";
import type { EditorActions } from "../panel";

/** 编辑起点。房间编辑、个人编辑、收藏夹各有一份。 */
export type SourceKind = "room" | "personal" | "favorite";

/**
 * 当前数据源允许做什么。面板只看这里，不再自己分辨是房间编辑还是个人编辑。
 * 各项为 false 时对应的按钮和设置不显示或变灰。
 */
export interface EditCaps {
    kind: SourceKind;
    /** 网址场景只读。只能看、选中、收藏，不能改。 */
    locked: boolean;
    /** 这个节点能不能改。 */
    canEditNode(id: string): boolean;
    /** 能不能新建这种节点。 */
    canAdd(kind: NodeKind): boolean;
    /** 能不能用资产库。 */
    library: boolean;
    /** 节点能不能挂脚本。 */
    scripts: boolean;
    /** 场景模式、入口、环境着色器、首次配置。 */
    sceneOps: boolean;
    /** 多场景、分享权限、导入导出、删除场景。 */
    bookOps: boolean;
    /** 撤销和反撤销。 */
    history: boolean;
    /** 有三维预览和拖动手柄。 */
    gizmo: boolean;
    /** 节点列表能拖动排序、改父子关系。 */
    reorder: boolean;
    /** 标题上显示哪一种体积上限。 */
    packet: "room" | "share";
}

/** 只读的一面：面板从这里读当前数据。 */
export interface EditSource {
    caps(): EditCaps;
    book(): RoomBook | null;
    doc(): SceneData | null;
    currentId(): string | null;
    selected(): string | null;
    actions(): EditorActions;
}

const PERSONAL_KINDS: NodeKind[] = ["image", "model", "mesh", "text", "post"];

/** 房间编辑：管理员改整份房间。网址场景只读。 */
export function roomCaps(book: RoomBook | null, scene: SceneData | null, currentId: string | null): EditCaps {
    const locked = Boolean(book?.scenes.find((slot) => slot.id === currentId)?.url);
    const mode = modeOf(scene?.mode).id;
    return {
        kind: "room",
        locked,
        canEditNode: (id) => !locked && !id.startsWith("share:") && !id.startsWith("local:"),
        canAdd: (kind) => !locked && modeAllows(mode, kind),
        library: true,
        scripts: true,
        sceneOps: true,
        bookOps: true,
        history: true,
        gizmo: true,
        reorder: !locked,
        packet: "room",
    };
}

/** 个人编辑：只改自己的分享节点，按房间给的分享权限。 */
export function personalCaps(book: RoomBook | null, scene: SceneData | null): EditCaps {
    const mode = modeOf(scene?.mode).id;
    const kinds = book?.shareKinds ?? SHARE_KINDS;
    return {
        kind: "personal",
        locked: false,
        canEditNode: (id) => id.startsWith("mine:"),
        canAdd: (kind) => modeAllows(mode, kind) && PERSONAL_KINDS.includes(kind) && (kinds as readonly NodeKind[]).includes(kind),
        library: book?.shareLibrary !== false,
        scripts: book?.shareScripts !== false,
        sceneOps: false,
        bookOps: false,
        history: false,
        gizmo: true,
        reorder: false,
        packet: "share",
    };
}

/** 收藏夹里的一条：只在内存副本上改，没有场景级操作。 */
export function favoriteCaps(): EditCaps {
    return {
        kind: "favorite",
        locked: false,
        canEditNode: () => true,
        canAdd: () => false,
        library: false,
        scripts: true,
        sceneOps: false,
        bookOps: false,
        history: false,
        gizmo: false,
        reorder: false,
        packet: "room",
    };
}
