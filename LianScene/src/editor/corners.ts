import { onlineAsset } from "../assetUrl";
import { defaultCorners, type ImagePoint } from "../types";

const NAMES = ["左上", "左下", "右上", "右下"];
/** 虚线按墙面轮廓走：左上、右上、右下、左下。 */
const OUTLINE = [0, 2, 3, 1];

/** 在背景图上拖远处墙面的四个角。顺序是左上、左下、右上、右下。 */
export function editCorners(url: string, initial: ImagePoint[] | undefined, done: (corners: ImagePoint[]) => void): void {
    const corners = (initial && initial.length === 4 ? initial : defaultCorners()).map((point) => ({ ...point }));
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
    img.src = onlineAsset(url);
    img.draggable = false;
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
    const handles = NAMES.map((name, index) => {
        const handle = document.createElement("div");
        handle.textContent = `${index + 1} ${name}`;
        handle.style.cssText = "position:absolute;z-index:2;min-width:22px;height:26px;padding:0 7px;margin:-13px 0 0 -13px;border-radius:13px;border:2px solid #1c1a17;background:#e7b15a;color:#1c1a17;font:bold 12px sans-serif;display:flex;align-items:center;justify-content:center;cursor:grab;white-space:nowrap;touch-action:none;";
        frame.appendChild(handle);
        return handle;
    });
    const place = () => {
        const rect = img.getBoundingClientRect();
        const parent = frame.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) return;
        const points = corners.map((point) => ({
            x: rect.left - parent.left + point.u * rect.width,
            y: rect.top - parent.top + point.v * rect.height,
        }));
        polygon.setAttribute("points", OUTLINE.map((index) => `${points[index].x},${points[index].y}`).join(" "));
        handles.forEach((handle, index) => {
            handle.style.left = `${points[index].x}px`;
            handle.style.top = `${points[index].y}px`;
        });
    };
    img.onload = place;
    let drag = -1;
    const onMove = (event: PointerEvent) => {
        if (drag < 0) return;
        const rect = img.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) return;
        corners[drag].u = Math.min(1, Math.max(0, (event.clientX - rect.left) / rect.width));
        corners[drag].v = Math.min(1, Math.max(0, (event.clientY - rect.top) / rect.height));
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
        done(corners.map((point) => ({ ...point })));
    };
    cancel.onclick = () => root.remove();
    row.append(ok, cancel);
    box.append(title, frame, row);
    root.appendChild(box);
    document.body.appendChild(root);
    if (img.complete) place();
}
