/** ZeroMQ Z85。字符集避开 JSON 的引号和反斜杠。开头一位记下补齐的字节数。 */

const Z85 = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ.-:+=^!/*?&<>()[]{}@%$#";
const Z85_INDEX = new Map([...Z85].map((ch, index) => [ch, index]));

export function z85Encode(bytes: Uint8Array): string {
    const pad = (4 - (bytes.length % 4)) % 4;
    const data = pad ? new Uint8Array(bytes.length + pad) : bytes;
    if (pad) data.set(bytes);
    let out = String(pad);
    for (let i = 0; i < data.length; i += 4) {
        let value = ((data[i] << 24) | (data[i + 1] << 16) | (data[i + 2] << 8) | data[i + 3]) >>> 0;
        let chunk = "";
        for (let n = 0; n < 5; n++) {
            chunk = Z85[value % 85] + chunk;
            value = Math.floor(value / 85);
        }
        out += chunk;
    }
    return out;
}

export function z85Decode(text: string): Uint8Array | null {
    if (text.length < 1) return null;
    const pad = text.charCodeAt(0) - 48;
    if (pad < 0 || pad > 3) return null;
    const body = text.slice(1);
    if (body.length % 5 !== 0) return null;
    const out = new Uint8Array((body.length / 5) * 4);
    for (let i = 0, o = 0; i < body.length; i += 5, o += 4) {
        let value = 0;
        for (let n = 0; n < 5; n++) {
            const digit = Z85_INDEX.get(body[n + i]);
            if (digit === undefined) return null;
            value = value * 85 + digit;
        }
        if (value > 0xffffffff) return null;
        out[o] = (value >>> 24) & 255;
        out[o + 1] = (value >>> 16) & 255;
        out[o + 2] = (value >>> 8) & 255;
        out[o + 3] = value & 255;
    }
    return pad ? out.subarray(0, out.length - pad) : out;
}
