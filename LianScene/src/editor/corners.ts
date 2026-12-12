import { onlineAsset } from "../assetUrl";
import { farWallCorners, floorOutline, roomGrids, standingBox, type RoomMark } from "../scene/roomBox";
import { clampRoomScale, DEFAULT_FIXED_PITCH, DEFAULT_FOV, DEFAULT_ROOM_SCALE, FIXED_PITCH_MAX, FIXED_PITCH_MIN, FOV_MAX, FOV_MIN, ROOM_SCALE_MAX, ROOM_SCALE_MIN, defaultCorners, type ImagePoint, type ImageRect } from "../types";

const NAMES = ["左上", "右上", "右下", "左下"];

function clamp(value: number, min: number, max: number): number {
    return Math.min(max, Math.max(min, value));
}

function copyPoints(points: ImagePoint[]): ImagePoint[] {
    return points.map((point) => ({ u: point.u, v: point.v }));
}

function squareImage(url: string, pad = 0): { frame: HTMLDivElement; img: HTMLImageElement; miss: HTMLDivElement; load: () => void } {
    const frame = document.createElement("div");
    frame.style.cssText = `position:relative;display:inline-block;line-height:0;padding:${pad}px;background:#141210;`;
    const img = document.createElement("img");
    img.draggable = false;
    img.alt = "";
    const edge = pad > 0 ? "outline:1px dashed rgba(243,239,230,.45);" : "";
    img.style.cssText = `display:block;width:auto;height:auto;max-width:min(78vw,1100px);max-height:68vh;object-fit:contain;user-select:none;background:#111;${edge}`;
    const miss = document.createElement("div");
    miss.textContent = "图片加载失败";
    miss.style.cssText = "display:none;width:min(78vw,720px);height:42vh;place-items:center;color:#a8a39a;font:14px sans-serif;";
    frame.append(img, miss);
    return {
        frame,
        img,
        miss,
        load: () => {
            img.src = onlineAsset(url);
        },
    };
}

function svgOverlay(): SVGSVGElement {
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:1;";
    return svg;
}

function pathOf(lines: ImagePoint[][], img: HTMLImageElement, frame: HTMLDivElement): string {
    const rect = img.getBoundingClientRect();
    const parent = frame.getBoundingClientRect();
    if (rect.width < 2) return "";
    const ox = rect.left - parent.left;
    const oy = rect.top - parent.top;
    return lines.map((line) => line.map((point, index) => {
        const x = ox + point.u * rect.width;
        const y = oy + point.v * rect.height;
        return `${index === 0 ? "M" : "L"}${x.toFixed(1)} ${y.toFixed(1)}`;
    }).join(" ")).join(" ");
}

function drawPath(svg: SVGSVGElement, d: string, color: string, width: number): void {
    if (!d) return;
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    path.setAttribute("fill", "none");
    path.setAttribute("stroke", color);
    path.setAttribute("stroke-width", String(width));
    path.setAttribute("stroke-linejoin", "round");
    svg.appendChild(path);
}

function slider(label: string, min: number, max: number, step: number, value: number, onInput: (value: number) => void, digits = 1): HTMLElement {
    const row = document.createElement("label");
    row.style.cssText = "display:flex;align-items:center;gap:8px;margin:6px 0;font:13px sans-serif;";
    const name = document.createElement("span");
    name.textContent = label;
    name.style.width = "72px";
    const input = document.createElement("input");
    input.type = "range";
    input.min = String(min);
    input.max = String(max);
    input.step = String(step);
    input.value = String(value);
    input.style.flex = "1";
    const readout = document.createElement("span");
    readout.style.width = "48px";
    readout.textContent = value.toFixed(digits);
    input.oninput = () => {
        const next = Number(input.value);
        readout.textContent = next.toFixed(digits);
        onInput(next);
    };
    row.append(name, input, readout);
    return row;
}

function shell(title: string): { root: HTMLDivElement; box: HTMLDivElement } {
    const root = document.createElement("div");
    root.style.cssText = "position:fixed;inset:0;z-index:200000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;";
    const box = document.createElement("div");
    box.style.cssText = "background:#1c1a17;color:#f3efe6;padding:16px;border-radius:8px;max-width:96vw;max-height:96vh;overflow:auto;";
    const heading = document.createElement("div");
    heading.textContent = title;
    heading.style.cssText = "margin-bottom:8px;line-height:1.45;max-width:72vw;";
    box.appendChild(heading);
    root.appendChild(box);
    return { root, box };
}

function markFrom(initial: Partial<RoomMark> | undefined): RoomMark {
    const corners = initial?.corners?.length === 4 ? copyPoints(initial.corners) : defaultCorners();
    const pitch = Number.isFinite(initial?.pitch) ? clamp(initial!.pitch as number, FIXED_PITCH_MIN, FIXED_PITCH_MAX) : DEFAULT_FIXED_PITCH;
    const fov = Number.isFinite(initial?.fov) ? clamp(initial!.fov as number, FOV_MIN, FOV_MAX) : DEFAULT_FOV;
    return { corners, pitch, fov, roomScale: clampRoomScale(initial?.roomScale ?? DEFAULT_ROOM_SCALE) };
}

const CANVAS_UPPER = 700;

/** 主角当前立绘，裁成和场景里一样的站立范围。 */
export function playerPortrait(): HTMLCanvasElement | null {
    if (typeof Player === "undefined") return null;
    try {
        if (Player.MustDraw || !Player.Canvas) CharacterLoadCanvas(Player);
    } catch {
        return null;
    }
    const source = Player.Canvas;
    if (!source) return null;
    const ratio = Player.HeightRatio || 1;
    const proportion = Player.HeightRatioProportion ?? 1;
    const modifier = Player.HeightModifier || 0;
    const yOffset = 1000 * (1 - ratio) * proportion - modifier * ratio;
    const srcH = Math.min(source.height, Math.max(1, 1000 / ratio));
    const shift = Number.isFinite(yOffset) ? yOffset / ratio : 0;
    let srcY = CANVAS_UPPER - shift;
    if (srcY < 0) srcY = 0;
    if (srcY + srcH > source.height) srcY = Math.max(0, source.height - srcH);
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, source.width);
    canvas.height = Math.max(1, Math.round(srcH));
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(source, 0, srcY, source.width, srcH, 0, 0, canvas.width, canvas.height);
    canvas.style.cssText = "position:absolute;z-index:1;pointer-events:none;visibility:hidden;width:0;height:0;";
    return canvas;
}

/** 把立绘摆在绿色网格正中，身高跟地图里同一位置的人一致。 */
export function layoutStanding(portrait: HTMLElement, img: HTMLImageElement, frame: HTMLElement, mark: RoomMark): void {
    const rect = img.getBoundingClientRect();
    const parent = frame.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const aspect = img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
    const ratio = typeof Player !== "undefined" && Player.HeightRatio ? Player.HeightRatio : 1;
    const box = standingBox(mark, aspect, ratio);
    portrait.style.visibility = "visible";
    portrait.style.left = `${rect.left - parent.left + box.u * rect.width}px`;
    portrait.style.top = `${rect.top - parent.top + box.v * rect.height}px`;
    portrait.style.width = `${Math.max(1, box.w * rect.width)}px`;
    portrait.style.height = `${Math.max(1, box.h * rect.height)}px`;
}

/** 拖地面的四个角，并对照主角身高。背景图按原比例显示。 */
export function editCorners(url: string, initial: Partial<RoomMark> | undefined, blocksIn: ImageRect[] | undefined, done: (mark: RoomMark, blocks: ImageRect[]) => void): void {
    const mark = markFrom(initial);
    const blocks = (blocksIn ?? []).map((rect) => ({ ...rect }));
    const { root, box } = shell("四个点是地面的左上、右上、右下、左下。绿网格用来对地板。地面中央是你自己的立绘，拖房间大小让身高和背景对齐。背景图会原样铺满画面。");
    const { frame, img, miss, load } = squareImage(url, 160);
    const svg = svgOverlay();
    const portrait = playerPortrait();
    if (portrait) frame.appendChild(portrait);
    frame.appendChild(svg);
    const handles = NAMES.map((name, index) => {
        const handle = document.createElement("div");
        handle.textContent = `${index + 1} ${name}`;
        handle.style.cssText = "position:absolute;z-index:2;min-width:22px;height:26px;padding:0 7px;margin:-13px 0 0 -13px;border-radius:13px;border:2px solid #1c1a17;background:#e7b15a;color:#1c1a17;font:bold 12px sans-serif;display:flex;align-items:center;justify-content:center;cursor:grab;white-space:nowrap;touch-action:none;";
        frame.appendChild(handle);
        return handle;
    });
    const place = () => {
        if (!root.isConnected) return;
        const rect = img.getBoundingClientRect();
        const parent = frame.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) {
            requestAnimationFrame(place);
            return;
        }
        svg.replaceChildren();
        try {
            const grids = roomGrids(mark);
            drawPath(svg, pathOf(grids.floor, img, frame), "rgba(120,220,140,.9)", 1.4);
        } catch {
            // 网格画不出来时仍可拖点。
        }
        if (portrait) layoutStanding(portrait, img, frame, mark);
        handles.forEach((handle, index) => {
            const point = mark.corners[index];
            handle.style.left = `${rect.left - parent.left + point.u * rect.width}px`;
            handle.style.top = `${rect.top - parent.top + point.v * rect.height}px`;
        });
    };
    const fail = (): void => {
        portrait?.remove();
        svg.remove();
        for (const handle of handles) handle.remove();
        img.style.display = "none";
        miss.style.display = "grid";
    };
    img.onload = () => {
        if (img.naturalWidth < 1) {
            fail();
            return;
        }
        place();
    };
    img.onerror = fail;
    let drag = -1;
    const onMove = (event: PointerEvent) => {
        if (drag < 0) return;
        const rect = img.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) return;
        const point = mark.corners[drag];
        const frameRect = frame.getBoundingClientRect();
        const limitU = Math.max(0.05, (rect.left - frameRect.left) / rect.width);
        const limitV = Math.max(0.05, (rect.top - frameRect.top) / rect.height);
        point.u = clamp((event.clientX - rect.left) / rect.width, -limitU, 1 + limitU);
        point.v = clamp((event.clientY - rect.top) / rect.height, -limitV, 1 + limitV);
        place();
    };
    const onUp = () => {
        drag = -1;
    };
    handles.forEach((handle, index) => {
        handle.addEventListener("pointerdown", (event) => {
            drag = index;
            handle.setPointerCapture(event.pointerId);
            event.preventDefault();
        });
        handle.addEventListener("pointermove", onMove);
        handle.addEventListener("pointerup", onUp);
        handle.addEventListener("pointercancel", onUp);
    });
    const row = document.createElement("div");
    row.style.cssText = "margin-top:8px;line-height:normal;";
    const ok = document.createElement("button");
    ok.textContent = "生成";
    const cancel = document.createElement("button");
    cancel.textContent = "取消";
    ok.style.marginRight = "8px";
    ok.onclick = () => {
        root.remove();
        done({
            corners: copyPoints(mark.corners),
            pitch: mark.pitch,
            fov: mark.fov,
            roomScale: mark.roomScale,
        }, blocks.map((rect) => ({ ...rect })));
    };
    cancel.onclick = () => root.remove();
    const blocksButton = document.createElement("button");
    blocksButton.textContent = "标禁止通行";
    blocksButton.style.marginRight = "8px";
    blocksButton.onclick = () => {
        editBlocks(url, mark, blocks, (next) => {
            blocks.splice(0, blocks.length, ...next.map((rect) => ({ ...rect })));
            blocksButton.textContent = blocks.length ? `标禁止通行（${blocks.length}）` : "标禁止通行";
        });
    };
    if (blocks.length) blocksButton.textContent = `标禁止通行（${blocks.length}）`;
    row.append(blocksButton, ok, cancel);
    box.append(
        slider("房间大小", ROOM_SCALE_MIN, ROOM_SCALE_MAX, 0.01, mark.roomScale, (roomScale) => {
            mark.roomScale = roomScale;
            place();
        }, 2),
        frame,
        row,
    );
    document.body.appendChild(root);
    load();
    if (img.complete && img.naturalWidth > 0) place();
}

/** 在背景图上拖出地面不能走的矩形。只挡走路，不遮画面。 */
export function editBlocks(url: string, mark: RoomMark, initial: ImageRect[] | undefined, done: (blocks: ImageRect[]) => void): void {
    const blocks = (initial ?? []).map((rect) => ({ ...rect }));
    const { root, box } = shell("在地面上拖出不能走的区域。可画多块，点一块上的叉删掉。画面上的原图不变。");
    const { frame, img, miss, load } = squareImage(url);
    const svg = svgOverlay();
    frame.appendChild(svg);
    const layer = document.createElement("div");
    layer.style.cssText = "position:absolute;inset:0;z-index:2;";
    frame.appendChild(layer);
    let draft: { u: number; v: number; x: number; y: number } | null = null;
    const paint = () => {
        if (!root.isConnected) return;
        const rect = img.getBoundingClientRect();
        if (rect.width < 2) {
            requestAnimationFrame(paint);
            return;
        }
        svg.replaceChildren();
        try {
            const outline = floorOutline(mark);
            drawPath(svg, pathOf(outline.length >= 2 ? [[...outline, outline[0]]] : [], img, frame), "rgba(120,220,140,.95)", 2);
        } catch {
            // 轮廓画不出来时仍可框选。
        }
        layer.replaceChildren();
        const show = (item: ImageRect, remove: (() => void) | null) => {
            const box = document.createElement("div");
            box.style.cssText = `position:absolute;left:${item.u * 100}%;top:${item.v * 100}%;width:${item.w * 100}%;height:${item.h * 100}%;background:rgba(231,120,90,.28);border:2px solid #e7785a;box-sizing:border-box;`;
            if (remove) {
                const close = document.createElement("button");
                close.textContent = "×";
                close.style.cssText = "position:absolute;top:0;right:0;width:22px;height:22px;border:0;background:#e7785a;color:#1c1a17;font:bold 16px sans-serif;cursor:pointer;line-height:22px;padding:0;";
                close.onpointerdown = (event) => {
                    event.stopPropagation();
                    event.preventDefault();
                    remove();
                };
                box.appendChild(close);
            }
            layer.appendChild(box);
        };
        blocks.forEach((item, index) => show(item, () => {
            blocks.splice(index, 1);
            paint();
        }));
        if (draft) {
            const u = Math.min(draft.u, draft.x);
            const v = Math.min(draft.v, draft.y);
            show({ u, v, w: Math.abs(draft.x - draft.u), h: Math.abs(draft.y - draft.v) }, null);
        }
    };
    const local = (event: PointerEvent) => {
        const rect = img.getBoundingClientRect();
        return {
            u: clamp((event.clientX - rect.left) / rect.width, 0, 1),
            v: clamp((event.clientY - rect.top) / rect.height, 0, 1),
        };
    };
    layer.addEventListener("pointerdown", (event) => {
        if (event.target !== layer) return;
        const point = local(event);
        draft = { u: point.u, v: point.v, x: point.u, y: point.v };
        layer.setPointerCapture(event.pointerId);
        paint();
    });
    layer.addEventListener("pointermove", (event) => {
        if (!draft) return;
        const point = local(event);
        draft.x = point.u;
        draft.y = point.v;
        paint();
    });
    const finish = () => {
        if (!draft) return;
        const u = Math.min(draft.u, draft.x);
        const v = Math.min(draft.v, draft.y);
        const w = Math.abs(draft.x - draft.u);
        const h = Math.abs(draft.y - draft.v);
        draft = null;
        if (w >= 0.02 && h >= 0.02) blocks.push({ u, v, w, h });
        paint();
    };
    layer.addEventListener("pointerup", finish);
    layer.addEventListener("pointercancel", finish);
    img.onload = () => {
        if (img.naturalWidth < 1) {
            img.style.display = "none";
            miss.style.display = "grid";
            return;
        }
        paint();
    };
    img.onerror = () => {
        img.style.display = "none";
        miss.style.display = "grid";
    };
    const row = document.createElement("div");
    row.style.cssText = "margin-top:8px;line-height:normal;";
    const ok = document.createElement("button");
    ok.textContent = "完成";
    const cancel = document.createElement("button");
    cancel.textContent = "取消";
    ok.style.marginRight = "8px";
    ok.onclick = () => {
        root.remove();
        done(blocks.map((rect) => ({ ...rect })));
    };
    cancel.onclick = () => root.remove();
    row.append(ok, cancel);
    box.append(frame, row);
    document.body.appendChild(root);
    load();
    if (img.complete && img.naturalWidth > 0) paint();
}

const FAR_NAMES = ["左上", "左下", "右上", "右下"];
/** 虚线按墙面轮廓走：左上、右上、右下、左下。 */
const FAR_OUTLINE = [0, 2, 3, 1];

/** 自由视角房间盒：把四个点拖到远处墙面。顺序是左上、左下、右上、右下。 */
export function editFarWall(url: string, initial: ImagePoint[] | undefined, done: (corners: ImagePoint[]) => void): void {
    const corners = (initial && initial.length === 4 ? initial : farWallCorners()).map((point) => ({ ...point }));
    const root = document.createElement("div");
    root.style.cssText = "position:fixed;inset:0;z-index:200000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;";
    const box = document.createElement("div");
    box.style.cssText = "background:#1c1a17;color:#f3efe6;padding:12px;border-radius:8px;max-width:92vw;";
    const title = document.createElement("div");
    title.textContent = "把四个点拖到远处那面墙的左上、左下、右上、右下，不是地板。";
    title.style.marginBottom = "8px";
    const frame = document.createElement("div");
    frame.style.cssText = "position:relative;display:inline-block;max-width:80vw;line-height:0;";
    const img = document.createElement("img");
    img.draggable = false;
    img.alt = "";
    img.style.cssText = "display:block;max-width:80vw;max-height:70vh;user-select:none;";
    const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
    svg.style.cssText = "position:absolute;inset:0;width:100%;height:100%;overflow:visible;pointer-events:none;z-index:1;";
    const polygon = document.createElementNS("http://www.w3.org/2000/svg", "polygon");
    polygon.setAttribute("fill", "rgba(231,177,90,.2)");
    polygon.setAttribute("stroke", "#ffe08a");
    polygon.setAttribute("stroke-width", "2");
    polygon.setAttribute("stroke-dasharray", "8 6");
    polygon.setAttribute("stroke-linejoin", "round");
    svg.appendChild(polygon);
    frame.append(img, svg);
    const handles = FAR_NAMES.map((name, index) => {
        const handle = document.createElement("div");
        handle.textContent = `${index + 1} ${name}`;
        handle.style.cssText = "position:absolute;z-index:2;min-width:22px;height:26px;padding:0 7px;margin:-13px 0 0 -13px;border-radius:13px;border:2px solid #1c1a17;background:#e7b15a;color:#1c1a17;font:bold 12px sans-serif;display:flex;align-items:center;justify-content:center;cursor:grab;white-space:nowrap;touch-action:none;";
        frame.appendChild(handle);
        return handle;
    });
    const place = (): void => {
        const rect = img.getBoundingClientRect();
        const parent = frame.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) return;
        const points = corners.map((point) => ({
            x: rect.left - parent.left + point.u * rect.width,
            y: rect.top - parent.top + point.v * rect.height,
        }));
        polygon.setAttribute("points", FAR_OUTLINE.map((index) => `${points[index].x},${points[index].y}`).join(" "));
        handles.forEach((handle, index) => {
            handle.style.left = `${points[index].x}px`;
            handle.style.top = `${points[index].y}px`;
        });
    };
    const fail = (): void => {
        svg.remove();
        for (const handle of handles) handle.remove();
        img.style.display = "none";
        const miss = document.createElement("div");
        miss.textContent = "图片加载失败";
        miss.style.cssText = "display:grid;width:min(80vw,720px);height:42vh;place-items:center;color:#a8a39a;font:14px sans-serif;";
        frame.appendChild(miss);
    };
    img.onload = () => {
        if (img.naturalWidth < 1) {
            fail();
            return;
        }
        place();
    };
    img.onerror = fail;
    let drag = -1;
    const onMove = (event: PointerEvent): void => {
        if (drag < 0) return;
        const rect = img.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) return;
        corners[drag].u = clamp((event.clientX - rect.left) / rect.width, 0, 1);
        corners[drag].v = clamp((event.clientY - rect.top) / rect.height, 0, 1);
        place();
    };
    const onUp = (): void => {
        drag = -1;
    };
    handles.forEach((handle, index) => {
        handle.addEventListener("pointerdown", (event) => {
            drag = index;
            handle.setPointerCapture(event.pointerId);
            event.preventDefault();
        });
        handle.addEventListener("pointermove", onMove);
        handle.addEventListener("pointerup", onUp);
        handle.addEventListener("pointercancel", onUp);
    });
    const row = document.createElement("div");
    row.style.cssText = "margin-top:8px;line-height:normal;";
    const ok = document.createElement("button");
    ok.textContent = "生成";
    const cancel = document.createElement("button");
    cancel.textContent = "取消";
    ok.style.marginRight = "8px";
    ok.onclick = () => {
        root.remove();
        done(corners.map((point) => ({ ...point })));
    };
    cancel.onclick = () => root.remove();
    row.append(ok, cancel);
    box.append(title, frame, row);
    root.appendChild(box);
    document.body.appendChild(root);
    img.src = onlineAsset(url);
    if (img.complete && img.naturalWidth > 0) place();
}
