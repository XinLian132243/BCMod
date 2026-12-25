import { isBigDataProtocol, type SceneMessage } from "./envelope";
import {
    RECEIVE_DRAIN_PER_FRAME,
    RECEIVE_PROTOCOL_GLOBAL,
    RECEIVE_PROTOCOL_PER_SENDER,
    RECEIVE_QUEUE_MAX,
    RECEIVE_SCRIPT_GLOBAL,
    RECEIVE_SCRIPT_PER_SENDER,
} from "./limits";

/** 接收队列。协议包和脚本消息分开放，协议先交。 */

const protocolQueue: SceneMessage[] = [];
const scriptQueue: SceneMessage[] = [];
const protocolFrom = new Map<number, number[]>();
const scriptFrom = new Map<number, number[]>();
let protocolGlobal: number[] = [];
let scriptGlobal: number[] = [];

export function enqueueSceneMessage(message: SceneMessage): void {
    const queue = isBigDataProtocol(message.params) ? protocolQueue : scriptQueue;
    if (queue.length >= RECEIVE_QUEUE_MAX) queue.shift();
    queue.push(message);
}

export function drainSceneMessages(handle: (message: SceneMessage) => void, now = Date.now()): void {
    let drained = 0;
    drained += drainQueue(protocolQueue, handle, now, RECEIVE_DRAIN_PER_FRAME - drained);
    drainQueue(scriptQueue, handle, now, RECEIVE_DRAIN_PER_FRAME - drained);
}

export function clearRecvQueue(): void {
    protocolQueue.length = 0;
    scriptQueue.length = 0;
    protocolFrom.clear();
    scriptFrom.clear();
    protocolGlobal = [];
    scriptGlobal = [];
}

export function dropPlayReceives(): void {
    protocolQueue.length = 0;
    scriptQueue.length = 0;
}

function drainQueue(
    queue: SceneMessage[],
    handle: (message: SceneMessage) => void,
    now: number,
    budget: number,
): number {
    let drained = 0;
    let index = 0;
    while (index < queue.length && drained < budget) {
        const message = queue[index]!;
        if (!allowReceive(message, now)) {
            index += 1;
            continue;
        }
        queue.splice(index, 1);
        handle(message);
        drained += 1;
    }
    return drained;
}

function allowReceive(message: SceneMessage, now: number): boolean {
    const protocol = isBigDataProtocol(message.params);
    const per = protocol ? protocolFrom : scriptFrom;
    const senderLimit = protocol ? RECEIVE_PROTOCOL_PER_SENDER : RECEIVE_SCRIPT_PER_SENDER;
    const globalLimit = protocol ? RECEIVE_PROTOCOL_GLOBAL : RECEIVE_SCRIPT_GLOBAL;
    const global = protocol ? protocolGlobal : scriptGlobal;
    const mine = trimTimes(per.get(message.from) ?? [], now, 1000);
    const all = trimTimes(global, now, 1000);
    if (mine.length >= senderLimit || all.length >= globalLimit) {
        per.set(message.from, mine);
        if (protocol) protocolGlobal = all;
        else scriptGlobal = all;
        return false;
    }
    mine.push(now);
    all.push(now);
    per.set(message.from, mine);
    if (protocol) protocolGlobal = all;
    else scriptGlobal = all;
    return true;
}

function trimTimes(times: number[], now: number, window: number): number[] {
    let at = 0;
    while (at < times.length && now - times[at]! >= window) at += 1;
    if (at) times.splice(0, at);
    return times;
}
