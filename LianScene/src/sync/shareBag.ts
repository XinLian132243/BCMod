import type { OwnedNode, SceneAsset } from "../types";

export interface ShareBag {
    assets: SceneAsset[];
    share: OwnedNode[];
}

export function emptyShareBag(): ShareBag {
    return { assets: [], share: [] };
}

export function cloneShareBag(bag: ShareBag): ShareBag {
    return JSON.parse(JSON.stringify(bag)) as ShareBag;
}
