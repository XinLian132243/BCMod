/** 2D 播放：天空和背景已经铺在 1000 画布上，再按原作压暗和染色贴回左侧。 */

interface ScreenRect {
    x: number;
    y: number;
    w: number;
    h: number;
}

interface BackgroundPaint {
    blur?: number;
    darken?: number;
    tints?: { r: number; g: number; b: number; a: number }[];
}

declare function DrawRect(x: number, y: number, w: number, h: number, color: string): void;
declare const MainCanvas: CanvasRenderingContext2D;
declare function ChatRoomIsCustomized(): boolean;

export function paintFittedBackground(
    picture: CanvasImageSource | null,
    bounds: ScreenRect,
    dest: [number, number, number, number] | null,
    opts: BackgroundPaint,
): void {
    const darken = opts.darken ?? 1;
    const tints = opts.tints ?? [];
    const paintTints = (): void => {
        for (const tint of tints) DrawRect(bounds.x, bounds.y, bounds.w, bounds.h, `rgba(${tint.r},${tint.g},${tint.b},${tint.a})`);
    };
    if (!(darken > 0) || !picture || !dest) {
        DrawRect(bounds.x, bounds.y, bounds.w, bounds.h, "#000");
        paintTints();
        return;
    }
    const blur = opts.blur ?? 0;
    MainCanvas.drawImage(picture, bounds.x, bounds.y, bounds.w, bounds.h, bounds.x, bounds.y, bounds.w, bounds.h);
    if (blur > 0) {
        MainCanvas.filter = `blur(${blur}px)`;
        MainCanvas.drawImage(picture, dest[0], dest[1], dest[2], dest[3], dest[0], dest[1], dest[2], dest[3]);
        MainCanvas.filter = "none";
    }
    const filter = ChatRoomData?.Custom?.ImageFilter;
    if (ChatRoomIsCustomized() && filter) DrawRect(dest[0], dest[1], dest[2], dest[3], filter);
    if (darken < 1) DrawRect(bounds.x, bounds.y, bounds.w, bounds.h, `rgba(0,0,0,${1 - darken})`);
    paintTints();
}
