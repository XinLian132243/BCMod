/**
 * 谁是自己走的、谁是掉线的。
 *
 * 服务器在成员离房前后会发一条 Action：主动离开是 ServerLeave，被请出去是
 * ServerKick 或 ServerBan，断线是 ServerDisconnect。离房事件本身不带原因，
 * 所以在这里记一笔，供分享节点的保留期判断。
 */

/** 自己走的或被请出去的，节点立刻收掉。 */
const GONE = ["ServerLeave", "ServerKick", "ServerBan"];
/** 掉线的，节点留一段时间等重连。 */
const DROPPED = "ServerDisconnect";

/** 记下的原因最多留这么久。离房事件没跟上来时不至于一直攒着。 */
const NOTE_KEEP_MS = 30000;

const notes = new Map<number, { gone: boolean; at: number }>();

function nowMs(): number {
    return typeof CurrentTime === "number" ? CurrentTime : Date.now();
}

/** 从公屏 Action 里认出离开原因。认不出的消息直接略过。 */
export function noteExitMessage(data: { Type?: unknown; Content?: unknown } | null | undefined, member: number): void {
    if (!data || data.Type !== "Action" || typeof data.Content !== "string") return;
    if (!Number.isFinite(member) || member <= 0) return;
    const content = data.Content;
    if (GONE.some((name) => content.startsWith(name))) {
        notes.set(member, { gone: true, at: nowMs() });
        return;
    }
    if (content.startsWith(DROPPED)) notes.set(member, { gone: false, at: nowMs() });
}

/**
 * 这个人是不是自己走的（含被踢、被封）。
 * 没有记录时按掉线处理：宁可多留一会儿，也不要把正在进行的游戏弄断。
 *
 * 只读不清。分享节点和脚本两处都要问，谁先问都得到同一个答案。
 */
export function exitWasGone(member: number): boolean {
    const note = notes.get(member);
    if (!note) return false;
    if (nowMs() - note.at > NOTE_KEEP_MS) return false;
    return note.gone;
}

/** 人回来了，或者已经按这条记录收过摊，就清掉。 */
export function clearExitNote(member: number): void {
    notes.delete(member);
}

export function clearExitNotes(): void {
    notes.clear();
}
