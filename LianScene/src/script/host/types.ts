export interface ScriptLook {
    group: string;
    name: string;
    color: string;
}

export interface ScriptCharacter {
    member: number;
    name: string;
    nickname: string;
    labelColor: string;
    gender: string;
    x: number;
    y: number;
    z: number;
    yaw: number;
    self: boolean;
    arousal: number;
    appearance?: ScriptLook[];
    items?: ScriptLook[];
    pos: { X: number; Y: number } | null;
    lianScene?: { x: number; y: number; z: number; yaw: number; data: Record<string, unknown> } | null;
    dataReady: boolean;
}

export interface ScriptEvent {
    entity: string;
    hook: string;
    entry: number | null;
    label: string;
    time: number;
    uiKey: string;
    from: number;
    target: number;
    params: unknown;
    /** 收到消息时，发送方脚本所在节点 id；宿主或旧版消息为空。 */
    node: string;
    member: number;
}

export interface ScriptSnapshot {
    scene: {
        mode: string;
        room: string;
        entities?: { id: string; name: string; kind: string; x: number; y: number; z: number }[];
        book?: unknown;
    };
    characters: ScriptCharacter[];
    event: ScriptEvent;
}

export interface ScriptMenuItem {
    label: string;
    entry: number;
}

export interface ScriptRunHost {
    snapshot: ScriptSnapshot;
    sceneEntities: () => { id: string; name: string; kind: string; x: number; y: number; z: number }[];
    sceneBook: () => unknown;
    characterLooks: (member: number, items: boolean) => ScriptLook[];
    characterLianScene: (member: number) => ScriptCharacter["lianScene"];
    characterData: (member: number, key: string) => unknown;
    walkTo: (x: number, z: number) => void;
    setPose: (x: number, z: number, yaw: number) => void;
    toast: (text: string) => void;
    showUi: (tree: unknown) => void;
    updateUi: (tree: unknown) => void;
    closeUi: (key: string) => void;
    patchUi: (id: string, fields: unknown, key: string) => void;
    shownUi: (key: string) => boolean;
    lineUi: (id: string, x1: number, y1: number, x2: number, y2: number, color: string, width?: number) => void;
    linesUi: (id: string, points: number[], color: string, width?: number) => void;
    clearCanvas: (id: string) => void;
    confirmUi: (id: string, text: string, alert: boolean) => void;
    localBag: () => Record<string, unknown>;
    setLocalBag: (bag: Record<string, unknown>) => void;
    setData: (key: string, value: unknown) => boolean;
    deleteData: (key: string) => boolean;
    getData: (key: string) => unknown;
    setBigData: (key: string, text: string) => boolean;
    getBigData: (key: string) => string;
    getMemberBigData: (member: number, key: string) => string;
    requestBigData: (member: number, key: string) => boolean;
    deleteBigData: (key: string) => void;
    addLocalAsset: (asset: unknown) => unknown;
    updateLocalAsset: (id: string, patch: unknown) => boolean;
    removeLocalAsset: (id: string) => void;
    localAssets: () => unknown;
    addLocal: (node: unknown) => unknown;
    updateLocal: (id: string, patch: unknown) => boolean;
    removeLocal: (id: string) => void;
    localList: () => unknown;
}

export interface ScriptUiCall {
    id: string;
    value: string | number | boolean;
}

export interface ScriptMessageCall {
    from: number;
    params: unknown;
}

export interface ScriptBigDataCall {
    from: number;
    key: string;
    text: string;
}

export function emptyEvent(): ScriptEvent {
    return {
        entity: "",
        hook: "",
        entry: null,
        label: "",
        time: 0,
        uiKey: "",
        from: 0,
        target: 0,
        params: null,
        node: "",
        member: 0,
    };
}

export function emptySnapshot(): ScriptSnapshot {
    return {
        scene: { mode: "free", room: "" },
        characters: [],
        event: emptyEvent(),
    };
}
