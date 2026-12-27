// chips@1：桌内虚拟筹码。依赖 table@1。
const Chips = (function () {
    let start = 1000;
    function tableKey() {
        return Table.key ? Table.key() : "";
    }
    function hostRecord() {
        const key = tableKey();
        const view = Table.view();
        if (!key || !view || !view.host) return null;
        return Store.of(view.host, key);
    }
    function seatStart(game) {
        if (!game.ch || typeof game.ch !== "object") game.ch = {};
        const seats = game.p || [];
        let dirty = false;
        for (let i = 0; i < seats.length; i++) {
            const id = String(seats[i]);
            if (typeof game.ch[id] !== "number") {
                game.ch[id] = start;
                dirty = true;
            }
        }
        return dirty;
    }
    const api = {
        define(opts) {
            start = Math.max(0, Math.floor(Number(opts && opts.start) || 1000));
        },
        of(member) {
            const record = hostRecord();
            const ch = record && record.ch && typeof record.ch === "object" ? record.ch : {};
            const value = ch[String(member)];
            if (typeof value === "number") return value;
            const view = Table.view();
            if (view && (view.stage === "w" || view.stage === "p") && view.seats) {
                for (let i = 0; i < view.seats.length; i++) if (view.seats[i].member === member) return start;
            }
            return 0;
        },
        pay(delta) {
            if (!Table.isHost() || !delta || typeof delta !== "object") return false;
            const game = Table.hostRecord();
            if (!game) return false;
            seatStart(game);
            let sum = 0;
            const next = {};
            for (const id in game.ch) next[id] = game.ch[id];
            for (const member in delta) {
                const change = Math.floor(Number(delta[member]) || 0);
                if (!change) continue;
                const id = String(Number(member) || member);
                const have = typeof next[id] === "number" ? next[id] : 0;
                if (have + change < 0) return false;
                next[id] = have + change;
                sum += change;
            }
            if (sum !== 0) return false;
            game.ch = next;
            return Table.writeHost(game);
        },
        tick() {
            if (!Table.isHost()) return;
            const game = Table.hostRecord();
            if (!game || (game.s !== "w" && game.s !== "p" && game.s !== "e")) return;
            if (seatStart(game)) Table.writeHost(game);
        },
        onTick() {
            api.tick();
        },
    };
    return lsFreeze(api);
})();
