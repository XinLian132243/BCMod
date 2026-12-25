declare module "zstd-wasm/module" {
    export function initialize(loadBinary: () => Promise<ArrayBuffer | Uint8Array>): Promise<void>;
}

declare module "zstd-wasm/compress" {
    export function compress(buf: Uint8Array, level?: number): Uint8Array;
}

declare module "zstd-wasm/decompress" {
    export function decompress(buf: Uint8Array, opts?: { defaultHeapSize?: number }): Uint8Array;
}

declare module "zstd-wasm/binary" {
    const bytes: Uint8Array;
    export default bytes;
}
