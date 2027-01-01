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
    // DrawCharacter 把角色中心放在 X+250。画布加宽后要把落点右移，身子才停在画布正中。
    const x = dest.canvas.width / 2 - 250;
    draw(character, x, 0, 1, {
        destCanvas: dest,
        drawName: false,
        drawOverlay: false,
        drawArousalMeter: false,
        respectHeightRatio: true,
    });
}

function canvasWidth(character: Character): number {
    return Math.max(500, character.Canvas?.width ?? 500, character.CanvasBlink?.width ?? 0);
}

/** 按当前画布宽度画一张 1000 高的立绘。插件若在绘制时才加宽，会再画一次。 */
export function paintCharacter(character: Character, canvas: HTMLCanvasElement): HTMLCanvasElement | null {
    const draw = () => {
        const width = canvasWidth(character);
        if (canvas.width !== width || canvas.height !== 1000) {
            canvas.width = width;
            canvas.height = 1000;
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
