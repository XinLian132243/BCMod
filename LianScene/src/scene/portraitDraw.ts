/**
 * BC 原版 DrawCharacter(..., Zoom = 1) 的逻辑输出窗口基准（像素）。
 * 对应 Bondage-College：CanvasDrawWidth = 500，聊天室绘制目标高度恒为 1000 * Zoom。
 * 第三方插件（如 echo-clothing-ext）可能扩展 C.Canvas.width（例如 500 -> 1000）或调整画布尺寸，
 * 物理换算始终以“每 PORTRAIT_CANVAS_H 逻辑像素 = PORTRAIT_H 米”为准，不因画布扩宽/扩高改变角色身高。
 */
export const PORTRAIT_CANVAS_W = 500;
export const PORTRAIT_CANVAS_H = 1000;

/** 按恒定像素物理比例尺，把任意尺寸（含第三方插件修改）的立绘画布换算成世界宽高（米）。 */
export function portraitWorldSize(width: number, height: number, portraitH: number): { width: number; height: number } {
    const w = Number.isFinite(width) && width > 0 ? width : PORTRAIT_CANVAS_W;
    const h = Number.isFinite(height) && height > 0 ? height : PORTRAIT_CANVAS_H;
    const metersPerPx = portraitH / PORTRAIT_CANVAS_H;
    return {
        width: w * metersPerPx,
        height: h * metersPerPx,
    };
}

/** 把角色画到离屏画布。走 DrawCharacter，身高和加宽画布都由原作与插件处理。 */
export function drawPortrait(character: Character, dest: CanvasRenderingContext2D): void {
    const draw = DrawCharacter as unknown as (
        character: Character,
        x: number,
        y: number,
        zoom: number,
        options: {
            destCanvas: CanvasRenderingContext2D;
            drawName: boolean;
            drawOverlay: boolean;
            drawArousalMeter: boolean;
            respectHeightRatio: boolean;
        },
    ) => void;
    // DrawCharacter 把角色中心放在 X + PORTRAIT_CANVAS_W / 2。画布加宽后把落点右移，身子才停在画布正中。
    const x = dest.canvas.width / 2 - PORTRAIT_CANVAS_W / 2;
    draw(character, x, 0, 1, {
        destCanvas: dest,
        drawName: false,
        drawOverlay: false,
        drawArousalMeter: false,
        respectHeightRatio: true,
    });
}

function canvasWidth(character: Character): number {
    return Math.max(PORTRAIT_CANVAS_W, character.Canvas?.width ?? PORTRAIT_CANVAS_W, character.CanvasBlink?.width ?? 0);
}

/** 按当前画布宽度画一张 PORTRAIT_CANVAS_H 高的立绘。插件若在绘制时才加宽，会再画一次。 */
export function paintCharacter(character: Character, canvas: HTMLCanvasElement): HTMLCanvasElement | null {
    const draw = () => {
        const width = canvasWidth(character);
        if (canvas.width !== width || canvas.height !== PORTRAIT_CANVAS_H) {
            canvas.width = width;
            canvas.height = PORTRAIT_CANVAS_H;
        }
        const ctx = canvas.getContext("2d");
        if (!ctx) return false;
        ctx.clearRect(0, 0, canvas.width, canvas.height);
        drawPortrait(character, ctx);
        return true;
    };
    if (!draw()) return null;
    if (canvasWidth(character) !== canvas.width) draw();
    return canvas;
}
