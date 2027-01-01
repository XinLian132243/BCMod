import type { EditorActions } from "./panel";
import { newMesh, newNode, newPost, newText, nextNodeName } from "../document/nodes";
import { unusedAssets } from "../document/assets";
import { mergePersonalScene, parseOwnedId, readSelfShare } from "../document/mergeScene";
import { ownedToSceneNode, sceneNodeToOwned, shareBagPacketBytes, writeLocalShare, type ShareBag } from "../sync/ownedNodes";
import { readRoomBook } from "../sync/roomStore";
import { shareKindAllowed, shareLibraryAllowed, shareNodesAllowed, shareScriptsAllowed } from "../sync/sharePerm";
import { cloneBook } from "../document/book";
import {
    MAX_SHARE_ASSETS,
    MAX_SHARE_NODES,
    MAX_SHARE_PACKET_BYTES,
    newGuid,
    SHARE_KINDS,
    type AssetKind,
    type MeshShape,
    type NodeRole,
    type OwnedNode,
    type RoomBook,
    type SceneAsset,
    type SceneData,
    type SceneNode,
    type WrapMode,
} from "../types";
import { t } from "../locale";
import type { SceneWorld } from "../scene/world";
import { defaultTextLook } from "../scene/textPlate";
import { insertGroup, insertProblem, type NodeGroup, type PersonalRules } from "./data/insertGroup";
import * as nodeOps from "./data/nodeOps";
import * as assetOps from "./data/assetOps";
import type { OpResult } from "./data/nodeOps";

export interface PersonalSurface {
    message(text: string): void;
}

export class PersonalEditSession {
    book: RoomBook | null = null;
    selected: string | null = null;
    revision = 0;
    private bag: ShareBag = { assets: [], share: [] };
    private room: SceneData | null = null;
    private usageCache = 0;
    private usageRevision = -1;

    constructor(private readonly world: SceneWorld, private readonly ui: PersonalSurface) {}

    get draft(): SceneData | null {
        if (!this.book || !this.room) return null;
        return mergePersonalScene(this.room, this.book, this.bag);
    }

    open(room: SceneData): void {
        const book = readRoomBook();
        this.book = book ? cloneBook(book) : null;
        this.room = room;
        this.bag = cloneBag(readSelfShare());
        this.selected = null;
        this.revision += 1;
        this.world.invalidate();
    }

    usageBytes(): number {
        if (this.usageRevision === this.revision) return this.usageCache;
        this.usageCache = shareBagPacketBytes(this.bag);
        this.usageRevision = this.revision;
        return this.usageCache;
    }

    /** 分享库里还没被自己的节点引用的资产。 */
    unusedAssets(): string[] {
        const scene: SceneData = {
            v: 1,
            nodes: this.bag.share.map((item) => ownedToSceneNode(item, this.bag.assets, this.room?.assets ?? [])),
            assets: this.bag.assets,
        };
        return unusedAssets(scene).map((asset) => asset.name?.trim() || asset.url?.trim() || asset.id);
    }

    dropUnusedAssets(): number {
        const scene: SceneData = {
            v: 1,
            nodes: this.bag.share.map((item) => ownedToSceneNode(item, this.bag.assets, this.room?.assets ?? [])),
            assets: this.bag.assets,
        };
        const drop = new Set(unusedAssets(scene).map((item) => item.id));
        if (!drop.size) return 0;
        this.bag.assets = this.bag.assets.filter((item) => !drop.has(item.id));
        this.revision += 1;
        return drop.size;
    }

    save(): boolean {
        if (!this.book) return false;
        const used = this.usageBytes();
        if (used > MAX_SHARE_PACKET_BYTES || !writeLocalShare(this.bag)) {
            this.ui.message(t("msg.shareTooBig", { used, max: MAX_SHARE_PACKET_BYTES }));
            return false;
        }
        this.ui.message(t("msg.saved"));
        return true;
    }

    close(): void {
        this.book = null;
        this.room = null;
        this.selected = null;
        this.revision += 1;
    }

    select(id: string | null): void {
        this.selected = id && this.mineId(id) ? id : null;
        this.world.select(this.selected);
    }

    applyGizmo(id: string, position: { x: number; y: number; z: number }, rotation: { x: number; y: number; z: number }, scale: { x: number; y: number; z: number }): void {
        if (!this.mineId(id)) return;
        const owned = this.bag.share.find((item) => item.id === this.rawId(id));
        if (!owned || owned.sceneId !== this.sceneId()) {
            this.ui.message(t("msg.otherSceneReadonly"));
            return;
        }
        owned.position = { ...position };
        owned.rotation = { ...rotation };
        owned.scale = { ...scale };
        this.revision += 1;
    }

    actions(): EditorActions {
        const mine = <T extends unknown[]>(fn: (...args: T) => void) => (...args: T) => {
            const id = typeof args[0] === "string" ? args[0] : this.selected;
            if (id && !this.mineId(id)) {
                this.ui.message(t("msg.roomNodeReadonly"));
                return;
            }
            fn(...args);
        };
        const noop = () => undefined;
        return {
            toggleEdit: noop,
            save: noop,
            toggleClassic: noop,
            select: (id) => this.select(id),
            addImage: (url, role) => this.add("image", url, role),
            addSheet: noop,
            addModel: (url, role) => this.add("model", url, role),
            addRoom: noop,
            addSky: noop,
            addMesh: (shape, role) => this.addMesh(shape, role),
            addLight: noop,
            reconfigureRoom: noop,
            markBlocks: noop,
            setRole: mine((id, role) => this.run(id, (scene, raw) => nodeOps.setRole(scene, raw, role))),
            setShape: mine((id, shape) => this.run(id, (scene, raw) => nodeOps.setShape(scene, raw, shape))),
            setMaterial: mine((id, material) => this.run(id, (scene, raw) => nodeOps.setMaterial(scene, raw, material))),
            setLight: noop,
            setUrl: mine((id, url, name) => this.setUrl(id, url, name)),
            setTransform: mine((id, part, axis, value) => this.setTransform(id, part, axis, value)),
            setName: mine((id, name) => this.run(id, (scene, raw) => nodeOps.setName(scene, raw, name))),
            closeFront: noop,
            setFrontColor: noop,
            setMode: (mode) => this.world.setMode(mode),
            setSceneMode: noop,
            setFixedPitch: noop,
            setFov: noop,
            setRoomScale: noop,
            setFar: noop,
            setFarDistance: noop,
            finishSetup: noop,
            placeSetupFixed: noop,
            placeSetupBox: noop,
            remove: (id) => this.remove(id),
            moveNode: noop,
            placeSpawn: noop,
            clearSpawn: noop,
            resetLineup: noop,
            setFacing: mine((id, facing) => this.run(id, (scene, raw) => nodeOps.setFacing(scene, raw, facing))),
            replaceScene: noop,
            deleteScene: noop,
            selectScene: noop,
            addScene: noop,
            addSampleScene: () => false,
            setMainScene: noop,
            setSceneName: noop,
            setSceneUrl: noop,
            removeSceneSlot: noop,
            setEnv: noop,
            setEnvUrl: noop,
            setTexture: noop,
            setAssetUrl: (id, url) => this.setAssetUrl(id, url),
            setAssetWrap: (id, wrap) => this.setAssetWrap(id, wrap),
            setAssetShader: (id, source) => this.setAssetShader(id, source),
            setAssetShaderUrl: (id, url) => this.setAssetShaderUrl(id, url),
            setAssetName: (id, name) => this.setAssetName(id, name),
            libraryAssetRefs: (id) => this.libraryAssetRefs(id),
            dropLibraryAsset: (id) => this.dropLibraryAsset(id),
            namePickedAsset: (kind, url, source, name) => { this.addLibraryAsset(kind, url, source, "repeat", name); },
            addLibraryAsset: (kind, url, source, wrap, name) => this.addLibraryAsset(kind, url, source, wrap, name),
            setEnvMaps: noop,
            setMaterialType: mine((id, type) => this.run(id, (scene, raw) => assetOps.setMaterialType(scene, raw, type))),
            setPostScope: mine((id, scope) => this.run(id, (scene, raw) => assetOps.setPostScope(scene, raw, scope))),
            setShader: mine((id, source) => this.bindShader(id, "", source)),
            setShaderUrl: mine((id, url) => this.bindShader(id, url, "")),
            bindNodeShader: mine((id, url, source, name) => this.bindShader(id, url, source, name)),
            bindEnvShader: noop,
            setShaderMaps: mine((id, maps) => this.run(id, (scene, raw) => {
                const node = scene.nodes[0];
                if (!node) return nodeOps.NO;
                if (maps.length) node.maps = maps;
                else delete node.maps;
                return nodeOps.done();
            })),
            bindNodeScript: mine((id, url, source, name, assetId) => this.bindScript(id, url, source, name, assetId)),
            setScriptMaps: mine((id, maps) => this.run(id, (scene, raw) => assetOps.setScriptMaps(scene, raw, maps))),
            setAssetScript: (id, source) => this.setAssetScript(id, source),
            setAssetScriptUrl: (id, url) => this.setAssetScriptUrl(id, url),
            addText: (text) => this.addText(text),
            addPost: () => this.addPost(),
            setTextLook: mine((id, look) => this.run(id, (scene, raw) => nodeOps.setTextLook(scene, raw, look))),
            setSharePerm: noop,
            setShareKind: noop,
            setShareLibrary: noop,
            setShareScripts: noop,
            setBindMove: noop,
            undo: noop,
            redo: noop,
            retryAsset: noop,
            deleteAsset: noop,
            assetRefs: () => [],
            groupProblem: (group) => this.groupProblem(group),
            addGroup: (group) => this.addGroup(group),
        };
    }

    private rules(): PersonalRules {
        return {
            allowed: shareNodesAllowed(),
            kinds: SHARE_KINDS.filter((kind) => shareKindAllowed(kind)),
            nodeCount: this.bag.share.length,
            assetCount: this.bag.assets.length,
            maxNodes: MAX_SHARE_NODES,
            maxAssets: MAX_SHARE_ASSETS,
            library: shareLibraryAllowed(),
            scripts: shareScriptsAllowed(),
            roomAssets: this.room?.assets ?? [],
        };
    }

    private groupProblem(group: NodeGroup): string | null {
        if (!this.room || !this.sceneId()) return t("msg.noDraft");
        return insertProblem(group, { ...this.room, assets: this.bag.assets }, this.rules());
    }

    /** 个人节点不分父子，整组拆平后各自存成分享节点。资产先复用房间和个人资产库里已有的。 */
    private addGroup(group: NodeGroup): boolean {
        const problem = this.groupProblem(group);
        if (problem || !this.room) {
            if (problem) this.ui.message(problem);
            return false;
        }
        const target = { ...this.room, assets: this.bag.assets };
        const result = insertGroup(group, target, { reuse: this.room.assets ?? [], flatten: true, aspect: this.world.flatAspect(this.room) });
        const owned = result.nodes.map((node) => sceneNodeToOwned(node, this.sceneId())).filter((item): item is OwnedNode => item !== null);
        if (owned.length !== result.nodes.length) return false;
        this.bag.assets = [...this.bag.assets, ...result.added];
        this.bag.share = [...this.bag.share, ...owned];
        this.commit();
        this.select(`mine:${result.rootId}`);
        this.ui.message(t("fav.inserted"));
        return true;
    }

    private mineId(id: string): boolean {
        return parseOwnedId(id)?.scope === "mine";
    }

    private rawId(id: string): string {
        return parseOwnedId(id)?.id ?? id;
    }

    private sceneId(): string {
        return this.book?.main ?? "";
    }

    applyFlat(id: string, place: { x: number; y: number; w: number; h: number; rotation: number }): void {
        if (!this.mineId(id)) return;
        const node = this.nodeOf(id);
        if (!node || (node.kind !== "image" && node.kind !== "text")) return;
        const owned = this.bag.share.find((item) => item.id === node.id);
        if (!owned || owned.sceneId !== this.sceneId()) return;
        if (!nodeOps.placeFlat({ v: 1, nodes: [node] }, node.id, place).changed) return;
        const next = sceneNodeToOwned(node, owned.sceneId);
        if (!next) return;
        this.bag.share = this.bag.share.map((item) => item.id === next.id ? next : item);
        this.revision += 1;
    }

    endFlat(): void {
        this.commit();
    }

    private commit(): boolean {
        this.revision += 1;
        this.world.invalidate();
        return true;
    }

    private nodeOf(id: string): SceneNode | null {
        const raw = this.rawId(id);
        const owned = this.bag.share.find((item) => item.id === raw);
        if (!owned || !this.room) return null;
        return ownedToSceneNode(owned, this.bag.assets, this.room.assets ?? []);
    }

    /**
     * 用共用的节点操作改自己的一个分享节点：转成场景节点放进一份小场景，改完再转回分享节点。
     * 小场景只带这个节点和它能引用的资产，所以操作看不到也改不了房间里的东西。
     */
    private run(id: string, op: (scene: SceneData, raw: string) => OpResult): void {
        let result: OpResult = nodeOps.NO;
        this.patch(id, (node) => {
            const scene: SceneData = { v: 1, mode: this.room?.mode, nodes: [node], assets: [...this.bag.assets, ...this.room?.assets ?? []] };
            result = op(scene, node.id);
            const edited = scene.nodes[0];
            if (edited && edited !== node) Object.assign(node, edited);
        }, () => result.changed);
        if (result.message) this.ui.message(result.message);
    }

    private patch(id: string, edit: (node: SceneNode) => void, keep: () => boolean = () => true): void {
        if (!this.mineId(id)) {
            this.ui.message(t("msg.roomNodeReadonly"));
            return;
        }
        const node = this.nodeOf(id);
        if (!node) return;
        const owned = this.bag.share.find((item) => item.id === node.id);
        if (!owned || owned.sceneId !== this.sceneId()) {
            this.ui.message(t("msg.otherSceneReadonly"));
            return;
        }
        edit(node);
        if (!keep()) return;
        const next = sceneNodeToOwned(node, owned.sceneId);
        if (!next) return;
        this.bag.share = this.bag.share.map((item) => item.id === next.id ? next : item);
        this.commit();
    }

    private add(kind: "image" | "model", url: string, role: NodeRole): void {
        if (!this.canAdd(kind)) return;
        const asset = this.ensureAsset(kind, url, "", "repeat", "");
        if (!asset) return;
        const node = newNode(kind, url, role, this.room?.mode, this.world.flatShape(this.room, url));
        node.asset = asset.id;
        node.name = nextNodeName(this.draft?.nodes ?? [], kind);
        this.pushNode(node);
    }

    private addMesh(shape: MeshShape, role: NodeRole): void {
        if (!this.canAdd("mesh")) return;
        const node = newMesh(shape, role, this.room?.mode);
        node.name = nextNodeName(this.draft?.nodes ?? [], "mesh");
        this.pushNode(node);
    }

    private addText(text: string): void {
        if (!this.canAdd("text")) return;
        const node = newText(this.room?.mode, this.world.flatShape(this.room));
        node.textStyle = { ...defaultTextLook(), text: text.slice(0, 200) };
        node.name = nextNodeName(this.draft?.nodes ?? [], "text");
        this.pushNode(node);
    }

    private addPost(): void {
        if (!this.canAdd("post")) return;
        const node = newPost();
        const asset = this.ensureAsset("shader", "", node.shader ?? "", "repeat", node.name ?? "");
        if (asset) {
            node.shaderRef = asset.id;
            node.asset = asset.id;
        }
        node.name = nextNodeName(this.draft?.nodes ?? [], "post");
        this.pushNode(node);
    }

    private canAdd(kind: OwnedNode["kind"]): boolean {
        if (!shareNodesAllowed()) {
            this.ui.message(t("msg.shareDenied"));
            return false;
        }
        if (!shareKindAllowed(kind)) {
            this.ui.message(t("msg.shareKindDenied"));
            return false;
        }
        if (this.bag.share.length >= MAX_SHARE_NODES) {
            this.ui.message(t("msg.shareNodeCap"));
            return false;
        }
        return Boolean(this.sceneId());
    }

    private pushNode(node: SceneNode): void {
        const owned = sceneNodeToOwned(node, this.sceneId());
        if (!owned) return;
        this.bag.share = [...this.bag.share, owned];
        if (!this.commit()) return;
        this.select(`mine:${owned.id}`);
    }

    private remove(id: string | null): void {
        if (!id || !this.mineId(id)) {
            if (id) this.ui.message(t("msg.roomNodeReadonly"));
            return;
        }
        const raw = this.rawId(id);
        this.bag.share = this.bag.share.filter((item) => item.id !== raw);
        this.selected = null;
        this.commit();
    }

    private setTransform(id: string, part: "position" | "rotation" | "scale", axis: "x" | "y" | "z", value: number): void {
        this.run(id, (scene, raw) => nodeOps.setTransform(scene, raw, part, axis, value));
    }

    private setUrl(id: string, url: string, name?: string): void {
        this.patch(id, (node) => {
            const kind = node.kind === "model" ? "model" : "image";
            const asset = this.ensureAsset(kind, url, "", "repeat", name ?? "");
            if (!asset) return;
            node.asset = asset.id;
            node.url = url;
        });
    }

    private ensureAsset(kind: AssetKind, url: string, source: string, wrap: WrapMode, name: string): SceneAsset | null {
        if (kind === "script" && !shareScriptsAllowed()) {
            this.ui.message(t("msg.shareScriptDenied"));
            return null;
        }
        if (!shareLibraryAllowed() && (url || source)) {
            const room = this.room?.assets?.find((item) => item.kind === kind && ((url && item.url === url) || (source && item.source === source)));
            if (room) return room;
            this.ui.message(t("msg.shareLibraryDenied"));
            return null;
        }
        const kept = this.bag.assets.find((item) => item.kind === kind && ((url && item.url === url.trim()) || (!url && source && item.source === source)));
        if (kept) return kept;
        if (this.bag.assets.length >= MAX_SHARE_ASSETS) {
            this.ui.message(t("msg.shareAssetCap"));
            return null;
        }
        const asset: SceneAsset = { id: newGuid(), kind };
        if (name.trim()) asset.name = name.trim().slice(0, 24);
        if (url.trim()) asset.url = url.trim().slice(0, 500);
        if (kind === "image") asset.wrap = wrap;
        if ((kind === "shader" || kind === "script") && source.trim() && !asset.url) asset.source = source;
        if (!asset.url && !asset.source) return null;
        this.bag.assets = [...this.bag.assets, asset];
        return asset;
    }

    private addLibraryAsset(kind: AssetKind, url: string, source: string, wrap: WrapMode, name: string): string {
        const asset = this.ensureAsset(kind, url, source, wrap, name);
        this.commit();
        return asset ? `mine:${asset.id}` : "";
    }

    private setAssetUrl(id: string, url: string): void {
        this.editAsset(id, (asset) => { asset.url = url.trim().slice(0, 500); delete asset.source; });
    }

    private setAssetWrap(id: string, wrap: WrapMode): void {
        this.editAsset(id, (asset) => { asset.wrap = wrap; });
    }

    private setAssetShader(id: string, source: string): void {
        this.editAsset(id, (asset) => { asset.source = source; delete asset.url; });
    }

    private setAssetShaderUrl(id: string, url: string): void {
        this.editAsset(id, (asset) => { asset.url = url.trim().slice(0, 500); delete asset.source; });
    }

    private setAssetName(id: string, name: string): void {
        this.editAsset(id, (asset) => { asset.name = name.trim().slice(0, 24) || undefined; });
    }

    private setAssetScript(id: string, source: string): void {
        this.editAsset(id, (asset) => { asset.source = source; delete asset.url; });
    }

    private setAssetScriptUrl(id: string, url: string): void {
        this.editAsset(id, (asset) => { asset.url = url.trim().slice(0, 500); delete asset.source; });
    }

    private editAsset(id: string, edit: (asset: SceneAsset) => void): void {
        const parsed = parseOwnedId(id);
        if (parsed?.scope !== "mine") {
            this.ui.message(t("msg.roomNodeReadonly"));
            return;
        }
        const asset = this.bag.assets.find((item) => item.id === parsed.id);
        if (!asset) return;
        edit(asset);
        this.commit();
    }

    private dropLibraryAsset(id: string): void {
        const parsed = parseOwnedId(id);
        if (parsed?.scope !== "mine") return;
        this.bag.assets = this.bag.assets.filter((item) => item.id !== parsed.id);
        this.bag.share = this.bag.share.filter((item) => item.asset !== parsed.id && item.shaderRef !== parsed.id && item.script !== parsed.id);
        this.commit();
    }

    private libraryAssetRefs(id: string): string[] {
        const parsed = parseOwnedId(id);
        if (parsed?.scope !== "mine") return [];
        return this.bag.share.filter((item) => item.asset === parsed.id || item.shaderRef === parsed.id || item.script === parsed.id).map((item) => item.name || item.id);
    }

    private bindShader(id: string, url: string, source: string, name?: string): void {
        this.patch(id, (node) => {
            const asset = this.ensureAsset("shader", url, source, "repeat", name ?? "");
            if (!asset) return;
            node.shaderRef = asset.id;
            node.materialType = "shader";
            if (node.kind === "post") node.asset = asset.id;
            if (url) node.shaderUrl = url;
            else node.shader = source;
        });
    }

    private bindScript(id: string, url: string, source: string, name?: string, assetId?: string): void {
        if (!shareScriptsAllowed()) {
            this.ui.message(t("msg.shareScriptDenied"));
            return;
        }
        this.patch(id, (node) => {
            if (assetId) {
                const parsed = parseOwnedId(assetId);
                const raw = parsed?.id ?? assetId;
                node.script = raw;
                return;
            }
            const asset = this.ensureAsset("script", url, source, "repeat", name ?? "");
            if (!asset) return;
            node.script = asset.id;
            if (!url)             node.scriptSource = source;
        });
    }
}

function cloneBag(bag: ShareBag): ShareBag {
    return JSON.parse(JSON.stringify(bag)) as ShareBag;
}
