import { ristretto255, ristretto255_hasher } from "@noble/curves/ed25519";
import { randomShuffle } from "./random";

/**
 * 脚本用的加密原语（deck@1 的 sealed 发牌靠它）。只做 ristretto255 上的标量乘法，不知道牌和桌子。
 * 私钥留在这里，脚本只拿到 "#编号"。公开的钥匙和点都写成 43 位 base64url。
 * 耗时的运算排队，每帧由 pumpScriptCrypto 算一小段，脚本之后用 poll 取结果。
 */

const Point = ristretto255.Point;
const Fn = Point.Fn;
const DST = "LianScene-deck-v1";
const TEXT = new TextEncoder();

export const CRYPTO_MAX_JOBS = 2;
export const CRYPTO_MAX_POINTS = 64;
export const CRYPTO_MAX_KEYS = 128;
const MAX_RESULTS = 8;
const MAX_NAME = 64;
const PUMP_MS = 8;

type JobKind = "encode" | "lock" | "unlock";

interface Job {
    id: string;
    kind: JobKind;
    input: string[];
    scalars: bigint[];
    out: string[];
    at: number;
    failed: boolean;
}

interface NodeCrypto {
    keys: Map<string, bigint>;
    jobs: Map<string, Job>;
    done: Map<string, string[] | false>;
    seq: number;
}

const nodes = new Map<string, NodeCrypto>();
const queue: { node: string; job: Job }[] = [];

function stateOf(node: string): NodeCrypto | null {
    if (!node) return null;
    let state = nodes.get(node);
    if (!state) {
        state = { keys: new Map(), jobs: new Map(), done: new Map(), seq: 0 };
        nodes.set(node, state);
    }
    return state;
}

function toB64(bytes: Uint8Array): string {
    let bin = "";
    for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i] ?? 0);
    return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function fromB64(text: string): Uint8Array | null {
    if (typeof text !== "string" || text.length !== 43) return null;
    try {
        const padded = text.replace(/-/g, "+").replace(/_/g, "/") + "=";
        const bin = atob(padded);
        if (bin.length !== 32) return null;
        const out = new Uint8Array(32);
        for (let i = 0; i < 32; i++) out[i] = bin.charCodeAt(i);
        return out;
    } catch {
        return null;
    }
}

function encodePoint(point: InstanceType<typeof Point>): string {
    return toB64(point.toBytes());
}

function decodePoint(text: string): InstanceType<typeof Point> | null {
    const bytes = fromB64(text);
    if (!bytes) return null;
    try {
        return Point.fromBytes(bytes);
    } catch {
        return null;
    }
}

function encodeScalar(value: bigint): string {
    return toB64(Fn.toBytes(value));
}

function decodeScalar(text: string): bigint | null {
    const bytes = fromB64(text);
    if (!bytes) return null;
    try {
        const value = Fn.fromBytes(bytes);
        return value === 0n ? null : value;
    } catch {
        return null;
    }
}

function randomScalar(): bigint {
    for (;;) {
        const bytes = new Uint8Array(64);
        crypto.getRandomValues(bytes);
        let value = 0n;
        for (let i = 0; i < bytes.length; i++) value = (value << 8n) + BigInt(bytes[i] ?? 0);
        value %= Fn.ORDER;
        if (value !== 0n) return value;
    }
}

function asList(value: unknown): unknown[] | null {
    return Array.isArray(value) ? value : null;
}

function resolveScalar(state: NodeCrypto, key: unknown, unlock: boolean): bigint | null {
    if (typeof key !== "string" || !key) return null;
    if (key.charAt(0) === "#") {
        const secret = state.keys.get(key);
        if (secret == null) return null;
        return unlock ? Fn.inv(secret) : secret;
    }
    const pub = decodeScalar(key);
    if (pub == null) return null;
    return unlock ? Fn.inv(pub) : pub;
}

function resolveScalars(state: NodeCrypto, keys: unknown, count: number, unlock: boolean): bigint[] | null {
    if (typeof keys === "string") {
        const one = resolveScalar(state, keys, unlock);
        if (one == null) return null;
        return Array.from({ length: count }, () => one);
    }
    const list = asList(keys);
    if (!list || list.length !== count) return null;
    const out: bigint[] = [];
    for (const item of list) {
        const scalar = resolveScalar(state, item, unlock);
        if (scalar == null) return null;
        out.push(scalar);
    }
    return out;
}

function startJob(node: string, kind: JobKind, input: string[], scalars: bigint[]): string | null {
    const state = stateOf(node);
    if (!state) return null;
    if (state.jobs.size >= CRYPTO_MAX_JOBS) return null;
    // 没人来取的旧结果丢掉，免得一直占着名额让后面的任务开不了。
    while (state.done.size >= MAX_RESULTS) {
        const oldest = state.done.keys().next().value;
        if (oldest === undefined) break;
        state.done.delete(oldest);
    }
    state.seq += 1;
    const job: Job = { id: `j${state.seq}`, kind, input, scalars, out: [], at: 0, failed: false };
    state.jobs.set(job.id, job);
    queue.push({ node, job });
    return job.id;
}

export function cryptoNewKey(node: string): string | null {
    const state = stateOf(node);
    if (!state || state.keys.size >= CRYPTO_MAX_KEYS) return null;
    state.seq += 1;
    const id = `#${state.seq}`;
    state.keys.set(id, randomScalar());
    return id;
}

export function cryptoDropKey(node: string, keyId: unknown): boolean {
    const state = nodes.get(node);
    if (!state || typeof keyId !== "string") return false;
    return state.keys.delete(keyId);
}

export function cryptoHasKey(node: string, keyId: unknown): boolean {
    const state = nodes.get(node);
    return Boolean(state && typeof keyId === "string" && state.keys.has(keyId));
}

export function cryptoShare(node: string, keyId: unknown): string | null {
    const state = nodes.get(node);
    if (!state || typeof keyId !== "string") return null;
    const secret = state.keys.get(keyId);
    return secret == null ? null : encodeScalar(secret);
}

export function cryptoEncode(node: string, names: unknown): string | null {
    const list = asList(names);
    if (!list || !list.length || list.length > CRYPTO_MAX_POINTS) return null;
    const input: string[] = [];
    for (const item of list) {
        const name = String(item ?? "");
        if (!name || name.length > MAX_NAME) return null;
        input.push(name);
    }
    return startJob(node, "encode", input, []);
}

export function cryptoLock(node: string, keys: unknown, points: unknown): string | null {
    return startMul(node, "lock", keys, points, false);
}

export function cryptoUnlock(node: string, keys: unknown, points: unknown): string | null {
    return startMul(node, "unlock", keys, points, true);
}

function startMul(node: string, kind: JobKind, keys: unknown, points: unknown, unlock: boolean): string | null {
    const state = stateOf(node);
    const list = asList(points);
    if (!state || !list || !list.length || list.length > CRYPTO_MAX_POINTS) return null;
    const input: string[] = [];
    for (const item of list) {
        if (typeof item !== "string" || !decodePoint(item)) return null;
        input.push(item);
    }
    const scalars = resolveScalars(state, keys, input.length, unlock);
    if (!scalars) return null;
    return startJob(node, kind, input, scalars);
}

export function cryptoShuffle(points: unknown): string[] | null {
    const list = asList(points);
    if (!list || list.length > CRYPTO_MAX_POINTS) return null;
    for (const item of list) {
        if (typeof item !== "string" || !decodePoint(item)) return null;
    }
    return randomShuffle(list) as string[] | null;
}

/** 没算完返回 null；失败返回 false；成功返回点数组。取走后结果丢掉。 */
export function cryptoPoll(node: string, jobId: unknown): string[] | false | null {
    const state = nodes.get(node);
    if (!state || typeof jobId !== "string") return false;
    if (state.jobs.has(jobId)) return null;
    if (!state.done.has(jobId)) return false;
    const value = state.done.get(jobId) ?? false;
    state.done.delete(jobId);
    return value;
}

export function cryptoBusy(node: string): number {
    return nodes.get(node)?.jobs.size ?? 0;
}

function stepJob(job: Job): boolean {
    if (job.failed || job.at >= job.input.length) return true;
    try {
        if (job.kind === "encode") {
            const hashed = ristretto255_hasher.hashToCurve(TEXT.encode(job.input[job.at] ?? ""), { DST });
            const affine = hashed.toAffine ? hashed.toAffine() : null;
            if (!affine) {
                job.failed = true;
                return true;
            }
            job.out.push(encodePoint(Point.fromAffine(affine)));
        } else {
            const point = decodePoint(job.input[job.at] ?? "");
            const scalar = job.scalars[job.at];
            if (!point || scalar == null) {
                job.failed = true;
                return true;
            }
            job.out.push(encodePoint(point.multiply(scalar)));
        }
    } catch {
        job.failed = true;
        return true;
    }
    job.at += 1;
    return job.at >= job.input.length;
}

function finishJob(node: string, job: Job): void {
    const state = nodes.get(node);
    if (!state) return;
    state.jobs.delete(job.id);
    state.done.set(job.id, job.failed ? false : job.out);
}

/** 每帧算一小段排队中的加密任务，避免占满一帧。 */
export function pumpScriptCrypto(now = Date.now()): void {
    const deadline = now + PUMP_MS;
    while (queue.length && Date.now() < deadline) {
        const item = queue[0];
        if (!item) break;
        if (!nodes.get(item.node)?.jobs.has(item.job.id)) {
            queue.shift();
            continue;
        }
        if (stepJob(item.job)) {
            queue.shift();
            finishJob(item.node, item.job);
        }
    }
}

export function dropNodeCrypto(node: string): void {
    nodes.delete(node);
    for (let i = queue.length - 1; i >= 0; i--) {
        if (queue[i]?.node === node) queue.splice(i, 1);
    }
}

export function dropAllCrypto(): void {
    nodes.clear();
    queue.length = 0;
}
