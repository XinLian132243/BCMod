import { rememberLocalScene } from "../../sync/mapRestore";
import { readData, readLianScene, writeLocalData } from "../../sync/pose";
import { notePlayerDataDelete, notePlayerDataWrite } from "./dataOwners";

export function applyPlayerData(key: string, value: unknown, remove: boolean, nodeId = ""): void {
    const name = key.trim().slice(0, 32);
    if (!name) return;
    const current = { ...(readLianScene(Player.MapData)?.data ?? {}) };
    if (remove) delete current[name];
    else current[name] = value;
    writeLocalData(current);
    if (remove) notePlayerDataDelete(name);
    else notePlayerDataWrite(nodeId, name);
    rememberLocalScene();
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

export function writeLocalValue(bag: Record<string, unknown>, key: string, value: unknown, remove: boolean): Record<string, unknown> {
    const name = key.trim().slice(0, 32);
    if (!name) return bag;
    const current = { ...bag };
    if (remove) delete current[name];
    else current[name] = value;
    return readData(current) ?? {};
}
