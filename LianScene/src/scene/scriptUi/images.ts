import { mayDownload, trustDomain } from "../../sync/hostTrust";
import { askTrust } from "../../editor/trustDialog";
import type { ScriptUiHost } from "./schema";

export function fillImage(frame: HTMLElement, url: string, host: ScriptUiHost): void {
    frame.replaceChildren();
    if (!url) return;
    if (!mayDownload(url)) {
        frame.classList.add("lsu-wait");
        frame.onclick = () => {
            const domain = trustDomain(url);
            if (!domain) return;
            askTrust(domain, () => host.onTrust());
        };
        return;
    }
    const picture = host.picture(url);
    if (picture.state !== "ready" || !picture.image) {
        frame.classList.add("lsu-wait");
        return;
    }
    frame.classList.remove("lsu-wait");
    const canvas = document.createElement("canvas");
    const image = picture.image;
    const width = "naturalWidth" in image && typeof image.naturalWidth === "number" ? image.naturalWidth || 1 : (image as HTMLCanvasElement).width || 1;
    const height = "naturalHeight" in image && typeof image.naturalHeight === "number" ? image.naturalHeight || 1 : (image as HTMLCanvasElement).height || 1;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d");
    if (ctx) ctx.drawImage(image, 0, 0);
    fitCanvas(canvas);
    frame.append(canvas);
}

/** 游戏样式把 canvas 设成绝对定位。脚本界面里的图必须留在自己的框里。 */
export function fitCanvas(canvas: HTMLCanvasElement): void {
    canvas.style.position = "static";
    canvas.style.top = "auto";
    canvas.style.right = "auto";
    canvas.style.bottom = "auto";
    canvas.style.left = "auto";
    canvas.style.margin = "0";
    canvas.style.display = "block";
    canvas.style.maxWidth = "100%";
    canvas.style.maxHeight = "100%";
    canvas.style.width = "auto";
    canvas.style.height = "auto";
    canvas.style.objectFit = "contain";
}

export function refreshImages(root: HTMLElement, host: ScriptUiHost): void {
    for (const frame of Array.from(root.querySelectorAll(".lsu-image"))) {
        if (!(frame instanceof HTMLElement)) continue;
        const url = frame.dataset.url ?? "";
        if (!url) continue;
        if (frame.querySelector("canvas") && host.picture(url).state === "ready") continue;
        fillImage(frame, url, host);
    }
}

/** 图片宽高按面板算。框的尺寸固定，原图像素不能把行撑开。 */
export function sizeImages(root: HTMLElement): void {
    const boxW = root.clientWidth;
    const boxH = root.clientHeight;
    if (boxW < 1 || boxH < 1) return;
    const capH = Math.max(48, Math.round(boxH * 0.42));
    for (const frame of Array.from(root.querySelectorAll(".lsu-image"))) {
        if (!(frame instanceof HTMLElement)) continue;
        const w = frame.dataset.w ? Number(frame.dataset.w) : NaN;
        const h = frame.dataset.h ? Number(frame.dataset.h) : NaN;
        const sizedW = Number.isFinite(w) && w > 0;
        const sizedH = Number.isFinite(h) && h > 0;
        frame.style.flex = "0 0 auto";
        frame.style.alignSelf = "flex-start";
        frame.style.minWidth = "0";
        frame.style.minHeight = "0";
        frame.style.maxWidth = "100%";
        frame.style.width = sizedW ? `${Math.max(24, Math.round(w * boxW))}px` : "";
        frame.style.height = sizedH ? `${Math.max(24, Math.round(h * boxH))}px` : "";
        frame.style.maxHeight = sizedH ? "" : `${capH}px`;
        const canvas = frame.querySelector("canvas");
        if (!(canvas instanceof HTMLCanvasElement)) continue;
        fitCanvas(canvas);
        if (!sizedH) canvas.style.maxHeight = `${capH}px`;
    }
}
