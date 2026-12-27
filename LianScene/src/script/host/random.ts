/** 脚本用的安全随机数。QuickJS 的 Math.random 可以被预测，洗牌和分身份要走这里。 */

const MAX_SHUFFLE = 256;
const SPAN = 0x100000000;

function randomUint32(): number {
    const buf = new Uint32Array(1);
    crypto.getRandomValues(buf);
    return buf[0] ?? 0;
}

/** [0, n) 内均匀分布的整数。n 不是 2 到 2^32 之间的数时返回 0。 */
export function randomInt(n: unknown): number {
    const max = Math.floor(Number(n));
    if (!(max > 1) || max > SPAN) return 0;
    // 丢掉尾部不整除的一段，避免取模偏差。
    const limit = SPAN - (SPAN % max);
    for (;;) {
        const value = randomUint32();
        if (value < limit) return value % max;
    }
}

/** 返回打乱后的新数组。不是数组或超过 256 项时返回 null。 */
export function randomShuffle(list: unknown): unknown[] | null {
    if (!Array.isArray(list) || list.length > MAX_SHUFFLE) return null;
    const out = list.slice();
    for (let i = out.length - 1; i > 0; i--) {
        const j = randomInt(i + 1);
        const keep = out[i];
        out[i] = out[j];
        out[j] = keep;
    }
    return out;
}
