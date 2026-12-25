import type { QuickJSContext } from "quickjs-emscripten";
import { createSendBudget } from "../../sync/chat";
import { readLocalValue, writeLocalValue } from "../host/data";
import type { ScriptCharacter, ScriptRunHost } from "../host/types";
import { bind, bindOn, setJson, setJsonProp } from "./bind";

export interface InjectSlot {
    host: ScriptRunHost;
    budget: ReturnType<typeof createSendBudget>;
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
        setLocal: (key, value) => slot.host.setLocalBag(writeLocalValue(slot.host.localBag(), String(key ?? ""), value, false)),
        deleteLocal: (key) => slot.host.setLocalBag(writeLocalValue(slot.host.localBag(), String(key ?? ""), null, true)),
    });
    bind(vm, "LSUi", {
        toast: (text) => slot.host.toast(String(text ?? "")),
        show: (tree) => slot.host.showUi(tree),
        update: (tree) => slot.host.updateUi(tree),
        close: (key) => slot.host.closeUi(typeof key === "string" ? key : ""),
        patch: (id, fields, key) => slot.host.patchUi(String(id ?? ""), fields, typeof key === "string" ? key : ""),
        shown: (key) => slot.host.shownUi(typeof key === "string" ? key : ""),
        line: (id, x1, y1, x2, y2, color, width) => slot.host.lineUi(String(id ?? ""), Number(x1), Number(y1), Number(x2), Number(y2), String(color ?? ""), Number(width)),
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
            var list = LSCharacter.list;
            var self = LSCharacter.self;
            var get = LSCharacter.get;
            LSCharacter.list = function() { return list().map(wrap); };
            LSCharacter.self = function() { return wrap(self()); };
            LSCharacter.get = function(member) { return wrap(get(member)); };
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
