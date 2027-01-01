import { sendHiddenPacket } from "./hiddenOut";

const WALK_MESSAGE = "LianSceneWalk";

/** 让对方客户端按自己的走路逻辑走向这个点。对方没开插件时收不到。 */
export function requestWalk(member: number, x: number, z: number, coalesce = ""): void {
    if (!Number.isFinite(member) || !Number.isFinite(x) || !Number.isFinite(z)) return;
    sendHiddenPacket({
        Content: `${WALK_MESSAGE} ${x.toFixed(3)} ${z.toFixed(3)}`,
        Type: "Hidden",
        Target: member,
    }, "high", coalesce);
}

/** 从隐藏消息里读出走到哪里。不是这条消息时返回 null。 */
export function readWalk(content: string): { x: number; z: number } | null {
    if (!content.startsWith(`${WALK_MESSAGE} `)) return null;
    const parts = content.split(" ");
    const x = Number(parts[1]);
    const z = Number(parts[2]);
    if (!Number.isFinite(x) || !Number.isFinite(z)) return null;
    if (Math.abs(x) > 80 || Math.abs(z) > 80) return null;
    return { x, z };
}
