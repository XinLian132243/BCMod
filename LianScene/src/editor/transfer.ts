/** 把正在编辑的场景导出成文本，或从文本导回来。 */

import { t } from "../locale";
import { sceneFromText } from "../document/text";
import type { SceneData } from "../types";

let open: { close: () => void } | null = null;

export function dismissSceneTransfer(): void {
    open?.close();
}

function ensureStyle(): void {
    if (document.getElementById("lian-scene-transfer-style")) return;
    const style = document.createElement("style");
    style.id = "lian-scene-transfer-style";
    style.textContent = `
.lst-back{position:fixed;inset:0;z-index:110000;display:grid;place-items:center;padding:16px;background:rgba(0,0,0,.55);font:13px/1.4 "Segoe UI",sans-serif;color:#ece8e1}
.lst{width:min(640px,100%);max-height:min(640px,100%);display:flex;flex-direction:column;background:#16161a;border:1px solid rgba(255,255,255,.08);border-radius:14px;box-shadow:0 24px 64px rgba(0,0,0,.45);overflow:hidden}
.lst *{box-sizing:border-box}
.lst-head{display:flex;align-items:center;gap:8px;padding:12px 12px 8px 16px}
.lst-title{font-size:14px;font-weight:650;letter-spacing:.04em}
.lst-x{margin-left:auto;width:32px;height:32px;border:1px solid rgba(255,255,255,.18);border-radius:8px;background:transparent;color:inherit;font:inherit;cursor:pointer}
.lst-x:hover{background:rgba(255,255,255,.06);border-color:rgba(255,255,255,.28)}
.lst-tabs{display:flex;flex-wrap:wrap;gap:4px;padding:0 12px 8px}
.lst-tab{border:1px solid rgba(255,255,255,.18);border-radius:8px;padding:7px 12px;background:transparent;color:#a8a39a;font:inherit;cursor:pointer}
.lst-tab:hover{background:rgba(255,255,255,.05);color:#ece8e1;border-color:rgba(255,255,255,.28)}
.lst-tab.on{background:#7ee0d6;color:#102422;border-color:transparent}
.lst-body{flex:1;min-height:0;display:flex;flex-direction:column;gap:10px;padding:4px 14px 14px}
.lst-note{margin:0;color:#a8a39a;font-size:12px}
.lst-text{flex:1;min-height:180px;resize:vertical;border:1px solid rgba(255,255,255,.16);border-radius:8px;padding:10px;background:#070709;color:#f7f4ee;-webkit-text-fill-color:#f7f4ee;font:12px/1.45 ui-monospace,Consolas,monospace}
.lst-text:focus{outline:2px solid rgba(231,177,90,.45);border-color:transparent}
.lst-row{display:flex;flex-wrap:wrap;gap:8px}
.lst-btn{border:1px solid rgba(255,255,255,.12);border-radius:8px;padding:8px 12px;background:#101013;color:inherit;font:inherit;cursor:pointer}
.lst-btn:hover{border-color:rgba(231,177,90,.7)}
.lst-use{border:0;border-radius:8px;padding:8px 14px;background:#e7b15a;color:#241c10;font:inherit;font-weight:650;cursor:pointer}
.lst-use:hover{background:#f0c27a}
.lst-status{min-height:18px;color:#f3e2c2;font-size:12px}
.lst-status:empty{display:none}
`;
    document.head.appendChild(style);
}

function pad(value: number): string {
    return String(value).padStart(2, "0");
}

function sceneFileName(): string {
    const room = typeof ChatRoomData !== "undefined" ? ChatRoomData?.Name?.trim() : "";
    const safe = (room || t("file.scene")).replace(/[\\/:*?"<>|]+/g, "_").slice(0, 60) || t("file.scene");
    const now = new Date();
    const stamp = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
    return `${safe}${stamp}.json`;
}

function download(text: string, name: string): void {
    const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = name;
    link.click();
    URL.revokeObjectURL(url);
}

export function openSceneTransfer(current: () => string, apply: (scene: SceneData) => void): void {
    dismissSceneTransfer();
    ensureStyle();
    let tab: "export" | "import" = "export";

    const back = document.createElement("div");
    back.className = "lst-back";
    const dialog = document.createElement("div");
    dialog.className = "lst";
    dialog.role = "dialog";
    dialog.setAttribute("aria-modal", "true");
    dialog.setAttribute("aria-label", t("transfer.label"));

    const head = document.createElement("div");
    head.className = "lst-head";
    const title = document.createElement("div");
    title.className = "lst-title";
    title.textContent = t("ui.transfer");
    const closeBtn = document.createElement("button");
    closeBtn.type = "button";
    closeBtn.className = "lst-x";
    closeBtn.textContent = "×";
    closeBtn.setAttribute("aria-label", t("transfer.close"));
    head.append(title, closeBtn);

    const tabs = document.createElement("div");
    tabs.className = "lst-tabs";
    const exportTab = document.createElement("button");
    exportTab.type = "button";
    exportTab.className = "lst-tab";
    exportTab.textContent = t("transfer.export");
    const importTab = document.createElement("button");
    importTab.type = "button";
    importTab.className = "lst-tab";
    importTab.textContent = t("transfer.import");
    tabs.append(exportTab, importTab);

    const exportBody = document.createElement("div");
    exportBody.className = "lst-body";
    const exportNote = document.createElement("p");
    exportNote.className = "lst-note";
    exportNote.textContent = t("transfer.exportNote");
    const exportBox = document.createElement("textarea");
    exportBox.className = "lst-text";
    exportBox.readOnly = true;
    exportBox.spellcheck = false;
    const exportStatus = document.createElement("div");
    exportStatus.className = "lst-status";
    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "lst-use";
    copyBtn.textContent = t("transfer.copy");
    const downloadBtn = document.createElement("button");
    downloadBtn.type = "button";
    downloadBtn.className = "lst-btn";
    downloadBtn.textContent = t("transfer.download");
    const exportRow = document.createElement("div");
    exportRow.className = "lst-row";
    exportRow.append(copyBtn, downloadBtn);
    exportBody.append(exportNote, exportBox, exportRow, exportStatus);

    const importBody = document.createElement("div");
    importBody.className = "lst-body";
    const importNote = document.createElement("p");
    importNote.className = "lst-note";
    importNote.textContent = t("transfer.importNote");
    const importBox = document.createElement("textarea");
    importBox.className = "lst-text";
    importBox.spellcheck = false;
    importBox.placeholder = t("transfer.placeholder");
    const importStatus = document.createElement("div");
    importStatus.className = "lst-status";
    const clipBtn = document.createElement("button");
    clipBtn.type = "button";
    clipBtn.className = "lst-btn";
    clipBtn.textContent = t("transfer.fromClip");
    const fileBtn = document.createElement("button");
    fileBtn.type = "button";
    fileBtn.className = "lst-btn";
    fileBtn.textContent = t("transfer.fromFile");
    const pasteBtn = document.createElement("button");
    pasteBtn.type = "button";
    pasteBtn.className = "lst-use";
    pasteBtn.textContent = t("transfer.fromBox");
    const file = document.createElement("input");
    file.type = "file";
    file.accept = ".json,.txt,application/json,text/plain";
    file.hidden = true;
    const importRow = document.createElement("div");
    importRow.className = "lst-row";
    importRow.append(clipBtn, fileBtn, pasteBtn, file);
    importBody.append(importNote, importBox, importRow, importStatus);

    dialog.append(head, tabs, exportBody, importBody);
    back.append(dialog);

    const close = () => {
        document.removeEventListener("keydown", onKey);
        back.remove();
        if (open?.close === close) open = null;
    };
    const onKey = (event: KeyboardEvent) => {
        if (event.key === "Escape") close();
    };

    const fillExport = () => {
        exportBox.value = current();
    };

    const show = (next: "export" | "import") => {
        tab = next;
        exportTab.classList.toggle("on", tab === "export");
        importTab.classList.toggle("on", tab === "import");
        exportBody.hidden = tab !== "export";
        importBody.hidden = tab !== "import";
        if (tab === "export") fillExport();
    };

    const take = (text: string) => {
        const scene = sceneFromText(text);
        if (!scene) {
            importStatus.textContent = t("transfer.badText");
            return;
        }
        apply(scene);
        close();
    };

    copyBtn.onclick = () => {
        const text = exportBox.value;
        navigator.clipboard.writeText(text).then(() => {
            exportStatus.textContent = t("transfer.copied");
        }).catch(() => {
            exportBox.focus();
            exportBox.select();
            exportStatus.textContent = t("transfer.copyBlocked");
        });
    };
    downloadBtn.onclick = () => {
        const name = sceneFileName();
        download(exportBox.value, name);
        exportStatus.textContent = t("transfer.downloading", { name });
    };
    clipBtn.onclick = () => {
        navigator.clipboard.readText().then((text) => {
            importBox.value = text;
            take(text);
        }).catch(() => {
            importStatus.textContent = t("transfer.clipFail");
        });
    };
    fileBtn.onclick = () => file.click();
    file.onchange = () => {
        const picked = file.files?.[0];
        file.value = "";
        if (!picked) return;
        picked.text().then((text) => {
            importBox.value = text;
            take(text);
        }).catch(() => {
            importStatus.textContent = t("transfer.fileFail");
        });
    };
    pasteBtn.onclick = () => take(importBox.value);
    exportTab.onclick = () => show("export");
    importTab.onclick = () => show("import");
    closeBtn.onclick = close;
    back.addEventListener("pointerdown", (event) => {
        if (event.target === back) close();
    });
    document.addEventListener("keydown", onKey);
    document.body.append(back);
    open = { close };
    show("export");
}
