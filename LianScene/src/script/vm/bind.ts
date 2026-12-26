import type { QuickJSContext } from "quickjs-emscripten";

export function setJson(vm: QuickJSContext, name: string, value: unknown): void {
    const handle = jsonHandle(vm, value);
    vm.setProp(vm.global, name, handle);
    handle.dispose();
}

export function setJsonProp(vm: QuickJSContext, object: Parameters<QuickJSContext["setProp"]>[0], name: string, value: unknown): void {
    const handle = jsonHandle(vm, value);
    vm.setProp(object, name, handle);
    handle.dispose();
}

function jsonHandle(vm: QuickJSContext, value: unknown) {
    return vm.unwrapResult(vm.evalCode(`(${JSON.stringify(value)})`));
}

function toHandle(vm: QuickJSContext, result: unknown) {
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
}

export function bindOn(
    vm: QuickJSContext,
    object: Parameters<QuickJSContext["setProp"]>[0],
    methods: Record<string, (...args: unknown[]) => unknown>,
): void {
    for (const [key, fn] of Object.entries(methods)) {
        const handle = vm.newFunction(key, (...args) => {
            const values = args.map((arg) => vm.dump(arg));
            return toHandle(vm, fn(...values));
        });
        vm.setProp(object, key, handle);
        handle.dispose();
    }
}

export function bind(vm: QuickJSContext, name: string, methods: Record<string, (...args: unknown[]) => unknown>): void {
    const object = vm.newObject();
    bindOn(vm, object, methods);
    vm.setProp(vm.global, name, object);
    object.dispose();
}
