import { sendCharacterMap } from "./transport";

type MapPublished = () => void;

const listeners = new Set<MapPublished>();

/** 角色 MapData 真正发出去之后通知恢复模块。 */
export function onMapPublished(listener: MapPublished): void {
    listeners.add(listener);
}

/** 把当前本机角色 MapData 广播一次。 */
export function publishCharacterMap(): boolean {
    if (!Player?.MapData) return false;
    if (!sendCharacterMap(Player.MapData)) return false;
    for (const listener of listeners) listener();
    return true;
}
