import { shareBagHash } from "../document/hash";
import {
    MAX_SHARE_JSON,
    MAX_SHARE_PACKET_BYTES,
    type CharacterLianScene,
} from "../types";
import { shareUpdateBytes } from "./packet";
import { keepShareFields, localCharacterMap, readLianScene, writeShareLocal } from "./characterMap";
import { publishCharacterMap } from "./mapPublish";
import { packSceneText, unpackSceneText } from "./scenePack";
import { zstdReady } from "./zstdCodec";
import { cloneShareBag, emptyShareBag, type ShareBag } from "./shareBag";
import { parseShareBag } from "./shareParse";

const unpackedShare = new Map<string, ShareBag>();

function shareJsonBytes(bag: ShareBag): number {
    try {
        return new TextEncoder().encode(JSON.stringify({ assets: bag.assets, share: bag.share })).length;
    } catch {
        return MAX_SHARE_JSON + 1;
    }
}

function unpackShareBag(pack: string, hash?: string): ShareBag | null {
    if (!pack || !hash || pack.length > MAX_SHARE_PACKET_BYTES) return null;
    const key = `${hash}:${pack}`;
    const hit = unpackedShare.get(key);
    if (hit) return hit;
    const text = unpackSceneText(pack);
    if (!text || text.length > MAX_SHARE_JSON) return null;
    try {
        const bag = parseShareBag(JSON.parse(text) as unknown);
        if (unpackedShare.size >= 64) unpackedShare.clear();
        unpackedShare.set(key, bag);
        return bag;
    } catch {
        return null;
    }
}

function packShareBag(bag: ShareBag): { pack: string; hash: string } | null {
    // 分享库常驻在角色 MapData 里，每次走路和进房都会重发。没压缩就写进去会一直按原文发。
    if (!zstdReady()) return null;
    const clean = parseShareBag(bag);
    const text = JSON.stringify({ assets: clean.assets, share: clean.share });
    if (text.length > MAX_SHARE_JSON) return null;
    return { pack: packSceneText(text), hash: shareBagHash(clean.assets, clean.share) };
}

export function readShareBag(scene: CharacterLianScene | null | undefined): ShareBag {
    if (!scene) return emptyShareBag();
    if (scene.pack) return unpackShareBag(scene.pack, scene.hash) ?? emptyShareBag();
    const bag = parseShareBag({ assets: scene.assets, share: scene.share });
    if (shareJsonBytes(bag) > MAX_SHARE_JSON) return emptyShareBag();
    return bag;
}

/** 解开成功才算这份压缩库可用。失败时不要记住哈希，下次再试。 */
export function shareBagReady(scene: CharacterLianScene | null | undefined): boolean {
    if (!scene) return false;
    if (!scene.pack) return true;
    return unpackShareBag(scene.pack, scene.hash) !== null;
}

function packedShareScene(bag: ShareBag): CharacterLianScene | null {
    const previous = readLianScene(localCharacterMap()) ?? { x: 0, y: 0, z: 0, yaw: 0 };
    const next: CharacterLianScene = { x: previous.x, y: previous.y, z: previous.z, yaw: previous.yaw };
    if (previous.data) next.data = previous.data;
    if (!bag.assets.length && !bag.share.length) return next;
    const packed = packShareBag(bag);
    if (!packed) return null;
    next.pack = packed.pack;
    next.hash = packed.hash;
    return next;
}

export function shareBagPacketBytes(bag: ShareBag): number {
    const next = packedShareScene(bag);
    if (!next) return MAX_SHARE_PACKET_BYTES + 1;
    return shareUpdateBytes({ ...localCharacterMap(), LianScene: next });
}

export function writeLocalShare(bag: ShareBag): boolean {
    const next = packedShareScene(cloneShareBag(bag));
    if (!next) return false;
    const trial = { ...localCharacterMap(), LianScene: next };
    if (shareUpdateBytes(trial) > MAX_SHARE_PACKET_BYTES) return false;
    writeShareLocal(next);
    publishCharacterMap();
    return true;
}

export function clearLocalShare(): boolean {
    return writeLocalShare(emptyShareBag());
}

export { keepShareFields };

export function clearShareUnpackCache(): void {
    unpackedShare.clear();
}
