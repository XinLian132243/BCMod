import { isRecord } from "../../document/json";
import { parseLocalBag } from "../../sync/ownedNodes";
import {
    addLocalAsset,
    addLocalNode,
    localShareBag,
    removeLocalAsset,
    removeLocalNode,
    updateLocalNode,
} from "../../sync/localBag";
import { isShareKind, newGuid, type OwnedNode, type SceneAsset } from "../../types";
import { readRoomBook } from "../../sync/roomStore";

export function scriptAddLocalAsset(raw: unknown): SceneAsset | null {
    if (!isRecord(raw)) return null;
    const kind = raw.kind === "model" || raw.kind === "shader" || raw.kind === "script" || raw.kind === "image" ? raw.kind : null;
    if (!kind) return null;
    const asset: SceneAsset = { id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : newGuid(), kind };
    if (typeof raw.name === "string") asset.name = raw.name.trim().slice(0, 24);
    if (typeof raw.url === "string") asset.url = raw.url.trim().slice(0, 500);
    if (typeof raw.source === "string") asset.source = raw.source;
    return addLocalAsset(asset);
}

export function scriptUpdateLocalAsset(id: string, patch: unknown): boolean {
    const bag = localShareBag();
    const asset = bag.assets.find((item) => item.id === id);
    if (!asset || !isRecord(patch)) return false;
    if (typeof patch.name === "string") asset.name = patch.name.trim().slice(0, 24);
    if (typeof patch.url === "string") asset.url = patch.url.trim().slice(0, 500);
    if (typeof patch.source === "string") asset.source = patch.source;
    addLocalAsset(asset);
    return true;
}

export function scriptRemoveLocalAsset(id: string): void {
    removeLocalAsset(id);
}

export function scriptLocalAssets(): SceneAsset[] {
    return localShareBag().assets;
}

export function scriptAddLocal(raw: unknown, owner: string): OwnedNode | null {
    if (!isRecord(raw) || !isShareKind(String(raw.kind ?? ""))) return null;
    const book = readRoomBook();
    const sceneId = typeof raw.sceneId === "string" && raw.sceneId.trim() ? raw.sceneId.trim() : book?.main ?? "";
    if (!sceneId) return null;
    const parsed = parseLocalBag([], [{
        id: typeof raw.id === "string" && raw.id.trim() ? raw.id.trim() : newGuid(),
        sceneId,
        kind: raw.kind,
        name: raw.name,
        asset: raw.asset,
        position: raw.position ?? { x: 0, y: 0, z: 0 },
        rotation: raw.rotation ?? { x: 0, y: 0, z: 0 },
        scale: raw.scale ?? { x: 1, y: 1, z: 1 },
        facing: raw.facing,
        role: raw.role,
        shape: raw.shape,
        material: raw.material,
        materialType: raw.materialType,
        shaderRef: raw.shaderRef,
        textStyle: raw.textStyle,
        maps: raw.maps,
        script: raw.script,
        scriptMaps: raw.scriptMaps,
    }]);
    const node = parsed.share[0];
    if (!node) return null;
    return addLocalNode({ ...node, owner });
}

export function scriptUpdateLocal(id: string, patch: unknown): boolean {
    if (!isRecord(patch)) return false;
    return updateLocalNode(id, patch as Partial<OwnedNode>);
}

export function scriptRemoveLocal(id: string): void {
    removeLocalNode(id);
}

export function scriptLocalList(): OwnedNode[] {
    return localShareBag().share;
}
