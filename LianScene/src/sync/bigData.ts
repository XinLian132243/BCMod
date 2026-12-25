import { MAX_BIG_RETRY, MAX_SCRIPT_BIG } from "../types";
import { splitBigChunks } from "./bigChunk";
import { BIG_CHUNK } from "./limits";
import { isBigDataProtocol, sendSceneMessage, sendSceneMessageAll, type SceneMessage } from "./message";
import { packSceneText, unpackWireText } from "./scenePack";

/** 脚本大数据同步。正文先按统一压缩再分段；变化时群发一次，缺的人带 hash 和缺段索取。发送只进统一队列。协议包不进 onMessage。脚本读写的仍是原文。 */

/** 压缩后线路正文上限。难压的 16000 字经 Z85 后会略长过原文。 */
const MAX_BIG_WIRE = MAX_SCRIPT_BIG * 2;

const ANNOUNCE_MS = 4000;
const WANT_MS = 800;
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
    wire: string;
    hash: string;
    next: string | null;
    chunks: string[];
    tries: number[];
}

interface Inbox {
    nodeId: string;
    from: number;
    key: string;
    gen: number;
    hash: string;
    count: number;
    parts: string[];
    got: boolean[];
    have: number;
    lastWant: number;
}

interface Done {
    nodeId: string;
    from: number;
    key: string;
    gen: number;
    hash: string;
    text: string;
}

interface LastSent {
    nodeId: string;
    key: string;
    text: string;
    wire: string;
    hash: string;
    gen: number;
    chunks: string[];
    announcedAt: number;
}

interface Seen {
    nodeId: string;
    from: number;
    key: string;
    gen: number;
    hash: string;
}

export { isBigDataProtocol };

export class BigDataHub {
    private readonly out = new Map<string, Outbox>();
    private readonly inbox = new Map<string, Inbox>();
    private readonly done = new Map<string, Done>();
    private readonly last = new Map<string, LastSent>();
    private readonly seen = new Map<string, Seen>();
    private readonly wantAt = new Map<string, number>();
    private readonly replyAt = new Map<string, number>();
    private readonly wantTries = new Map<string, { hash: string; count: number }>();
    private readonly replyTries = new Map<string, { hash: string; count: number }>();
    private room = new Set<number>();
    private roomReady = false;

    clear(): void {
        this.out.clear();
        this.inbox.clear();
        this.done.clear();
        this.last.clear();
        this.seen.clear();
        this.wantAt.clear();
        this.replyAt.clear();
        this.wantTries.clear();
        this.replyTries.clear();
        this.room.clear();
        this.roomReady = false;
    }

    dropNode(nodeId: string): void {
        for (const key of [...this.out.keys()]) if (key.startsWith(nodeId + "\n")) this.out.delete(key);
        for (const key of [...this.inbox.keys()]) if (key.startsWith(nodeId + "\n")) this.inbox.delete(key);
        for (const key of [...this.done.keys()]) if (key.startsWith(nodeId + "\n")) this.done.delete(key);
        for (const key of [...this.last.keys()]) if (key.startsWith(nodeId + "\n")) this.last.delete(key);
        for (const key of [...this.seen.keys()]) if (key.startsWith(nodeId + "\n")) this.seen.delete(key);
        this.dropTries(nodeId + "\n");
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
        if (previous && previous.text === body) return true;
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
        return this.ask(nodeId, Math.floor(member), name, now);
    }

    deleteKey(nodeId: string, key: string): void {
        const name = cleanKey(key);
        if (!nodeId || !name) return;
        const slot = outKey(nodeId, name);
        this.out.delete(slot);
        this.last.delete(slot);
        for (const inbox of [...this.inbox.keys()]) {
            if (inbox.startsWith(nodeId + "\n") && inbox.endsWith("\n" + name)) this.inbox.delete(inbox);
        }
        for (const done of [...this.done.keys()]) {
            if (done.startsWith(nodeId + "\n") && done.endsWith("\n" + name)) this.done.delete(done);
        }
        for (const seen of [...this.seen.keys()]) {
            if (seen.startsWith(nodeId + "\n") && seen.endsWith("\n" + name)) this.seen.delete(seen);
        }
        this.dropTries(nodeId + "\n", name);
    }

    pump(now: number): void {
        for (const box of this.out.values()) this.pumpBox(box);
        this.pumpAnnounce(now);
        this.pumpWant(now);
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
        if (kind === "h") this.takeAnnounce(message.from, self, nodeId, key, record, now);
        if (kind === "w") this.takeWant(message.from, self, nodeId, key, record, now);
        return null;
    }

    private begin(nodeId: string, key: string, text: string, gen: number): void {
        const wire = packSceneText(text);
        const chunks = splitBigChunks(wire);
        this.out.set(outKey(nodeId, key), {
            nodeId,
            key,
            gen: Math.max(1, gen),
            text,
            wire,
            hash: hashText(wire),
            next: null,
            chunks,
            tries: chunks.map(() => 0),
        });
    }

    private pumpBox(box: Outbox): void {
        if (this.pumpFirst(box)) return;
        this.finishBox(box);
    }

    private pumpFirst(box: Outbox): boolean {
        let sent = 0;
        for (let index = 0; index < box.chunks.length; index++) {
            if ((box.tries[index] ?? 0) > 0) continue;
            if (!this.sendChunk(box, index, 0)) break;
            box.tries[index] = 1;
            sent += 1;
        }
        return sent > 0 || box.tries.some((count) => count < 1);
    }

    private finishBox(box: Outbox): void {
        const slot = outKey(box.nodeId, box.key);
        this.last.set(slot, {
            nodeId: box.nodeId,
            key: box.key,
            text: box.text,
            wire: box.wire,
            hash: box.hash,
            gen: box.gen,
            chunks: box.chunks,
            announcedAt: Date.now(),
        });
        const next = box.next;
        this.out.delete(slot);
        if (next != null && next !== box.text) this.begin(box.nodeId, box.key, next, box.gen + 1);
    }

    private pumpAnnounce(now: number): void {
        const joined = this.noteJoins();
        for (const item of this.last.values()) {
            if (this.out.has(outKey(item.nodeId, item.key))) continue;
            if (!joined && now - item.announcedAt < ANNOUNCE_MS) continue;
            if (!sendSceneMessageAll({ __bd: "h", id: item.nodeId, k: item.key, g: item.gen, h: item.hash })) continue;
            item.announcedAt = now;
        }
    }

    private noteJoins(): boolean {
        const next = new Set(roomMembers());
        let joined = false;
        if (this.roomReady) {
            for (const member of next) {
                if (!this.room.has(member)) joined = true;
            }
        }
        this.room = next;
        this.roomReady = true;
        return joined;
    }

    private pumpWant(now: number): void {
        for (const box of this.inbox.values()) {
            if (this.hashMatches(box.nodeId, box.from, box.key, box.hash)) continue;
            if (now - box.lastWant < WANT_MS) continue;
            box.lastWant = now;
            this.ask(box.nodeId, box.from, box.key, now);
        }
        for (const item of this.seen.values()) {
            if (this.hashMatches(item.nodeId, item.from, item.key, item.hash)) continue;
            this.ask(item.nodeId, item.from, item.key, now);
        }
    }

    private sendChunk(box: Outbox, index: number, member: number): boolean {
        return this.emitChunk(box.nodeId, box.key, box.gen, box.hash, box.chunks, index, member);
    }

    private emitChunk(
        nodeId: string,
        key: string,
        gen: number,
        hash: string,
        chunks: string[],
        index: number,
        member: number,
    ): boolean {
        const params = {
            __bd: "c",
            id: nodeId,
            k: key,
            g: gen,
            h: hash,
            i: index,
            n: chunks.length,
            t: chunks[index] ?? "",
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
        const hash = cleanHash(record.h);
        const index = Math.floor(Number(record.i) || 0);
        const count = Math.max(1, Math.floor(Number(record.n) || 1));
        if (gen < 1 || !hash || index < 0 || index >= count || count > MAX_CHUNKS) return null;
        this.remember(nodeId, from, key, gen, hash);
        if (this.hashMatches(nodeId, from, key, hash)) return null;
        const slot = doneKey(nodeId, from, key);
        const currentDone = this.done.get(slot);
        if (currentDone && currentDone.gen > gen) return null;
        let box = this.inbox.get(slot);
        if (!box || box.gen < gen || box.hash !== hash) {
            box = {
                nodeId,
                from,
                key,
                gen,
                hash,
                count,
                parts: Array.from({ length: count }, () => ""),
                got: Array.from({ length: count }, () => false),
                have: 0,
                lastWant: 0,
            };
            this.inbox.set(slot, box);
        }
        if (box.gen !== gen || box.hash !== hash || box.count !== count) return null;
        if (!box.got[index]) {
            box.got[index] = true;
            box.parts[index] = String(record.t ?? "").slice(0, BIG_CHUNK);
            box.have += 1;
        }
        if (box.have < count) {
            if (now - box.lastWant >= WANT_MS) {
                box.lastWant = now;
                this.ask(nodeId, from, key, now);
            }
            return null;
        }
        const wire = box.parts.join("");
        this.inbox.delete(slot);
        const text = wire.length <= MAX_BIG_WIRE && hashText(wire) === hash ? unpackWireText(wire, MAX_SCRIPT_BIG) : null;
        if (text == null) {
            this.ask(nodeId, from, key, now);
            return null;
        }
        this.done.set(slot, { nodeId, from, key, gen, hash, text });
        this.wantTries.delete(slot);
        return { nodeId, from, key, text };
    }

    private takeAnnounce(
        from: number,
        self: number,
        nodeId: string,
        key: string,
        record: Record<string, unknown>,
        now: number,
    ): void {
        if (!from || from === self) return;
        const gen = Math.floor(Number(record.g) || 0);
        const hash = cleanHash(record.h);
        if (gen < 1 || !hash) return;
        this.remember(nodeId, from, key, gen, hash);
        if (this.hashMatches(nodeId, from, key, hash)) return;
        this.ask(nodeId, from, key, now);
    }

    private takeWant(
        from: number,
        self: number,
        nodeId: string,
        key: string,
        record: Record<string, unknown>,
        now: number,
    ): void {
        if (!from || from === self) return;
        const current = this.currentSend(nodeId, key);
        if (!current) return;
        const theirs = cleanHash(record.h);
        const missing = parseMissing(record.m, current.chunks.length);
        if (theirs && theirs === current.hash) {
            if (!missing.length) return;
            this.replyChunks(current, from, missing, now);
            return;
        }
        this.replyChunks(current, from, current.chunks.map((_, index) => index), now);
    }

    private ask(nodeId: string, member: number, key: string, now: number): boolean {
        const slot = doneKey(nodeId, member, key);
        if (now - (this.wantAt.get(slot) ?? 0) < WANT_MS) return false;
        const seen = this.seen.get(slot);
        const box = this.inbox.get(slot);
        const local = this.done.get(slot)?.hash ?? "";
        const same = Boolean(box && seen && box.hash === seen.hash);
        const wantHash = seen?.hash ?? "";
        if (!this.allowTry(this.wantTries, slot, wantHash)) return false;
        const sent = sendSceneMessage(member, {
            __bd: "w",
            id: nodeId,
            k: key,
            h: same ? box!.hash : local,
            m: same ? missingList(box!) : "",
        });
        if (!sent) return false;
        this.wantAt.set(slot, now);
        this.noteTry(this.wantTries, slot, wantHash);
        return true;
    }

    private replyChunks(
        current: { nodeId: string; key: string; gen: number; hash: string; chunks: string[] },
        from: number,
        indexes: number[],
        now: number,
    ): void {
        const stamp = outKey(current.nodeId, current.key) + "\n" + from;
        if (now - (this.replyAt.get(stamp) ?? 0) < WANT_MS) return;
        if (!this.allowTry(this.replyTries, stamp, current.hash)) return;
        for (const index of indexes) {
            if (!sendSceneMessage(from, {
                __bd: "c",
                id: current.nodeId,
                k: current.key,
                g: current.gen,
                h: current.hash,
                i: index,
                n: current.chunks.length,
                t: current.chunks[index] ?? "",
            })) return;
        }
        this.replyAt.set(stamp, now);
        this.noteTry(this.replyTries, stamp, current.hash);
    }

    private currentSend(nodeId: string, key: string): { nodeId: string; key: string; gen: number; hash: string; chunks: string[] } | null {
        const slot = outKey(nodeId, key);
        const current = this.out.get(slot);
        if (current) return current;
        return this.last.get(slot) ?? null;
    }

    private remember(nodeId: string, from: number, key: string, gen: number, hash: string): void {
        const slot = doneKey(nodeId, from, key);
        const current = this.seen.get(slot);
        if (current && current.gen > gen) return;
        if (current && current.hash !== hash) this.wantTries.delete(slot);
        this.seen.set(slot, { nodeId, from, key, gen, hash });
    }

    private allowTry(store: Map<string, { hash: string; count: number }>, slot: string, hash: string): boolean {
        const current = store.get(slot);
        if (!current || current.hash !== hash) return true;
        return current.count < MAX_BIG_RETRY;
    }

    private noteTry(store: Map<string, { hash: string; count: number }>, slot: string, hash: string): void {
        const current = store.get(slot);
        const count = current && current.hash === hash ? current.count + 1 : 1;
        store.set(slot, { hash, count });
    }

    private dropTries(prefix: string, key = ""): void {
        for (const slot of [...this.wantTries.keys()]) {
            if (!slot.startsWith(prefix)) continue;
            if (key && !slot.endsWith("\n" + key)) continue;
            this.wantTries.delete(slot);
        }
        for (const slot of [...this.replyTries.keys()]) {
            if (!slot.startsWith(prefix)) continue;
            if (key && !slot.includes("\n" + key + "\n")) continue;
            this.replyTries.delete(slot);
        }
    }

    private hashMatches(nodeId: string, from: number, key: string, hash: string): boolean {
        return this.done.get(doneKey(nodeId, from, key))?.hash === hash;
    }
}

function missingList(box: Inbox): string {
    const missing: number[] = [];
    for (let i = 0; i < box.count; i++) if (!box.got[i]) missing.push(i);
    return missing.join(",").slice(0, 80);
}

function parseMissing(value: unknown, count: number): number[] {
    const list: number[] = [];
    for (const item of String(value ?? "").split(",")) {
        const index = Math.floor(Number(item));
        if (!Number.isFinite(index) || index < 0 || index >= count) continue;
        if (list.indexOf(index) < 0) list.push(index);
    }
    return list;
}

function hashText(text: string): string {
    let h1 = 2166136261;
    let h2 = 2166136261 ^ 0x9e3779b9;
    for (let i = 0; i < text.length; i++) {
        const code = text.charCodeAt(i);
        h1 = Math.imul(h1 ^ code, 16777619);
        h2 = Math.imul(h2 ^ code, 16777619);
    }
    return (h1 >>> 0).toString(16).padStart(8, "0") + (h2 >>> 0).toString(16).padStart(8, "0");
}

function cleanHash(value: unknown): string {
    const text = String(value ?? "").trim().toLowerCase();
    return /^[0-9a-f]{16}$/.test(text) ? text : "";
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

function roomMembers(): number[] {
    if (typeof ChatRoomCharacter === "undefined" || !Array.isArray(ChatRoomCharacter)) return [];
    const self = selfMember();
    const list: number[] = [];
    for (const character of ChatRoomCharacter) {
        const member = character?.MemberNumber;
        if (typeof member !== "number" || member <= 0 || member === self) continue;
        if (list.indexOf(member) < 0) list.push(member);
    }
    return list;
}