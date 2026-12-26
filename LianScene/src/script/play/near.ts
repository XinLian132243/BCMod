import { nearRanges } from "../../document/scripts";
import type { SceneNode } from "../../types";
import { flatWorld, worldPosition } from "../../document/transform";
import type { SceneWorld } from "../../scene/world";

export function nearInside(
    node: SceneNode,
    pose: { x: number; z: number },
    playingFlat: boolean,
    world: SceneWorld,
    nodes: readonly SceneNode[] = [node],
): boolean {
    const source = node.scriptSource ?? "";
    const ranges = nearRanges(source, node.scriptMaps);
    const radius = ranges.length ? Math.max(...ranges) : 0;
    if (radius <= 0) return false;
    let spot: { x: number; z: number };
    if (playingFlat) {
        const place = flatWorld(nodes, node.id);
        spot = { x: place.x, z: place.y };
    } else {
        spot = world.nodeSpot(node.id) ?? worldPosition(nodes, node.id);
    }
    const dist = Math.hypot(pose.x - spot.x, pose.z - spot.z);
    return radius > 0 && dist <= radius;
}
