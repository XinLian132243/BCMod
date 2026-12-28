import { t } from "../../locale";
import { isEntityKind, type SceneData, type SceneNode } from "../../types";
import { BigDataHub, isBigDataProtocol, type BigDataDelivery } from "../../sync/bigData";
import type { SceneMessage } from "../../sync/envelope";
import type { SceneWorld } from "../../scene/world";
import { ScriptUi } from "../ui/host";
import { pumpScriptCrypto } from "../host/crypto";
import { dropAllScriptContexts, dropScriptContext, loadScriptVm, runScript, scriptHas, scriptHash, scriptVmReady, syncScriptContexts, type ScriptMenuItem } from "../vm";
import { nearInside } from "./near";
import { memberDiff, roomMembers } from "./presence";
import { createRunHost } from "./runHost";
import { nowMs, ScriptToast } from "./toast";
import { dropLocalOwnedBy } from "../../sync/localBag";
import { dropPlayNet } from "../../sync/net";
import { exitWasGone } from "../../sync/exitReason";
import { SHARE_HOLD_MS } from "../../sync/shareMemory";
import { releaseGonePlayerData } from "../host/dataOwners";

export interface ScriptPlayHost {
    viewScene(): SceneData | null;
    playReady(): boolean;
    /** 人还在这个房间里（可能正在编辑或看横排）。离房和断线时为假。 */
    inRoom(): boolean;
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

const FAILURE_COOLDOWN_MS = 5000;

/** 播放时跑功能脚本、画本地界面和提示。编辑态不跑。 */
export class ScriptPlay {
    private readonly ui: ScriptUi;
    private readonly nearInside = new Map<string, boolean>();
    private readonly locals = new Map<string, Record<string, unknown>>();
    private readonly bigData = new BigDataHub();
    private readonly toast = new ScriptToast();
    private knownMembers: Set<number> | null = null;
    /** 已经离房、但还在等重连的人。键是会员号，值是离开时刻。 */
    private readonly pendingLeave = new Map<number, number>();
    private liveIds = new Set<string>();
    private menu: { nodeId: string; items: ScriptMenuItem[] } | null = null;
    private readonly failures = new Map<string, { text: string; at: number }>();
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

    /**
     * 收起界面并丢掉全部脚本状态。离开房间、断开连接时用。
     * 只是暂时不显示（进编辑、切到横排）时用 pause，别用这个：
     * 这里会把上下文全销毁，正在进行的游戏会散掉。
     */
    hide(): void {
        this.pause();
        this.locals.clear();
        this.bigData.clear();
        dropPlayNet();
        this.knownMembers = null;
        this.pendingLeave.clear();
        this.liveIds.clear();
        this.failures.clear();
        dropAllScriptContexts();
    }

    /** 只收起界面，脚本上下文和游戏状态都留着。回到游玩时接着跑。 */
    pause(): void {
        this.ui.hide();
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

    pumpSync(): void {
        this.bigData.pump(nowMs());
    }

    /** 对照当前场景：节点没了或脚本哈希变了，马上丢掉对应上下文。场景不在时全部丢掉。 */
    syncContexts(scene: SceneData | null): void {
        if (!this.host.playReady() || !scene || !this.host.scriptsAllowed()) {
            dropAllScriptContexts();
            return;
        }
        this.dropMissing(scene);
    }

    tick(scene: SceneData): void {
        if (this.blocked()) return;
        if (!this.keepPlaying()) return;
        if (scriptVmReady()) this.syncMembers(scene);
        this.dropMissing(scene);
        this.bigData.pump(nowMs());
        pumpScriptCrypto();
        if (!scriptVmReady()) return;
        const pose = this.host.selfPose();
        for (const node of scene.nodes) {
            if (!isEntityKind(node.kind) || !node.scriptSource?.trim()) continue;
            const source = node.scriptSource;
            if (scriptHas(source, "onNear")) {
                const inside = nearInside(node, pose, this.host.playingFlat(), this.world, scene.nodes);
                const was = this.nearInside.get(node.id) === true;
                this.nearInside.set(node.id, inside);
                if (inside && !was) this.runNode(scene, node, "onNear");
            }
            if (scriptHas(source, "onTick")) this.runNode(scene, node, "onTick");
            else if (!this.ui.drawing()) this.refreshTree(scene, node);
        }
        this.paintToast();
    }

    trigger(scene: SceneData, id: string): boolean {
        if (this.blocked()) return false;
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
        // 没允许之前，别人发来的脚本消息直接丢掉，连大数据也不拼。
        if (this.blocked()) return;
        if (isBigDataProtocol(message.params)) {
            this.receiveBigData(message);
            return;
        }
        if (!this.keepPlaying()) return;
        if (!scriptVmReady()) return;
        const scene = this.host.viewScene();
        if (!scene) return;
        this.dropMissing(scene);
        for (const node of scene.nodes) {
            if (!isEntityKind(node.kind) || !node.scriptSource?.trim()) continue;
            if (!scriptHas(node.scriptSource, "onMessage")) continue;
            this.runNode(scene, node, "onMessage", undefined, "", undefined, message);
        }
    }

    private receiveBigData(message: SceneMessage): void {
        const delivery = this.bigData.receive(message, nowMs());
        if (!delivery) return;
        if (!this.keepPlaying()) return;
        const scene = this.host.viewScene();
        if (!scene) return;
        const node = scene.nodes.find((item) => item.id === delivery.nodeId);
        if (!node || !isEntityKind(node.kind) || !node.scriptSource?.trim()) {
            dropScriptContext(delivery.nodeId);
            return;
        }
        if (!scriptVmReady()) return;
        if (!scriptHas(node.scriptSource, "onBigData")) return;
        this.runNode(scene, node, "onBigData", undefined, "", undefined, undefined, true, delivery);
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

    /**
     * 这一拍要不要跑脚本。
     * 进编辑、切横排只是暂停，上下文留着，回到游玩接着跑。
     * 真的离开房间或断线了才销毁。
     */
    private keepPlaying(): boolean {
        if (!this.host.scriptsAllowed()) return false;
        if (this.host.playReady()) return true;
        if (this.host.inRoom()) return false;
        dropAllScriptContexts();
        return false;
    }

    /**
     * 这个房间还没被允许跑功能脚本。询问没答、或答了不允许时为真。
     * 这时一律不建上下文、不跑回调，已经建起来的也收掉。
     */
    private blocked(): boolean {
        if (this.host.scriptsAllowed()) return false;
        if (this.liveIds.size || this.ui.has()) this.hide();
        return true;
    }

    /**
     * 对照当前场景收摊。节点整个没了要收，节点还在但脚本被删掉也要收：
     * 只看节点 id 的话，删脚本后界面窗口和本机数据会一直留着。
     */
    private dropMissing(scene: SceneData): void {
        const next = scriptedIds(scene);
        const gone = new Set<string>();
        for (const id of this.liveIds) {
            if (next.has(id)) continue;
            gone.add(id);
            this.ui.close(undefined, id);
            this.locals.delete(id);
            this.bigData.dropNode(id);
            this.nearInside.delete(id);
            this.failures.delete(id);
            if (this.menu?.nodeId === id) {
                this.menu = null;
                this.host.hidePersonMenu();
            }
        }
        if (gone.size) {
            dropLocalOwnedBy(gone);
            for (const id of gone) dropScriptContext(id);
        }
        this.liveIds = next;
        syncScriptContexts(liveScripts(scene));
    }

    /**
     * 进出房间的人报给脚本。掉线的人先不报走，留一段时间等重连：
     * 他若是对局参与者，这段时间里局面照常留着，不会因为一次掉线就散掉。
     * 在时限内回来算重连，走和来都不报；超过时限没回来才报走。
     */
    private syncMembers(scene: SceneData): void {
        const next = roomMembers();
        if (!this.knownMembers) {
            this.knownMembers = next;
            return;
        }
        const previous = this.knownMembers;
        this.knownMembers = next;
        const diff = memberDiff(previous, next);
        for (const member of diff.join) {
            // 还在等重连的人回来了，当作没离开过。
            if (this.pendingLeave.delete(member)) continue;
            this.eachScript(scene, "onPlayerJoin", member);
        }
        for (const member of diff.leave) {
            // 自己走的（含被踢、被封）当场报走；掉线的先挂起，等重连。
            if (exitWasGone(member)) this.eachScript(scene, "onPlayerLeave", member);
            else this.pendingLeave.set(member, nowMs());
        }
        this.flushLeaves(scene);
    }

    /** 等够了还没回来的人，这时才报走。 */
    private flushLeaves(scene: SceneData): void {
        if (!this.pendingLeave.size) return;
        const now = nowMs();
        for (const [member, since] of [...this.pendingLeave]) {
            if (now - since < SHARE_HOLD_MS) continue;
            this.pendingLeave.delete(member);
            this.eachScript(scene, "onPlayerLeave", member);
        }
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
        if (this.ui.drawing()) return;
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
        refresh = true,
        bigData?: BigDataDelivery,
    ): { menus: ScriptMenuItem[]; ok: boolean; value: unknown } {
        // 最后一道闸。上面每个入口都挡过了，这里兜住以后新加的调用。
        if (!this.host.scriptsAllowed()) return { menus: [], ok: false, value: undefined };
        const source = node.scriptSource ?? "";
        if (!source.trim()) {
            dropScriptContext(node.id);
            return { menus: [], ok: false, value: undefined };
        }
        if (!scriptVmReady()) return { menus: [], ok: false, value: undefined };
        const result = runScript(node.id, source, node.scriptMaps, hook, createRunHost({
            world: this.world,
            ui: this.ui,
            hidePersonMenu: () => this.host.hidePersonMenu(),
            toast: (text) => this.toast.show(text, this.host.contentRect()),
            localBag: (id) => this.localBag(id),
            setLocalBag: (id, bag) => {
                if (Object.keys(bag).length) this.locals.set(id, bag);
                else this.locals.delete(id);
            },
            bigData: this.bigData,
        }, scene, node, hook, entry, label, ui, message), entry, ui ? { id: ui.id, value: ui.value } : undefined, message ? { from: message.from, params: message.params } : undefined, bigData ? { from: bigData.from, key: bigData.key, text: bigData.text } : undefined);
        if (!result.ok && result.error) this.reportFailure(node.id, scriptErrorText(result.error));
        if (refresh && hook !== "uiTree" && hook !== "menuItems") this.refreshTree(scene, node);
        return { menus: result.menus, ok: result.ok, value: result.value };
    }

    /** onTick 每帧都会跑，同一节点的同一条报错 5 秒内只提示一次，避免刷屏。 */
    private reportFailure(nodeId: string, error: string): void {
        const now = nowMs();
        const last = this.failures.get(nodeId);
        if (last && last.text === error && now - last.at < FAILURE_COOLDOWN_MS) return;
        this.failures.set(nodeId, { text: error, at: now });
        this.host.panelMessage(t("msg.scriptFail", { line: error }));
    }

    private assetUrl(id: string): string {
        const scene = this.host.viewScene();
        const asset = scene?.assets?.find((item) => item.id === id && item.kind === "image");
        return asset?.url?.trim() ?? "";
    }

    private onUi(key: string, id: string, value: string | number | boolean): void {
        if (this.blocked()) return;
        const scene = this.host.viewScene();
        const entityId = this.ui.entityOf(key);
        const node = scene?.nodes.find((item) => item.id === entityId);
        if (!scene || !node) {
            if (entityId) dropScriptContext(entityId);
            return;
        }
        if (id === "alert") return;
        if (id === "close" && !scriptHas(node.scriptSource ?? "", "onUi")) {
            this.ui.close(undefined, entityId);
            return;
        }
        const drawing = typeof value === "string" && this.ui.hasCanvas(key, id);
        this.runNode(scene, node, "onUi", undefined, "", { id, value, key }, undefined, !drawing);
    }
}

function scriptErrorText(error: string): string {
    if (error.startsWith("lib:")) return t("msg.scriptLib", { lib: error.slice(4) });
    return error;
}

function liveScripts(scene: SceneData): { id: string; hash: string }[] {
    return scene.nodes
        .filter((node) => isEntityKind(node.kind) && node.scriptSource?.trim())
        .map((node) => ({ id: node.id, hash: scriptHash(node.scriptSource ?? "", node.scriptMaps) }));
}

/**
 * 还挂着脚本的节点。看的是 script 绑定，不是已下到的正文：
 * 网址脚本正在下载时正文还是空的，这时不能当成脚本已删。
 */
function scriptedIds(scene: SceneData): Set<string> {
    const ids = new Set<string>();
    for (const node of scene.nodes) {
        if (!isEntityKind(node.kind)) continue;
        if (node.script || node.scriptSource?.trim()) ids.add(node.id);
    }
    return ids;
}
