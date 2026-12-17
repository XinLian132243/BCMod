/** 房间背景、2D 背景和叠图共用的取样约定：片段着色器只采 vUv。 */

export const PLATE_VERTEX = `varying vec2 vUv;
void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
}`;

/** 叠在背景上的图片。没有自定义着色器时用这一份。 */
export const IMAGE_FRAGMENT = `uniform sampler2D uMap;
varying vec2 vUv;
void main() {
    gl_FragColor = linearToOutputTexel(texture2D(uMap, vUv));
}`;

/** 旧着色器没写 vUv 时补上，避免链接失败。 */
export function ensureUv(source: string): string {
    return source.includes("vUv") ? source : `varying vec2 vUv;\n${source}`;
}

export function samplerNames(source: string): string[] {
    const names: string[] = [];
    const pattern = /uniform\s+sampler2D\s+([A-Za-z_][A-Za-z0-9_]*)/g;
    let found = pattern.exec(source);
    while (found) {
        names.push(found[1] ?? "");
        found = pattern.exec(source);
    }
    return names.filter(Boolean);
}

export function samplerKey(source: string): string {
    return samplerNames(source).join(",");
}

/** 片段着色器里声明的采样器，再加上面板上多写的引用。保留名留给引擎自己用。没选图时网址是空的。 */
export function samplerSlots(source: string, maps: { name: string; url: string }[] | undefined, reserved: ReadonlySet<string>): { name: string; url: string }[] {
    const urls = new Map<string, string>();
    for (const name of samplerNames(source)) {
        if (reserved.has(name)) continue;
        urls.set(name, "");
    }
    for (const map of maps ?? []) {
        if (reserved.has(map.name) || !/^[A-Za-z_][A-Za-z0-9_]*$/.test(map.name)) continue;
        urls.set(map.name, map.url);
    }
    return [...urls].map(([name, url]) => ({ name, url }));
}

export function writeTime(uniforms: { uTime?: { value: unknown } } | undefined, seconds: number): void {
    const slot = uniforms?.uTime;
    if (slot) slot.value = seconds;
}
