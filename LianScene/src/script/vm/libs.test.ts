import { beforeAll, describe, expect, it, vi } from "vitest";
import countSource from "../../../docs/samples/scripts/计数-count.js";
import tttSource from "../../../docs/samples/scripts/井字棋-tictactoe.js";
import drawSource from "../../../docs/samples/scripts/你画我猜-drawguess.js";
import ddzSource from "../../../docs/samples/scripts/斗地主-doudizhu.js";
import ucSource from "../../../docs/samples/scripts/谁是卧底-undercover.js";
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
        action: (text: string) => {
            said.push(text);
            return true;
        },
        activity: () => true,
        message: (member: number, params: unknown) => simSend(member, params),
        messageAll: (params: unknown) => simSend(0, params),
    }),
}));

/** 公屏播报的原文，用来检查对局开始和结束说了什么。 */
const said: string[] = [];

interface Client {
    member: number;
    name: string;
    labelColor?: string;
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
        labelColor: client.labelColor || "White",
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
            if (self().big[key] !== text) bigWrites.push({ member, key, bytes: text.length });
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
    slowTick = 0;
    interrupts = 0;
    bigWrites.length = 0;
    said.length = 0;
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
            if (!result.ok) {
                if (/interrupted/i.test(result.error)) {
                    interrupts += 1;
                    continue;
                }
                throw new Error(`${member} onMessage ${result.error}`);
            }
        }
    }
}

let SOURCE = "";
let slowTick = 0;
/** 每次大数据写入的字节数，用来量发牌的流量。 */
const bigWrites: { member: number; key: string; bytes: number }[] = [];
/** 被 40 毫秒上限打断的回调数。宿主会自动重来，这里只盯着别涨得离谱。 */
let interrupts = 0;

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
            const started = Date.now();
            const result = runScript(`n${client.member}`, source, undefined, "onTick", host);
            const spent = Date.now() - started;
            if (spent > slowTick) slowTick = spent;
            if (!result.ok) {
                // 宿主遇到超时就丢掉这一拍的上下文，下一帧重新加载脚本，脚本状态仍在存档里。
                // 测试机一忙就会碰到这个上限，所以这里和宿主一样跳过，只统计次数。
                if (/interrupted/i.test(result.error)) {
                    interrupts += 1;
                    continue;
                }
                throw new Error(`${client.member} onTick ${result.error} (${spent}ms)`);
            }
        }
        flush();
    }
}

function runUi(member: number, source: string, id: string, value: string | number | boolean = true): void {
    SOURCE = source;
    room.current = member;
    const host = hostFor(member);
    host.snapshot.event = { ...host.snapshot.event, hook: "onUi", time: room.now, node: "node", entity: "node" };
    const result = runScript(`n${member}`, source, undefined, "onUi", host, undefined, { id, value });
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
        expect(checkScript(ddzSource).ok).toBe(true);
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
        // 先手是随机的，按局面里轮到谁来走，别假设 1 号先手。
        const tttHost = () => room.clients.get(1)!.data.ttt as { s: string; t: number; w: number[]; g: { b: number[]; f: number } };
        const x = tttHost().t;
        const o = x === 1 ? 2 : 1;
        expect(tttHost().g.f).toBe(x === 1 ? 0 : 1);
        runUi(x, source, "cell0");
        tickAll(source, 2);
        runUi(o, source, "cell3");
        tickAll(source, 2);
        runUi(x, source, "cell1");
        tickAll(source, 2);
        runUi(o, source, "cell4");
        tickAll(source, 2);
        runUi(x, source, "cell2");
        tickAll(source, 3);
        const ended = tttHost();
        expect(ended.s).toBe("e");
        expect(ended.w).toEqual([x]);
        expect(ended.g.b[0]).toBe(1);
        runUi(1, source, "restart");
        tickAll(source, 2);
        expect((room.clients.get(1)!.data.ttt as { s: string }).s).toBe("w");
        runUi(3, source, "list0");
        tickAll(source, 1);
        expect(room.clients.get(3)!.local["@tw"]).toBe(1);
    });

    it("先手随机，重新开始后先后手对调", () => {
        const firsts: number[] = [];
        // 随机取值，多开几桌看看两种先手都出现过。
        for (let round = 0; round < 12; round++) {
            resetRoom([[1, "甲"], [2, "乙"]]);
            tickAll(source, 2);
            runUi(1, source, "create");
            tickAll(source, 2);
            runUi(2, source, "list0");
            runUi(2, source, "join");
            tickAll(source, 3);
            const start = () => {
                for (const member of [1, 2]) runUi(member, source, "ready");
                tickAll(source, 4);
            };
            start();
            const game = () => room.clients.get(1)!.data.ttt as { s: string; t: number; g: { f: number } };
            expect(game().s).toBe("p");
            const first = game().g.f;
            firsts.push(first);
            expect(game().t).toBe(first === 0 ? 1 : 2);
            // 下满一行判胜，结束后重开。
            const x = game().t;
            const o = x === 1 ? 2 : 1;
            for (const [who, cell] of [[x, "cell0"], [o, "cell3"], [x, "cell1"], [o, "cell4"], [x, "cell2"]] as const) {
                runUi(who as number, source, cell as string);
                tickAll(source, 2);
            }
            expect(game().s).toBe("e");
            runUi(1, source, "restart");
            tickAll(source, 2);
            start();
            // 同一桌重开：先后手必须对调。
            expect(game().g.f).toBe(first === 0 ? 1 : 0);
            expect(game().t).toBe(first === 0 ? 2 : 1);
        }
        expect(new Set(firsts).size).toBe(2);
    }, 60000);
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
  if (id === "quit") Table.quit();
  if (id === "restart") Table.restart();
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

    // 客人点“离开”只退自己这一席：这一局算打断，桌子还在，座位空出来让别人重进。
    it("客人 quit 打断本局但不散桌，空位可再加入", () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"], [4, "丁"]]);
        tickAll(source, 1);
        runUi(1, source, "create");
        tickAll(source, 1);
        for (const member of [2, 3]) {
            runUi(member, source, "join");
            tickAll(source, 2);
        }
        for (const member of [1, 2, 3]) runUi(member, source, "ready");
        tickAll(source, 3);
        expect((room.clients.get(1)!.data.plus as { s: string }).s).toBe("p");
        runUi(3, source, "quit");
        tickAll(source, 3);
        // 走的人自己不再留着这一桌的存档。
        expect(room.clients.get(3)!.data.plus).toBeUndefined();
        // 桌子还在房主手里，没有散掉；本局按离开收尾。
        const host = room.clients.get(1)!.data.plus as { s: string; e: string; p: number[]; o: number[] };
        expect(host).toBeTruthy();
        expect(host.s).toBe("e");
        expect(host.e).toBe("leave");
        expect(host.o[2]).toBe(1);
        // 重开后走的人被请出座位，空位让别人占上。
        runUi(1, source, "restart");
        tickAll(source, 3);
        expect((room.clients.get(1)!.data.plus as { p: number[] }).p).not.toContain(3);
        runUi(4, source, "join");
        tickAll(source, 3);
        expect((room.clients.get(1)!.data.plus as { p: number[] }).p).toContain(4);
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

    // 列表节点个数固定、id 不随人变，后进来的人才显示得出来。
    it("玩家列表能列出两人以上", () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"], [4, "丁"]]);
        for (const member of [1, 2, 3, 4]) runUi(member, source, "enter");
        tickAll(source, 3);
        const seatText = (): string[] => {
            SOURCE = source;
            room.current = 1;
            const host = hostFor(1);
            host.snapshot.event = { ...host.snapshot.event, hook: "uiTree", time: room.now };
            const drawn = runScript("n1", source, undefined, "uiTree", host);
            if (!drawn.ok) throw new Error(drawn.error);
            const texts: string[] = [];
            const walk = (node: unknown): void => {
                const item = node as { id?: string; text?: string; hidden?: boolean; children?: unknown[] };
                if (!item || typeof item !== "object") return;
                if (item.id?.startsWith("seat") && item.id !== "seatNone" && !item.hidden && item.text) texts.push(item.text);
                for (const child of item.children ?? []) walk(child);
            };
            walk(drawn.value);
            return texts;
        };
        const rows = seatText();
        expect(rows).toHaveLength(4);
        for (const name of ["甲", "乙", "丙", "丁"]) {
            expect(rows.some((text) => text.includes(name))).toBe(true);
        }
    });

    it("点离开转为观战，之后可以再加入", () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        for (const member of [1, 2, 3]) runUi(member, source, "enter");
        tickAll(source, 2);
        expect(room.clients.get(3)!.data.dg).toBeTruthy();
        // 离开只退席，不关窗：自己的成员记录没了，但还在房间里看。
        runUi(3, source, "sit");
        tickAll(source, 2);
        expect(room.clients.get(3)!.data.dg).toBeUndefined();
        // 别人还在大厅里，桌子没散。
        expect(room.clients.get(1)!.data.dg).toBeTruthy();
        // 观战期间能再点加入。
        runUi(3, source, "enter");
        tickAll(source, 2);
        expect((room.clients.get(3)!.data.dg as { j: number }).j).toBe(1);
    });

    it("标签色是黑色的玩家在深色面板上仍看得见", () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        room.clients.get(2)!.labelColor = "Black";
        for (const member of [1, 2, 3]) runUi(member, source, "enter");
        tickAll(source, 3);
        SOURCE = source;
        room.current = 1;
        const host = hostFor(1);
        host.snapshot.event = { ...host.snapshot.event, hook: "uiTree", time: room.now };
        const drawn = runScript("n1", source, undefined, "uiTree", host);
        if (!drawn.ok) throw new Error(drawn.error);
        const rows: { text: string; color: string }[] = [];
        const walk = (node: unknown): void => {
            const item = node as { id?: string; text?: string; color?: string; hidden?: boolean; children?: unknown[] };
            if (!item || typeof item !== "object") return;
            if (item.id?.startsWith("seat") && item.id !== "seatNone" && !item.hidden && item.text) {
                rows.push({ text: item.text, color: item.color || "" });
            }
            for (const child of item.children ?? []) walk(child);
        };
        walk(drawn.value);
        const black = rows.find((row) => row.text.includes("乙"));
        expect(black).toBeTruthy();
        expect(black!.color.toLowerCase()).not.toBe("black");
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

    it("同一手出牌消息到两次，不判作弊", async () => {
        const source = `// @use table@1
// @use deck@1
function onTick() {
  Table.onTick();
  Cards.onTick();
  if (Table.isHost() && Table.view().stage === "p") Cards.deal({ deck: ["A","B","C","D","E","F"], hands: 2 });
  LSPlayer.setData("dbg", { mine: Cards.mine(), cheat: Cards.cheat(), dealer: Table.dealer() });
}
function onMessage(member, params) { Table.onMessage(member, params); Cards.onMessage(member, params); }
function onUi(id) {
  if (id === "create") Table.create();
  if (id === "join") Table.join(1);
  if (id === "ready") Table.ready();
  if (id === "play") { var mine = Cards.mine(); if (mine.length) Cards.play([mine[0]]); }
}
Cards.define({ secret: "host" });
Table.define({ key: "ddz", seats: { min: 3, max: 3 }, empty: function () { return {}; }, play: function (s) { return { ok: true, state: s }; } });
`;
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        await seatReady(source, [1, 2, 3]);
        let frames = 0;
        const info = (member: number) => room.clients.get(member)!.data.dbg as { mine: string[]; cheat: number | null; dealer: number };
        while (frames < 40 && ![1, 2, 3].every((member) => info(member)?.mine?.length === 2)) {
            runFrames(source, 1);
            frames += 1;
        }
        const dealer = info(1).dealer || 2;
        const player = [1, 2, 3].find((member) => member !== dealer)!;
        runUi(player, source, "play");
        runFrames(source, 4);
        expect(info(dealer).cheat).toBeNull();
        const played = info(player).mine;
        expect(played).toHaveLength(1);
        // 把刚才那手再交给发牌人一次。
        const card = /* 出掉的那张不在手里了，从公开记录取 */ (room.clients.get(player)!.data.ddzc as { p?: string[] } | undefined)?.p;
        expect(card && card.length).toBe(1);
        room.current = player;
        // 直接再走一遍发牌人的收牌入口。
        SOURCE = source;
        const host = hostFor(dealer);
        host.snapshot.event = { ...host.snapshot.event, hook: "onMessage", from: player, params: { k: "@dp", n: 1, cards: card }, node: "node", entity: "node", time: room.now };
        const again = runScript(`n${dealer}`, source, undefined, "onMessage", host, undefined, undefined, { from: player, params: { k: "@dp", n: 1, cards: card } });
        if (!again.ok) throw new Error(again.error);
        runFrames(source, 2);
        expect(info(dealer).cheat).toBeNull();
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
        // 发牌人是随机抽的，六人里两狼。次数少了偶尔会连着抽不到想要的那一方。
        for (let attempt = 0; attempt < 40; attempt++) {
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
    }, 120000);

    it("狼人当发牌人时两狼互认", async () => {
        await dealUntil(true);
    }, 120000);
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
        // 加密按真实时间推进，机器忙时帧数不固定，所以等发完而不是跑固定帧数。
        const dealt = () => [1, 2, 3].every((member) => (room.clients.get(member)!.data.dbg as { ready?: number } | undefined)?.ready === 1);
        for (let i = 0; i < 400 && !dealt(); i++) runFrames(source, 1);
        const hands = [1, 2, 3].map((member) => (room.clients.get(member)!.data.dbg as { mine: string[]; ready: number; all: unknown }));
        for (const hand of hands) {
            expect(hand.ready).toBe(1);
            expect(hand.mine).toHaveLength(3);
            expect(hand.all).toBeNull();
        }
        const all = hands.flatMap((hand) => hand.mine).sort();
        expect(all).toEqual(["C0", "C1", "C2", "C3", "C4", "C5", "C6", "C7", "C8"]);
        runUi(2, source, "play");
        const seen = () => ((room.clients.get(1)!.data.dbg as { shown?: string[] } | undefined)?.shown ?? []).length > 0;
        for (let i = 0; i < 200 && !seen(); i++) runFrames(source, 1);
        const shown = (room.clients.get(1)!.data.dbg as { shown: string[] }).shown;
        expect(shown).toHaveLength(1);
        const played = room.clients.get(2)!.big["@dp"];
        expect(played).toBeTruthy();
        const parsed = JSON.parse(played!) as { v: { k: string[] }[] };
        parsed.v[0]!.k[0] = parsed.v[0]!.k[0] === parsed.v[0]!.k[1] ? parsed.v[0]!.k[2]! : parsed.v[0]!.k[1]!;
        room.clients.get(2)!.big["@dp"] = JSON.stringify(parsed);
        const caught = () => (room.clients.get(1)!.data.dbg as { cheat?: number | null } | undefined)?.cheat != null;
        for (let i = 0; i < 200 && !caught(); i++) runFrames(source, 1);
        const cheat = (room.clients.get(1)!.data.dbg as { cheat: number | null }).cheat;
        expect(cheat).toBe(2);
        runUi(1, source, "peek");
        const secret = room.clients.get(1)!.data.secret;
        expect(secret === null || typeof secret === "string").toBe(true);
        expect(String(secret || "")).not.toMatch(/^[0-9]+$/);
    }, 20000);

    // 钥匙还没传齐时出的牌，公开的那份里会缺钥匙。缺钥匙是“还没好”，
    // 不是作弊：当成作弊的话正常出一张牌就会弹出牌作弊。
    it("公开的出牌缺钥匙时只等待，不判作弊", async () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        await seatReady(source, [1, 2, 3]);
        const dealt = () => [1, 2, 3].every((member) => (room.clients.get(member)!.data.dbg as { ready?: number } | undefined)?.ready === 1);
        for (let i = 0; i < 400 && !dealt(); i++) runFrames(source, 1);
        expect(dealt()).toBe(true);
        runUi(2, source, "play");
        const seen = () => ((room.clients.get(1)!.data.dbg as { shown?: string[] } | undefined)?.shown ?? []).length > 0;
        for (let i = 0; i < 200 && !seen(); i++) runFrames(source, 1);
        const played = room.clients.get(2)!.big["@dp"];
        const parsed = JSON.parse(played!) as { n: number; v: { i: number; c: string; k: string[] }[] };
        // 把其中一把钥匙清空，模拟出牌时还没拿到那个人公开的钥匙。
        parsed.v[0]!.k[2] = "";
        room.clients.get(2)!.big["@dp"] = JSON.stringify(parsed);
        // 让 1 号重新验这份出牌。
        const box = JSON.parse(String(room.clients.get(1)!.local["@dk"] ?? "{}")) as { seen?: Record<string, string> };
        box.seen = {};
        room.clients.get(1)!.local["@dk"] = JSON.stringify(box);
        runFrames(source, 60);
        expect((room.clients.get(1)!.data.dbg as { cheat: number | null }).cheat).toBeNull();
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
  if (id === "play") { var mine = Cards.mine(); if (mine.length) Cards.play([mine[0]]); }
}
Cards.define({ secret: "sealed" });
Table.define({ key: "ddz", seats: { min: 3, max: 3 }, empty: function () { return {}; }, play: function (s) { return { ok: true, state: s }; } });
`;
    type Info = { mine: string[]; ready: number; rest: string[]; cheat: number | null };
    const info = (member: number) => room.clients.get(member)!.data.dbg as Info;

    it("54 张三人各 17 张，底牌 3 张给房主", async () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        await seatReady(source, [1, 2, 3]);
        const t0 = Date.now();
        let frames = 0;
        while (frames < 400 && ![1, 2, 3].every((member) => info(member)?.ready === 1)) {
            runFrames(source, 1);
            frames += 1;
        }
        const total = bigWrites.reduce((sum, item) => sum + item.bytes, 0);
        const perKey: Record<string, { n: number; bytes: number }> = {};
        for (const item of bigWrites) {
            const slot = perKey[item.key] ?? { n: 0, bytes: 0 };
            slot.n += 1;
            slot.bytes += item.bytes;
            perKey[item.key] = slot;
        }
        console.info(`sealed 54 张：${frames} 帧，${Date.now() - t0}ms，最慢一拍 ${slowTick}ms，被打断 ${interrupts} 次`);
        console.info(`大数据写入 ${bigWrites.length} 次，合计 ${total} 字`, JSON.stringify(perKey));
        expect(frames).toBeLessThan(120);
        for (const member of [1, 2, 3]) {
            expect(info(member).ready).toBe(1);
            expect(info(member).mine).toHaveLength(17);
            expect(info(member).cheat).toBeNull();
        }
        runUi(1, source, "rest");
        // 亮底牌要排加密队列。机器一忙就慢，这里等到拿到为止，不按固定帧数。
        for (let i = 0; i < 600 && info(1).mine.length < 20; i++) runFrames(source, 1);
        expect(info(1).mine).toHaveLength(20);
        expect(info(2).rest).toHaveLength(3);
        expect(new Set([1, 2, 3].flatMap((member) => info(member).mine)).size).toBe(54);
    }, 60000);

    // 亮底牌和验别人出牌会同时抢加密队列（同时只跑两个任务）。
    it("亮底牌时出牌，双方都能走完", async () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        await seatReady(source, [1, 2, 3]);
        let frames = 0;
        while (frames < 400 && ![1, 2, 3].every((member) => info(member)?.ready === 1)) {
            runFrames(source, 1);
            frames += 1;
        }
        expect([1, 2, 3].every((member) => info(member).ready === 1)).toBe(true);
        // 同一拍里既要底牌又出牌，亮底牌和验牌两个任务一起排队。
        runUi(1, source, "rest");
        runUi(2, source, "play");
        for (let i = 0; i < 600 && info(1).mine.length < 20; i++) runFrames(source, 1);
        expect(info(1).mine).toHaveLength(20);
        expect(info(2).rest).toHaveLength(3);
        for (const member of [1, 2, 3]) {
            expect(info(member).cheat, `成员 ${member}`).toBeNull();
            // 卡住的人 ready 会掉回 0，界面上就既没提示也点不了出牌。
            expect(info(member).ready, `成员 ${member}`).toBe(1);
        }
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
        // rekey 等于先解 k1 再上 k3；open 一次解开 k2、k3 两把锁。
        const k3 = crypto.cryptoNewKey("a")!;
        const moved = wait(crypto.cryptoRekey("a", k1, k3, ab.slice(0, 5))) as string[];
        const manual = wait(crypto.cryptoLock("a", k3, wait(crypto.cryptoUnlock("a", k1, ab.slice(0, 5))) as string[]));
        expect(moved).toEqual(manual);
        const lists = moved.map(() => [k2, crypto.cryptoShare("a", k3)!]);
        expect(wait(crypto.cryptoOpen("a", lists, moved))).toEqual(pts.slice(0, 5));
        expect(crypto.cryptoOpen("a", [[k2]], moved)).toBeNull();
        expect(Date.now() - t0).toBeLessThan(15000);
        crypto.dropNodeCrypto("a");
    });
});

describe("斗地主牌型", () => {
    type Shape = { t: string; k: number; n: number } | null;
    type RulesApi = {
        deck: () => string[];
        parse: (cards: string[]) => Shape;
        beats: (next: Shape, last: Shape) => boolean;
    };
    function loadRules(): RulesApi {
        const source = ddzSource.replace(/^\/\/ @use.*$/gm, "");
        const Cards = { define() {}, giveRest() { return true; } };
        const Table = { define() {} };
        const Chips = { define() {} };
        return new Function("Cards", "Table", "Chips", `${source}\nreturn Rules;`)(Cards, Table, Chips) as RulesApi;
    }

    it("识别常见牌型，并判断能否压过", () => {
        const rules = loadRules();
        expect(rules.deck()).toHaveLength(54);
        expect(rules.parse(["3♠"])?.t).toBe("single");
        expect(rules.parse(["3♠", "3♥"])?.t).toBe("pair");
        expect(rules.parse(["4♠", "4♥", "4♣"])?.t).toBe("triple");
        expect(rules.parse(["5♠", "5♥", "5♣", "6♠"])?.t).toBe("triple1");
        expect(rules.parse(["5♠", "5♥", "5♣", "6♠", "6♥"])?.t).toBe("triple2");
        expect(rules.parse(["3♠", "4♠", "5♠", "6♠", "7♠"])?.t).toBe("straight");
        expect(rules.parse(["3♠", "4♠", "5♠", "6♠", "2♠"])).toBeNull();
        expect(rules.parse(["3♠", "3♥", "4♠", "4♥", "5♠", "5♥"])?.t).toBe("pairs");
        expect(rules.parse(["3♠", "3♥", "3♣", "4♠", "4♥", "4♣"])?.t).toBe("plane");
        expect(rules.parse(["3♠", "3♥", "3♣", "4♠", "4♥", "4♣", "5♠", "6♠"])?.t).toBe("plane1");
        expect(rules.parse(["3♠", "3♥", "3♣", "4♠", "4♥", "4♣", "5♠", "5♥", "6♠", "6♥"])?.t).toBe("plane2");
        expect(rules.parse(["7♠", "7♥", "7♣", "7♦"])?.t).toBe("bomb");
        expect(rules.parse(["7♠", "7♥", "7♣", "7♦", "3♠", "4♠"])?.t).toBe("four2");
        expect(rules.parse(["7♠", "7♥", "7♣", "7♦", "3♠", "3♥", "4♠", "4♥"])?.t).toBe("four4");
        expect(rules.parse(["小王", "大王"])?.t).toBe("rocket");
        expect(rules.parse(["3♠", "3♠"])).toBeNull();
        const rocket = rules.parse(["小王", "大王"]);
        const bomb = rules.parse(["9♠", "9♥", "9♣", "9♦"]);
        const pair = rules.parse(["8♠", "8♥"]);
        expect(rules.beats(rocket, bomb)).toBe(true);
        expect(rules.beats(bomb, pair)).toBe(true);
        expect(rules.beats(rules.parse(["9♠", "9♥"]), pair)).toBe(true);
        expect(rules.beats(pair, rules.parse(["9♠", "9♥"]))).toBe(false);
        expect(rules.beats(bomb, rules.parse(["10♠", "10♥", "10♣", "10♦"]))).toBe(false);
    });
});

describe("斗地主流程", () => {
    type HostGame = {
        s: string;
        t: number;
        w?: number[];
        g: { ph: string; lord: number; mul: number; first: number; cnt: Record<string, number>; score?: Record<string, number> | null; tag?: string };
    };
    const hostGame = () => room.clients.get(1)!.data.ddz as HostGame;

    it("发牌、叫抢、亮底牌后能出第一手", async () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        runUi(1, ddzSource, "create");
        runFrames(ddzSource, 2);
        runUi(2, ddzSource, "list0");
        runUi(2, ddzSource, "join");
        runUi(3, ddzSource, "list0");
        runUi(3, ddzSource, "join");
        runFrames(ddzSource, 2);
        for (const member of [1, 2, 3]) runUi(member, ddzSource, "ready");
        runFrames(ddzSource, 4);
        let frames = 0;
        while (frames < 200 && hostGame()?.g?.ph !== "bid") {
            runFrames(ddzSource, 1);
            frames += 1;
        }
        expect(hostGame().g.ph).toBe("bid");
        const first = hostGame().g.first;
        runUi(first, ddzSource, "bid");
        runFrames(ddzSource, 2);
        expect(hostGame().g.ph).toBe("rob");
        for (let i = 0; i < 3 && hostGame().g.ph === "rob"; i++) {
            runUi(hostGame().t, ddzSource, "norob");
            runFrames(ddzSource, 2);
        }
        frames = 0;
        while (frames < 80 && hostGame()?.g?.ph !== "play") {
            runFrames(ddzSource, 1);
            frames += 1;
        }
        expect(hostGame().g.ph).toBe("play");
        const lord = hostGame().g.lord;
        expect(lord).toBe(first);
        expect(hostGame().g.mul).toBe(1);
        runFrames(ddzSource, 4);
        expect(hostGame().g.cnt[String(lord)]).toBe(20);
        const farmers = [1, 2, 3].filter((member) => member !== lord);
        expect(hostGame().g.cnt[String(farmers[0])]).toBe(17);
        expect(hostGame().g.cnt[String(farmers[1])]).toBe(17);
        runUi(lord, ddzSource, "h16");
        runUi(lord, ddzSource, "play");
        runFrames(ddzSource, 6);
        expect(hostGame().g.cnt[String(lord)]).toBe(19);
    }, 60000);

    it("第二局重新发牌后能叫地主", async () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        runUi(1, ddzSource, "create");
        runFrames(ddzSource, 2);
        runUi(2, ddzSource, "list0");
        runUi(2, ddzSource, "join");
        runUi(3, ddzSource, "list0");
        runUi(3, ddzSource, "join");
        runFrames(ddzSource, 2);
        const start = () => {
            for (const member of [1, 2, 3]) runUi(member, ddzSource, "ready");
            runFrames(ddzSource, 4);
        };
        const waitPhase = (ph: string, limit: number) => {
            let frames = 0;
            while (frames < limit && hostGame()?.g?.ph !== ph) {
                runFrames(ddzSource, 1);
                frames += 1;
            }
            expect(hostGame().g.ph).toBe(ph);
        };
        start();
        waitPhase("bid", 200);
        // 第一局直接流局，省得把牌打完。
        for (let i = 0; i < 3 && hostGame().g.ph === "bid"; i++) {
            runUi(hostGame().t, ddzSource, "nobid");
            runFrames(ddzSource, 2);
        }
        expect(hostGame().s).toBe("e");
        // 流局也要在公屏说一句，并且不冒充有人获胜。
        expect(said.some((text) => text.includes("斗地主流局"))).toBe(true);
        expect(said.some((text) => text.includes("获胜"))).toBe(false);
        runUi(1, ddzSource, "restart");
        runFrames(ddzSource, 4);
        start();
        waitPhase("bid", 200);
        const first = hostGame().g.first;
        runUi(first, ddzSource, "bid");
        runFrames(ddzSource, 2);
        expect(hostGame().g.ph).toBe("rob");
        expect(hostGame().g.lord).toBe(0);
    }, 90000);

    it("首引超时后轮到下一家，局面不卡住", async () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        runUi(1, ddzSource, "create");
        runFrames(ddzSource, 2);
        runUi(2, ddzSource, "list0");
        runUi(2, ddzSource, "join");
        runUi(3, ddzSource, "list0");
        runUi(3, ddzSource, "join");
        runFrames(ddzSource, 2);
        for (const member of [1, 2, 3]) runUi(member, ddzSource, "ready");
        runFrames(ddzSource, 4);
        const waitPhase = (ph: string, limit: number) => {
            let frames = 0;
            while (frames < limit && hostGame()?.g?.ph !== ph) {
                runFrames(ddzSource, 1);
                frames += 1;
            }
            expect(hostGame().g.ph).toBe(ph);
        };
        waitPhase("bid", 200);
        runUi(hostGame().g.first, ddzSource, "bid");
        runFrames(ddzSource, 2);
        for (let i = 0; i < 3 && hostGame().g.ph === "rob"; i++) {
            runUi(hostGame().t, ddzSource, "norob");
            runFrames(ddzSource, 2);
        }
        waitPhase("play", 80);
        const lord = hostGame().g.lord;
        expect(hostGame().t).toBe(lord);
        // 首引的人一直不出牌：超时后要换下一家首引，而不是把倒计时原地重开。
        room.now += 31000;
        runFrames(ddzSource, 4);
        expect(hostGame().g.ph).toBe("play");
        const second = hostGame().t;
        expect(second).not.toBe(lord);
        expect([1, 2, 3]).toContain(second);
        // 再超时一次仍然继续往下走。
        room.now += 31000;
        runFrames(ddzSource, 4);
        expect(hostGame().s).toBe("p");
        expect(hostGame().t).not.toBe(second);
        // 换手之后这一家能正常出牌。
        const now = hostGame().t;
        runUi(now, ddzSource, "h16");
        runUi(now, ddzSource, "play");
        runFrames(ddzSource, 6);
        expect(hostGame().g.cnt[String(now)]).toBe(now === lord ? 19 : 16);
    }, 90000);

    it("打完一局后播报赢家并留下结算", async () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        runUi(1, ddzSource, "create");
        runFrames(ddzSource, 2);
        for (const member of [2, 3]) {
            runUi(member, ddzSource, "list0");
            runUi(member, ddzSource, "join");
        }
        runFrames(ddzSource, 2);
        for (const member of [1, 2, 3]) runUi(member, ddzSource, "ready");
        runFrames(ddzSource, 4);
        let frames = 0;
        while (frames < 200 && hostGame()?.g?.ph !== "bid") {
            runFrames(ddzSource, 1);
            frames += 1;
        }
        runUi(hostGame().g.first, ddzSource, "bid");
        runFrames(ddzSource, 2);
        for (let i = 0; i < 3 && hostGame().g.ph === "rob"; i++) {
            runUi(hostGame().t, ddzSource, "norob");
            runFrames(ddzSource, 2);
        }
        frames = 0;
        while (frames < 80 && hostGame()?.g?.ph !== "play") {
            runFrames(ddzSource, 1);
            frames += 1;
        }
        expect(hostGame().g.ph).toBe("play");
        // 一直单张跟牌直到有人出完。手牌 17 到 20 张，最小的一张在最后一格，
        // 按张数算出它的下标；压不过就推倒计时让超时把轮次交出去。
        for (let step = 0; step < 400 && hostGame().s === "p"; step++) {
            const turn = hostGame().t;
            const before = hostGame().g.cnt[String(turn)] ?? 0;
            runUi(turn, ddzSource, `h${Math.max(0, before - 1)}`);
            runUi(turn, ddzSource, "play");
            runFrames(ddzSource, 3);
            if (hostGame().s !== "p") break;
            if (hostGame().t === turn && (hostGame().g.cnt[String(turn)] ?? 0) === before) {
                room.now += 31000;
                runFrames(ddzSource, 3);
            }
        }
        expect(hostGame().s).toBe("e");
        const winners = hostGame().w ?? [];
        expect(winners.length).toBeGreaterThan(0);
        // 结算留在局面里，结束画面据此列名次；加减分之和为零。
        const score = hostGame().g.score ?? {};
        expect(Object.keys(score)).toHaveLength(3);
        expect(Object.values(score).reduce((sum, value) => sum + value, 0)).toBe(0);
        for (const member of winners) expect(score[String(member)]).toBeGreaterThan(0);
        // 公屏播报带上阵营和所有赢家的名字。
        const ended = said.filter((text) => text.includes("获胜"));
        expect(ended).toHaveLength(1);
        const side = winners.includes(hostGame().g.lord) ? "地主" : "农民";
        expect(ended[0]).toContain(`斗地主中 ${side} `);
        for (const member of winners) expect(ended[0]).toContain(room.clients.get(member)!.name);
    }, 120000);

    it("过牌后再轮到自己仍能操作", async () => {
        resetRoom([[1, "甲"], [2, "乙"], [3, "丙"]]);
        runUi(1, ddzSource, "create");
        runFrames(ddzSource, 2);
        runUi(2, ddzSource, "list0");
        runUi(2, ddzSource, "join");
        runUi(3, ddzSource, "list0");
        runUi(3, ddzSource, "join");
        runFrames(ddzSource, 2);
        for (const member of [1, 2, 3]) runUi(member, ddzSource, "ready");
        runFrames(ddzSource, 4);
        let frames = 0;
        while (frames < 200 && hostGame()?.g?.ph !== "bid") {
            runFrames(ddzSource, 1);
            frames += 1;
        }
        runUi(hostGame().g.first, ddzSource, "bid");
        runFrames(ddzSource, 2);
        for (let i = 0; i < 3 && hostGame().g.ph === "rob"; i++) {
            runUi(hostGame().t, ddzSource, "norob");
            runFrames(ddzSource, 2);
        }
        frames = 0;
        while (frames < 80 && hostGame()?.g?.ph !== "play") {
            runFrames(ddzSource, 1);
            frames += 1;
        }
        const lord = hostGame().g.lord;
        const order = [1, 2, 3];
        const next = (member: number) => order[(order.indexOf(member) + 1) % 3]!;
        const playLow = (member: number) => {
            const left = hostGame().g.cnt[String(member)] ?? 0;
            runUi(member, ddzSource, `h${Math.max(0, left - 1)}`);
            runUi(member, ddzSource, "play");
            runFrames(ddzSource, 4);
        };
        playLow(lord);
        expect(hostGame().t).toBe(next(lord));
        const farmer = hostGame().t;
        runUi(farmer, ddzSource, "pass");
        runFrames(ddzSource, 4);
        expect(hostGame().t).toBe(next(farmer));
        runUi(hostGame().t, ddzSource, "pass");
        runFrames(ddzSource, 4);
        // 两家都过，又回到地主。地主再出一张，刚才过牌的人重新轮到。
        expect(hostGame().t).toBe(lord);
        playLow(lord);
        expect(hostGame().t).toBe(farmer);
        const before = hostGame().g.cnt[String(farmer)];
        runUi(farmer, ddzSource, "pass");
        runFrames(ddzSource, 4);
        // 卡住的话这次过牌发不出去，轮次停在他身上。
        expect(hostGame().t).not.toBe(farmer);
        expect(hostGame().g.cnt[String(farmer)]).toBe(before);
    }, 90000);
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

    it("作画和公布都能表态，同一轮只能发一次", () => {
        resetRoom([[1, "甲"], [2, "乙"]]);
        runUi(1, drawSource, "enter");
        runUi(2, drawSource, "enter");
        tickAll(drawSource, 2);
        runUi(1, drawSource, "ready");
        runUi(2, drawSource, "ready");
        tickAll(drawSource, 4);
        const host = () => room.clients.get(1)!.data.dgh as { s: string; ph: string; d: number };
        expect(host().ph).toBe("d");
        const guesser = (room.clients.get(1)!.data.dgh as { d?: number }).d === 1 ? 2 : 1;
        runUi(guesser, drawSource, "doubt");
        tickAll(drawSource, 2);
        expect(said.some((line) => line.includes("表示疑惑"))).toBe(true);
        runUi(guesser, drawSource, "like");
        tickAll(drawSource, 2);
        expect(said.filter((line) => line.includes("点了一个赞") || line.includes("表示疑惑")).length).toBe(1);
        room.now += 91000;
        tickAll(drawSource, 4);
        expect(host().ph).toBe("v");
        runUi(guesser, drawSource, "dislike");
        tickAll(drawSource, 2);
        expect(said.some((line) => line.includes("点了一个踩"))).toBe(false);
    }, 30000);

    it("公布答案按时长参数结束，不沿用作画剩余时间", () => {
        resetRoom([[1, "甲"], [2, "乙"]]);
        runUi(1, drawSource, "enter");
        runUi(2, drawSource, "enter");
        tickAll(drawSource, 2);
        runUi(1, drawSource, "ready");
        runUi(2, drawSource, "ready");
        tickAll(drawSource, 4);
        const host = () => room.clients.get(1)!.data.dgh as { s: string; ph: string; left: number };
        expect(host().s).toBe("p");
        expect(host().ph).toBe("d");
        // 作画默认 90 秒。到点后应进入公布，并且公布只持续参数里的 10 秒。
        room.now += 91000;
        tickAll(drawSource, 4);
        expect(host().ph).toBe("v");
        expect(host().left).toBeGreaterThan(8000);
        expect(host().left).toBeLessThanOrEqual(10000);
        room.now += 11000;
        tickAll(drawSource, 4);
        expect(host().ph).not.toBe("v");
    });

    // 房主按会员号最小选。局中来了个号更小的人会顶替房主，
    // 而截止时刻只存在原房主本机，新房主不补上就会卡住整个阶段。
    it("局中加入会员号更小的玩家，阶段仍会推进", () => {
        resetRoom([[2, "乙"], [3, "丙"], [1, "甲"]]);
        // 先让乙和丙开局，甲还没加入。
        runUi(2, drawSource, "enter");
        runUi(3, drawSource, "enter");
        tickAll(drawSource, 2);
        runUi(2, drawSource, "ready");
        runUi(3, drawSource, "ready");
        tickAll(drawSource, 4);
        const host = () => room.clients.get(2)!.data.dgh as { s: string; ph: string; left: number };
        expect(host().s).toBe("p");
        expect(host().ph).toBe("d");
        // 甲中途加入，会员号最小，但局中不该换房主，对局仍在乙手里。
        runUi(1, drawSource, "enter");
        tickAll(drawSource, 3);
        expect(room.clients.get(1)!.data.dgh).toBeUndefined();
        expect(host().s).toBe("p");
        expect((host() as unknown as { p: number[] }).p).toContain(1);
        // 作画时限到点后要进入公布，而不是停在作画。
        room.now += 91000;
        tickAll(drawSource, 4);
        expect(host().ph).toBe("v");
    });
});

describe("谁是卧底", () => {
    interface UcBox {
        rl?: Record<string, string>;
        sp?: number;
        od?: number[];
        out?: number[];
        said?: string[];
        vt?: Record<string, number>;
        rd?: number;
        rb?: number;
        rg?: number;
        win?: string;
        dead?: number;
        pk?: number[] | null;
        idle?: Record<string, number>;
        cw?: string;
        sw?: string;
        rs?: string;
    }
    interface UcGame {
        s: string;
        ph: string;
        p: number[];
        x?: UcBox;
    }
    const ucHost = () => room.clients.get(1)!.data.uch as UcGame | undefined;

    /** 开一局并让所有人准备。倒计时结束才发词，发词分帧进行。 */
    function startGame(members: number[]): void {
        resetRoom(members.map((m) => [m, "P" + m] as [number, string]));
        for (const m of members) runUi(m, ucSource, "enter");
        tickAll(ucSource, 2);
        for (const m of members) runUi(m, ucSource, "ready");
        tickAll(ucSource, 3);
        room.now += 11000;
        tickAll(ucSource, 12);
    }

    it("按比例分角色，平民始终多于卧底", () => {
        for (const total of [3, 5, 8, 12, 20]) {
            const members = [];
            for (let i = 1; i <= total; i++) members.push(i);
            startGame(members);
            // 身份表只在房主本机，公开数据里查不到。
            const map = room.clients.get(1)!.local.ucRoles as Record<string, string>;
            const roles = Object.values(map ?? {});
            expect(roles, `${total} 人`).toHaveLength(total);
            const spy = roles.filter((r) => r === "spy").length;
            const civ = roles.filter((r) => r === "civ").length;
            expect(spy, `${total} 人卧底数`).toBe(Math.max(1, Math.floor(total / 4)));
            expect(civ, `${total} 人平民数`).toBeGreaterThan(spy);
        }
    }, 60000);

    it("词只存在本人本机，公开数据里没有词", () => {
        startGame([1, 2, 3, 4, 5]);
        const words = new Set<string>();
        for (const m of [1, 2, 3, 4, 5]) {
            const word = room.clients.get(m)!.local.ucWord;
            if (typeof word === "string" && word) words.add(word);
        }
        expect(words.size).toBeGreaterThan(0);
        const open = JSON.stringify(room.clients.get(1)!.data);
        for (const word of words) expect(open).not.toContain(word);
    }, 30000);

    it("开局第一个发言的人不是白板", () => {
        for (let run = 0; run < 6; run++) {
            startGame([1, 2, 3, 4, 5, 6]);
            const box = ucHost()?.x ?? {};
            const first = (box.od ?? [])[0];
            expect(first).toBeTruthy();
            const map = room.clients.get(1)!.local.ucRoles as Record<string, string>;
            expect((map ?? {})[String(first)]).not.toBe("blank");
        }
    }, 60000);

    it("非发言人提交被丢弃，轮到的人能发言并转播公屏", () => {
        startGame([1, 2, 3, 4, 5]);
        const speaker = ucHost()!.x!.sp!;
        const other = [1, 2, 3, 4, 5].find((m) => m !== speaker)!;
        runUi(other, ucSource, "draft", "我先说");
        runUi(other, ucSource, "send");
        tickAll(ucSource, 2);
        expect(ucHost()!.x!.said ?? []).toHaveLength(0);
        expect(ucHost()!.x!.sp).toBe(speaker);
        runUi(speaker, ucSource, "draft", "是一种饮料");
        runUi(speaker, ucSource, "send");
        tickAll(ucSource, 3);
        expect(ucHost()!.x!.said ?? []).toHaveLength(1);
        expect(said.some((t) => t.includes("是一种饮料"))).toBe(true);
    }, 30000);

    it("发言发出后立刻锁住，连点不会再记一句", () => {
        startGame([1, 2, 3, 4, 5]);
        if (ucHost()!.x!.sp === 1) speakUntil(1);
        const speaker = ucHost()!.x!.sp!;
        expect(speaker).not.toBe(1);
        runUi(speaker, ucSource, "draft", "第一句描述");
        runUi(speaker, ucSource, "send");
        expect(room.clients.get(speaker)!.local.ucDraft).toBeFalsy();
        expect(findNode(ucTree(speaker), "draft")?.value ?? "").toBe("");
        expect(findNode(ucTree(speaker), "send")?.disabled).toBe(true);
        // 输入框若把旧句子写回来，也不能再记一句。
        runUi(speaker, ucSource, "draft", "第一句描述");
        runUi(speaker, ucSource, "send");
        tickAll(ucSource, 3);
        expect((ucHost()!.x!.said ?? []).filter((line) => String(line).includes("第一句描述"))).toHaveLength(1);
        expect(room.clients.get(speaker)!.local.ucDraft).toBeFalsy();
    }, 30000);

    it("第二局开始时清掉上一局留下的输入", () => {
        startGame([1, 2, 3]);
        const speaker = ucHost()!.x!.sp!;
        runUi(speaker, ucSource, "draft", "上一局留下的句子");
        const spy = Number(Object.keys(roleMap()).find((id) => roleMap()[id] === "spy"));
        speakAll([1, 2, 3]);
        for (const m of [1, 2, 3]) {
            if (m === spy) continue;
            runUi(m, ucSource, "vt" + spy);
            tickAll(ucSource, 1);
        }
        runUi(spy, ucSource, "vt" + (spy === 1 ? 2 : 1));
        tickAll(ucSource, 4);
        room.now += 9000;
        tickAll(ucSource, 6);
        expect(ucHost()!.s).toBe("l");
        for (const m of [1, 2, 3]) runUi(m, ucSource, "lobby");
        tickAll(ucSource, 2);
        expect(room.clients.get(speaker)!.local.ucDraft).toBeFalsy();
        expect(findNode(ucTree(speaker), "draft")?.value ?? "").toBe("");
        for (const m of [1, 2, 3]) runUi(m, ucSource, "ready");
        tickAll(ucSource, 3);
        room.now += 11000;
        tickAll(ucSource, 12);
        expect(ucHost()!.s).toBe("p");
        expect(room.clients.get(speaker)!.local.ucDraft).toBeFalsy();
        expect(findNode(ucTree(speaker), "draft")?.value ?? "").toBe("");
    }, 30000);

    it("发言里带自己的词会被退回，不进发言册也不上公屏", () => {
        startGame([1, 2, 3, 4, 5]);
        const speaker = ucHost()!.x!.sp!;
        const word = String(room.clients.get(speaker)!.local.ucWord ?? "");
        expect(word).toBeTruthy();
        const before = said.length;
        runUi(speaker, ucSource, "draft", "我的词就是" + word);
        runUi(speaker, ucSource, "send");
        tickAll(ucSource, 2);
        console.info("note:", room.clients.get(speaker)!.local.ucNote, "draft:", room.clients.get(speaker)!.local.ucDraft, "said:", ucHost()?.x?.said);
        expect(ucHost()!.x!.said ?? []).toHaveLength(0);
        expect(said.length).toBe(before);
        expect(String(room.clients.get(speaker)!.local.ucNote ?? "")).toContain("自己的词");
    }, 30000);

    /** 房主本机的身份表。公开数据里没有它。 */
    const roleMap = () => (room.clients.get(1)!.local.ucRoles ?? {}) as Record<string, string>;

    /** 让前 n 位依次说完，把麦交到第 n+1 位手上。 */
    function speakUntil(n: number): void {
        for (let i = 0; i < n; i++) {
            const speaker = ucHost()?.x?.sp;
            if (!speaker) return;
            runUi(speaker, ucSource, "draft", "描述" + i);
            runUi(speaker, ucSource, "send");
            tickAll(ucSource, 2);
        }
    }

    /** 轮流说完一圈，让局面进入投票阶段。 */
    function speakAll(members: number[]): void {
        for (let i = 0; i < members.length + 2; i++) {
            const host = ucHost();
            if (!host || host.ph !== "d") break;
            const speaker = host.x?.sp;
            if (!speaker) break;
            runUi(speaker, ucSource, "draft", "描述" + i);
            runUi(speaker, ucSource, "send");
            tickAll(ucSource, 3);
        }
    }

    it("全员投同一人则该人出局并公屏播报", () => {
        startGame([1, 2, 3, 4, 5]);
        speakAll([1, 2, 3, 4, 5]);
        expect(ucHost()!.ph).toBe("v");
        const target = [1, 2, 3, 4, 5].find((m) => roleMap()[String(m)] !== "spy")!;
        const other = [1, 2, 3, 4, 5].find((m) => m !== target)!;
        for (const m of [1, 2, 3, 4, 5]) {
            const pick = m === target ? other : target;
            runUi(m, ucSource, "vt" + pick);
            tickAll(ucSource, 1);
        }
        tickAll(ucSource, 4);
        expect(ucHost()!.ph).toBe("t");
        room.now += 9000;
        tickAll(ucSource, 4);
        expect(ucHost()!.x!.out ?? []).toContain(target);
        expect(said.some((t) => t.includes("被投出"))).toBe(true);
    }, 30000);

    // 还没轮到的人也能先打草稿，但点发送不算数。
    it("未轮到的人可以预输入，发送不生效", () => {
        startGame([1, 2, 3, 4, 5]);
        const order = ucHost()!.x!.od!;
        const later = order[2]!;
        expect(later).not.toBe(ucHost()!.x!.sp);
        runUi(later, ucSource, "draft", "先想好的描述");
        expect(room.clients.get(later)!.local.ucDraft).toBe("先想好的描述");
        const before = (ucHost()!.x!.said ?? []).length;
        runUi(later, ucSource, "send");
        tickAll(ucSource, 3);
        // 发言册没变，草稿也还留着，轮到他时可以直接发。
        expect(ucHost()!.x!.said ?? []).toHaveLength(before);
        expect(room.clients.get(later)!.local.ucDraft).toBe("先想好的描述");
    }, 30000);

    // 正在发言的人离房：轮次要让给下一位，不能卡在他身上。
    it("发言人离房后轮次让给下一位", () => {
        startGame([1, 2, 3, 4, 5]);
        // 让一个不是房主的人去发言，再把他断线。房主自己掉线是另一回事。
        speakUntil(ucHost()!.x!.od![0] !== 1 ? 0 : 1);
        const speaker = ucHost()!.x!.sp!;
        expect(speaker).not.toBe(1);
        room.clients.get(speaker)!.online = false;
        tickAll(ucSource, 6);
        const box = ucHost()!.x!;
        expect(box.od ?? []).not.toContain(speaker);
        if (ucHost()!.s === "p") {
            expect(box.sp).not.toBe(speaker);
            expect(box.sp).toBeTruthy();
        }
    }, 30000);

    // 投票阶段有人离房后，剩下的人其实已投齐，应立刻唱票而不是空等超时。
    it("投票中有人离房，余下已投齐则立刻唱票", () => {
        startGame([1, 2, 3, 4, 5]);
        speakAll([1, 2, 3, 4, 5]);
        expect(ucHost()!.ph).toBe("v");
        const target = [1, 2, 3, 5].find((m) => roleMap()[String(m)] !== "spy")!;
        const other = target === 1 ? 2 : 1;
        // 除 4 号外都投平民，4 号离房后余下的人其实已投齐。
        for (const m of [1, 2, 3, 5]) {
            if (m === 4) continue;
            runUi(m, ucSource, "vt" + (m === target ? other : target));
            tickAll(ucSource, 1);
        }
        expect(ucHost()!.ph).toBe("v");
        room.clients.get(4)!.online = false;
        tickAll(ucSource, 6);
        expect(ucHost()!.ph).toBe("t");
        room.now += 9000;
        tickAll(ucSource, 4);
        // 若离房的正好是唯一卧底，本局会直接结束并回到大厅。
        if (ucHost()!.s === "p") expect(ucHost()!.x!.out ?? []).toContain(target);
        else expect(said.some((t) => t.includes("被投出") || t.includes("获胜"))).toBe(true);
    }, 30000);

    // 第二轮不能重新发词：重发会把所有人的身份和词换掉。
    it("进入第二轮后词和身份不变", () => {
        startGame([1, 2, 3, 4, 5, 6]);
        const before = roleMap();
        const words = new Map<number, unknown>();
        for (const m of [1, 2, 3, 4, 5, 6]) words.set(m, room.clients.get(m)!.local.ucWord);
        // 说完一圈、投票出局一人，进入第二轮。
        speakAll([1, 2, 3, 4, 5, 6]);
        const target = ucHost()!.x!.od![0]!;
        for (const m of [1, 2, 3, 4, 5, 6]) {
            if (m === target) continue;
            runUi(m, ucSource, "vt" + target);
            tickAll(ucSource, 1);
        }
        runUi(target, ucSource, "vt" + (target === 1 ? 2 : 1));
        tickAll(ucSource, 4);
        expect(ucHost()!.ph).toBe("t");
        room.now += 9000;
        tickAll(ucSource, 4);
        expect(roleMap()).toEqual(before);
        for (const m of [1, 2, 3, 4, 5, 6]) {
            expect(room.clients.get(m)!.local.ucWord, `成员 ${m}`).toBe(words.get(m));
        }
    }, 30000);

    /** 进大厅但不准备，方便先投房规。 */
    function enterLobby(members: number[]): void {
        resetRoom(members.map((m) => [m, "P" + m] as [number, string]));
        for (const m of members) runUi(m, ucSource, "enter");
        tickAll(ucSource, 2);
    }

    /** 全员准备并等到发词结束。 */
    function readyAndDeal(members: number[]): void {
        for (const m of members) runUi(m, ucSource, "ready");
        tickAll(ucSource, 3);
        room.now += 11000;
        tickAll(ucSource, 12);
    }

    function ucTree(member: number): unknown {
        SOURCE = ucSource;
        room.current = member;
        const host = hostFor(member);
        host.snapshot.event = { ...host.snapshot.event, hook: "uiTree", time: room.now };
        const drawn = runScript(`n${member}`, ucSource, undefined, "uiTree", host);
        if (!drawn.ok) throw new Error(drawn.error);
        return drawn.value;
    }

    function findNode(tree: unknown, id: string): { label?: string; text?: string; value?: string; color?: string; disabled?: boolean; hidden?: boolean; pack?: string } | null {
        const walk = (node: unknown): { label?: string; text?: string; value?: string; color?: string; disabled?: boolean; hidden?: boolean; pack?: string } | null => {
            const item = node as { id?: string; label?: string; text?: string; value?: string; color?: string; disabled?: boolean; hidden?: boolean; pack?: string; children?: unknown[] };
            if (!item || typeof item !== "object") return null;
            if (item.id === id) return item;
            for (const child of item.children ?? []) {
                const hit = walk(child);
                if (hit) return hit;
            }
            return null;
        };
        return walk(tree);
    }

    function findParent(tree: unknown, id: string): { pack?: string; children?: unknown[] } | null {
        const walk = (node: unknown): { pack?: string; children?: unknown[] } | null => {
            const item = node as { id?: string; pack?: string; children?: unknown[] };
            if (!item || typeof item !== "object") return null;
            for (const child of item.children ?? []) {
                const row = child as { id?: string };
                if (row && row.id === id) return item;
                const hit = walk(child);
                if (hit) return hit;
            }
            return null;
        };
        return walk(tree);
    }

    it("非房主也能投房规，票写在自己的成员记录里", () => {
        enterLobby([1, 2, 3, 4]);
        runUi(2, ucSource, "blank");
        tickAll(ucSource, 2);
        expect((room.clients.get(2)!.data.uc as { rb?: number }).rb).toBe(1);
        expect((room.clients.get(1)!.data.uc as { rb?: number }).rb ?? 0).toBe(0);
        runUi(2, ucSource, "blank");
        tickAll(ucSource, 2);
        expect((room.clients.get(2)!.data.uc as { rb?: number }).rb).toBe(0);
    }, 30000);

    it("半数票不够，开局白板关闭", () => {
        const members = [1, 2, 3, 4];
        enterLobby(members);
        runUi(1, ucSource, "blank");
        runUi(2, ucSource, "blank");
        tickAll(ucSource, 2);
        readyAndDeal(members);
        expect(ucHost()!.x!.rb).toBe(0);
        const roles = Object.values(roleMap());
        expect(roles).toHaveLength(4);
        expect(roles).not.toContain("blank");
    }, 30000);

    it("过半票开局启用白板", () => {
        const members = [1, 2, 3, 4];
        enterLobby(members);
        runUi(1, ucSource, "blank");
        runUi(2, ucSource, "blank");
        runUi(3, ucSource, "blank");
        tickAll(ucSource, 2);
        readyAndDeal(members);
        expect(ucHost()!.x!.rb).toBe(1);
        expect(Object.values(roleMap())).toContain("blank");
    }, 30000);

    it("白板出局后输入猜词能提交，不会提示先写词", () => {
        const members = [1, 2, 3, 4];
        enterLobby(members);
        for (const m of members) {
            runUi(m, ucSource, "blank");
            runUi(m, ucSource, "guessRule");
        }
        tickAll(ucSource, 2);
        readyAndDeal(members);
        const blank = Number(Object.keys(roleMap()).find((id) => roleMap()[id] === "blank"));
        expect(blank).toBeTruthy();
        speakAll(members);
        for (const m of members) {
            if (m === blank) continue;
            runUi(m, ucSource, "vt" + blank);
            tickAll(ucSource, 1);
        }
        runUi(blank, ucSource, "vt" + (blank === 1 ? 2 : 1));
        tickAll(ucSource, 4);
        expect(ucHost()!.ph).toBe("t");
        room.now += 9000;
        tickAll(ucSource, 6);
        expect(ucHost()!.ph).toBe("g");
        const pair = room.clients.get(1)!.local.ucPair as { c?: string };
        runUi(blank, ucSource, "guessDraft", String(pair.c || ""));
        expect(room.clients.get(blank)!.local.ucGuessDraft).toBe(pair.c);
        runUi(blank, ucSource, "guess");
        tickAll(ucSource, 4);
        expect(String(room.clients.get(blank)!.local.ucNote ?? "")).not.toContain("先写下");
        expect(ucHost()!.s).toBe("l");
    }, 30000);

    it("白板过半但翻盘未过半，开局关掉猜词", () => {
        const members = [1, 2, 3, 4];
        enterLobby(members);
        for (const m of [1, 2, 3]) runUi(m, ucSource, "blank");
        runUi(1, ucSource, "guessRule");
        runUi(2, ucSource, "guessRule");
        tickAll(ucSource, 2);
        readyAndDeal(members);
        expect(ucHost()!.x!.rb).toBe(1);
        expect(ucHost()!.x!.rg).toBe(0);
    }, 30000);

    it("大厅房规按钮显示票数，观战不能投", () => {
        enterLobby([1, 2, 3, 4]);
        runUi(1, ucSource, "blank");
        runUi(2, ucSource, "blank");
        tickAll(ucSource, 2);
        const hostBtn = findNode(ucTree(1), "blank");
        expect(hostBtn?.label).toBe("已投 2/4");
        expect(hostBtn?.disabled).toBe(false);
        expect(findNode(ucTree(1), "ruleBlank")?.text).toContain("白板：");
        const guestBtn = findNode(ucTree(3), "blank");
        expect(guestBtn?.label).toBe("投票 2/4");
        // 5 号还没加入，只能看票，不能投。
        addClient(5, "P5");
        tickAll(ucSource, 2);
        const watchBtn = findNode(ucTree(5), "blank");
        expect(watchBtn?.disabled).toBe(true);
        expect(watchBtn?.label).toBe("加入后投票");
        runUi(5, ucSource, "blank");
        tickAll(ucSource, 2);
        expect((room.clients.get(5)!.data.uc as { rb?: number } | undefined)?.rb ?? 0).toBe(0);
        expect(findNode(ucTree(1), "blank")?.label).toBe("已投 2/4");
        runUi(5, ucSource, "enter");
        tickAll(ucSource, 2);
        expect(findNode(ucTree(5), "blank")?.disabled).toBe(false);
        expect(findNode(ucTree(5), "blank")?.label).toBe("投票 2/5");
    }, 30000);

    it("投票按钮按会员号投票，点自己以外的人能记上票", () => {
        startGame([1, 2, 3, 4, 5]);
        speakAll([1, 2, 3, 4, 5]);
        expect(ucHost()!.ph).toBe("v");
        const tree = ucTree(1);
        const target = 2;
        const btn = findNode(tree, "vt" + target);
        expect(btn).toBeTruthy();
        expect(btn?.hidden).toBeFalsy();
        expect(findNode(tree, "vt1")?.hidden).toBe(true);
        runUi(1, ucSource, "vt" + target);
        tickAll(ucSource, 3);
        expect(ucHost()!.x!.vt?.[1] ?? ucHost()!.x!.vt?.["1"]).toBe(target);
    }, 30000);

    it("公屏播角色发言、投票结果、比赛结果和表态", () => {
        startGame([1, 2, 3]);
        expect(said.some((line) => line.includes("轮开始") || line.includes("开始投票"))).toBe(false);
        const speaker = ucHost()!.x!.sp!;
        runUi(speaker, ucSource, "draft", "是一种饮料");
        runUi(speaker, ucSource, "send");
        tickAll(ucSource, 3);
        expect(said.some((line) => line.includes("是一种饮料"))).toBe(true);
        runUi(2, ucSource, "doubt");
        tickAll(ucSource, 2);
        expect(said.some((line) => line.includes("表示疑惑"))).toBe(true);
        runUi(2, ucSource, "like");
        tickAll(ucSource, 2);
        expect(said.some((line) => line.includes("点了一个赞"))).toBe(false);
        speakAll([1, 2, 3]);
        const spy = Number(Object.keys(roleMap()).find((id) => roleMap()[id] === "spy"));
        for (const m of [1, 2, 3]) {
            if (m === spy) continue;
            runUi(m, ucSource, "vt" + spy);
            tickAll(ucSource, 1);
        }
        runUi(spy, ucSource, "vt" + (spy === 1 ? 2 : 1));
        tickAll(ucSource, 4);
        expect(said.some((line) => line.includes("被投出"))).toBe(true);
        expect(said.some((line) => line.includes("开始投票"))).toBe(false);
        room.now += 9000;
        tickAll(ucSource, 6);
        expect(said.some((line) => line.includes("获胜") && line.includes("胜利玩家"))).toBe(true);
    }, 30000);

    it("描述和投票时提示该做什么，离开在右下角", () => {
        startGame([1, 2, 3, 4, 5]);
        const speaker = ucHost()!.x!.sp!;
        const other = [1, 2, 3, 4, 5].find((m) => m !== speaker)!;
        expect(findNode(ucTree(speaker), "task")?.text).toMatch(/轮到你描述.*（\d+秒）/);
        expect(findNode(ucTree(other), "task")?.text).toMatch(/观察其他发言/);
        expect(findNode(ucTree(other), "task")?.text).not.toMatch(/（\d+秒）/);
        expect(findParent(ucTree(1), "sit")?.pack).toBe("end");
        speakAll([1, 2, 3, 4, 5]);
        expect(findNode(ucTree(1), "task")?.text).toMatch(/选出一名玩家作为卧底投出（\d+秒）/);
        const voteTarget = [1, 2, 3, 4, 5].find((m) => m !== 1)!;
        runUi(1, ucSource, "vt" + voteTarget);
        tickAll(ucSource, 2);
        expect(findNode(ucTree(1), "task")?.text).toMatch(/已投票，等待其他人/);
        expect(findNode(ucTree(1), "task")?.text).not.toMatch(/（\d+秒）/);
        expect(findNode(ucTree(2), "task")?.text).toMatch(/选出一名玩家作为卧底投出（\d+秒）/);
        const last = ucHost()!.x!.od![ucHost()!.x!.od!.length - 1]!;
        const seat = (ucHost()!.p ?? [1, 2, 3, 4, 5]).indexOf(last);
        expect(findNode(ucTree(1), "seat" + seat)?.color).not.toBe("#e7b15a");
    }, 30000);

    it("局中加入的人没有词，也不会轮到发言", () => {
        startGame([1, 2, 3, 4]);
        addClient(5, "P5");
        runUi(5, ucSource, "enter");
        tickAll(ucSource, 4);
        expect(ucHost()!.x!.od ?? []).not.toContain(5);
        expect(room.clients.get(5)!.local.ucWord).toBeFalsy();
        expect(room.clients.get(5)!.local.ucRole).toBeFalsy();
        expect(findNode(ucTree(5), "word")?.hidden).toBe(true);
        expect(findNode(ucTree(5), "task")?.text).toMatch(/下一局/);
        expect(ucHost()!.x!.sp).not.toBe(5);
        speakAll([1, 2, 3, 4]);
        expect(ucHost()!.ph).toBe("v");
        runUi(5, ucSource, "vt1");
        tickAll(ucSource, 2);
        expect(ucHost()!.x!.vt?.[5] ?? ucHost()!.x!.vt?.["5"]).toBeFalsy();
    }, 30000);

    it("唱票后先公布结果，结束时写出双方词语并能回大厅", () => {
        startGame([1, 2, 3]);
        const spy = Number(Object.keys(roleMap()).find((id) => roleMap()[id] === "spy"));
        expect(spy).toBeTruthy();
        speakAll([1, 2, 3]);
        for (const m of [1, 2, 3]) {
            if (m === spy) continue;
            runUi(m, ucSource, "vt" + spy);
            tickAll(ucSource, 1);
        }
        runUi(spy, ucSource, "vt" + (spy === 1 ? 2 : 1));
        tickAll(ucSource, 4);
        expect(ucHost()!.ph).toBe("t");
        expect(String(ucHost()!.x!.rs || "")).toContain("票");
        room.now += 9000;
        tickAll(ucSource, 6);
        expect(ucHost()!.s).toBe("l");
        const pair = room.clients.get(1)!.local.ucPair as { c?: string; s?: string };
        expect(findNode(ucTree(1), "word")?.text).toMatch(/平民胜利：/);
        expect(findNode(ucTree(1), "word")?.text).not.toContain("胜利玩家：");
        expect(findNode(ucTree(1), "word")?.text).toContain("平民词：" + pair.c);
        expect(findNode(ucTree(1), "word")?.text).toContain("卧底词：" + pair.s);
        const winners = [1, 2, 3].filter((m) => m !== spy).map((m) => "P" + m);
        for (const name of winners) {
            expect(findNode(ucTree(1), "word")?.text).toContain(name);
            expect(said.some((line) => line.includes("平民获胜") && line.includes("胜利玩家") && line.includes(name))).toBe(true);
        }
        expect(said.some((line) => line.includes("平民获胜") && line.includes("P" + spy))).toBe(false);
        expect(findNode(ucTree(1), "revTip")?.text).toBe("回顾");
        const review = [];
        for (let i = 0; i < 28; i++) {
            const row = findNode(ucTree(1), "rev" + i);
            if (row && !row.hidden && row.text) review.push(row.text);
        }
        expect(review.length).toBeGreaterThan(0);
        expect(review.some((line) => line.includes("平民 " + pair.c) || line.includes("卧底 " + pair.s) || line.includes("白板"))).toBe(true);
        expect(review.some((line) => /第1轮投票：/.test(line) && line.includes("投") && /得票\d+被投出/.test(line))).toBe(true);
        expect(findNode(ucTree(2), "lobby")?.hidden).toBeFalsy();
        expect(findNode(ucTree(1), "status")?.text).toContain("本局结束");
        expect(findNode(ucTree(2), "status")?.text).toContain("本局结束");
        runUi(2, ucSource, "lobby");
        tickAll(ucSource, 4);
        expect(ucHost()!.s).toBe("l");
        expect(findNode(ucTree(2), "status")?.text).toContain("大厅");
        expect(findNode(ucTree(1), "status")?.text).toContain("本局结束");
    }, 30000);
});
