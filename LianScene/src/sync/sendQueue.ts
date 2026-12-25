import {
    BC_SEND_LIMIT,
    BC_SEND_RESERVE,
    BC_SEND_WINDOW_MS,
    SEND_QUEUE_MAX,
} from "./limits";
import { emitCharacterMap, emitRoomChat } from "./wire";

/** 发送队列。优先级在入队时写明，不再回头拆包猜测。 */

export type SendClass = "high" | "normal" | "bulk";

interface SendItem {
    sendClass: SendClass;
    coalesce: string;
    emit: () => boolean;
}

const queue: SendItem[] = [];
const sendTimes: number[] = [];

export function noteServerSend(now = Date.now()): void {
    sendTimes.push(now);
    trimTimes(sendTimes, now, BC_SEND_WINDOW_MS);
}

export function clearSendQueue(): void {
    queue.length = 0;
    sendTimes.length = 0;
}

export function dropPlaySends(): void {
    for (let i = queue.length - 1; i >= 0; i--) {
        if (queue[i]?.sendClass !== "high") queue.splice(i, 1);
    }
}

export function enqueueRoomChat(packet: ServerChatRoomMessage, sendClass: SendClass): boolean {
    return enqueue({
        sendClass,
        coalesce: "",
        emit: () => emitRoomChat(packet),
    });
}

export function enqueueCharacterMap(map: ChatRoomMapData): boolean {
    return enqueue({
        sendClass: "high",
        coalesce: "map",
        emit: () => emitCharacterMap(map),
    });
}

export function pumpSendQueue(now = Date.now()): void {
    trimTimes(sendTimes, now, BC_SEND_WINDOW_MS);
    queue.sort((left, right) => classRank(left.sendClass) - classRank(right.sendClass));
    let index = 0;
    while (index < queue.length) {
        const item = queue[index]!;
        if (!canEmit(item.sendClass, now)) break;
        queue.splice(index, 1);
        item.emit();
        trimTimes(sendTimes, Date.now(), BC_SEND_WINDOW_MS);
    }
}

function enqueue(item: SendItem): boolean {
    if (item.coalesce) {
        const at = queue.findIndex((entry) => entry.coalesce === item.coalesce);
        if (at >= 0) {
            queue[at] = item;
            return true;
        }
    }
    if (queue.length >= SEND_QUEUE_MAX) {
        if (item.sendClass === "bulk") return false;
        const bulk = queue.findIndex((entry) => entry.sendClass === "bulk");
        if (bulk < 0) return false;
        queue.splice(bulk, 1);
    }
    queue.push(item);
    pumpSendQueue();
    return true;
}

function canEmit(sendClass: SendClass, now: number): boolean {
    trimTimes(sendTimes, now, BC_SEND_WINDOW_MS);
    const used = sendTimes.length;
    if (sendClass === "high") return used < BC_SEND_LIMIT;
    if (sendClass === "normal") return used < BC_SEND_LIMIT - 1;
    return used < BC_SEND_LIMIT - BC_SEND_RESERVE;
}

function classRank(sendClass: SendClass): number {
    if (sendClass === "high") return 0;
    if (sendClass === "normal") return 1;
    return 2;
}

function trimTimes(times: number[], now: number, window: number): number[] {
    let at = 0;
    while (at < times.length && now - times[at]! >= window) at += 1;
    if (at) times.splice(0, at);
    return times;
}
