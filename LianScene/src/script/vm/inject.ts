import type { QuickJSContext } from "quickjs-emscripten";
import { createSendBudget } from "../../sync/chat";
import {
    cryptoBusy,
    cryptoDropKey,
    cryptoEncode,
    cryptoHasKey,
    cryptoLock,
    cryptoNewKey,
    cryptoOpen,
    cryptoPoll,
    cryptoRekey,
    cryptoShare,
    cryptoShuffle,
    cryptoUnlock,
} from "../host/crypto";
import { readLocalValue, writeLocalValue } from "../host/data";
import { randomInt, randomShuffle } from "../host/random";
import type { ScriptCharacter, ScriptRunHost } from "../host/types";
import { bind, bindOn, setJson, setJsonProp } from "./bind";

export interface InjectSlot {
    host: ScriptRunHost;
    budget: ReturnType<typeof createSendBudget>;
    node: string;
}

export function inject(vm: QuickJSContext, slot: InjectSlot): void {
    setJson(vm, "LSScene", {
        mode: slot.host.snapshot.scene.mode,
        room: slot.host.snapshot.scene.room,
    });
    bindSceneLocals(vm, slot);
    bindSceneReads(vm, slot);
    setJson(vm, "LSEvent", slot.host.snapshot.event);
    bind(vm, "LSCharacter", {
        list: () => slot.host.snapshot.characters,
        self: () => slot.host.snapshot.characters.find((item) => item.self) || null,
        get: (member) => findCharacter(slot.host.snapshot.characters, member),
        online: (member) => Boolean(findCharacter(slot.host.snapshot.characters, member)),
        dataReady: (member) => {
            const person = findCharacter(slot.host.snapshot.characters, member);
            return Boolean(person && person.dataReady);
        },
        getData: (member, key) => slot.host.characterData(Number(member) || 0, String(key ?? "")),
        getBigData: (member, key) => slot.host.getMemberBigData(Number(member) || 0, String(key ?? "")),
        _appearance: (member) => slot.host.characterLooks(Number(member) || 0, false),
        _items: (member) => slot.host.characterLooks(Number(member) || 0, true),
        _lianScene: (member) => slot.host.characterLianScene(Number(member) || 0),
    });
    wrapCharacters(vm);
    bind(vm, "LSPlayer", {
        walkTo: (x, z) => slot.host.walkTo(Number(x), Number(z)),
        setPose: (pose) => {
            const record = pose && typeof pose === "object" ? pose as { x?: unknown; z?: unknown; yaw?: unknown } : {};
            slot.host.setPose(Number(record.x), Number(record.z), Number(record.yaw));
        },
        setData: (key, value) => slot.host.setData(String(key ?? ""), value),
        deleteData: (key) => slot.host.deleteData(String(key ?? "")),
        getData: (key) => slot.host.getData(String(key ?? "")),
        setBigData: (key, text) => slot.host.setBigData(String(key ?? ""), String(text ?? "")),
        getBigData: (key) => slot.host.getBigData(String(key ?? "")),
        deleteBigData: (key) => slot.host.deleteBigData(String(key ?? "")),
        requestBigData: (member, key) => slot.host.requestBigData(Number(member), String(key ?? "")),
        getLocal: (key) => readLocalValue(slot.host.localBag(), String(key ?? "")),
        setLocal: (key, value) => writeLocal(slot, String(key ?? ""), value, false),
        deleteLocal: (key) => writeLocal(slot, String(key ?? ""), null, true),
    });
    // 自己的数据改了，同一钩子里随后读 LSCharacter.getData 要看到新值。
    vm.unwrapResult(vm.evalCode(`
        (function() {
            var set = LSPlayer.setData, del = LSPlayer.deleteData, read = LSPlayer.getData;
            var memo = { event: null, data: {} };
            function forget() { memo.data = {}; LSCharacter._forget(); }
            LSPlayer.getData = function(key) {
                if (memo.event !== LSEvent) { memo.event = LSEvent; memo.data = {}; }
                var id = String(key);
                if (!Object.prototype.hasOwnProperty.call(memo.data, id)) memo.data[id] = read(key);
                return LSCharacter._copy(memo.data[id]);
            };
            LSPlayer.setData = function(key, value) { forget(); return set(key, value); };
            LSPlayer.deleteData = function(key) { forget(); return del(key); };
        })();
    `)).dispose();
    bind(vm, "LSUi", {
        toast: (text) => slot.host.toast(String(text ?? "")),
        show: (tree) => slot.host.showUi(tree),
        update: (tree) => slot.host.updateUi(tree),
        close: (key) => slot.host.closeUi(typeof key === "string" ? key : ""),
        patch: (id, fields, key) => slot.host.patchUi(String(id ?? ""), fields, typeof key === "string" ? key : ""),
        shown: (key) => slot.host.shownUi(typeof key === "string" ? key : ""),
        line: (id, x1, y1, x2, y2, color, width) => slot.host.lineUi(String(id ?? ""), Number(x1), Number(y1), Number(x2), Number(y2), String(color ?? ""), Number(width)),
        lines: (id, points, color, width) => slot.host.linesUi(String(id ?? ""), numberList(points), String(color ?? ""), Number(width)),
        clearCanvas: (id) => slot.host.clearCanvas(String(id ?? "")),
        alert: (text) => slot.host.confirmUi("alert", String(text ?? ""), true),
        confirm: (id, text) => slot.host.confirmUi(String(id ?? ""), String(text ?? ""), false),
    });
    bind(vm, "LSChatRoom", {
        sendAction: (text) => slot.budget.action(String(text ?? "")),
        sendActivity: (text) => slot.budget.activity(String(text ?? "")),
        sendMessage: (member, params) => slot.budget.message(Number(member), params),
        sendMessageAll: (params) => slot.budget.messageAll(params),
    });
    bind(vm, "LSRandom", {
        int: (n) => randomInt(n),
        shuffle: (list) => randomShuffle(list),
    });
    bind(vm, "LSCrypto", {
        newKey: () => cryptoNewKey(slot.node),
        drop: (key) => cryptoDropKey(slot.node, key),
        has: (key) => cryptoHasKey(slot.node, key),
        share: (key) => cryptoShare(slot.node, key),
        encode: (names) => cryptoEncode(slot.node, names),
        lock: (keys, points) => cryptoLock(slot.node, keys, points),
        unlock: (keys, points) => cryptoUnlock(slot.node, keys, points),
        unlockWith: (keys, points) => cryptoUnlock(slot.node, keys, points),
        rekey: (from, to, points) => cryptoRekey(slot.node, from, to, points),
        open: (keyLists, points) => cryptoOpen(slot.node, keyLists, points),
        shuffle: (points) => cryptoShuffle(points),
        poll: (job) => cryptoPoll(slot.node, job),
        busy: () => cryptoBusy(slot.node),
    });
}

/** 复用上下文时只换这一次调用的场景快照和事件，宿主函数仍走当前 slot。 */
export function refreshInject(vm: QuickJSContext, slot: InjectSlot): void {
    const scene = vm.getProp(vm.global, "LSScene");
    try {
        setJsonProp(vm, scene, "mode", slot.host.snapshot.scene.mode);
        setJsonProp(vm, scene, "room", slot.host.snapshot.scene.room);
    } finally {
        scene.dispose();
    }
    setJson(vm, "LSEvent", slot.host.snapshot.event);
}

function bindSceneReads(vm: QuickJSContext, slot: InjectSlot): void {
    const object = vm.getProp(vm.global, "LSScene");
    bindOn(vm, object, {
        _entities: () => slot.host.sceneEntities(),
        _book: () => slot.host.sceneBook(),
    });
    object.dispose();
    vm.unwrapResult(vm.evalCode(`
        Object.defineProperty(LSScene, "entities", { enumerable: true, configurable: true, get: function() { return LSScene._entities(); } });
        Object.defineProperty(LSScene, "book", { enumerable: true, configurable: true, get: function() { return LSScene._book(); } });
    `)).dispose();
}

function wrapCharacters(vm: QuickJSContext): void {
    vm.unwrapResult(vm.evalCode(`
        (function() {
            function wrap(person) {
                if (!person) return null;
                Object.defineProperty(person, "appearance", { enumerable: true, configurable: true, get: function() { return LSCharacter._appearance(this.member); } });
                Object.defineProperty(person, "items", { enumerable: true, configurable: true, get: function() { return LSCharacter._items(this.member); } });
                Object.defineProperty(person, "lianScene", { enumerable: true, configurable: true, get: function() { return LSCharacter._lianScene(this.member); } });
                return person;
            }
            // 同一次钩子调用内（LSEvent 不变）只跨一次边界取名单，其余读都在虚拟机里查。
            var rawList = LSCharacter.list, rawData = LSCharacter.getData;
            var memo = { event: null, list: null, byMember: null, data: null };
            function fresh() {
                if (memo.event === LSEvent && memo.list) return memo;
                memo.event = LSEvent; memo.list = rawList().map(wrap); memo.byMember = {}; memo.data = {};
                for (var i = 0; i < memo.list.length; i++) memo.byMember[memo.list[i].member] = memo.list[i];
                return memo;
            }
            LSCharacter.list = function() { return fresh().list.slice(); };
            LSCharacter.self = function() { var l = fresh().list; for (var i = 0; i < l.length; i++) if (l[i].self) return l[i]; return null; };
            LSCharacter.get = function(member) { return fresh().byMember[member] || null; };
            LSCharacter.online = function(member) { return !!fresh().byMember[member]; };
            LSCharacter.dataReady = function(member) { var p = fresh().byMember[member]; return !!(p && p.dataReady); };
            LSCharacter.getData = function(member, key) {
                var m = fresh(), id = member + ":" + key;
                if (!Object.prototype.hasOwnProperty.call(m.data, id)) m.data[id] = rawData(member, key);
                return copy(m.data[id]);
            };
            // 数据读每次给一份副本：脚本改了返回值但没保存，不会污染同一钩子里随后的读取。
            function copy(value) { return value && typeof value === "object" ? JSON.parse(JSON.stringify(value)) : value; }
            LSCharacter._copy = copy;
            LSCharacter._forget = function() { memo.data = {}; };
        })();
    `)).dispose();
}

function bindSceneLocals(vm: QuickJSContext, slot: InjectSlot): void {
    const object = vm.getProp(vm.global, "LSScene");
    bindOn(vm, object, {
        addLocalAsset: (asset) => slot.host.addLocalAsset(asset),
        updateLocalAsset: (id, patch) => slot.host.updateLocalAsset(String(id ?? ""), patch),
        removeLocalAsset: (id) => slot.host.removeLocalAsset(String(id ?? "")),
        localAssets: () => slot.host.localAssets(),
        addLocal: (node) => slot.host.addLocal(node),
        updateLocal: (id, patch) => slot.host.updateLocal(String(id ?? ""), patch),
        removeLocal: (id) => slot.host.removeLocal(String(id ?? "")),
        localList: () => slot.host.localList(),
    });
    object.dispose();
}

function writeLocal(slot: InjectSlot, key: string, value: unknown, remove: boolean): boolean {
    const result = writeLocalValue(slot.host.localBag(), key, value, remove);
    if (result.ok) slot.host.setLocalBag(result.bag);
    return result.ok;
}

function numberList(value: unknown): number[] {
    if (!Array.isArray(value)) return [];
    const out: number[] = [];
    for (const item of value) out.push(Number(item) || 0);
    return out;
}

function findCharacter(characters: ScriptCharacter[], member: unknown): ScriptCharacter | null {
    return characters.find((item) => item.member === member) || null;
}

export function idleBudget(): ReturnType<typeof createSendBudget> {
    return {
        action: () => false,
        activity: () => false,
        message: () => false,
        messageAll: () => false,
    };
}
