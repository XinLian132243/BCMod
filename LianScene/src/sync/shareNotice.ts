import { sendHiddenPacket } from "./hiddenOut";

export const SHARE_NOTICE = "LianSceneShare";

export interface ShareRevokeNotice {
    from: number;
    assets: string[];
    nodes: string[];
}

export function sendShareRevoke(member: number, assets: string[], nodes: string[]): boolean {
    if (!Number.isFinite(member) || member <= 0) return false;
    if (!Player) return false;
    if (typeof ChatRoomPlayerIsAdmin === "function" && !ChatRoomPlayerIsAdmin()) return false;
    const packet: ServerChatRoomMessage = {
        Content: SHARE_NOTICE,
        Type: "Hidden",
        Target: member,
        Dictionary: [
            { SourceCharacter: Player.MemberNumber },
            { Tag: "assets", Text: assets.join(",") },
            { Tag: "nodes", Text: nodes.join(",") },
        ],
    };
    return sendHiddenPacket(packet);
}

export function readShareRevoke(data: ServerChatRoomMessage | undefined, self: number): ShareRevokeNotice | null {
    if (!data || data.Type !== "Hidden" || data.Content !== SHARE_NOTICE) return null;
    if (typeof data.Sender !== "number" || !Number.isFinite(data.Sender)) return null;
    const target = typeof data.Target === "number" ? data.Target : 0;
    if (target && target !== self) return null;
    const adminList = typeof ChatRoomData !== "undefined" ? (ChatRoomData as { Admin?: unknown })?.Admin : undefined;
    if (!Array.isArray(adminList) || !adminList.includes(data.Sender)) return null;
    const assets = tagText(data, "assets").split(",").map((item) => item.trim()).filter(Boolean);
    const nodes = tagText(data, "nodes").split(",").map((item) => item.trim()).filter(Boolean);
    if (!assets.length && !nodes.length) return null;
    return { from: data.Sender, assets, nodes };
}

function tagText(data: ServerChatRoomMessage, tag: string): string {
    const row = data.Dictionary?.find((item) => item && typeof item === "object" && "Tag" in item && item.Tag === tag);
    return row && "Text" in row && typeof row.Text === "string" ? row.Text : "";
}
