import type { QuickJSContext } from "quickjs-emscripten";

export function setJson(vm: QuickJSContext, name: string, value: unknown): void {
    const handle = vm.unwrapResult(vm.evalCode(`(${JSON.stringify(value)})`));
    vm.setProp(vm.global, name, handle);
    handle.dispose();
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

export function bind(vm: QuickJSContext, name: string, methods: Record<string, (...args: unknown[]) => unknown>): void {
    const object = vm.newObject();
    for (const [key, fn] of Object.entries(methods)) {
        const handle = vm.newFunction(key, (...args) => {
            const values = args.map((arg) => vm.dump(arg));
            const result = fn(...values);
            return toHandle(vm, result);
        });
        vm.setProp(object, key, handle);
        handle.dispose();
    }
    vm.setProp(vm.global, name, object);
    object.dispose();
}
