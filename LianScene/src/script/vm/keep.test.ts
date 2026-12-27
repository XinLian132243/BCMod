import { describe, expect, it } from "vitest";
import { scriptHash } from "./hash";
import type { ScriptParam } from "../../types";

const SOURCE = "function onClick() { return 1; }";

describe("脚本上下文保留条件", () => {
    it("正文和参数都没变时哈希相同，场景换了也不用重建", () => {
        const maps: ScriptParam[] = [{ name: "bet", value: 10 }];
        const a = scriptHash(SOURCE, maps);
        const b = scriptHash(SOURCE, [{ name: "bet", value: 10 }]);
        expect(b).toBe(a);
    });

    it("脚本参数变了哈希要变", () => {
        const a = scriptHash(SOURCE, [{ name: "bet", value: 10 }]);
        const b = scriptHash(SOURCE, [{ name: "bet", value: 20 }]);
        expect(b).not.toBe(a);
    });

    it("正文变了哈希要变", () => {
        const a = scriptHash(SOURCE, undefined);
        const b = scriptHash("function onClick() { return 2; }", undefined);
        expect(b).not.toBe(a);
    });
});
