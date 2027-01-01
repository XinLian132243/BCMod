import type { UiNode } from "./schema";

export interface LiveWindow {
    key: string;
    entityId: string;
    tree: UiNode;
    root: HTMLDivElement;
    head: HTMLDivElement;
    title: HTMLDivElement;
    body: HTMLDivElement;
    style: HTMLStyleElement;
    order: number;
    dragX: number | null;
    dragY: number | null;
    sizeW: number | null;
    sizeH: number | null;
    paintKey: string;
    canvases: Map<string, HTMLCanvasElement>;
}

export interface PanelDrag {
    key: string;
    pointerId: number;
    startX: number;
    startY: number;
    origLeft: number;
    origTop: number;
}
