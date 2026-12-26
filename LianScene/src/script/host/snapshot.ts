import { packSceneGraph } from "../../document/assets";
import { characterDataReady } from "../../sync/dataReady";
import { readLianScene, readPose } from "../../sync/pose";
import { readRoomBook } from "../../sync/roomStore";
import { isEntityKind, type SceneData, type SceneNode } from "../../types";
import type { SceneWorld } from "../../scene/world";
import { worldPosition } from "../../document/transform";
import type { ScriptCharacter, ScriptLook, ScriptSnapshot } from "./types";

export function buildSnapshot(
    scene: SceneData,
    world: SceneWorld,
    event: ScriptSnapshot["event"],
): ScriptSnapshot {
    let characters: ScriptCharacter[] | null = null;
    return {
        scene: {
            mode: scene.mode ?? "free",
            room: typeof ChatRoomData !== "undefined" ? String(ChatRoomData?.Name ?? "") : "",
        },
        get characters() {
            if (!characters) {
                characters = typeof ChatRoomCharacter === "undefined" ? [] : ChatRoomCharacter.flatMap((character) => {
                    if (character.MemberNumber == null) return [];
                    return [characterBrief(character, world)];
                });
            }
            return characters;
        },
        event,
    };
}

export function sceneEntities(
    scene: SceneData,
    world: SceneWorld,
): { id: string; name: string; kind: string; x: number; y: number; z: number }[] {
    return scene.nodes.filter((node) => isEntityKind(node.kind)).map((node) => entityOf(node, world, scene.nodes));
}

export function sceneBook(): unknown {
    const book = readRoomBook();
    if (!book) return null;
    return {
        v: book.v,
        main: book.main,
        scenes: book.scenes.map((slot) => ({
            id: slot.id,
            name: slot.name ?? "",
            url: slot.url ?? "",
            scene: slot.scene ? packSceneGraph(slot.scene) : null,
        })),
    };
}

export function characterLooks(member: number, items: boolean): ScriptLook[] {
    const character = findLiveCharacter(member);
    if (!character) return [];
    const mine = character.IsPlayer();
    const blind = typeof Player.GetBlindLevel === "function" ? Player.GetBlindLevel() : 0;
    if (!mine && blind >= 1) return [];
    return visibleLooks(character, items);
}

export function characterLianScene(member: number): ScriptCharacter["lianScene"] {
    const character = findLiveCharacter(member);
    if (!character) return null;
    const saved = readLianScene(character.IsPlayer() ? Player.MapData : character.MapData);
    return saved ? { x: saved.x, y: saved.y, z: saved.z, yaw: saved.yaw, data: saved.data ?? {} } : null;
}

export function characterData(member: number, key: string): unknown {
    const name = key.trim();
    if (!name) return null;
    const saved = characterLianScene(member);
    const data = saved?.data;
    if (!data || !Object.prototype.hasOwnProperty.call(data, name)) return null;
    return data[name];
}

/** 脚本看到的是场景里的实际位置。三维有画面时取画面里的，没有时按父子关系算。 */
function entityOf(node: SceneNode, world: SceneWorld, nodes: readonly SceneNode[]): { id: string; name: string; kind: string; x: number; y: number; z: number } {
    const spot = world.nodeSpot(node.id) ?? worldPosition(nodes, node.id);
    return {
        id: node.id,
        name: node.name?.trim() || node.kind,
        kind: node.kind,
        x: spot.x,
        y: spot.y,
        z: spot.z,
    };
}

function characterBrief(character: Character, world: SceneWorld): ScriptCharacter {
    const mine = character.IsPlayer();
    const pose = mine ? world.local : readPose(character.MapData);
    return {
        member: character.MemberNumber ?? 0,
        name: character.Name ?? "",
        nickname: CharacterNickname(character) || "",
        labelColor: typeof CommonIsColor === "function" && CommonIsColor(character.LabelColor) ? character.LabelColor : "White",
        gender: genderOf(character),
        x: pose?.x ?? 0,
        y: pose?.y ?? 0,
        z: pose?.z ?? 0,
        yaw: pose?.yaw ?? 0,
        self: mine,
        arousal: clampArousal(character.ArousalSettings?.Progress),
        pos: character.MapData?.Pos ? { X: character.MapData.Pos.X, Y: character.MapData.Pos.Y } : null,
        dataReady: characterDataReady(character.MemberNumber ?? 0),
    };
}

function findLiveCharacter(member: number): Character | null {
    if (typeof ChatRoomCharacter === "undefined") return null;
    return ChatRoomCharacter.find((character) => character.MemberNumber === member) ?? null;
}

function genderOf(character: Character): string {
    try {
        return character.GetGenders?.().join("") || "";
    } catch {
        return "";
    }
}

function clampArousal(value: unknown): number {
    if (typeof value !== "number" || !Number.isFinite(value)) return 0;
    return Math.min(100, Math.max(0, value));
}

function visibleLooks(character: Character, items: boolean): ScriptLook[] {
    const list = character.Appearance ?? [];
    const looks: ScriptLook[] = [];
    for (const item of list) {
        const group = item.Asset?.Group?.Name ?? "";
        const name = item.Asset?.Name ?? "";
        if (!group || !name) continue;
        const isItem = group.startsWith("Item");
        if (items !== isItem) continue;
        if (!CharacterAppearanceVisible(character, name, group)) continue;
        looks.push({ group, name, color: colorOf(item.Color) });
        if (looks.length >= 48) break;
    }
    return looks;
}

function colorOf(value: unknown): string {
    if (typeof value === "string") return value;
    if (Array.isArray(value)) return value.filter((item) => typeof item === "string").join(",");
    return "";
}
