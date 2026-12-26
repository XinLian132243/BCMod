export function roomMembers(): Set<number> {
    const next = new Set<number>();
    for (const character of ChatRoomCharacter) {
        if (character.MemberNumber != null) next.add(character.MemberNumber);
    }
    return next;
}

export function memberDiff(previous: Set<number>, next: Set<number>): { join: number[]; leave: number[] } {
    const join: number[] = [];
    const leave: number[] = [];
    for (const member of next) {
        if (!previous.has(member)) join.push(member);
    }
    for (const member of previous) {
        if (!next.has(member)) leave.push(member);
    }
    return { join, leave };
}
