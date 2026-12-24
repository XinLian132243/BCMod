import { t } from "../../locale";
import { isEntityKind, type SceneData, type SceneNode } from "../../types";
import { createReceiveGate, type SceneMessage } from "../../sync/message";
import type { SceneWorld } from "../../scene/world";
import { ScriptUi } from "../ui/host";
import { loadScriptVm, runScript, scriptHas, scriptVmReady, type ScriptMenuItem } from "../vm";
import { nearInside } from "./near";
import { memberDiff, roomMembers } from "./presence";
import { createRunHost } from "./runHost";
import { nowMs, ScriptToast } from "./toast";
import { dropLocalOwnedBy } from "../../sync/localBag";
import { releaseGonePlayerData } from "../host/dataOwners";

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
    requestTrust(url: string): void;
}

/** 播放时跑功能脚本、画本地界面和提示。编辑态不跑。 */
export class ScriptPlay {
    private readonly ui: ScriptUi;
    private readonly nearInside = new Map<string, boolean>();
    private readonly locals = new Map<string, Record<string, unknown>>();
    private readonly allowMessage = createReceiveGate();
    private readonly toast = new ScriptToast();
    private knownMembers: Set<number> | null = null;
    private liveIds = new Set<string>();
    private menu: { nodeId: string; items: ScriptMenuItem[] } | null = null;
    private onTrust: () => void = () => undefined;

    constructor(private readonly world: SceneWorld, private readonly host: ScriptPlayHost) {
        this.ui = new ScriptUi({
            picture: (url) => this.world.uiPicture(url),
            remember: (urls) => this.world.rememberUiImages(urls),
            assetUrl: (id) => this.assetUrl(id),
            onEvent: (key, id, value) => this.onUi(key, id, value),
            onTrust: () => this.onTrust(),
            requestTrust: (url) => this.host.requestTrust(url),
        });
        void loadScriptVm();
    }

    bindTrust(onTrust: () => void): void {
        this.onTrust = onTrust;
        this.ui.setTrust(onTrust);
    }

    hide(): void {
        this.ui.hide();
        this.locals.clear();
        this.knownMembers = null;
        this.liveIds.clear();
    }

    hideToast(): void {
        this.toast.hide();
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

    holdsClick(): boolean {
        return this.ui.holdsClick();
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
        this.toast.paint(this.host.contentRect());
    }

    tick(scene: SceneData): void {
        if (!this.host.playReady() || !scriptVmReady()) return;
        const pose = this.host.selfPose();
        this.syncMembers(scene);
        this.dropMissing(scene);
        for (const node of scene.nodes) {
            if (!isEntityKind(node.kind) || !node.scriptSource?.trim()) continue;
            const source = node.scriptSource;
            if (scriptHas(source, "onNear")) {
                const inside = nearInside(node, pose, this.host.playingFlat(), this.world);
                const was = this.nearInside.get(node.id) === true;
                this.nearInside.set(node.id, inside);
                if (inside && !was) this.runNode(scene, node, "onNear");
            }
            if (scriptHas(source, "onTick")) this.runNode(scene, node, "onTick");
            else this.refreshTree(scene, node);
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
        if (!this.allowMessage(nowMs())) return;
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

    private dropMissing(scene: SceneData): void {
        const next = new Set(scene.nodes.map((node) => node.id));
        const gone = new Set<string>();
        for (const id of this.liveIds) {
            if (next.has(id)) continue;
            gone.add(id);
            this.ui.close(undefined, id);
            this.locals.delete(id);
            this.nearInside.delete(id);
            if (this.menu?.nodeId === id) {
                this.menu = null;
                this.host.hidePersonMenu();
            }
        }
        if (gone.size) dropLocalOwnedBy(gone);
        this.liveIds = next;
    }

    private syncMembers(scene: SceneData): void {
        const next = roomMembers();
        if (!this.knownMembers) {
            this.knownMembers = next;
            return;
        }
        const previous = this.knownMembers;
        this.knownMembers = next;
        const diff = memberDiff(previous, next);
        for (const member of diff.join) this.eachScript(scene, "onPlayerJoin", member);
        for (const member of diff.leave) this.eachScript(scene, "onPlayerLeave", member);
    }

    private eachScript(scene: SceneData, hook: string, member: number): void {
        for (const node of scene.nodes) {
            if (!isEntityKind(node.kind) || !node.scriptSource?.trim()) continue;
            if (!scriptHas(node.scriptSource, hook)) continue;
            this.runNode(scene, node, hook, member);
        }
    }

    private refreshTree(scene: SceneData, node: SceneNode): void {
        const source = node.scriptSource ?? "";
        if (!scriptHas(source, "uiTree") || !this.ui.shown(undefined, node.id)) return;
        const drawn = this.runNode(scene, node, "uiTree");
        if (drawn.ok && drawn.value) this.ui.update(drawn.value, node.id, node.id);
    }

    private localBag(entityId: string): Record<string, unknown> {
        return this.locals.get(entityId) ?? {};
    }

    private runNode(
        scene: SceneData,
        node: SceneNode,
        hook: string,
        entry?: number,
        label = "",
        ui?: { id: string; value: string | number | boolean; key: string },
        message?: SceneMessage,
    ): { menus: ScriptMenuItem[]; ok: boolean; value: unknown } {
        const source = node.scriptSource ?? "";
        if (!source.trim() || !scriptVmReady()) return { menus: [], ok: false, value: undefined };
        const result = runScript(source, node.scriptMaps, hook, createRunHost({
            world: this.world,
            ui: this.ui,
            hidePersonMenu: () => this.host.hidePersonMenu(),
            toast: (text) => this.toast.show(text, this.host.contentRect()),
            localBag: (id) => this.localBag(id),
            setLocalBag: (id, bag) => {
                if (Object.keys(bag).length) this.locals.set(id, bag);
                else this.locals.delete(id);
            },
        }, scene, node, hook, entry, label, ui, message), entry, ui ? { id: ui.id, value: ui.value } : undefined, message ? { from: message.from, params: message.params } : undefined);
        if (!result.ok && result.error) this.host.panelMessage(t("msg.scriptFail", { line: result.error }));
        if (hook !== "uiTree" && hook !== "menuItems") this.refreshTree(scene, node);
        return { menus: result.menus, ok: result.ok, value: result.value };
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
}
