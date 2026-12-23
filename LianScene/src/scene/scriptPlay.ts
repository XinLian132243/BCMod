import { nearRanges } from "../document/scripts";
import { t } from "../locale";
import { isEntityKind, type SceneData, type SceneNode } from "../types";
import { createReceiveGate, type SceneMessage } from "../sync/message";
import { ScriptUi } from "./scriptUi/host";
import { buildSnapshot } from "./scriptHost";
import { loadScriptVm, runScript, scriptHas, scriptVmReady, type ScriptMenuItem } from "./scriptVm";
import type { SceneWorld } from "./world";

export interface ScriptPlayHost {
    viewScene(): SceneData | null;
    playReady(): boolean;
    scriptsAllowed(): boolean;
    playingFlat(): boolean;
    roomPictureVisible(): boolean;
    selfPose(): { x: number; y: number; z: number };
    contentRect(): DOMRect | null;
    pointer(): { x: number; y: number } | null;
    panelMessage(text: string): void;
    hidePersonMenu(): void;
    showScriptMenu(title: string, items: { label: string; pick: () => void }[]): void;
}

/** 播放时跑功能脚本、画本地界面和提示。编辑态不跑。 */
export class ScriptPlay {
    private readonly ui: ScriptUi;
    private readonly nearInside = new Map<string, boolean>();
    private readonly allowMessage = createReceiveGate();
    private readonly toast = document.createElement("div");
    private toastUntil = 0;
    private menu: { nodeId: string; items: ScriptMenuItem[] } | null = null;

    constructor(private readonly world: SceneWorld, private readonly host: ScriptPlayHost) {
        this.ui = new ScriptUi({
            picture: (url) => this.world.uiPicture(url),
            remember: (urls) => this.world.rememberUiImages(urls),
            assetUrl: (id) => this.assetUrl(id),
            onEvent: (key, id, value) => this.onUi(key, id, value),
            onTrust: () => undefined,
        });
        this.toast.style.cssText = "position:fixed;z-index:40;display:none;max-width:360px;padding:8px 12px;border-radius:8px;background:rgba(18,16,14,.88);color:#f6f3ec;font:14px/1.4 Segoe UI,sans-serif;pointer-events:none";
        document.body.append(this.toast);
        void loadScriptVm();
    }

    bindTrust(onTrust: () => void): void {
        this.ui.setTrust(onTrust);
    }

    hide(): void {
        this.ui.hide();
    }

    hideToast(): void {
        this.toast.style.display = "none";
        this.toastUntil = 0;
    }

    clearNear(): void {
        this.nearInside.clear();
    }

    clearMenu(): void {
        this.menu = null;
    }

    closeTop(): boolean {
        return this.ui.closeTop();
    }

    hitsClient(): boolean {
        const point = this.host.pointer();
        return Boolean(point && this.ui.hits(point.x, point.y));
    }

    paint(): void {
        const visible = this.host.playReady() && this.host.roomPictureVisible() && ChatRoomCharacterViewIsActive();
        if (!visible) {
            if (this.ui.has()) this.ui.hide();
            return;
        }
        this.ui.place(this.host.contentRect(), true);
    }

    paintToast(): void {
        if (this.toast.style.display === "none") return;
        const now = typeof CurrentTime === "number" ? CurrentTime : Date.now();
        if (now >= this.toastUntil) {
            this.hideToast();
            return;
        }
        const rect = this.host.contentRect();
        if (!rect) return;
        this.toast.style.left = `${rect.left + 16}px`;
        this.toast.style.top = `${rect.top + rect.height - 56}px`;
    }

    tick(scene: SceneData): void {
        if (!this.host.playReady() || !scriptVmReady()) return;
        const pose = this.host.selfPose();
        for (const node of scene.nodes) {
            if (!isEntityKind(node.kind) || !node.scriptSource?.trim()) continue;
            const source = node.scriptSource;
            if (scriptHas(source, "onNear")) {
                const ranges = nearRanges(source, node.scriptMaps);
                const radius = ranges.length ? Math.max(...ranges) : 0;
                const spot = this.host.playingFlat()
                    ? { x: node.position.x, y: 0, z: node.position.y }
                    : this.world.nodeSpot(node.id) ?? node.position;
                const dist = Math.hypot(pose.x - spot.x, pose.z - spot.z);
                const inside = radius > 0 && dist <= radius;
                const was = this.nearInside.get(node.id) === true;
                this.nearInside.set(node.id, inside);
                if (inside && !was) this.runNode(scene, node, "onNear");
            }
            if (scriptHas(source, "onTick")) this.runNode(scene, node, "onTick");
        }
        this.paintToast();
    }

    trigger(scene: SceneData, id: string): boolean {
        const node = scene.nodes.find((item) => item.id === id);
        if (!node || !isEntityKind(node.kind) || !node.scriptSource?.trim()) return false;
        const source = node.scriptSource;
        if (scriptHas(source, "onMenu") || scriptHas(source, "menuItems")) {
            const menus = this.runNode(scene, node, "menuItems").menus;
            if (menus.length) {
                this.ui.hide();
                this.openMenu(node, menus);
                if (scriptHas(source, "onClick")) this.runNode(scene, node, "onClick");
                return true;
            }
        }
        if (scriptHas(source, "onClick")) {
            this.runNode(scene, node, "onClick");
            return true;
        }
        return false;
    }

    receive(message: SceneMessage): void {
        if (!this.host.playReady() || !scriptVmReady()) return;
        const now = typeof CurrentTime === "number" ? CurrentTime : Date.now();
        if (!this.allowMessage(now)) return;
        const scene = this.host.viewScene();
        if (!scene) return;
        for (const node of scene.nodes) {
            if (!isEntityKind(node.kind) || !node.scriptSource?.trim()) continue;
            if (!scriptHas(node.scriptSource, "onMessage")) continue;
            this.runNode(scene, node, "onMessage", undefined, "", undefined, message);
        }
    }

    private openMenu(node: SceneNode, items: ScriptMenuItem[]): void {
        const point = this.host.pointer();
        if (!point) return;
        this.menu = { nodeId: node.id, items };
        this.host.showScriptMenu(node.name?.trim() || t("ui.function"), items.map((item) => ({
            label: item.label,
            pick: () => {
                const scene = this.host.viewScene();
                const current = scene?.nodes.find((entry) => entry.id === node.id);
                this.menu = null;
                if (scene && current) this.runNode(scene, current, "onMenu", item.entry, item.label);
            },
        })));
    }

    private runNode(
        scene: SceneData,
        node: SceneNode,
        hook: string,
        entry?: number,
        label = "",
        ui?: { id: string; value: string | number | boolean; key: string },
        message?: SceneMessage,
    ): { menus: ScriptMenuItem[] } {
        const source = node.scriptSource ?? "";
        if (!source.trim() || !scriptVmReady()) return { menus: [] };
        const result = runScript(source, node.scriptMaps, hook, {
            snapshot: buildSnapshot(scene, this.world, {
                entity: node.id,
                hook,
                entry: entry ?? null,
                label,
                time: typeof CurrentTime === "number" ? CurrentTime : Date.now(),
                uiKey: ui?.key ?? "",
                from: message?.from ?? 0,
                target: message?.target ?? 0,
                params: message?.params ?? null,
            }),
            walkTo: (x, z) => {
                if (!Number.isFinite(x) || !Number.isFinite(z)) return;
                this.world.localGoal = { x, y: 0, z, yaw: this.world.local.yaw };
            },
            setPose: (x, z, yaw) => {
                if (!Number.isFinite(x) || !Number.isFinite(z)) return;
                this.world.local = { x, y: 0, z, yaw: Number.isFinite(yaw) ? yaw : this.world.local.yaw };
                this.world.localGoal = null;
            },
            toast: (text) => this.showToast(text),
            showUi: (tree) => {
                this.host.hidePersonMenu();
                this.ui.show(tree, node.id, node.id);
            },
            closeUi: (key) => this.ui.close(key || undefined, key ? undefined : node.id),
            patchUi: (id, fields, key) => this.ui.patch(id, fields, key || undefined, node.id),
        }, entry, ui ? { id: ui.id, value: ui.value } : undefined, message ? { from: message.from, params: message.params } : undefined);
        if (!result.ok && result.error) this.host.panelMessage(t("msg.scriptFail", { line: result.error }));
        return { menus: result.menus };
    }

    private assetUrl(id: string): string {
        const scene = this.host.viewScene();
        const asset = scene?.assets?.find((item) => item.id === id && item.kind === "image");
        return asset?.url?.trim() ?? "";
    }

    private onUi(key: string, id: string, value: string | number | boolean): void {
        const scene = this.host.viewScene();
        const entityId = this.ui.entityOf(key);
        const node = scene?.nodes.find((item) => item.id === entityId);
        if (!scene || !node) return;
        this.runNode(scene, node, "onUi", undefined, "", { id, value, key });
    }

    private showToast(text: string): void {
        const clean = text.trim().slice(0, 200);
        if (!clean) return;
        this.toast.textContent = clean;
        this.toast.style.display = "block";
        this.toastUntil = (typeof CurrentTime === "number" ? CurrentTime : Date.now()) + 3200;
        this.paintToast();
    }
}
