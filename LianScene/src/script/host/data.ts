import { cleanJsonValue } from "../../sync/jsonValue";
import { rememberLocalScene } from "../../sync/mapRestore";
import { readData, readLianScene, writeLocalData } from "../../sync/pose";
import { MAX_LOCAL_TEXT, MAX_SCRIPT_DATA, MAX_SCRIPT_TEXT } from "../../types";
import { notePlayerDataDelete, notePlayerDataWrite } from "./dataOwners";

/** 本机 local 最多项数。 */
export const MAX_LOCAL_KEYS = 32;

/**
 * 写当前玩家 MapData.LianScene.data 的一项。
 * 返回真表示已写入（或值没变）；键为空、值不能同步、项数已满或整包超限时返回假，原数据不变。
 */
export function applyPlayerData(key: string, value: unknown, remove: boolean, nodeId = ""): boolean {
    const name = key.trim().slice(0, 32);
    if (!name) return false;
    const current = { ...(readLianScene(Player.MapData)?.data ?? {}) };
    const had = Object.prototype.hasOwnProperty.call(current, name);
    if (remove) {
        if (!had) return true;
        delete current[name];
    } else {
        const clean = exactValue(value, MAX_SCRIPT_TEXT);
        if (clean === undefined) return false;
        if (had && sameData(current[name], clean)) {
            notePlayerDataWrite(nodeId, name);
            return true;
        }
        if (!had && Object.keys(current).length >= MAX_SCRIPT_DATA) return false;
        current[name] = clean;
    }
    if (!writeLocalData(current)) return false;
    if (remove) notePlayerDataDelete(name);
    else notePlayerDataWrite(nodeId, name);
    rememberLocalScene();
    return true;
}

export function readPlayerData(key: string): unknown {
    const name = key.trim().slice(0, 32);
    if (!name) return null;
    const data = readLianScene(Player.MapData)?.data;
    return data && Object.prototype.hasOwnProperty.call(data, name) ? data[name] : null;
}

export function readLocalValue(bag: Record<string, unknown>, key: string): unknown {
    const name = key.trim().slice(0, 32);
    if (!name) return null;
    return Object.prototype.hasOwnProperty.call(bag, name) ? bag[name] : null;
}

/** 写本机 local 的一项。ok 为假时 bag 原样返回。 */
export function writeLocalValue(
    bag: Record<string, unknown>,
    key: string,
    value: unknown,
    remove: boolean,
): { bag: Record<string, unknown>; ok: boolean } {
    const name = key.trim().slice(0, 32);
    if (!name) return { bag, ok: false };
    const current = { ...bag };
    if (remove) {
        delete current[name];
        return { bag: readData(current, MAX_LOCAL_TEXT) ?? {}, ok: true };
    }
    const clean = exactValue(value, MAX_LOCAL_TEXT);
    if (clean === undefined) return { bag, ok: false };
    const had = Object.prototype.hasOwnProperty.call(current, name);
    if (!had && Object.keys(current).length >= MAX_LOCAL_KEYS) return { bag, ok: false };
    current[name] = clean;
    return { bag: readData(current, MAX_LOCAL_TEXT) ?? {}, ok: true };
}

/** 值能原样同步时返回清理后的值；会被截断或丢字段时返回 undefined，让调用方明确失败而不是静默改写。 */
function exactValue(value: unknown, maxText: number): unknown {
    const clean = cleanJsonValue(value === undefined ? null : value, 0, { blockDangerous: false, maxText });
    if (clean === undefined) return undefined;
    return sameData(clean, value === undefined ? null : value) ? clean : undefined;
}

function sameData(left: unknown, right: unknown): boolean {
    if (left === right) return true;
    try {
        return JSON.stringify(left) === JSON.stringify(right);
    } catch {
        return false;
    }
}
