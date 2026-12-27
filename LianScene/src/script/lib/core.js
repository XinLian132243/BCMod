// core@1：房间、存档、节流、安全随机。所有库都依赖它。
function lsFreeze(value) {
    if (!value || typeof value !== "object") return value;
    Object.freeze(value);
    const keys = Object.keys(value);
    for (let i = 0; i < keys.length; i++) lsFreeze(value[keys[i]]);
    return value;
}
function lsObj(value) {
    return value && typeof value === "object" ? value : null;
}
const Room = lsFreeze({
    me() {
        const self = LSCharacter.self();
        return self ? self.member : 0;
    },
    myName() {
        const self = LSCharacter.self();
        if (!self) return "";
        return self.nickname || self.name || String(self.member);
    },
    id() {
        return LSScene && LSScene.room ? String(LSScene.room) : "";
    },
    nameOf(member) {
        const person = LSCharacter.get(member);
        if (!person) return String(member || "");
        return person.nickname || person.name || String(member);
    },
    colorOf(member) {
        const person = LSCharacter.get(member);
        return person && person.labelColor ? person.labelColor : "White";
    },
    online(member) {
        return LSCharacter.online(member);
    },
    dataReady(member) {
        return LSCharacter.dataReady(member);
    },
    waiting(member) {
        return !LSCharacter.online(member) || !LSCharacter.dataReady(member);
    },
    say(text) {
        return LSChatRoom.sendAction(String(text || ""));
    },
    tell(member, params) {
        if (!member) return false;
        return LSChatRoom.sendMessage(member, params);
    },
    tellAll(params) {
        return LSChatRoom.sendMessageAll(params);
    },
    fromHere() {
        return LSEvent.node === LSEvent.entity;
    },
});
const Store = lsFreeze({
    asObj: lsObj,
    mine(key) {
        return lsObj(LSPlayer.getData(String(key || "")));
    },
    of(member, key) {
        if (member === Room.me()) return this.mine(key);
        return lsObj(LSCharacter.getData(member, String(key || "")));
    },
    save(key, value) {
        return LSPlayer.setData(String(key || ""), value);
    },
    clear(key) {
        return LSPlayer.deleteData(String(key || ""));
    },
    sameRoom(game) {
        if (!game) return false;
        const room = Room.id();
        if (!room) return true;
        return game.rm === room;
    },
    patch(key, fields) {
        const cur = this.mine(key) || {};
        const next = {};
        for (const name in cur) next[name] = cur[name];
        for (const name in fields) next[name] = fields[name];
        return this.save(key, next);
    },
    dropForeign(key) {
        const mine = this.mine(key);
        if (mine && !this.sameRoom(mine)) this.clear(key);
    },
});
const Gate = lsFreeze({
    all() {
        return lsObj(LSPlayer.getLocal("@gate")) || {};
    },
    pass(kind, turn, every) {
        const all = this.all();
        const last = all[kind];
        const now = LSEvent.time;
        if (Array.isArray(last) && last[0] === turn && (!every || now - Number(last[1] || 0) < every)) return false;
        all[kind] = [turn, now];
        // 宿主每个对象最多存 32 项，超了整份写不进去，所以先丢最旧的。
        let names = Object.keys(all);
        while (names.length > 30) {
            let oldest = names[0];
            for (let i = 1; i < names.length; i++) {
                if (Number((all[names[i]] || [])[1] || 0) < Number((all[oldest] || [])[1] || 0)) oldest = names[i];
            }
            delete all[oldest];
            names = Object.keys(all);
        }
        LSPlayer.setLocal("@gate", all);
        return true;
    },
    clear(kind) {
        const all = this.all();
        if (!(kind in all)) return;
        delete all[kind];
        LSPlayer.setLocal("@gate", all);
    },
    reset() {
        LSPlayer.deleteLocal("@gate");
    },
});
const Rand = lsFreeze({
    int(n) {
        return LSRandom.int(n);
    },
    pick(list) {
        if (!list || !list.length) return undefined;
        return list[LSRandom.int(list.length)];
    },
    shuffle(list) {
        return LSRandom.shuffle(list);
    },
});
