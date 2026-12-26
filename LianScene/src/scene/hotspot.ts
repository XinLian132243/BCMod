/** 图片热点：完全透明的像素不算点中。模型和以后放置的图，先画成遮罩画布，再走同一套判定和描边。 */

const OUTLINE = "#9ad7ff";

export class ImageHotspot {
    private source: HTMLCanvasElement | null = null;
    private stamp = Number.NaN;
    private width = 0;
    private height = 0;
    private alpha: Uint8Array | null = null;
    private outlineCanvas: HTMLCanvasElement | null = null;
    private outlineStamp = Number.NaN;
    private outlineColor = "";
    private outlineWidth = 0;
    private drawn = 0;

    /** 描边画布会复用同一个对象。每重画一次这个数加一，贴图靠它判断要不要重新上传。 */
    get outlineVersion(): number {
        return this.drawn;
    }

    /** stamp 变了才重新读像素。同一张画布内容更新时把 stamp 加上去。 */
    bind(source: HTMLCanvasElement, stamp: number): void {
        if (this.source === source && this.stamp === stamp && this.alpha && this.width === source.width && this.height === source.height) return;
        this.source = source;
        this.stamp = stamp;
        this.alpha = null;
        this.outlineCanvas = null;
        this.read();
    }

    /** 读到了像素。跨域或 WebGL 画布读不到时为假，调用方要自己退回整框判定。 */
    readable(): boolean {
        return Boolean(this.alpha && this.width > 0 && this.height > 0);
    }

    /** u、v 是 0 到 1。flipY 为真时，v=1 对应画布顶部，和 Three 平面一致。 */
    hit(u: number, v: number, flipY = true): boolean {
        if (!this.alpha || this.width < 1 || this.height < 1) return false;
        if (!(u >= 0 && u <= 1 && v >= 0 && v <= 1)) return false;
        const x = Math.min(this.width - 1, Math.max(0, Math.floor(u * this.width)));
        const y = Math.min(this.height - 1, Math.max(0, Math.floor((flipY ? 1 - v : v) * this.height)));
        return this.alpha[y * this.width + x] > 0;
    }

    /** 非完全透明区域的外轮廓。没有内容时返回 null。 */
    outline(color = OUTLINE, width = 2): HTMLCanvasElement | null {
        if (!this.alpha || this.width < 1 || this.height < 1) return null;
        const stroke = Math.max(1, Math.round(width));
        if (this.outlineCanvas && this.outlineStamp === this.stamp && this.outlineColor === color && this.outlineWidth === stroke) {
            return this.outlineCanvas;
        }
        const canvas = this.outlineCanvas ?? document.createElement("canvas");
        canvas.width = this.width;
        canvas.height = this.height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return null;
        const edge = traceEdge(this.alpha, this.width, this.height, stroke);
        const image = ctx.createImageData(this.width, this.height);
        const rgb = parseColor(color);
        let painted = false;
        for (let i = 0; i < edge.length; i++) {
            if (!edge[i]) continue;
            painted = true;
            const at = i * 4;
            image.data[at] = rgb.r;
            image.data[at + 1] = rgb.g;
            image.data[at + 2] = rgb.b;
            image.data[at + 3] = 255;
        }
        ctx.putImageData(image, 0, 0);
        this.drawn += 1;
        this.outlineCanvas = canvas;
        this.outlineStamp = this.stamp;
        this.outlineColor = color;
        this.outlineWidth = stroke;
        return painted ? canvas : null;
    }

    private read(): void {
        const source = this.source;
        if (!source || source.width < 1 || source.height < 1) {
            this.width = 0;
            this.height = 0;
            this.alpha = null;
            return;
        }
        this.width = source.width;
        this.height = source.height;
        try {
            const ctx = source.getContext("2d", { willReadFrequently: true });
            if (!ctx) {
                this.alpha = null;
                return;
            }
            const data = ctx.getImageData(0, 0, this.width, this.height).data;
            const alpha = new Uint8Array(this.width * this.height);
            for (let i = 0, p = 3; i < alpha.length; i++, p += 4) alpha[i] = data[p];
            this.alpha = alpha;
        } catch {
            this.alpha = null;
        }
    }
}

function traceEdge(alpha: Uint8Array, width: number, height: number, stroke: number): Uint8Array {
    const edge = new Uint8Array(width * height);
    for (let y = 0; y < height; y++) {
        for (let x = 0; x < width; x++) {
            const i = y * width + x;
            if (alpha[i] === 0) continue;
            if (x === 0 || y === 0 || x === width - 1 || y === height - 1 || openNeighbor(alpha, width, height, x, y)) edge[i] = 1;
        }
    }
    if (stroke <= 1) return edge;
    let current = edge;
    for (let pass = 1; pass < stroke; pass++) {
        const next = new Uint8Array(current);
        for (let y = 0; y < height; y++) {
            for (let x = 0; x < width; x++) {
                if (!current[y * width + x]) continue;
                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        const nx = x + dx;
                        const ny = y + dy;
                        if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
                        next[ny * width + nx] = 1;
                    }
                }
            }
        }
        current = next;
    }
    return current;
}

function openNeighbor(alpha: Uint8Array, width: number, height: number, x: number, y: number): boolean {
    for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= width || ny >= height) return true;
            if (alpha[ny * width + nx] === 0) return true;
        }
    }
    return false;
}

function parseColor(color: string): { r: number; g: number; b: number } {
    const hex = color.trim();
    if (/^#[0-9a-fA-F]{6}$/.test(hex)) {
        return {
            r: Number.parseInt(hex.slice(1, 3), 16),
            g: Number.parseInt(hex.slice(3, 5), 16),
            b: Number.parseInt(hex.slice(5, 7), 16),
        };
    }
    return { r: 154, g: 215, b: 255 };
}
