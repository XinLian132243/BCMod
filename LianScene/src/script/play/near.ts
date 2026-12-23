import { nearRanges } from "../../document/scripts";
import type { SceneNode } from "../../types";
import type { SceneWorld } from "../../scene/world";

export function nearInside(
    node: SceneNode,
    pose: { x: number; z: number },
    playingFlat: boolean,
    world: SceneWorld,
): boolean {
    const source = node.scriptSource ?? "";
    const ranges = nearRanges(source, node.scriptMaps);
    const radius = ranges.length ? Math.max(...ranges) : 0;
    const spot = playingFlat
        ? { x: node.position.x, y: 0, z: node.position.y }
        : world.nodeSpot(node.id) ?? node.position;
    const dist = Math.hypot(pose.x - spot.x, pose.z - spot.z);
    return radius > 0 && dist <= radius;
}
