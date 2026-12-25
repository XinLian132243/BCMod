import type { QuickJSContext } from "quickjs-emscripten";
import { createSendBudget } from "../../sync/chat";
import { readLocalValue, writeLocalValue } from "../host/data";
import type { ScriptCharacter, ScriptRunHost } from "../host/types";
import { bind, setJson } from "./bind";

export function inject(
    vm: QuickJSContext,
    host: ScriptRunHost,
    budget: ReturnType<typeof createSendBudget>,
): void {
    setJson(vm, "LSScene", host.snapshot.scene);
    bindSceneLocals(vm, host);
    setJson(vm, "LSEvent", host.snapshot.event);
    const characters = host.snapshot.characters;
    bind(vm, "LSCharacter", {
        list: () => characters,
        self: () => characters.find((item) => item.self) || null,
        get: (member) => findCharacter(characters, member),
        online: (member) => Boolean(findCharacter(characters, member)),
        dataReady: (member) => {
            const person = findCharacter(characters, member);
            return Boolean(person && person.dataReady);
        },
        getData: (member, key) => {
            const person = findCharacter(characters, member);
            const data = person && person.lianScene ? person.lianScene.data : null;
            const name = String(key ?? "");
            if (!data || !name || !Object.prototype.hasOwnProperty.call(data, name)) return null;
            return data[name];
        },
        getBigData: (member, key) => host.getMemberBigData(Number(member) || 0, String(key ?? "")),
    });
    bind(vm, "LSPlayer", {
        walkTo: (x, z) => host.walkTo(Number(x), Number(z)),
        setPose: (pose) => {
            const record = pose && typeof pose === "object" ? pose as { x?: unknown; z?: unknown; yaw?: unknown } : {};
            host.setPose(Number(record.x), Number(record.z), Number(record.yaw));
        },
        setData: (key, value) => host.setData(String(key ?? ""), value),
        deleteData: (key) => host.deleteData(String(key ?? "")),
        getData: (key) => host.getData(String(key ?? "")),
        setBigData: (key, text) => host.setBigData(String(key ?? ""), String(text ?? "")),
        getBigData: (key) => host.getBigData(String(key ?? "")),
        deleteBigData: (key) => host.deleteBigData(String(key ?? "")),
        requestBigData: (member, key) => host.requestBigData(Number(member), String(key ?? "")),
        getLocal: (key) => readLocalValue(host.localBag(), String(key ?? "")),
        setLocal: (key, value) => host.setLocalBag(writeLocalValue(host.localBag(), String(key ?? ""), value, false)),
        deleteLocal: (key) => host.setLocalBag(writeLocalValue(host.localBag(), String(key ?? ""), null, true)),
    });
    bind(vm, "LSUi", {
        toast: (text) => host.toast(String(text ?? "")),
        show: (tree) => host.showUi(tree),
        update: (tree) => host.updateUi(tree),
        close: (key) => host.closeUi(typeof key === "string" ? key : ""),
        patch: (id, fields, key) => host.patchUi(String(id ?? ""), fields, typeof key === "string" ? key : ""),
        shown: (key) => host.shownUi(typeof key === "string" ? key : ""),
        line: (id, x1, y1, x2, y2, color) => host.lineUi(String(id ?? ""), Number(x1), Number(y1), Number(x2), Number(y2), String(color ?? "")),
        clearCanvas: (id) => host.clearCanvas(String(id ?? "")),
        alert: (text) => host.confirmUi("alert", String(text ?? ""), true),
        confirm: (id, text) => host.confirmUi(String(id ?? ""), String(text ?? ""), false),
    });
    bind(vm, "LSChatRoom", {
        sendAction: (text) => budget.action(String(text ?? "")),
        sendActivity: (text) => budget.activity(String(text ?? "")),
        sendMessage: (member, params) => budget.message(Number(member), params),
        sendMessageAll: (params) => budget.messageAll(params),
    });
}

function bindSceneLocals(vm: QuickJSContext, host: ScriptRunHost): void {
    const object = vm.getProp(vm.global, "LSScene");
    const methods: Record<string, (...args: unknown[]) => unknown> = {
        addLocalAsset: (asset) => host.addLocalAsset(asset),
        updateLocalAsset: (id, patch) => host.updateLocalAsset(String(id ?? ""), patch),
        removeLocalAsset: (id) => host.removeLocalAsset(String(id ?? "")),
        localAssets: () => host.localAssets(),
        addLocal: (node) => host.addLocal(node),
        updateLocal: (id, patch) => host.updateLocal(String(id ?? ""), patch),
        removeLocal: (id) => host.removeLocal(String(id ?? "")),
        localList: () => host.localList(),
    };
    for (const [key, fn] of Object.entries(methods)) {
        const handle = vm.newFunction(key, (...args) => {
            const values = args.map((arg) => vm.dump(arg));
            const result = fn(...values);
            if (result === undefined) return vm.undefined;
            if (result === null) return vm.null;
            if (typeof result === "boolean") return result ? vm.true : vm.false;
            if (typeof result === "number") return vm.newNumber(result);
            if (typeof result === "string") return vm.newString(result);
            try {
                return vm.unwrapResult(vm.evalCode(`(${JSON.stringify(result)})`));
            } catch {
                return vm.undefined;
            }
        });
        vm.setProp(object, key, handle);
        handle.dispose();
    }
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
