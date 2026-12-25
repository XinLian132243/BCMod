import { MAX_BIG_RETRY, MAX_SCRIPT_BIG } from "../types";
import { splitBigChunks } from "./bigChunk";
import { BIG_CHUNK } from "./limits";
import { isBigDataProtocol, sendSceneMessage, sendSceneMessageAll, type SceneMessage } from "./message";

/** 脚本大数据同步。首次群发，补传和索取只发给缺的人。协议包不进 onMessage。 */

const ACK_MS = 800;
const NACK_MS = 400;
const WANT_MS = 800;
const MAX_SEND = 1 + MAX_BIG_RETRY;
const MAX_CHUNKS = 16;

export interface BigDataDelivery {
    nodeId: string;
    from: number;
    key: string;
    text: string;
}

interface Outbox {
    nodeId: string;
    key: string;
    gen: number;
    text: string;
    next: string | null;
    chunks: string[];
    tries: number[];
    retry: Map<number, Set<number>>;
    retryTries: Map<string, number>;
    lastSend: number;
}

interface Inbox {
    nodeId: string;
    from: number;
    key: string;
    gen: number;
    count: number;
    parts: string[];
    got: boolean[];
    have: number;
    lastNack: number;
}

interface Done {
    nodeId: string;
    from: number;
    key: string;
    gen: number;
    text: string;
}

export { isBigDataProtocol };

export class BigDataHub {
    private readonly out = new Map<string, Outbox>();
    private readonly inbox = new Map<string, Inbox>();
    private readonly done = new Map<string, Done>();
    private readonly last = new Map<string, { text: string; gen: number; failed: boolean }>();
    private readonly wantAt = new Map<string, number>();
    private readonly replyAt = new Map<string, number>();

    clear(): void {
        this.out.clear();
        this.inbox.clear();
        this.done.clear();
        this.last.clear();
        this.wantAt.clear();
        this.replyAt.clear();
    }

    dropNode(nodeId: string): void {
        for (const key of [...this.out.keys()]) if (key.startsWith(nodeId + "\n")) this.out.delete(key);
        for (const key of [...this.inbox.keys()]) if (key.startsWith(nodeId + "\n")) this.inbox.delete(key);
        for (const key of [...this.done.keys()]) if (key.startsWith(nodeId + "\n")) this.done.delete(key);
        for (const key of [...this.last.keys()]) if (key.startsWith(nodeId + "\n")) this.last.delete(key);
    }

    set(nodeId: string, key: string, text: string): boolean {
        const name = cleanKey(key);
        if (!nodeId || !name) return false;
        const body = String(text ?? "");
        if (body.length > MAX_SCRIPT_BIG) return false;
        const slot = outKey(nodeId, name);
        const current = this.out.get(slot);
        if (current) {
            if (current.text === body || current.next === body) return true;
            current.next = body;
            return true;
        }
        const previous = this.last.get(slot);
        if (previous && previous.text === body && !previous.failed) return true;
        this.begin(nodeId, name, body, (previous?.gen ?? 0) + 1);
        return true;
    }

    get(nodeId: string, member: number, key: string): string {
        const name = cleanKey(key);
        if (!nodeId || !name) return "";
        if (member > 0) return this.done.get(doneKey(nodeId, member, name))?.text ?? "";
        let latest: Done | null = null;
        for (const item of this.done.values()) {
            if (item.nodeId !== nodeId || item.key !== name) continue;
            if (!latest || item.gen >= latest.gen) latest = item;
        }
        return latest?.text ?? "";
    }

    own(nodeId: string, key: string): string {
        const name = cleanKey(key);
        if (!nodeId || !name) return "";
        const slot = outKey(nodeId, name);
        const current = this.out.get(slot);
        if (current) return current.next ?? current.text;
        return this.last.get(slot)?.text ?? "";
    }

    request(nodeId: string, member: number, key: string, now: number): boolean {
        const name = cleanKey(key);
        if (!nodeId || !name || !Number.isFinite(member) || member <= 0) return false;
        if (member === selfMember()) return false;
        const slot = doneKey(nodeId, member, name);
        if (now - (this.wantAt.get(slot) ?? 0) < WANT_MS) return false;
        this.wantAt.set(slot, now);
        return sendSceneMessage(Math.floor(member), { __bd: "w", id: nodeId, k: name });
    }

    deleteKey(nodeId: string, key: string): void {
        const name = cleanKey(key);
        if (!nodeId || !name) return;
        this.out.delete(outKey(nodeId, name));
        this.last.delete(outKey(nodeId, name));
        for (const slot of [...this.inbox.keys()]) {
            if (slot.startsWith(nodeId + "\n") && slot.endsWith("\n" + name)) this.inbox.delete(slot);
        }
        for (const slot of [...this.done.keys()]) {
            if (slot.startsWith(nodeId + "\n") && slot.endsWith("\n" + name)) this.done.delete(slot);
        }
    }

    pump(now: number): void {
        for (const box of this.out.values()) this.pumpBox(box, now);
    }

    receive(message: SceneMessage, now: number): BigDataDelivery | null {
        const params = message.params;
        if (!isBigDataProtocol(params) || !params || typeof params !== "object") return null;
        const record = params as Record<string, unknown>;
        const kind = record.__bd;
        const nodeId = typeof record.id === "string" ? record.id.trim() : "";
        const key = cleanKey(record.k);
        if (!nodeId || !key) return null;
        const self = selfMember();
        if (kind === "c") return this.takeChunk(message.from, self, nodeId, key, record, now);
        if (kind === "n") this.takeNack(message.from, self, nodeId, key, record, now);
        if (kind === "w") this.takeWant(message.from, self, nodeId, key, now);
        return null;
    }

    private begin(nodeId: string, key: string, text: string, gen: number): void {
        const chunks = splitBigChunks(text);
        this.out.set(outKey(nodeId, key), {
            nodeId,
            key,
            gen: Math.max(1, gen),
            text,
            next: null,
            chunks,
            tries: chunks.map(() => 0),
            retry: new Map<number, Set<number>>(),
            retryTries: new Map<string, number>(),
            lastSend: 0,
        });
    }

    private pumpBox(box: Outbox, now: number): void {
        if (this.pumpFirst(box, now)) return;
        if (this.pumpRetry(box, now)) return;
        if (this.boxDone(box, now)) this.finishBox(box, false);
        else if (this.boxFailed(box)) this.finishBox(box, true);
    }

    private pumpFirst(box: Outbox, now: number): boolean {
        let sent = 0;
        for (let index = 0; index < box.chunks.length; index++) {
            if ((box.tries[index] ?? 0) > 0) continue;
            if (!this.sendChunk(box, index, 0)) break;
            box.tries[index] = 1;
            sent += 1;
        }
        if (sent) box.lastSend = now;
        return sent > 0 || box.tries.some((count) => count < 1);
    }

    private pumpRetry(box: Outbox, now: number): boolean {
        if (!box.retry.size) return false;
        let sent = 0;
        for (const [member, missing] of box.retry) {
            for (const index of [...missing]) {
                const stamp = member + ":" + index;
                const tries = box.retryTries.get(stamp) ?? 0;
                if (tries >= MAX_SEND) {
                    missing.delete(index);
                    continue;
                }
                if (!this.sendChunk(box, index, member)) break;
                box.retryTries.set(stamp, tries + 1);
                missing.delete(index);
                sent += 1;
            }
            if (!missing.size) box.retry.delete(member);
        }
        if (sent) box.lastSend = now;
        return sent > 0 || box.retry.size > 0;
    }

    private boxDone(box: Outbox, now: number): boolean {
        if (box.tries.some((count) => count < 1)) return false;
        return box.retry.size === 0 && now - box.lastSend >= ACK_MS;
    }

    private boxFailed(box: Outbox): boolean {
        if (box.tries.some((count) => count < 1)) return false;
        if (!box.retry.size) return false;
        for (const [member, missing] of box.retry) {
            for (const index of missing) {
                if ((box.retryTries.get(member + ":" + index) ?? 0) < MAX_SEND) return false;
            }
        }
        return true;
    }

    private finishBox(box: Outbox, failed: boolean): void {
        const slot = outKey(box.nodeId, box.key);
        this.last.set(slot, { text: box.text, gen: box.gen, failed });
        const next = box.next;
        this.out.delete(slot);
        if (next != null && next !== box.text) this.begin(box.nodeId, box.key, next, box.gen + 1);
        else if (next != null && failed) this.begin(box.nodeId, box.key, next, box.gen + 1);
    }

    private sendChunk(box: Outbox, index: number, member: number): boolean {
        const params = {
            __bd: "c",
            id: box.nodeId,
            k: box.key,
            g: box.gen,
            i: index,
            n: box.chunks.length,
            t: box.chunks[index] ?? "",
        };
        return member > 0 ? sendSceneMessage(member, params) : sendSceneMessageAll(params);
    }

    private takeChunk(
        from: number,
        self: number,
        nodeId: string,
        key: string,
        record: Record<string, unknown>,
        now: number,
    ): BigDataDelivery | null {
        if (!from || from === self) return null;
        const gen = Math.floor(Number(record.g) || 0);
        const index = Math.floor(Number(record.i) || 0);
        const count = Math.max(1, Math.floor(Number(record.n) || 1));
        if (gen < 1 || index < 0 || index >= count || count > MAX_CHUNKS) return null;
        const slot = doneKey(nodeId, from, key);
        const currentDone = this.done.get(slot);
        if (currentDone && currentDone.gen > gen) return null;
        let box = this.inbox.get(slot);
        if (!box || box.gen < gen) {
            box = {
                nodeId,
                from,
                key,
                gen,
                count,
                parts: Array.from({ length: count }, () => ""),
                got: Array.from({ length: count }, () => false),
                have: 0,
                lastNack: 0,
            };
            this.inbox.set(slot, box);
        }
        if (box.gen !== gen || box.count !== count) return null;
        if (!box.got[index]) {
            box.got[index] = true;
            box.parts[index] = String(record.t ?? "").slice(0, BIG_CHUNK);
            box.have += 1;
        }
        if (box.have < count) {
            if (now - box.lastNack >= NACK_MS) {
                box.lastNack = now;
                sendSceneMessage(from, { __bd: "n", id: nodeId, k: key, g: gen, m: missingList(box) });
            }
            return null;
        }
        const text = box.parts.join("");
        if (text.length > MAX_SCRIPT_BIG) {
            this.inbox.delete(slot);
            return null;
        }
        this.done.set(slot, { nodeId, from, key, gen, text });
        this.inbox.delete(slot);
        return { nodeId, from, key, text };
    }

    private takeNack(from: number, self: number, nodeId: string, key: string, record: Record<string, unknown>, now: number): void {
        if (!from || from === self) return;
        const gen = Math.floor(Number(record.g) || 0);
        const box = this.out.get(outKey(nodeId, key));
        if (box && box.gen === gen) {
            const missing = box.retry.get(from) ?? new Set<number>();
            for (const item of String(record.m ?? "").split(",")) {
                const index = Math.floor(Number(item));
                if (!Number.isFinite(index) || index < 0 || index >= box.chunks.length) continue;
                if ((box.retryTries.get(from + ":" + index) ?? 0) >= MAX_SEND) continue;
                missing.add(index);
            }
            if (missing.size) box.retry.set(from, missing);
            return;
        }
        this.replyTo(nodeId, key, from, now);
    }

    private takeWant(from: number, self: number, nodeId: string, key: string, now: number): void {
        if (!from || from === self) return;
        this.replyTo(nodeId, key, from, now);
    }

    private replyTo(nodeId: string, key: string, from: number, now: number): void {
        const slot = outKey(nodeId, key);
        const stamp = slot + "\n" + from;
        if (now - (this.replyAt.get(stamp) ?? 0) < WANT_MS) return;
        const current = this.out.get(slot);
        const previous = this.last.get(slot);
        const gen = current?.gen ?? previous?.gen ?? 0;
        const chunks = current?.chunks ?? (previous ? splitBigChunks(previous.text) : null);
        if (!chunks || gen < 1) return;
        this.replyAt.set(stamp, now);
        for (let index = 0; index < chunks.length; index++) {
            sendSceneMessage(from, {
                __bd: "c",
                id: nodeId,
                k: key,
                g: gen,
                i: index,
                n: chunks.length,
                t: chunks[index] ?? "",
            });
        }
    }
}

function missingList(box: Inbox): string {
    const missing: number[] = [];
    for (let i = 0; i < box.count; i++) if (!box.got[i]) missing.push(i);
    return missing.join(",").slice(0, 80);
}

function cleanKey(value: unknown): string {
    return String(value ?? "").trim().slice(0, 32);
}

function outKey(nodeId: string, key: string): string {
    return nodeId + "\n" + key;
}

function doneKey(nodeId: string, from: number, key: string): string {
    return nodeId + "\n" + from + "\n" + key;
}

function selfMember(): number {
    return typeof Player !== "undefined" && typeof Player.MemberNumber === "number" ? Player.MemberNumber : 0;
}
