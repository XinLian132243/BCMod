import { t } from "../locale";
import { MODE_ORDER, MODES, modeOf } from "../scene/modes";
import { defaultRoomBackgroundUrl } from "../scene/roomBackground";
import type { SceneMode } from "../types";

const STYLE = `
.lse-wiz-back{position:fixed;inset:0;z-index:109000;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.55);font:13px/1.45 "Segoe UI",sans-serif;color:#ece8e1}
.lse-wiz-back *{box-sizing:border-box;font-family:inherit}
.lse-wiz{width:min(920px,calc(100vw - 32px));max-height:calc(100vh - 32px);overflow:auto;display:flex;flex-direction:column;gap:14px;padding:20px;background:#16161a;border:1px solid rgba(255,255,255,.08);border-radius:14px;box-shadow:0 24px 64px rgba(0,0,0,.45)}
.lse-wiz-wide{width:min(1280px,calc(100vw - 24px));height:calc(100vh - 24px);max-height:calc(100vh - 24px)}
.lse-wiz h2{margin:0;font-size:18px;font-weight:650}
.lse-wiz p{margin:0;color:#c8c2b8;font-size:13px;line-height:1.5}
.lse-wiz-modes{display:flex;flex-direction:column;gap:10px}
.lse-wiz-samples{display:flex;flex-direction:column;gap:10px}
.lse-wiz-sample{display:flex;gap:12px;align-items:stretch;width:100%;text-align:left;padding:10px;border:1px solid rgba(255,255,255,.12);border-radius:10px;background:#101013;color:inherit;font:inherit;cursor:pointer}
.lse-wiz-sample:hover{border-color:rgba(231,177,90,.75);background:#16161c}
.lse-wiz-sample img{width:160px;height:90px;object-fit:cover;border-radius:6px;background:#0c0c10;flex:0 0 160px}
.lse-wiz-sample span{display:flex;flex-direction:column;gap:4px;min-width:0;justify-content:center}
.lse-wiz-sample b{font-size:16px;font-weight:700}
.lse-wiz-sample small{color:#a8a39a;font-size:13px;line-height:1.45}
.lse-wiz-mode{display:flex;align-items:center;gap:12px;width:100%;padding:16px;border:1px solid rgba(255,255,255,.12);border-radius:10px;background:#101013;color:inherit}
.lse-wiz-mode-text{flex:1;min-width:0;display:flex;flex-direction:column;align-items:flex-start;gap:4px}
.lse-wiz-mode b{font-size:22px;font-weight:700;line-height:1.25}
.lse-wiz-mode small{color:#a8a39a;font-size:13px;line-height:1.45}
.lse-wiz-mode-actions{display:flex;gap:8px;flex:0 0 auto}
.lse-wiz-row{display:flex;justify-content:flex-end;gap:8px;align-items:center}
.lse-wiz-btn{border:1px solid rgba(255,255,255,.18);border-radius:7px;padding:6px 12px;background:transparent;color:inherit;font:13px/1.4 "Segoe UI",sans-serif;cursor:pointer}
.lse-wiz-btn:hover{background:rgba(255,255,255,.06)}
.lse-wiz-btn:disabled,.lse-wiz-btn:disabled:hover{opacity:.45;cursor:not-allowed;background:rgba(255,255,255,.04)}
.lse-wiz-primary{background:#e7b15a;color:#241c10;font-weight:650;border-color:transparent}
.lse-wiz-primary:hover{background:#f0c27a}
.lse-wiz-primary:disabled,.lse-wiz-primary:disabled:hover{background:#e7b15a;color:#241c10}
.lse-wiz-skip{padding:4px 8px;font-size:12px;color:#c8c2b8}
.lse-wiz-mark{flex:1;min-height:0;overflow:auto;display:flex;flex-direction:column;align-items:center}
.lse-wiz-mark img{max-width:min(100%,1100px) !important;max-height:calc(100vh - 220px) !important}
`;

export type WizardStep = "mode" | "samples" | "background" | "mark" | "done";

export interface SceneSampleChoice {
    id: string;
    name: string;
    note: string;
    preview: string;
}

export interface SceneWizardHost {
    step(): WizardStep | null;
    mode(): SceneMode;
    url(): string;
    chooseMode(mode: SceneMode): void;
    pickBackground(): void;
    fillDefaultBackground(): void;
    next(): void;
    done(): void;
    mountSlot(host: HTMLElement): void;
    mountMark(host: HTMLElement): void;
    openSamples(mode: SceneMode): void;
    backToMode(): void;
    hasSamples(mode: SceneMode): boolean;
    sceneSamples(): SceneSampleChoice[];
    chooseSample(id: string): void;
}

let back: HTMLDivElement | null = null;

function ensureStyle(): void {
    const existing = document.getElementById("lian-scene-wiz-style");
    if (existing) {
        existing.textContent = STYLE;
        return;
    }
    const style = document.createElement("style");
    style.id = "lian-scene-wiz-style";
    style.textContent = STYLE;
    document.head.append(style);
}

export function closeSceneWizard(): void {
    back?.remove();
    back = null;
}

/** 从零创建场景的引导。改已有场景的模式不走这里。 */
export function paintSceneWizard(host: SceneWizardHost): void {
    const step = host.step();
    if (!step) {
        closeSceneWizard();
        return;
    }
    ensureStyle();
    if (!back) {
        back = document.createElement("div");
        back.className = "lse-wiz-back";
        document.body.append(back);
    }
    const box = document.createElement("div");
    box.className = "lse-wiz";
    box.setAttribute("role", "dialog");
    box.setAttribute("aria-modal", "true");
    if (step === "mode") paintMode(box, host);
    else if (step === "samples") paintSamples(box, host);
    else if (step === "background") paintBackground(box, host);
    else if (step === "mark") {
        box.classList.add("lse-wiz-wide");
        paintMark(box, host);
    } else paintDone(box, host);
    back.replaceChildren(box);
}

function paintMode(box: HTMLElement, host: SceneWizardHost): void {
    const title = document.createElement("h2");
    title.textContent = t("ui.chooseMode");
    const note = document.createElement("p");
    note.textContent = t("ui.createModeHint");
    const list = document.createElement("div");
    list.className = "lse-wiz-modes";
    for (const id of MODE_ORDER) {
        const item = document.createElement("div");
        item.className = "lse-wiz-mode";
        const text = document.createElement("div");
        text.className = "lse-wiz-mode-text";
        const name = document.createElement("b");
        name.textContent = MODES[id].label;
        const meta = document.createElement("small");
        meta.textContent = MODES[id].summary;
        text.append(name, meta);
        const actions = document.createElement("div");
        actions.className = "lse-wiz-mode-actions";
        if (host.hasSamples(id)) {
            const sample = document.createElement("button");
            sample.type = "button";
            sample.className = "lse-wiz-btn lse-wiz-primary";
            sample.textContent = t("ui.fromSample");
            sample.onclick = () => host.openSamples(id);
            actions.append(sample);
        }
        const scratch = document.createElement("button");
        scratch.type = "button";
        scratch.className = "lse-wiz-btn";
        scratch.textContent = t("ui.fromScratch");
        scratch.onclick = () => host.chooseMode(id);
        actions.append(scratch);
        item.append(text, actions);
        list.append(item);
    }
    box.append(title, note, list);
}

function paintSamples(box: HTMLElement, host: SceneWizardHost): void {
    const title = document.createElement("h2");
    title.textContent = t("ui.fromSample");
    const note = document.createElement("p");
    note.textContent = t("ui.fromSampleHint");
    const list = document.createElement("div");
    list.className = "lse-wiz-samples";
    const samples = host.sceneSamples();
    if (!samples.length) {
        const empty = document.createElement("p");
        empty.textContent = t("fav.noSamples");
        list.append(empty);
    }
    for (const sample of samples) {
        const item = document.createElement("button");
        item.type = "button";
        item.className = "lse-wiz-sample";
        if (sample.preview) {
            const image = document.createElement("img");
            image.src = sample.preview;
            image.alt = sample.name;
            item.append(image);
        }
        const text = document.createElement("span");
        const name = document.createElement("b");
        name.textContent = sample.name;
        const meta = document.createElement("small");
        meta.textContent = sample.note;
        text.append(name, meta);
        item.append(text);
        item.onclick = () => host.chooseSample(sample.id);
        list.append(item);
    }
    const row = document.createElement("div");
    row.className = "lse-wiz-row";
    const back = document.createElement("button");
    back.type = "button";
    back.className = "lse-wiz-btn";
    back.textContent = t("ui.backToModes");
    back.onclick = () => host.backToMode();
    row.append(back);
    box.append(title, note, list, row);
}

function paintBackground(box: HTMLElement, host: SceneWizardHost): void {
    const title = document.createElement("h2");
    title.textContent = t("ui.addBackdrop");
    const slotHost = document.createElement("div");
    host.mountSlot(slotHost);
    const row = document.createElement("div");
    row.className = "lse-wiz-row";
    if (defaultRoomBackgroundUrl()) {
        const skip = document.createElement("button");
        skip.type = "button";
        skip.className = "lse-wiz-btn lse-wiz-skip";
        skip.textContent = t("ui.useRoomBackground");
        skip.onclick = () => host.fillDefaultBackground();
        row.append(skip);
    }
    const next = document.createElement("button");
    next.type = "button";
    next.className = "lse-wiz-btn lse-wiz-primary";
    next.textContent = t("ui.wizardNext");
    next.disabled = !host.url().trim();
    next.onclick = () => host.next();
    row.append(next);
    box.append(title, slotHost, row);
}

function paintMark(box: HTMLElement, host: SceneWizardHost): void {
    const title = document.createElement("h2");
    title.textContent = host.mode() === "fixed" ? t("ui.floor") : t("ui.farWall");
    const mark = document.createElement("div");
    mark.className = "lse-wiz-mark";
    host.mountMark(mark);
    const row = document.createElement("div");
    row.className = "lse-wiz-row";
    const next = document.createElement("button");
    next.type = "button";
    next.className = "lse-wiz-btn lse-wiz-primary";
    next.textContent = t("ui.wizardNext");
    next.onclick = () => host.next();
    row.append(next);
    box.append(title, mark, row);
}

function paintDone(box: HTMLElement, host: SceneWizardHost): void {
    const profile = modeOf(host.mode());
    const title = document.createElement("h2");
    title.textContent = profile.label;
    const intro = document.createElement("p");
    intro.textContent = profile.hint;
    const save = document.createElement("p");
    save.textContent = t("ui.wizardSaveHint");
    const row = document.createElement("div");
    row.className = "lse-wiz-row";
    const done = document.createElement("button");
    done.type = "button";
    done.className = "lse-wiz-btn lse-wiz-primary";
    done.textContent = t("ui.wizardDone");
    done.onclick = () => host.done();
    row.append(done);
    box.append(title, intro, save, row);
}
