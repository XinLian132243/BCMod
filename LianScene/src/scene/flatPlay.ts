/** 2D 播放：把整张背景按原作背景的铺法画进给定矩形。编辑不走这里。 */

interface ScreenRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

interface BackgroundPaint {
    inverted?: boolean;
    blur?: number;
    darken?: number;
    tints?: { r: number; g: number; b: number; a: number }[];
    sizeMode?: number;
}

declare function RectMakeRect(x: number, y: number, w: number, h: number): ScreenRect;
declare function RectFitIntoRect(source: ScreenRect, dest: ScreenRect, mode: number): [[number, number, number, number], [number, number, number, number]];
declare const DrawingResizeMode: { FillOriginalRatio: number };
declare function DrawRect(x: number, y: number, w: number, h: number, color: string): void;
declare const MainCanvas: CanvasRenderingContext2D;
declare function ChatRoomIsCustomized(): boolean;

export function paintOfficialBackground(picture: CanvasImageSource | null, bounds: ScreenRect, opts: BackgroundPaint): void {
    const darken = opts.darken ?? 1;
    const tints = opts.tints ?? [];
    const paintTints = (): void => {
        for (const tint of tints) DrawRect(bounds.x, bounds.y, bounds.w, bounds.h, `rgba(${tint.r},${tint.g},${tint.b},${tint.a})`);
    };
    if (!(darken > 0) || !picture) {
        DrawRect(bounds.x, bounds.y, bounds.w, bounds.h, "#000");
        paintTints();
        return;
    }
    const size = pictureSize(picture);
    const sizeMode = opts.sizeMode ?? DrawingResizeMode.FillOriginalRatio;
    const [source, dest] = RectFitIntoRect(RectMakeRect(0, 0, size.w, size.h), bounds, sizeMode);
    const blur = opts.blur ?? 0;
    if (blur > 0) MainCanvas.filter = `blur(${blur}px)`;
    if (opts.inverted) {
        MainCanvas.save();
        MainCanvas.translate(dest[0], dest[1] + dest[3]);
        MainCanvas.scale(1, -1);
        MainCanvas.drawImage(picture, source[0], source[1], source[2], source[3], 0, 0, dest[2], dest[3]);
        MainCanvas.restore();
    } else {
        MainCanvas.drawImage(picture, ...source, ...dest);
    }
    const filter = ChatRoomData?.Custom?.ImageFilter;
    if (ChatRoomIsCustomized() && filter) DrawRect(dest[0], dest[1], dest[2], dest[3], filter);
    if (blur > 0) MainCanvas.filter = "none";
    if (darken < 1) DrawRect(bounds.x, bounds.y, bounds.w, bounds.h, `rgba(0,0,0,${1 - darken})`);
    paintTints();
}

function pictureSize(picture: CanvasImageSource): { w: number; h: number } {
    if (picture instanceof HTMLCanvasElement) return { w: picture.width, h: picture.height };
    if (picture instanceof HTMLImageElement) return { w: picture.naturalWidth || picture.width, h: picture.naturalHeight || picture.height };
    return { w: 1, h: 1 };
}
