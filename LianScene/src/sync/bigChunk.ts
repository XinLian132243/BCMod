import { BIG_CHUNK, PROTOCOL_JSON_MAX } from "./limits";

/** 按协议 JSON 实际长度切开压缩后的大数据正文。 */

export function splitBigChunks(text: string): string[] {
    if (!text) return [""];
    const chunks: string[] = [];
    let at = 0;
    while (at < text.length) {
        const size = fitChunk(text, at);
        chunks.push(text.slice(at, at + size));
        at += size;
    }
    return chunks;
}

function fitChunk(text: string, at: number): number {
    const remain = text.length - at;
    let low = 1;
    let high = Math.min(BIG_CHUNK, remain);
    let best = 1;
    while (low <= high) {
        const mid = (low + high) >> 1;
        if (chunkFits(text.slice(at, at + mid))) {
            best = mid;
            low = mid + 1;
        } else high = mid - 1;
    }
    return best;
}

function chunkFits(piece: string): boolean {
    const packed = JSON.stringify({
        __bd: "c",
        id: "xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx",
        k: "k".repeat(32),
        g: 999999,
        h: "ffffffffffffffff",
        i: 15,
        n: 16,
        t: piece,
    });
    return packed.length <= PROTOCOL_JSON_MAX;
}
