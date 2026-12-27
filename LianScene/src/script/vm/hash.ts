import type { ScriptParam } from "../../types";
import { resolveUses, usesHash } from "./uses";

const lastHash = { source: "", maps: "", value: "" };

/** 脚本正文和覆盖值的内容哈希。节点 GUID 相同且这项不变时，可以复用已装好的上下文。 */
export function scriptHash(source: string, maps: ScriptParam[] | undefined): string {
    const mapsKey = mapsText(maps);
    if (source === lastHash.source && mapsKey === lastHash.maps) return lastHash.value;
    lastHash.source = source;
    lastHash.maps = mapsKey;
    const uses = resolveUses(source);
    lastHash.value = hashText(`${source}\0${mapsKey}\0${uses.ok ? usesHash(uses.libs) : uses.error}`);
    return lastHash.value;
}

function mapsText(maps: ScriptParam[] | undefined): string {
    if (!maps?.length) return "";
    return JSON.stringify(maps.map((item) => ({
        name: item.name,
        value: item.value ?? null,
        text: item.text ?? null,
        values: item.values ?? null,
        texts: item.texts ?? null,
    })));
}

function hashText(text: string): string {
    let h1 = 0x811c9dc5;
    let h2 = 0x811c9dc5 ^ 0x12345678;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ code, 0x01000193);
        h2 = Math.imul(h2 ^ code, 0x01000193);
    }
    return `${(h1 >>> 0).toString(16).padStart(8, "0")}${(h2 >>> 0).toString(16).padStart(8, "0")}`;
}
