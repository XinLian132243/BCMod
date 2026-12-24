import { SHARE_KINDS, type RoomBook, type ShareKind, type SharePerm } from "../types";
import { readRoomBook } from "./roomStore";

export function sharePermOf(book: RoomBook | null | undefined): SharePerm {
    const value = book?.sharePerm;
    return value === "admin" || value === "anyone" || value === "whitelist" ? value : "whitelist";
}

export function shareKindsOf(book: RoomBook | null | undefined): ShareKind[] {
    if (!book || !Array.isArray(book.shareKinds)) return [...SHARE_KINDS];
    const kinds = book.shareKinds.filter((item): item is ShareKind => SHARE_KINDS.includes(item));
    return kinds;
}

export function shareLibraryOf(book: RoomBook | null | undefined): boolean {
    return book?.shareLibrary !== false;
}

export function shareScriptsOf(book: RoomBook | null | undefined): boolean {
    return book?.shareScripts !== false;
}

function staffRoom(): boolean {
    if (typeof ChatRoomPlayerIsAdmin === "function" && ChatRoomPlayerIsAdmin()) return true;
    if (typeof ChatRoomCharacterIsWhitelisted === "function" && typeof Player !== "undefined") {
        return ChatRoomCharacterIsWhitelisted(Player);
    }
    return false;
}

/** 这个角色现在能不能带分享项。 */
export function characterShareAllowed(character: Character | null | undefined, book = readRoomBook()): boolean {
    if (!character || character.MemberNumber == null) return false;
    const perm = sharePermOf(book);
    if (perm === "anyone") return true;
    const adminList = typeof ChatRoomData !== "undefined" ? (ChatRoomData as { Admin?: unknown })?.Admin : undefined;
    const listed = Array.isArray(adminList) && character.MemberNumber != null && adminList.includes(character.MemberNumber);
    const admin = listed || (character.IsPlayer() && typeof ChatRoomPlayerIsAdmin === "function" && ChatRoomPlayerIsAdmin());
    if (perm === "admin") return Boolean(admin);
    if (admin) return true;
    if (typeof ChatRoomCharacterIsWhitelisted === "function" && character.MemberNumber != null) {
        return ChatRoomCharacterIsWhitelisted(character.MemberNumber);
    }
    return character.IsPlayer() && staffRoom();
}

export function shareNodesAllowed(book = readRoomBook()): boolean {
    if (typeof Player === "undefined") return false;
    return characterShareAllowed(Player, book);
}

export function shareKindAllowed(kind: ShareKind, book = readRoomBook()): boolean {
    return shareKindsOf(book).includes(kind);
}

export function shareLibraryAllowed(book = readRoomBook()): boolean {
    return shareLibraryOf(book);
}

export function shareScriptsAllowed(book = readRoomBook()): boolean {
    return shareScriptsOf(book);
}

export function revokedOf(book: RoomBook | null | undefined, member: number): { assets: Set<string>; nodes: Set<string> } {
    const assets = new Set<string>();
    const nodes = new Set<string>();
    for (const item of book?.shareRevoked ?? []) {
        if (item.member !== member) continue;
        for (const id of item.assets ?? []) assets.add(id);
        for (const id of item.nodes ?? []) nodes.add(id);
    }
    return { assets, nodes };
}
