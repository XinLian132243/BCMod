import { beforeAll, describe, expect, it, vi } from "vitest";
import countSource from "../../../docs/samples/scripts/计数-count.js";
import tttSource from "../../../docs/samples/scripts/井字棋-tictactoe.js";
import drawSource from "../../../docs/samples/scripts/你画我猜-drawguess.js";
import { emptyEvent, emptySnapshot, type ScriptCharacter, type ScriptRunHost } from "../host/types";
import { pumpScriptCrypto } from "../host/crypto";
import { scanForbidden } from "./guard";
import { loadScriptVm } from "./load";
import { dropAllScriptContexts, runScript } from "./run";
import { parseUses, resolveUses } from "./uses";
import { SCRIPT_LIBS } from "../lib";
import { checkScript } from "./check";
import { scriptHash } from "./hash";
import { scriptHas } from "./guard";

vi.mock("../../sync/chat", () => ({
    createSendBudget: () => ({
        action: () => true,
        activity: () => true,
        message: (member: number, params: unknown) => simSend(member, params),
        messageAll: (params: unknown) => simSend(0, params),
    }),
}));

interface Client {
    member: number;
    name: string;
    data: Record<string, unknown>;
    local: Record<string, unknown>;
    big: Record<string, string>;
    online: boolean;
    ready: boolean;
}

interface Note {
    from: number;
    to: number;
    params: unknown;
}

const room = {
    clients: new Map<number, Client>(),
    queue: [] as Note[],
    now: 1_000_000,
    current: 0,
};

function simSend(to: number, params: unknown): boolean {
    room.queue.push({ from: room.current, to, params });
    return true;
}

function person(client: Client, self: boolean): ScriptCharacter {
    return {
        member: client.member,
        name: client.name,
        nickname: client.name,
        labelColor: "White",
        gender: "F",
        x: 0, y: 0, z: 0, yaw: 0,
        self,
        arousal: 0,
        pos: null,
        dataReady: client.ready,
    };
}

function hostFor(member: number): ScriptRunHost {
    const self = () => room.clients.get(member)!;
    return {
        snapshot: {
            ...emptySnapshot(),
            scene: { mode: "free", room: "room-a" },
            characters: [...room.clients.values()].filter((item) => item.online).map((item) => person(item, item.member === member)),
            event: { ...emptyEvent(), entity: "node", node: "node", time: room.now, hook: "onTick" },
        },
        sceneEntities: () => [],
        sceneBook: () => null,
        characterLooks: () => [],
        characterLianScene: () => null,
        characterData: (who, key) => {
            const client = room.clients.get(who);
            if (!client || !Object.prototype.hasOwnProperty.call(client.data, key)) return null;
            return client.data[key];
        },
        walkTo: () => undefined,
        setPose: () => undefined,
        toast: () => undefined,
        showUi: () => undefined,
        updateUi: () => undefined,
        closeUi: () => undefined,
        patchUi: () => undefined,
        shownUi: () => false,
        lineUi: () => undefined,
        linesUi: () => undefined,
        clearCanvas: () => undefined,
        confirmUi: () => undefined,
        localBag: () => self().local,
        setLocalBag: (bag) => { self().local = bag; },
        setData: (key, value) => {
            self().data[key] = value;
            return true;
        },
        deleteData: (key) => {
            delete self().data[key];
            return true;
        },
        getData: (key) => (Object.prototype.hasOwnProperty.call(self().data, key) ? self().data[key] : null),
        setBigData: (key, text) => {
            self().big[key] = text;
            return true;
        },
        getBigData: (key) => self().big[key] ?? "",
        getMemberBigData: (who, key) => room.clients.get(who)?.big[key] ?? "",
        requestBigData: () => true,
        deleteBigData: (key) => { delete self().big[key]; },
        addLocalAsset: () => null,
        updateLocalAsset: () => false,
        removeLocalAsset: () => undefined,
        localAssets: () => [],
        addLocal: () => null,
        updateLocal: () => false,
        removeLocal: () => undefined,
        localList: () => [],
    };
}

function addClient(member: number, name: string): void {
    room.clients.set(member, { member, name, data: {}, local: {}, big: {}, online: true, ready: true });
}

function resetRoom(members: [number, string][]): void {
    dropAllScriptContexts();
    room.clients.clear();
    room.queue = [];
    room.now = 1_000_000;
    for (const [member, name] of members) addClient(member, name);
}

function flush(): void {
    const notes = room.queue.splice(0);
    for (const note of notes) {
        const targets = note.to ? [note.to] : [...room.clients.keys()];
        for (const member of targets) {
            const client = room.clients.get(member);
            if (!client?.online) continue;
            room.current = member;
            const host = hostFor(member);
            host.snapshot.event = { ...host.snapshot.event, hook: "onMessage", from: note.from, params: note.params, node: "node", entity: "node", time: room.now };
            const result = runScript(`n${member}`, SOURCE, undefined, "onMessage", host, undefined, undefined, { from: note.from, params: note.params });
            if (!result.ok) throw new Error(`${member} onMessage ${result.error}`);
        }
    }
}

let SOURCE = "";

function tickAll(source: string, frames = 1): void {
    SOURCE = source;
    for (let i = 0; i < frames; i++) {
        room.now += 50;
        pumpScriptCrypto(Date.now());
        for (const client of room.clients.values()) {
            if (!client.online) continue;
            room.current = client.member;
            const host = hostFor(client.member);
            host.snapshot.event.time = room.now;
            const result = runScript(`n${client.member}`, source, undefined, "onTick", host);
            if (!result.ok) throw new Error(`${client.member} onTick ${result.error}`);
        }
        flush();
    }
}

function runUi(member: number, source: string, id: string): void {
    SOURCE = source;
    room.current = member;
    const host = hostFor(member);
    host.snapshot.event = { ...host.snapshot.event, hook: "onUi", time: room.now, node: "node", entity: "node" };
    const result = runScript(`n${member}`, source, undefined, "onUi", host, undefined, { id, value: true });
    if (!result.ok) throw new Error(`${member} onUi ${result.error}`);
    flush();
}

function call(member: number, source: string, code: string): unknown {
    room.current = member;
    const host = hostFor(member);
    const loaded = runScript(`n${member}`, source, undefined, "onTick", host);
    if (!loaded.ok) throw new Error(loaded.error);
    // 借一次 uiTree 之外的入口执行表达式：写进临时脚本不方便，改走 onTick 后读数据。
    void code;
    return null;
}

beforeAll(async () => {
    await loadScriptVm();
});

describe("基础库加载", () => {
    it("只解析文件开头的 @use", () => {
        expect(parseUses("// @use table@1\n// @use table-ui@1\nlet a = 1;")).toEqual(["table@1", "table-ui@1"]);
        expect(parseUses("let a = 1;\n// @use table@1")).toEqual([]);
    });

    it("未知库拒绝运行", () => {
        const uses = resolveUses("// @use table@9\n");
        expect(uses.ok).toBe(false);
        expect(uses.error).toBe("lib:table@9");
    });

    it("库源码不含禁用词", () => {
        for (const lib of SCRIPT_LIBS) expect(scanForbidden(lib.source), lib.name).toBe("");
    });

    it("table@1 会带上 core@1", () => {
        const uses = resolveUses("// @use table@1\n");
        expect(uses.libs.map((item) => item.name)).toEqual(["core", "table"]);
    });

    it("不写 @use 的旧脚本仍能检查通过", () => {
        expect(checkScript(countSource).ok).toBe(true);
        expect(checkScript(tttSource).ok).toBe(true);
        expect(checkScript(drawSource).ok).toBe(true);
    });

    it("重复声明库名时加载失败", () => {
        const result = checkScript("// @use core@1\nconst Room = 1;\n");
        expect(result.ok).toBe(false);
    });

    it("库对象不能被改写", () => {
        resetRoom([[1, "甲"]]);
        const source = "// @use core@1\nfunction onTick() { Room.me = function () { return 9; }; LSPlayer.setData(\"me\", Room.me()); }\n";
        room.current = 1;
        const result = runScript("n1", source, undefined, "onTick", hostFor(1));
        expect(result.ok).toBe(true);
        expect(room.clients.get(1)!.data.me).toBe(1);
    });

    it("报错行号按游戏正文计算", () => {
        const result = checkScript("// @use core@1\nnope();\n");
        expect(result.ok).toBe(false);
        expect(result.line).toMatch(/nope/);
        expect(result.line).not.toMatch(/lib\//);
    });

    it("哈希包含所用库", () => {
        const a = scriptHash("function onTick() {}", undefined);
        const b = scriptHash("// @use core@1\nfunction onTick() {}", undefined);
        expect(a).not.toBe(b);
    });

    it("scriptHas 认库提供的 onTick", () => {
        expect(scriptHas("// @use table@1\n", "onTick")).toBe(true);
        expect(scriptHas("function onClick() {}", "onTick")).toBe(false);
    });
});

describe("井字棋", () => {
    const source = tttSource;

    it("创建、加入、准备、落子、胜负、重开、观战，第三人加不进来", () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        tickAll(source, 2);
        runUi(1, source, "create");
        tickAll(source, 2);
        expect((room.clients.get(1)!.data.ttt as { r: string }).r).toBe("h");
        runUi(2, source, "list0");
        runUi(2, source, "join");
        tickAll(source, 3);
        const host = room.clients.get(1)!.data.ttt as { p: number[]; s: string };
        expect(host.p).toEqual([1, 2]);
        runUi(3, source, "list0");
        runUi(3, source, "join");
        tickAll(source, 2);
        expect((room.clients.get(1)!.data.ttt as { p: number[] }).p).toEqual([1, 2]);
        runUi(1, source, "ready");
        runUi(2, source, "ready");
        tickAll(source, 4);
        expect((room.clients.get(1)!.data.ttt as { s: string }).s).toBe("p");
        runUi(1, source, "cell0");
        tickAll(source, 2);
        runUi(2, source, "cell3");
        tickAll(source, 2);
        runUi(1, source, "cell1");
        tickAll(source, 2);
        runUi(2, source, "cell4");
        tickAll(source, 2);
        runUi(1, source, "cell2");
        tickAll(source, 3);
        const ended = room.clients.get(1)!.data.ttt as { s: string; w: number[]; g: { b: number[] } };
        expect(ended.s).toBe("e");
        expect(ended.w).toEqual([1]);
        expect(ended.g.b[0]).toBe(1);
        runUi(1, source, "restart");
        tickAll(source, 2);
        expect((room.clients.get(1)!.data.ttt as { s: string }).s).toBe("w");
        runUi(3, source, "list0");
        tickAll(source, 1);
        expect(room.clients.get(3)!.local["@tw"]).toBe(1);
    });
});

describe("多人加一", () => {
    const source = `// @use table@1
function onTick() { Table.onTick(); }
function onMessage(member, params) { Table.onMessage(member, params); }
function onPlayerLeave(member) { Table.onPlayerLeave(member); }
Table.define({
  key: "plus",
  seats: { min: 3, max: 4 },
  empty: function (players) { return { n: 0, p: players }; },
  play: function (state, member, action) {
    var n = (state.n || 0) + 1;
    if (n >= 10) return { ok: true, state: { n: n }, result: { winners: [member], reason: "win" } };
    return { ok: true, state: { n: n } };
  }
});
function onUi(id) {
  if (id === "create") Table.create();
  if (id === "join") Table.join(1);
  if (id === "ready") Table.ready();
  if (id === "act") Table.act(1);
  if (id === "leave") Table.leave();
}
`;

    it("按到达入座、全员准备才开始、轮转、离房后人数不足则结束", () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"], [4, "丁"]]);
        tickAll(source, 1);
        runUi(1, source, "create");
        tickAll(source, 1);
        runUi(2, source, "join");
        tickAll(source, 2);
        runUi(3, source, "join");
        tickAll(source, 2);
        expect((room.clients.get(1)!.data.plus as { p: number[] }).p).toEqual([1, 2, 3]);
        runUi(4, source, "join");
        tickAll(source, 2);
        expect((room.clients.get(1)!.data.plus as { p: number[] }).p).toEqual([1, 2, 3, 4]);
        runUi(1, source, "ready");
        runUi(2, source, "ready");
        runUi(3, source, "ready");
        tickAll(source, 2);
        expect((room.clients.get(1)!.data.plus as { s: string }).s).toBe("w");
        runUi(4, source, "ready");
        tickAll(source, 3);
        expect((room.clients.get(1)!.data.plus as { s: string; t: number }).s).toBe("p");
        expect((room.clients.get(1)!.data.plus as { t: number }).t).toBe(1);
        runUi(1, source, "act");
        tickAll(source, 2);
        expect((room.clients.get(1)!.data.plus as { t: number; g: { n: number } }).t).toBe(2);
        expect((room.clients.get(1)!.data.plus as { g: { n: number } }).g.n).toBe(1);
        room.clients.get(4)!.online = false;
        room.clients.get(4)!.ready = false;
        delete room.clients.get(4)!.data.plus;
        tickAll(source, 2);
        const after = room.clients.get(1)!.data.plus as { p: number[]; o: number[]; s: string };
        expect(after.s).toBe("p");
        expect(after.o[3]).toBe(1);
        room.clients.get(3)!.online = false;
        delete room.clients.get(3)!.data.plus;
        tickAll(source, 2);
        const ended = room.clients.get(1)!.data.plus as { s: string; e: string };
        expect(ended.s).toBe("e");
        expect(ended.e).toBe("leave");
    });
});

describe("你画我猜大厅", () => {
    const source = drawSource;

    it("准备后开局，房主离开后交接", () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        runUi(1, source, "enter");
        runUi(2, source, "enter");
        tickAll(source, 2);
        runUi(1, source, "ready");
        runUi(2, source, "ready");
        tickAll(source, 3);
        const started = room.clients.get(1)!.data.dgh as { s: string; p: number[]; d: number };
        expect(started.s).toBe("p");
        expect(started.p).toEqual([1, 2]);
        expect(started.d).toBe(1);
        runUi(3, source, "enter");
        tickAll(source, 2);
        expect((room.clients.get(1)!.data.dgh as { p: number[] }).p).toContain(3);
        const host = room.clients.get(1)!.data.dgh;
        room.clients.get(1)!.online = false;
        room.queue.push({ from: 1, to: 2, params: { k: "@pH", g: host } });
        SOURCE = source;
        flush();
        tickAll(source, 2);
        const next = room.clients.get(2)!.data.dgh as { s: string; p: number[] };
        expect(next.s).toBe("p");
        expect(next.p).not.toContain(1);
    });
});

describe("LSCrypto", () => {
    it("加密再解密能还原，超限被拒绝", async () => {
        const { cryptoNewKey, cryptoEncode, cryptoLock, cryptoUnlock, cryptoPoll, cryptoShare, dropNodeCrypto, pumpScriptCrypto, CRYPTO_MAX_POINTS } = await import("../host/crypto");
        dropNodeCrypto("t");
        const key = cryptoNewKey("t");
        expect(key).toMatch(/^#/);
        const enc = cryptoEncode("t", ["S3", "HA"]);
        expect(enc).toBeTruthy();
        for (let i = 0; i < 40; i++) pumpScriptCrypto(Date.now() + i * 20);
        const points = cryptoPoll("t", enc);
        expect(Array.isArray(points)).toBe(true);
        const locked = cryptoLock("t", key, points);
        for (let i = 0; i < 40; i++) pumpScriptCrypto(Date.now() + 1000 + i * 20);
        const lockedPts = cryptoPoll("t", locked);
        const opened = cryptoUnlock("t", key, lockedPts);
        for (let i = 0; i < 40; i++) pumpScriptCrypto(Date.now() + 2000 + i * 20);
        expect(cryptoPoll("t", opened)).toEqual(points);
        const shared = cryptoShare("t", key);
        expect(shared).toHaveLength(43);
        const tooMany = Array.from({ length: CRYPTO_MAX_POINTS + 1 }, () => "A");
        expect(cryptoEncode("t", tooMany)).toBeNull();
        dropNodeCrypto("t");
    });
});

function pumpCrypto(times = 30): void {
    for (let i = 0; i < times; i++) pumpScriptCrypto();
}

function runFrames(source: string, frames: number): void {
    for (let i = 0; i < frames; i++) {
        pumpCrypto(8);
        tickAll(source, 1);
    }
}

function tableGame(extra: string): string {
    return `// @use table@1
// @use deck@1
// @use chips@1
function onTick() {
  Table.onTick();
  Cards.onTick();
  Chips.onTick();
  if (Table.isHost() && Table.view().stage === "p" && !LSPlayer.getLocal("dealt")) {
    Cards.deal({ deck: ["wolf","wolf","seer","villager","villager","villager"], hands: 1 });
    LSPlayer.setLocal("dealt", 1);
  }
  LSPlayer.setData("dbg", {
    mine: Cards.mine(),
    all: Cards.all(),
    allies: Cards.allies(),
    ready: Cards.ready() ? 1 : 0,
    dealer: Table.dealer(),
    chips: Chips.of(Room.me()),
    stage: Table.view().stage,
    shown: Cards.shown(Room.me()),
    cheat: Cards.cheat()
  });
}
function onMessage(member, params) { Table.onMessage(member, params); Cards.onMessage(member, params); }
function onPlayerLeave(member) { Table.onPlayerLeave(member); }
function onUi(id) {
  if (id === "create") Table.create();
  if (id === "join") Table.join(1);
  if (id === "ready") Table.ready();
  if (id === "play") Cards.play(Cards.mine());
  if (id === "pay") Chips.pay({ "1": -10, "2": 10 });
  if (id === "badpay") Chips.pay({ "1": -5000, "2": 5000 });
  if (id === "go2") Table.start({ dealer: 2 });
  if (id === "go1") Table.start({ dealer: 1 });
  if (id === "go3") Table.start({ dealer: 3 });
}
${extra}
`;
}

async function seatReady(source: string, members: number[]): Promise<void> {
    runUi(members[0]!, source, "create");
    tickAll(source, 2);
    for (let i = 1; i < members.length; i++) {
        runUi(members[i]!, source, "join");
        tickAll(source, 2);
    }
    for (const member of members) runUi(member, source, "ready");
    tickAll(source, 4);
}

function dbg(member: number): { mine: string[]; all: Record<string, string[]> | null; allies: number[] | null; ready: number; dealer: number; chips: number; stage: string; shown: string[]; cheat: number | null } {
    return room.clients.get(member)!.data.dbg as never;
}

describe("deck host 与发牌人", () => {
    const source = tableGame(`
Cards.define({ secret: "host", know: ["wolf"] });
Chips.define({ start: 100 });
Table.define({ key: "roles", seats: { min: 3, max: 3 }, autoStart: false, empty: function () { return {}; }, play: function (s) { return { ok: true, state: s }; } });
`);

    it("非房主发牌人才能看到全部牌，公开数据不含发牌人和身份", async () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        await seatReady(source, [1, 2, 3]);
        runUi(1, source, "go2");
        runFrames(source, 12);
        expect(dbg(2).all).toBeTruthy();
        expect(dbg(1).all).toBeNull();
        expect(dbg(3).all).toBeNull();
        expect(dbg(1).mine).toHaveLength(1);
        expect(dbg(2).mine).toHaveLength(1);
        expect(dbg(3).mine).toHaveLength(1);
        const rec = room.clients.get(1)!.data.roles as { deal?: { deck?: string[] }; dealer?: unknown };
        expect(rec.dealer).toBeUndefined();
        expect(rec.deal && (rec.deal as { all?: unknown }).all).toBeUndefined();
    });

    it("发牌人离开后本局作废并回到准备", async () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        await seatReady(source, [1, 2, 3]);
        runUi(1, source, "go2");
        runFrames(source, 8);
        expect((room.clients.get(1)!.data.roles as { s: string }).s).toBe("p");
        room.clients.get(2)!.online = false;
        runFrames(source, 4);
        expect((room.clients.get(1)!.data.roles as { s: string }).s).toBe("w");
    });
});

describe("阵营互认", () => {
    function wolfGame(): string {
        return `// @use table@1
// @use deck@1
function onTick() {
  Table.onTick();
  Cards.onTick();
  if (Table.isHost() && Table.view().stage === "p" && !LSPlayer.getLocal("dealt")) {
    Cards.deal({ deck: ["wolf","wolf","villager","villager","villager","villager"], hands: 1 });
    LSPlayer.setLocal("dealt", 1);
  }
  LSPlayer.setData("dbg", { mine: Cards.mine(), allies: Cards.allies(), all: Cards.all() });
}
function onMessage(member, params) { Table.onMessage(member, params); Cards.onMessage(member, params); }
function onUi(id) {
  if (id === "create") Table.create();
  if (id === "join") Table.join(1);
  if (id === "ready") Table.ready();
  if (id.indexOf("go") === 0) Table.start({ dealer: Number(id.slice(2)) });
}
Cards.define({ secret: "host", know: ["wolf"] });
Table.define({ key: "ww", seats: { min: 6, max: 6 }, autoStart: false, empty: function () { return {}; }, play: function (s) { return { ok: true, state: s }; } });
`;
    }

    async function dealUntil(wantWolfDealer: boolean): Promise<void> {
        const source = wolfGame();
        for (let attempt = 0; attempt < 12; attempt++) {
            resetRoom([[1, "1"], [2, "2"], [3, "3"], [4, "4"], [5, "5"], [6, "6"]]);
            await seatReady(source, [1, 2, 3, 4, 5, 6]);
            runUi(1, source, "go1");
            runFrames(source, 16);
            const dealerRole = (room.clients.get(1)!.data.dbg as { mine: string[] }).mine[0];
            if ((dealerRole === "wolf") !== wantWolfDealer) continue;
            const wolves: number[] = [];
            for (let member = 1; member <= 6; member++) {
                const info = room.clients.get(member)!.data.dbg as { mine: string[]; allies: number[] | null };
                expect(info.mine).toHaveLength(1);
                if (info.mine[0] === "wolf") wolves.push(member);
                else expect(info.allies).toEqual([]);
            }
            expect(wolves).toHaveLength(2);
            for (const wolf of wolves) {
                const info = room.clients.get(wolf)!.data.dbg as { allies: number[] };
                expect([...(info.allies || [])].sort()).toEqual(wolves.filter((item) => item !== wolf));
            }
            return;
        }
        throw new Error(wantWolfDealer ? "没有抽到狼人发牌人" : "没有抽到村民发牌人");
    }

    it("村民当发牌人时两狼互认", async () => {
        await dealUntil(false);
    });

    it("狼人当发牌人时两狼互认", async () => {
        await dealUntil(true);
    });
});

describe("chips", () => {
    const source = tableGame(`
Cards.define({ secret: "host" });
Chips.define({ start: 100 });
Table.define({ key: "roles", seats: { min: 2, max: 2 }, empty: function () { return {}; }, play: function (s) { return { ok: true, state: s }; } });
`);

    it("结算、余额不足拒绝、客人伪造结算无效", async () => {
        resetRoom([[1, "甲"], [2, "乙"]]);
        await seatReady(source, [1, 2]);
        runFrames(source, 4);
        expect(dbg(1).chips).toBe(100);
        expect(dbg(2).chips).toBe(100);
        runUi(1, source, "pay");
        runFrames(source, 2);
        expect(dbg(1).chips).toBe(90);
        expect(dbg(2).chips).toBe(110);
        runUi(1, source, "badpay");
        runFrames(source, 2);
        expect(dbg(1).chips).toBe(90);
        runUi(2, source, "pay");
        runFrames(source, 2);
        expect(dbg(1).chips).toBe(90);
        expect(dbg(2).chips).toBe(110);
    });
});

describe("deck sealed", () => {
    const source = `// @use table@1
// @use deck@1
function onTick() {
  Table.onTick();
  Cards.onTick();
  if (Table.isHost() && Table.view().stage === "p" && !LSPlayer.getLocal("dealt")) {
    var deck = [];
    for (var i = 0; i < 9; i++) deck.push("C" + i);
    Cards.deal({ deck: deck, hands: 3 });
    LSPlayer.setLocal("dealt", 1);
  }
  LSPlayer.setData("dbg", { mine: Cards.mine(), ready: Cards.ready() ? 1 : 0, shown: Cards.shown(2), cheat: Cards.cheat(), all: Cards.all() });
}
function onMessage(member, params) { Table.onMessage(member, params); Cards.onMessage(member, params); }
function onUi(id, value) {
  if (id === "create") Table.create();
  if (id === "join") Table.join(1);
  if (id === "ready") Table.ready();
  if (id === "play") Cards.play([Cards.mine()[0]]);
  if (id === "peek") LSPlayer.setData("secret", LSCrypto.share("#1"));
}
Cards.define({ secret: "sealed" });
Table.define({ key: "ddz", seats: { min: 3, max: 3 }, empty: function () { return {}; }, play: function (s) { return { ok: true, state: s }; } });
`;

    it("三人各得 3 张，出牌可验证，改钥匙会被识破，脚本读不到私钥", async () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        await seatReady(source, [1, 2, 3]);
        runFrames(source, 120);
        const hands = [1, 2, 3].map((member) => (room.clients.get(member)!.data.dbg as { mine: string[]; ready: number; all: unknown }));
        for (const hand of hands) {
            expect(hand.ready).toBe(1);
            expect(hand.mine).toHaveLength(3);
            expect(hand.all).toBeNull();
        }
        const all = hands.flatMap((hand) => hand.mine).sort();
        expect(all).toEqual(["C0", "C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8"]);
        runUi(2, source, "play");
        runFrames(source, 40);
        const shown = (room.clients.get(1)!.data.dbg as { shown: string[] }).shown;
        expect(shown).toHaveLength(1);
        const played = room.clients.get(2)!.big["@dp"];
        expect(played).toBeTruthy();
        const parsed = JSON.parse(played!) as { v: { k: string[] }[] };
        parsed.v[0]!.k[0] = parsed.v[0]!.k[0] === parsed.v[0]!.k[1] ? parsed.v[0]!.k[2]! : parsed.v[0]!.k[1]!;
        room.clients.get(2)!.big["@dp"] = JSON.stringify(parsed);
        runFrames(source, 40);
        const cheat = (room.clients.get(1)!.data.dbg as { cheat: number | null }).cheat;
        expect(cheat).toBe(2);
        runUi(1, source, "peek");
        const secret = room.clients.get(1)!.data.secret;
        expect(secret === null || typeof secret === "string").toBe(true);
        expect(String(secret || "")).not.toMatch(/^[0-9]+$/);
    }, 20000);
});

describe("deck sealed 整副牌", () => {
    const source = `// @use table@1
// @use deck@1
function onTick() {
  Table.onTick();
  Cards.onTick();
  if (Table.isHost() && Table.view().stage === "p") {
    var deck = [];
    for (var i = 0; i < 54; i++) deck.push("C" + i);
    Cards.deal({ deck: deck, hands: 17, rest: 3 });
  }
  LSPlayer.setData("dbg", { mine: Cards.mine(), ready: Cards.ready() ? 1 : 0, rest: Cards.restShown(), cheat: Cards.cheat() });
}
function onMessage(member, params) { Table.onMessage(member, params); Cards.onMessage(member, params); }
function onUi(id) {
  if (id === "create") Table.create();
  if (id === "join") Table.join(1);
  if (id === "ready") Table.ready();
  if (id === "rest") Cards.giveRest(1);
}
Cards.define({ secret: "sealed" });
Table.define({ key: "ddz", seats: { min: 3, max: 3 }, empty: function () { return {}; }, play: function (s) { return { ok: true, state: s }; } });
`;
    type Info = { mine: string[]; ready: number; rest: string[]; cheat: number | null };
    const info = (member: number) => room.clients.get(member)!.data.dbg as Info;

    it("54 张三人各 17 张，底牌 3 张给房主", async () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        await seatReady(source, [1, 2, 3]);
        runFrames(source, 400);
        for (const member of [1, 2, 3]) {
            expect(info(member).ready).toBe(1);
            expect(info(member).mine).toHaveLength(17);
            expect(info(member).cheat).toBeNull();
        }
        runUi(1, source, "rest");
        runFrames(source, 200);
        expect(info(1).mine).toHaveLength(20);
        expect(info(2).rest).toHaveLength(3);
        expect(new Set([1, 2, 3].flatMap((member) => info(member).mine)).size).toBe(54);
    }, 60000);
});

describe("Gate 计数", () => {
    it("超过 30 个种类时丢旧的，仍能写入", () => {
        resetRoom([[1, "甲"]]);
        const source = `// @use core@1
function onUi(id) {
  var ok = 0;
  for (var i = 0; i < 40; i++) if (Gate.pass("k" + i, 1)) ok += 1;
  LSPlayer.setData("dbg", { ok: ok, again: Gate.pass("k39", 1) ? 1 : 0, size: Object.keys(Gate.all()).length });
}
`;
        runUi(1, source, "go");
        const got = room.clients.get(1)!.data.dbg as { ok: number; again: number; size: number };
        expect(got.ok).toBe(40);
        expect(got.again).toBe(0);
        expect(got.size).toBeLessThanOrEqual(30);
    });
});

describe("LSCrypto 可交换与耗时", () => {
    it("两人加密顺序可交换，并完成 54 张两轮", async () => {
        const crypto = await import("../host/crypto");
        crypto.dropNodeCrypto("a");
        const k1 = crypto.cryptoNewKey("a")!;
        const k2 = crypto.cryptoNewKey("a")!;
        const names = Array.from({ length: 54 }, (_, i) => "N" + i);
        const wait = (job: string | null) => {
            for (let i = 0; i < 400; i++) crypto.pumpScriptCrypto();
            return crypto.cryptoPoll("a", job);
        };
        const t0 = Date.now();
        const pts = wait(crypto.cryptoEncode("a", names)) as string[];
        const a = wait(crypto.cryptoLock("a", k1, pts)) as string[];
        const ab = wait(crypto.cryptoLock("a", k2, a)) as string[];
        const b = wait(crypto.cryptoLock("a", k2, pts)) as string[];
        const ba = wait(crypto.cryptoLock("a", k1, b)) as string[];
        expect(ab).toEqual(ba);
        const opened = wait(crypto.cryptoUnlock("a", k2, wait(crypto.cryptoUnlock("a", k1, ab)) as string[]));
        expect(opened).toEqual(pts);
        const seventeen = wait(crypto.cryptoUnlock("a", k1, ab.slice(0, 17)));
        expect(Array.isArray(seventeen)).toBe(true);
        expect(Date.now() - t0).toBeLessThan(15000);
        crypto.dropNodeCrypto("a");
    });
});

describe("你画我猜倒计时", () => {
    it("过半准备后倒计时结束才开局", () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        runUi(1, drawSource, "enter");
        runUi(2, drawSource, "enter");
        runUi(3, drawSource, "enter");
        tickAll(drawSource, 2);
        runUi(1, drawSource, "ready");
        runUi(2, drawSource, "ready");
        tickAll(drawSource, 3);
        expect((room.clients.get(1)!.data.dgh as { s: string }).s).toBe("l");
        room.now += 11000;
        tickAll(drawSource, 3);
        const host = room.clients.get(1)!.data.dgh as { s: string; p: number[] };
        expect(host.s).toBe("p");
        expect(host.p.slice(0, 2)).toEqual([1, 2]);
    });
});


