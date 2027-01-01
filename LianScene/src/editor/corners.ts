import { onlineAsset } from "../assetUrl";
import { t } from "../locale";
import { addTrustedHost, mayDownload, trustDomain } from "../sync/hostTrust";
import { askTrust } from "./trustDialog";
import { farWallCorners, fitPerspective, floorOutline, heightEnds, resolvedHeights, roomGrids, type RoomMark } from "../scene/roomBox";
import { paintCharacter } from "../scene/portraitDraw";
import { clampBodyHeight, clampRoomScale, DEFAULT_FIXED_PITCH, DEFAULT_FOV, DEFAULT_ROOM_SCALE, FIXED_PITCH_MAX, FIXED_PITCH_MIN, FOV_MAX, FOV_MIN, orderBodyHeights, defaultCorners, type ImagePoint, type ImageRect } from "../types";

function floorNames(): string[] {
    return [t("corner.tl"), t("corner.tr"), t("corner.br"), t("corner.bl")];
}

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
    img.dataset.floor = "1";
    const miss = document.createElement("div");
    miss.textContent = t("corner.miss");
    miss.style.cssText = "display:none;width:min(78vw,720px);height:42vh;place-items:center;color:#a8a39a;font:14px sans-serif;";
    frame.append(img, miss);
    return {
        frame,
        img,
        miss,
        load: () => {
            if (!mayDownload(url)) {
                img.style.display = "none";
                miss.textContent = t("corner.untrusted");
                miss.style.display = "grid";
                const domain = trustDomain(url);
                if (!domain || miss.querySelector("button")) return;
                const trust = document.createElement("button");
                trust.type = "button";
                trust.textContent = t("dock.trust");
                trust.style.cssText = "margin-top:8px;padding:4px 10px;cursor:pointer;";
                trust.onclick = () => {
                    askTrust(domain, () => {
                        addTrustedHost(domain);
                        miss.style.display = "none";
                        miss.replaceChildren();
                        miss.textContent = t("corner.miss");
                        img.style.display = "block";
                        img.src = onlineAsset(url);
                    });
                };
                miss.replaceChildren(document.createTextNode(t("corner.untrusted")), trust);
                miss.style.display = "grid";
                return;
            }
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
    const roomScale = clampRoomScale(initial?.roomScale ?? DEFAULT_ROOM_SCALE);
    const mark: RoomMark = { corners, pitch, fov, roomScale };
    if (typeof initial?.nearHeight === "number" && typeof initial?.farHeight === "number") {
        const ordered = orderBodyHeights(initial.nearHeight, initial.farHeight);
        mark.nearHeight = ordered.near;
        mark.farHeight = ordered.far;
    }
    return mark;
}

function heightButton(title: string): HTMLButtonElement {
    const button = document.createElement("button");
    button.type = "button";
    button.title = title;
    button.style.cssText = "position:absolute;z-index:4;width:26px;height:40px;margin:-20px 0 0 -13px;padding:0;border-radius:13px;border:2px solid #1c1a17;background:#f3efe6;color:#1c1a17;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:1px;cursor:ns-resize;touch-action:none;font:bold 11px/1 sans-serif;";
    const up = document.createElement("span");
    up.textContent = "▲";
    const down = document.createElement("span");
    down.textContent = "▼";
    button.append(up, down);
    return button;
}

interface PortraitPreview {
    canvas: HTMLCanvasElement;
    /** 裁掉空白后的角色净像素高占原 1000px 立绘窗口的比例，用于与世界基准 PORTRAIT_H 严格对齐。 */
    bodyRatio: number;
}

/** 主角当前立绘，裁成和场景里一样的站立范围，并记录占标准立绘窗口的高度比例。 */
export function playerPortrait(): PortraitPreview | null {
    if (typeof Player === "undefined") return null;
    try {
        if (Player.MustDraw || !Player.Canvas) CharacterLoadCanvas(Player);
    } catch {
        return null;
    }
    if (!Player.Canvas) return null;
    const canvas = document.createElement("canvas");
    if (!paintCharacter(Player, canvas)) return null;
    const origH = Math.max(1, canvas.height);
    const bodyH = cropToBody(canvas);
    return { canvas, bodyRatio: clamp(bodyH / origH, 0.1, 1) };
}

/** 立绘放在普通盒子里。游戏会把所有 canvas 拉满，不能直接拿画布来定位。 */
function portraitStand(preview: PortraitPreview): HTMLDivElement {
    const { canvas, bodyRatio } = preview;
    const stand = document.createElement("div");
    stand.style.cssText = "position:absolute;z-index:1;pointer-events:none;visibility:hidden;overflow:hidden;";
    canvas.style.cssText = "position:absolute;left:0;top:0;right:auto;bottom:auto;width:100%;height:100%;margin:0;max-width:none;max-height:none;display:block;";
    stand.append(canvas);
    stand.dataset.aspect = canvas.height > 0 ? String(canvas.width / canvas.height) : "0.45";
    stand.dataset.bodyRatio = String(bodyRatio);
    return stand;
}

function portraitBodyRatio(stand: HTMLElement | null): number {
    const stored = Number(stand?.dataset.bodyRatio);
    return Number.isFinite(stored) && stored >= 0.1 && stored <= 1 ? stored : 1;
}

/** 去掉立绘四周空白，让画布底边就是脚，并返回裁切后的像素高度。 */
function cropToBody(canvas: HTMLCanvasElement): number {
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return canvas.height;
    const width = canvas.width;
    const height = canvas.height;
    let pixels: Uint8ClampedArray;
    try {
        pixels = ctx.getImageData(0, 0, width, height).data;
    } catch {
        return height;
    }
    let minX = width;
    let minY = height;
    let maxX = -1;
    let maxY = -1;
    for (let y = 0; y < height; y++) {
        const row = y * width * 4;
        for (let x = 0; x < width; x++) {
            if (pixels[row + x * 4 + 3] < 16) continue;
            if (x < minX) minX = x;
            if (x > maxX) maxX = x;
            if (y < minY) minY = y;
            if (y > maxY) maxY = y;
        }
    }
    if (maxX < minX || maxY < minY) return height;
    const bodyW = maxX - minX + 1;
    const bodyH = maxY - minY + 1;
    const copy = document.createElement("canvas");
    copy.width = bodyW;
    copy.height = bodyH;
    copy.getContext("2d")?.drawImage(canvas, minX, minY, bodyW, bodyH, 0, 0, bodyW, bodyH);
    canvas.width = bodyW;
    canvas.height = bodyH;
    canvas.getContext("2d")?.drawImage(copy, 0, 0);
    return bodyH;
}

function imageAspect(img: HTMLImageElement): number {
    return img.naturalWidth > 0 && img.naturalHeight > 0 ? img.naturalWidth / img.naturalHeight : 1;
}

/** 半透明立绘，脚踩在角上，头顶放上下箭头。imageH 为标准 1000px 立绘窗占背景图高的比例。 */
function placePortrait(
    stand: HTMLElement,
    handle: HTMLElement,
    img: HTMLImageElement,
    frame: HTMLElement,
    foot: ImagePoint,
    imageH: number,
): void {
    const rect = img.getBoundingClientRect();
    const parent = frame.getBoundingClientRect();
    if (rect.width < 2 || rect.height < 2) return;
    const stored = Number(stand.dataset.aspect);
    const aspect = Number.isFinite(stored) && stored > 0 ? stored : 0.45;
    const bodyRatio = portraitBodyRatio(stand);
    const cssH = Math.max(1, imageH * bodyRatio * rect.height);
    const cssW = Math.max(1, cssH * aspect);
    const ox = rect.left - parent.left;
    const oy = rect.top - parent.top;
    const footX = ox + foot.u * rect.width;
    const footY = oy + foot.v * rect.height;
    stand.style.visibility = "visible";
    stand.style.opacity = "0.45";
    stand.style.left = `${footX - cssW / 2}px`;
    stand.style.top = `${footY - cssH}px`;
    stand.style.width = `${cssW}px`;
    stand.style.height = `${cssH}px`;
    handle.style.left = `${footX}px`;
    handle.style.top = `${footY - cssH}px`;
}

/** 拖地面的四个角，并对照主角身高。背景图按原比例显示。 */
export interface MarkMount {
    confirm(): void;
}

export function editCorners(url: string, initial: Partial<RoomMark> | undefined, blocksIn: ImageRect[] | undefined, done: (mark: RoomMark, blocks: ImageRect[]) => void, host?: HTMLElement): MarkMount | void {
    const mark = markFrom(initial);
    const blocks = (blocksIn ?? []).map((rect) => ({ ...rect }));
    const hosted = Boolean(host);
    const framed = hosted ? null : shell(t("corner.floorHelp"));
    const root = framed?.root ?? host!;
    const box = framed?.box ?? host!;
    if (hosted) {
        const heading = document.createElement("div");
        heading.textContent = t("corner.floorHelp");
        heading.style.cssText = "margin-bottom:8px;line-height:1.45;";
        box.appendChild(heading);
    }
    const { frame, img, miss, load } = squareImage(url, 160);
    const svg = svgOverlay();
    const nearCanvas = playerPortrait();
    const farCanvas = playerPortrait();
    const nearPortrait = nearCanvas ? portraitStand(nearCanvas) : null;
    const farPortrait = farCanvas ? portraitStand(farCanvas) : null;
    const nearHandle = heightButton(t("corner.dragNear"));
    const farHandle = heightButton(t("corner.dragFar"));
    if (nearPortrait) frame.append(nearPortrait);
    if (farPortrait) frame.append(farPortrait);
    frame.append(svg, nearHandle, farHandle);
    const handles = floorNames().map((name, index) => {
        const handle = document.createElement("div");
        handle.textContent = `${index + 1} ${name}`;
        handle.style.cssText = "position:absolute;z-index:2;min-width:22px;height:26px;padding:0 7px;margin:-13px 0 0 -13px;border-radius:13px;border:2px solid #1c1a17;background:#e7b15a;color:#1c1a17;font:bold 12px sans-serif;display:flex;align-items:center;justify-content:center;cursor:grab;white-space:nowrap;touch-action:none;";
        frame.appendChild(handle);
        return handle;
    });
    let waitMount = 0;
    const place = () => {
        if (!root.isConnected) {
            if (waitMount++ < 30) requestAnimationFrame(place);
            return;
        }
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
        const aspect = imageAspect(img);
        if (mark.nearHeight == null || mark.farHeight == null) {
            const seeded = resolvedHeights(mark, aspect);
            mark.nearHeight = seeded.near;
            mark.farHeight = seeded.far;
        }
        const view = { ...mark, corners: mark.corners.map((point) => ({ ...point })) };
        fitPerspective(view, aspect);
        const ends = heightEnds(view, aspect);
        if (ends && nearPortrait && farPortrait && mark.nearHeight != null && mark.farHeight != null) {
            placePortrait(nearPortrait, nearHandle, img, frame, ends.near.uv, mark.nearHeight);
            placePortrait(farPortrait, farHandle, img, frame, ends.far.uv, mark.farHeight);
        }
        handles.forEach((handle, index) => {
            const point = mark.corners[index];
            handle.style.left = `${rect.left - parent.left + point.u * rect.width}px`;
            handle.style.top = `${rect.top - parent.top + point.v * rect.height}px`;
        });
    };
    const fail = (): void => {
        nearPortrait?.remove();
        farPortrait?.remove();
        nearHandle.remove();
        farHandle.remove();
        svg.remove();
        for (const handle of handles) handle.remove();
        img.style.display = "none";
        miss.style.display = "grid";
    };
    const finish = (): void => {
        if (!hosted) root.remove();
        const aspect = imageAspect(img);
        const heights = mark.nearHeight != null && mark.farHeight != null
            ? orderBodyHeights(mark.nearHeight, mark.farHeight)
            : resolvedHeights(mark, aspect);
        mark.nearHeight = heights.near;
        mark.farHeight = heights.far;
        fitPerspective(mark, aspect);
        done({
            corners: copyPoints(mark.corners),
            pitch: mark.pitch,
            fov: mark.fov,
            roomScale: mark.roomScale,
            worldScale: mark.worldScale,
            nearHeight: heights.near,
            farHeight: heights.far,
        }, blocks.map((rect) => ({ ...rect })));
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
    let heightDrag: { which: "near" | "far"; y: number; h: number } | null = null;
    const onHeightMove = (event: PointerEvent) => {
        if (!heightDrag) return;
        const rect = img.getBoundingClientRect();
        if (rect.height < 2 || mark.nearHeight == null || mark.farHeight == null) return;
        const ratio = portraitBodyRatio(heightDrag.which === "near" ? nearPortrait : farPortrait);
        const next = heightDrag.h + (heightDrag.y - event.clientY) / (rect.height * ratio);
        if (heightDrag.which === "near") mark.nearHeight = Math.max(clampBodyHeight(next), mark.farHeight);
        else mark.farHeight = Math.min(clampBodyHeight(next), mark.nearHeight);
        place();
    };
    const onHeightUp = () => {
        heightDrag = null;
    };
    const bindHeight = (handle: HTMLButtonElement, which: "near" | "far") => {
        handle.addEventListener("pointerdown", (event) => {
            const current = which === "near" ? mark.nearHeight : mark.farHeight;
            if (current == null) return;
            heightDrag = { which, y: event.clientY, h: current };
            handle.setPointerCapture(event.pointerId);
            event.preventDefault();
            event.stopPropagation();
        });
        handle.addEventListener("pointermove", onHeightMove);
        handle.addEventListener("pointerup", onHeightUp);
        handle.addEventListener("pointercancel", onHeightUp);
    };
    bindHeight(nearHandle, "near");
    bindHeight(farHandle, "far");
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
    ok.textContent = t("corner.make");
    const cancel = document.createElement("button");
    cancel.textContent = t("ui.cancel");
    ok.style.marginRight = "8px";
    ok.onclick = finish;
    cancel.onclick = () => root.remove();
    const blocksButton = document.createElement("button");
    blocksButton.textContent = t("corner.blocks");
    blocksButton.style.marginRight = "8px";
    blocksButton.onclick = () => {
        editBlocks(url, mark, blocks, (next) => {
            blocks.splice(0, blocks.length, ...next.map((rect) => ({ ...rect })));
            blocksButton.textContent = blocks.length ? t("corner.blocksCount", { count: blocks.length }) : t("corner.blocks");
        });
    };
    if (blocks.length) blocksButton.textContent = t("corner.blocksCount", { count: blocks.length });
    if (hosted) box.append(frame);
    else {
        row.append(blocksButton, ok, cancel);
        box.append(frame, row);
        document.body.appendChild(root);
    }
    load();
    if (img.complete && img.naturalWidth > 0) place();
    if (hosted) return { confirm: finish };
}

/** 在背景图上拖出地面不能走的矩形。只挡走路，不遮画面。 */
export function editBlocks(url: string, mark: RoomMark, initial: ImageRect[] | undefined, done: (blocks: ImageRect[]) => void): void {
    const blocks = (initial ?? []).map((rect) => ({ ...rect }));
    const { root, box } = shell(t("corner.blockHelp"));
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
    ok.textContent = t("corner.done");
    const cancel = document.createElement("button");
    cancel.textContent = t("ui.cancel");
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

function farNames(): string[] {
    return [t("corner.tl"), t("corner.bl"), t("corner.tr"), t("corner.br")];
}
/** 虚线按墙面轮廓走：左上、右上、右下、左下。 */
const FAR_OUTLINE = [0, 2, 3, 1];

/** 自由视角房间盒：把四个点拖到远处墙面。顺序是左上、左下、右上、右下。 */
export function editFarWall(url: string, initial: ImagePoint[] | undefined, done: (corners: ImagePoint[]) => void, host?: HTMLElement): MarkMount | void {
    const corners = (initial && initial.length === 4 ? initial : farWallCorners()).map((point) => ({ ...point }));
    const hosted = Boolean(host);
    const root = hosted ? host! : document.createElement("div");
    if (!hosted) root.style.cssText = "position:fixed;inset:0;z-index:200000;background:rgba(0,0,0,.55);display:flex;align-items:center;justify-content:center;";
    const box = hosted ? host! : document.createElement("div");
    if (!hosted) box.style.cssText = "background:#1c1a17;color:#f3efe6;padding:12px;border-radius:8px;max-width:92vw;";
    const title = document.createElement("div");
    title.textContent = t("corner.farHelp");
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
    const handles = farNames().map((name, index) => {
        const handle = document.createElement("div");
        handle.textContent = `${index + 1} ${name}`;
        handle.style.cssText = "position:absolute;z-index:2;min-width:22px;height:26px;padding:0 7px;margin:-13px 0 0 -13px;border-radius:13px;border:2px solid #1c1a17;background:#e7b15a;color:#1c1a17;font:bold 12px sans-serif;display:flex;align-items:center;justify-content:center;cursor:grab;white-space:nowrap;touch-action:none;";
        frame.appendChild(handle);
        return handle;
    });
    let waitMount = 0;
    const place = (): void => {
        if (!root.isConnected) {
            if (waitMount++ < 30) requestAnimationFrame(place);
            return;
        }
        const rect = img.getBoundingClientRect();
        const parent = frame.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) {
            if (waitMount++ < 30) requestAnimationFrame(place);
            return;
        }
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
        miss.textContent = t("corner.miss");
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
    ok.textContent = t("corner.make");
    const cancel = document.createElement("button");
    cancel.textContent = t("ui.cancel");
    ok.style.marginRight = "8px";
    const finish = (): void => {
        if (!hosted) root.remove();
        done(corners.map((point) => ({ ...point })));
    };
    ok.onclick = finish;
    cancel.onclick = () => root.remove();
    if (hosted) box.append(title, frame);
    else {
        row.append(ok, cancel);
        box.append(title, frame, row);
        root.appendChild(box);
        document.body.appendChild(root);
    }
    if (!mayDownload(url)) {
        img.style.display = "none";
        const miss = document.createElement("div");
        miss.textContent = t("corner.untrusted");
        miss.style.cssText = "display:grid;width:min(80vw,720px);height:42vh;place-items:center;color:#a8a39a;font:14px sans-serif;";
        const domain = trustDomain(url);
        if (domain) {
            const trust = document.createElement("button");
            trust.type = "button";
            trust.textContent = t("dock.trust");
            trust.onclick = () => {
                askTrust(domain, () => {
                    addTrustedHost(domain);
                    miss.remove();
                    img.style.display = "block";
                    img.src = onlineAsset(url);
                    if (img.complete && img.naturalWidth > 0) place();
                });
            };
            miss.append(trust);
        }
        frame.appendChild(miss);
        if (hosted) return { confirm: finish };
        return;
    }
    img.src = onlineAsset(url);
    if (img.complete && img.naturalWidth > 0) place();
    if (hosted) return { confirm: finish };
}
