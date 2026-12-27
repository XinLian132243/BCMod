import { shouldInterruptAfterDeadline, type QuickJSContext } from "quickjs-emscripten";
import { createSendBudget } from "../../sync/chat";
import type { ScriptParam } from "../../types";
import { dropNodeCrypto } from "../host/crypto";
import type { ScriptBigDataCall, ScriptMenuItem, ScriptMessageCall, ScriptRunHost, ScriptUiCall } from "../host/types";
import { errorLine, scanForbidden, scriptHas, scriptOwns } from "./guard";
import { scriptHash } from "./hash";
import { hookCall } from "./hook";
import { inject, refreshInject, type InjectSlot } from "./inject";
import { MEMORY_BYTES, TIME_MS } from "./limits";
import { scriptModule } from "./load";
import { readMenus } from "./menus";
import { withOverrides } from "./override";
import { libHookCall, resolveUses } from "./uses";

interface CachedVm {
    hash: string;
    vm: QuickJSContext;
    slot: InjectSlot;
}

const cache = new Map<string, CachedVm>();

export function runScript(
    nodeId: string,
    source: string,
    maps: ScriptParam[] | undefined,
    hook: string,
    host: ScriptRunHost,
    entry?: number,
    ui?: ScriptUiCall,
    message?: ScriptMessageCall,
    bigData?: ScriptBigDataCall,
): { ok: boolean; error: string; menus: ScriptMenuItem[]; value: unknown } {
    const moduleRef = scriptModule();
    if (!moduleRef) return { ok: false, error: "vm", menus: [], value: undefined };
    const banned = scanForbidden(source);
    if (banned) return { ok: false, error: banned, menus: [], value: undefined };
    const uses = resolveUses(source);
    if (!uses.ok) return { ok: false, error: uses.error, menus: [], value: undefined };
    const hash = scriptHash(source, maps);
    const cached = nodeId ? cache.get(nodeId) : undefined;
    if (cached && cached.hash !== hash) dropScriptContext(nodeId);
    const live = nodeId ? cache.get(nodeId) : undefined;
    const slot: InjectSlot = live?.slot ?? { host, budget: createSendBudget(nodeId), node: nodeId };
    slot.host = host;
    slot.budget = createSendBudget(nodeId);
    slot.node = nodeId;
    let vm = live?.vm;
    try {
        if (!vm) {
            vm = moduleRef.newContext();
            vm.runtime.setMemoryLimit(MEMORY_BYTES);
            vm.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + TIME_MS));
            inject(vm, slot);
            // 建上下文是一次性的准备工作，不算脚本的一拍。每段源码各给一份时限，
            // 否则库多、正文长时，光编译就会把 40 毫秒用完，首次回调必被打断。
            for (const lib of uses.libs) {
                vm.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + TIME_MS));
                const loadedLib = vm.evalCode(lib.source, `lib/${lib.name}@${lib.version}.js`);
                if (loadedLib.error) {
                    const dumped = vm.dump(loadedLib.error);
                    loadedLib.error.dispose();
                    return { ok: false, error: errorLine(dumped), menus: [], value: undefined };
                }
                loadedLib.value.dispose();
            }
            vm.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + TIME_MS));
            const loaded = vm.evalCode(withOverrides(source, maps), "script.js");
            if (loaded.error) {
                const dumped = vm.dump(loaded.error);
                loaded.error.dispose();
                return { ok: false, error: errorLine(dumped), menus: [], value: undefined };
            }
            loaded.value.dispose();
            if (nodeId) cache.set(nodeId, { hash, vm, slot });
        } else {
            // 复用上下文时，上一拍的时限已经过期。不重设的话，随后的脚本调用会被立刻打断。
            vm.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + TIME_MS));
            refreshInject(vm, slot);
        }
        vm.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + TIME_MS));
        const menus = hook === "menuItems" || hook === "onMenu" || hook === "onClick" ? readMenus(vm) : [];
        if (hook === "menuItems") return { ok: true, error: "", menus, value: undefined };
        if (!scriptHas(source, hook)) return { ok: true, error: "", menus, value: undefined };
        const code = scriptOwns(source, hook)
            ? hookCall(hook, entry, ui, message, bigData)
            : libHookCall(uses.libs, hook, entry, message);
        if (!code) return { ok: true, error: "", menus, value: undefined };
        const call = vm.evalCode(code, "hook.js");
        if (call.error) {
            const dumped = vm.dump(call.error);
            call.error.dispose();
            // 普通异常保留上下文和脚本状态；超时或爆内存后上下文可能半残，直接丢掉下次重建。
            if (nodeId && fatalError(dumped)) dropScriptContext(nodeId);
            return { ok: false, error: errorLine(dumped), menus, value: undefined };
        }
        const value = hook === "uiTree" ? vm.dump(call.value) : undefined;
        call.value.dispose();
        return { ok: true, error: "", menus, value };
    } catch (error) {
        if (nodeId) dropScriptContext(nodeId);
        return { ok: false, error: error instanceof Error ? error.message : "script", menus: [], value: undefined };
    } finally {
        if (vm && (!nodeId || cache.get(nodeId)?.vm !== vm)) disposeVm(vm);
    }
}

export function dropScriptContext(nodeId: string): void {
    const cached = cache.get(nodeId);
    dropNodeCrypto(nodeId);
    if (!cached) return;
    cache.delete(nodeId);
    disposeVm(cached.vm);
}

/** 节点还在且脚本哈希没变的上下文留下，其余立刻销毁。 */
export function syncScriptContexts(live: Iterable<{ id: string; hash: string }>): void {
    const keep = new Map<string, string>();
    for (const item of live) keep.set(item.id, item.hash);
    for (const [id, cached] of [...cache.entries()]) {
        if (keep.get(id) !== cached.hash) dropScriptContext(id);
    }
}

export function dropAllScriptContexts(): void {
    for (const id of [...cache.keys()]) dropScriptContext(id);
}

function fatalError(dumped: unknown): boolean {
    const text = typeof dumped === "string"
        ? dumped
        : dumped && typeof dumped === "object"
            ? `${String((dumped as { name?: unknown }).name ?? "")} ${String((dumped as { message?: unknown }).message ?? "")}`
            : "";
    return /interrupted|out of memory|stack overflow/i.test(text);
}

function disposeVm(vm: QuickJSContext): void {
    try {
        vm.dispose();
        return;
    } catch {
        // 句柄没放干净时再拆运行时，避免上下文留在内存里。
    }
    try {
        vm.runtime.dispose();
    } catch {
        // 播放循环不能被销毁失败打断。
    }
}
