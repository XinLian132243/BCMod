import variant from "@jitl/quickjs-singlefile-browser-release-sync";
import {
    newQuickJSWASMModuleFromVariant,
    shouldInterruptAfterDeadline,
    type QuickJSContext,
    type QuickJSWASMModule,
} from "quickjs-emscripten";
import { resolvedScriptValue, scriptDecls } from "../document/scripts";
import { commentIndex, lineAlias } from "../document/scriptText";
import { MAX_SCRIPT, type ScriptParam } from "../types";
import { applyPlayerData, type ScriptSnapshot } from "./scriptHost";
import { createSendBudget } from "../sync/chat";

const TIME_MS = 40;
const MEMORY_BYTES = 8 * 1024 * 1024;
const FORBIDDEN = /\b(?:import|export|eval|Function|window|document|globalThis|Player|Character|ChatRoomCharacter|ChatRoomData|ServerSend|fetch|XMLHttpRequest|WebSocket|Worker|require|process|setTimeout|setInterval|setImmediate)\b/;

export interface ScriptMenuItem {
    label: string;
    entry: number;
}

export interface ScriptRunHost {
    snapshot: ScriptSnapshot;
    walkTo: (x: number, z: number) => void;
    setPose: (x: number, z: number, yaw: number) => void;
    toast: (text: string) => void;
    showUi: (tree: unknown) => void;
    closeUi: (key: string) => void;
    patchUi: (id: string, fields: unknown, key: string) => void;
}

export interface ScriptUiCall {
    id: string;
    value: string | number | boolean;
}

export interface ScriptMessageCall {
    from: number;
    params: unknown;
}

export interface ScriptCheck {
    ok: boolean;
    line: string;
    decls: ReturnType<typeof scriptDecls>;
}

let loading: Promise<QuickJSWASMModule> | null = null;
let moduleRef: QuickJSWASMModule | null = null;

export function loadScriptVm(): Promise<QuickJSWASMModule> {
    if (moduleRef) return Promise.resolve(moduleRef);
    if (!loading) {
        loading = newQuickJSWASMModuleFromVariant(variant).then((mod) => {
            moduleRef = mod;
            return mod;
        });
    }
    return loading;
}

export function scriptVmReady(): boolean {
    return moduleRef !== null;
}

export function scanForbidden(source: string): string {
    const code = stripComments(source);
    const found = FORBIDDEN.exec(code);
    return found?.[0] ?? "";
}

export function checkScript(source: string): ScriptCheck {
    const text = source.trim();
    const decls = text ? scriptDecls(text) : [];
    if (!text) return { ok: false, line: "empty", decls };
    if (text.length > MAX_SCRIPT) return { ok: false, line: "too long", decls };
    const banned = scanForbidden(text);
    if (banned) return { ok: false, line: banned, decls };
    if (!moduleRef) return { ok: false, line: "vm", decls };
    const vm = moduleRef.newContext();
    try {
        vm.runtime.setMemoryLimit(MEMORY_BYTES);
        vm.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + TIME_MS));
        const result = vm.evalCode(text, "script.js");
        if (result.error) {
            const dumped = vm.dump(result.error);
            result.error.dispose();
            return { ok: false, line: errorLine(dumped), decls };
        }
        result.value.dispose();
        return { ok: true, line: "", decls };
    } finally {
        vm.dispose();
    }
}

export function scriptHas(source: string, name: string): boolean {
    return new RegExp(`\\bfunction\\s+${name}\\s*\\(`).test(source) || new RegExp(`\\b(?:let|var|const)\\s+${name}\\s*=`).test(source);
}

export function runScript(
    source: string,
    maps: ScriptParam[] | undefined,
    hook: string,
    host: ScriptRunHost,
    entry?: number,
    ui?: ScriptUiCall,
    message?: ScriptMessageCall,
): { ok: boolean; error: string; menus: ScriptMenuItem[] } {
    if (!moduleRef) return { ok: false, error: "vm", menus: [] };
    const banned = scanForbidden(source);
    if (banned) return { ok: false, error: banned, menus: [] };
    const vm = moduleRef.newContext();
    const budget = createSendBudget();
    try {
        vm.runtime.setMemoryLimit(MEMORY_BYTES);
        vm.runtime.setInterruptHandler(shouldInterruptAfterDeadline(Date.now() + TIME_MS));
        inject(vm, source, maps, host, budget);
        const loaded = vm.evalCode(withOverrides(source, maps), "script.js");
        if (loaded.error) {
            const dumped = vm.dump(loaded.error);
            loaded.error.dispose();
            return { ok: false, error: errorLine(dumped), menus: [] };
        }
        loaded.value.dispose();
        const menus = hook === "menuItems" || hook === "onMenu" || hook === "onClick" ? readMenus(vm) : [];
        if (hook === "menuItems") return { ok: true, error: "", menus };
        if (!scriptHas(source, hook)) return { ok: true, error: "", menus };
        const call = hook === "onUi" && ui
            ? vm.evalCode(`onUi(${JSON.stringify(ui.id)}, ${JSON.stringify(ui.value)})`, "hook.js")
            : hook === "onMessage" && message
                ? vm.evalCode(`onMessage(${Number(message.from)}, ${JSON.stringify(message.params ?? {})})`, "hook.js")
                : entry == null
                    ? vm.evalCode(`${hook}()`, "hook.js")
                    : vm.evalCode(`${hook}(${Number(entry)})`, "hook.js");
        if (call.error) {
            const dumped = vm.dump(call.error);
            call.error.dispose();
            return { ok: false, error: errorLine(dumped), menus };
        }
        call.value.dispose();
        return { ok: true, error: "", menus };
    } catch (error) {
        return { ok: false, error: error instanceof Error ? error.message : "script", menus: [] };
    } finally {
        vm.dispose();
    }
}

function inject(
    vm: QuickJSContext,
    source: string,
    maps: ScriptParam[] | undefined,
    host: ScriptRunHost,
    budget: ReturnType<typeof createSendBudget>,
): void {
    setJson(vm, "LSScene", host.snapshot.scene);
    setJson(vm, "__LSCharacters", host.snapshot.characters);
    setJson(vm, "LSEvent", host.snapshot.event);
    const boot = vm.evalCode(`
        const LSCharacter = Object.freeze({
            list() { return __LSCharacters; },
            self() { return __LSCharacters.find((item) => item.self) || null; },
            get(member) { return __LSCharacters.find((item) => item.member === member) || null; },
        });
    `);
    if (boot.error) boot.error.dispose();
    else boot.value.dispose();
    bind(vm, "LSPlayer", {
        walkTo: (x, z) => host.walkTo(Number(x), Number(z)),
        setPose: (pose) => {
            const record = pose && typeof pose === "object" ? pose as { x?: unknown; z?: unknown; yaw?: unknown } : {};
            host.setPose(Number(record.x), Number(record.z), Number(record.yaw));
        },
        setData: (key, value) => applyPlayerData(String(key ?? ""), value, false),
        deleteData: (key) => applyPlayerData(String(key ?? ""), null, true),
    });
    bind(vm, "LSUi", {
        toast: (text) => host.toast(String(text ?? "")),
        show: (tree) => host.showUi(tree),
        close: (key) => host.closeUi(typeof key === "string" ? key : ""),
        patch: (id, fields, key) => host.patchUi(String(id ?? ""), fields, typeof key === "string" ? key : ""),
    });
    bind(vm, "LSChatRoom", {
        sendAction: (text) => budget.action(String(text ?? "")),
        sendActivity: (text) => budget.activity(String(text ?? "")),
        sendMessage: (member, params) => budget.message(Number(member), params),
        sendMessageAll: (params) => budget.messageAll(params),
    });
}

function withOverrides(source: string, maps: ScriptParam[] | undefined): string {
    const decls = scriptDecls(source);
    if (!decls.length) return source;
    const lines = source.split(/\r?\n/);
    const used = new Set<string>();
    const next = lines.map((line) => {
        const { code } = lineAlias(line);
        const found = /^\s*(?:let|var|const)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=/.exec(code);
        const name = found?.[1] ?? "";
        const decl = decls.find((item) => item.name === name);
        if (!decl || used.has(name)) return line;
        used.add(name);
        const saved = maps?.find((item) => item.name === name);
        const value = JSON.stringify(resolvedScriptValue(decl, saved));
        const slash = commentIndex(line);
        const comment = slash >= 0 ? ` ${line.slice(slash)}` : "";
        return `var ${name} = ${value};${comment}`;
    });
    return next.join("\n");
}

function readMenus(vm: QuickJSContext): ScriptMenuItem[] {
    const probe = vm.evalCode("typeof menuItems === 'function' ? menuItems() : []", "menu.js");
    if (probe.error) {
        probe.error.dispose();
        return [];
    }
    const dumped = vm.dump(probe.value);
    probe.value.dispose();
    if (!Array.isArray(dumped)) return [];
    const items: ScriptMenuItem[] = [];
    for (const item of dumped) {
        if (!item || typeof item !== "object") continue;
        const record = item as { label?: unknown; entry?: unknown };
        const label = typeof record.label === "string" ? record.label.trim() : "";
        if (!label) continue;
        const entry = typeof record.entry === "number" && Number.isFinite(record.entry) ? record.entry : items.length;
        items.push({ label, entry });
        if (items.length >= 16) break;
    }
    return items;
}

function setJson(vm: QuickJSContext, name: string, value: unknown): void {
    const handle = vm.unwrapResult(vm.evalCode(`(${JSON.stringify(value)})`));
    vm.setProp(vm.global, name, handle);
    handle.dispose();
}

function bind(vm: QuickJSContext, name: string, methods: Record<string, (...args: unknown[]) => unknown>): void {
    const object = vm.newObject();
    for (const [key, fn] of Object.entries(methods)) {
        const handle = vm.newFunction(key, (...args) => {
            const values = args.map((arg) => vm.dump(arg));
            const result = fn(...values);
            if (typeof result === "boolean") return result ? vm.true : vm.false;
            if (typeof result === "number") return vm.newNumber(result);
            if (typeof result === "string") return vm.newString(result);
            return vm.undefined;
        });
        vm.setProp(object, key, handle);
        handle.dispose();
    }
    vm.setProp(vm.global, name, object);
    object.dispose();
}

function stripComments(source: string): string {
    return source.replace(/\/\*[\s\S]*?\*\//g, " ").replace(/\/\/.*$/gm, " ");
}

function errorLine(dumped: unknown): string {
    if (typeof dumped === "string") return dumped.slice(0, 180);
    if (dumped && typeof dumped === "object") {
        const record = dumped as { message?: unknown; name?: unknown };
        const message = typeof record.message === "string" ? record.message : "";
        const name = typeof record.name === "string" ? record.name : "";
        return `${name} ${message}`.trim().slice(0, 180) || "script";
    }
    return "script";
}
