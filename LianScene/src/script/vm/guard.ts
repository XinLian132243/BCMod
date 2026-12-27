import { stripComments } from "../../document/scriptText";
import { libsHave, resolveUses } from "./uses";

const FORBIDDEN = /\b(?:import|export|eval|Function|window|document|globalThis|Player|Character|ChatRoomCharacter|ChatRoomData|ServerSend|fetch|XMLHttpRequest|WebSocket|Worker|require|process|setTimeout|setInterval|setImmediate)\b/;

const lastScan = { source: "", code: "", banned: "" };

function codeOf(source: string): string {
    if (source !== lastScan.source) {
        lastScan.source = source;
        lastScan.code = stripComments(source);
        lastScan.banned = FORBIDDEN.exec(lastScan.code)?.[0] ?? "";
    }
    return lastScan.code;
}

export function scanForbidden(source: string): string {
    codeOf(source);
    return lastScan.banned;
}

export function scriptOwns(source: string, name: string): boolean {
    const code = codeOf(source);
    return new RegExp(`\\bfunction\\s+${name}\\s*\\(`).test(code) || new RegExp(`\\b(?:let|var|const)\\s+${name}\\s*=`).test(code);
}

export function scriptHas(source: string, name: string): boolean {
    if (scriptOwns(source, name)) return true;
    const uses = resolveUses(source);
    return uses.ok && libsHave(uses.libs, name);
}

export function errorLine(dumped: unknown): string {
    if (typeof dumped === "string") return dumped.slice(0, 180);
    if (dumped && typeof dumped === "object") {
        const record = dumped as { message?: unknown; name?: unknown };
        const message = typeof record.message === "string" ? record.message : "";
        const name = typeof record.name === "string" ? record.name : "";
        return `${name} ${message}`.trim().slice(0, 180) || "script";
    }
    return "script";
}
