// party@1：一个大厅、可交接的房主、轮次和限时阶段。依赖 core@1。
const Party = (function () {
    let cfg = null;
    function key() { return cfg && cfg.key ? String(cfg.key) : ""; }
    function hostKey() { return cfg && cfg.hostKey ? String(cfg.hostKey) : key() + "h"; }
    function maxPlay() { return Math.max(2, Math.floor(Number(cfg && cfg.maxPlayers) || 16)); }
    function minPlay() { return Math.max(2, Math.floor(Number(cfg && cfg.minPlayers) || 2)); }
    function rounds() {
        if (cfg && typeof cfg.rounds === "function") return Math.max(1, Math.floor(Number(cfg.rounds()) || 1));
        return Math.max(1, Math.floor(Number(cfg && cfg.rounds) || 1));
    }
    function countMs() {
        if (cfg && typeof cfg.countMs === "function") return Math.max(0, Math.floor(Number(cfg.countMs()) || 0));
        return Math.max(0, Math.floor(Number(cfg && cfg.countMs) || 10000));
    }
    function rankMs() {
        if (cfg && typeof cfg.rankMs === "function") return Math.max(0, Math.floor(Number(cfg.rankMs()) || 0));
        return Math.max(0, Math.floor(Number(cfg && cfg.rankMs) || 10000));
    }
    function copy(value) {
        return value && typeof value === "object" ? JSON.parse(JSON.stringify(value)) : value;
    }
    function mine() { return Store.mine(key()); }
    function host() {
        const id = hostId();
        if (!id) return null;
        const game = id === Room.me() ? Store.mine(hostKey()) : Store.of(id, hostKey());
        return game && Store.sameRoom(game) ? game : game;
    }
    function saveHost(game) {
        game.rm = game.rm || Room.id();
        game.ver = (game.ver || 0) + 1;
        Store.save(hostKey(), game);
        LSPlayer.setLocal("@psnap", game);
        markSeen(game);
    }
    function seen() { return lsObj(LSPlayer.getLocal("@pv")) || { ver: 0, at: 0, left: 0, cLeft: 0 }; }
    function markSeen(game) {
        if (!game) return;
        const cur = seen();
        if (cur.ver === game.ver) return;
        LSPlayer.setLocal("@pv", { ver: game.ver || 0, at: LSEvent.time, left: Number(game.left) || 0, cLeft: Number(game.cLeft) || 0 });
    }
    function members() {
        const list = [];
        const people = LSCharacter.list();
        for (let i = 0; i < people.length; i++) {
            const member = people[i].member;
            if (!Room.online(member) || !Room.dataReady(member)) continue;
            const data = Store.of(member, key());
            if (data && data.j) list.push(member);
        }
        return list;
    }
    /** 正拿着进行中对局的人。局中不换房主，否则新房主手里没有对局，会把大家打回大厅。 */
    function liveHostId() {
        const list = members();
        let found = 0;
        for (let i = 0; i < list.length; i++) {
            const game = Store.of(list[i], hostKey());
            if (!game || !game.s || game.s === "l") continue;
            if (!found || list[i] < found) found = list[i];
        }
        return found;
    }
    function hostId() {
        const live = liveHostId();
        if (live) return live;
        const list = members();
        let host = 0;
        for (let i = 0; i < list.length; i++) if (!host || list[i] < host) host = list[i];
        return host;
    }
    function nextHost(except) {
        const list = members();
        let host = 0;
        for (let i = 0; i < list.length; i++) {
            if (list[i] === except) continue;
            if (!host || list[i] < host) host = list[i];
        }
        return host;
    }
    function amHost() { return hostId() === Room.me() && Boolean(mine() && mine().j); }
    function seated() {
        const data = mine();
        return Boolean(data && data.j);
    }
    function emptyHost() {
        const base = { v: 1, rm: Room.id(), s: "l", r: 1, i: 0, n: 0, d: 0, left: 0, cLeft: 0, p: [], o: [], sc: [], ph: "", x: {}, ver: 0 };
        if (cfg && typeof cfg.empty === "function") {
            const extra = cfg.empty() || {};
            base.x = extra;
        }
        return base;
    }
    function readyCount(list) {
        let ready = 0;
        for (let i = 0; i < list.length; i++) {
            const data = Store.of(list[i], key());
            if (data && data.rd) ready += 1;
        }
        return ready;
    }
    function readyMembers(list) {
        const out = [];
        for (let i = 0; i < list.length; i++) {
            const data = Store.of(list[i], key());
            if (data && data.rd) out.push(list[i]);
        }
        return out;
    }
    function startGame(players) {
        if (players.length < minPlay()) return;
        const order = players.slice(0, maxPlay());
        const scores = order.map(function () { return 0; });
        const game = emptyHost();
        game.s = "p";
        game.r = 1;
        game.i = 0;
        game.p = order;
        game.o = order.slice();
        game.sc = scores;
        game.n = 1;
        beginTurn(game);
    }
    function beginTurn(game) {
        game.s = "p";
        game.d = (game.o || [])[game.i] || 0;
        game.n = (game.n || 0) + 1;
        game.ph = "";
        game.left = 0;
        game.cLeft = 0;
        let started = null;
        if (cfg && typeof cfg.turnStart === "function") started = cfg.turnStart(copy(game));
        if (started && typeof started === "object") {
            if (started.ph != null) game.ph = String(started.ph || "");
            if (started.x) {
                if (!game.x || typeof game.x !== "object") game.x = {};
                for (const name in started.x) game.x[name] = started.x[name];
            }
            if (started.ms != null) game.left = Math.max(0, Math.floor(Number(started.ms) || 0));
        }
        if (!game.left && cfg && typeof cfg.phaseMs === "function") game.left = Math.max(0, Math.floor(Number(cfg.phaseMs(game)) || 0));
        LSPlayer.setLocal("@pdl", game.left ? LSEvent.time + game.left : 0);
        saveHost(game);
    }
    function endTurn(game) {
        const order = game.o || [];
        const nextIndex = (game.i || 0) + 1;
        if (nextIndex < order.length) {
            game.i = nextIndex;
            beginTurn(game);
            return;
        }
        if ((game.r || 1) >= rounds()) {
            game.s = "r";
            game.d = 0;
            game.ph = "rank";
            game.left = rankMs();
            LSPlayer.setLocal("@pdl", game.left ? LSEvent.time + game.left : 0);
            saveHost(game);
            if (cfg && typeof cfg.rankLine === "function") Room.say(String(cfg.rankLine(game) || ""));
            return;
        }
        game.r = (game.r || 1) + 1;
        game.i = 0;
        beginTurn(game);
    }
    function backLobby() {
        saveHost(emptyHost());
        LSPlayer.setLocal("@pdl", 0);
    }
    function dropPlayer(member) {
        const game = host();
        if (!game || game.s === "l") return;
        const players = (game.p || []).slice();
        const at = players.indexOf(member);
        if (at < 0) return;
        const order = (game.o || []).slice();
        const scores = (game.sc || []).slice();
        const orderAt = order.indexOf(member);
        players.splice(at, 1);
        scores.splice(at, 1);
        if (orderAt >= 0) order.splice(orderAt, 1);
        let index = game.i || 0;
        if (orderAt >= 0 && orderAt < index) index -= 1;
        if (players.length < minPlay()) {
            backLobby();
            return;
        }
        game.p = players;
        game.o = order;
        game.sc = scores;
        game.i = Math.max(0, index);
        if (cfg && typeof cfg.leave === "function") {
            const next = cfg.leave(copy(game), member);
            if (next && next.x) game.x = next.x;
        }
        if (game.d === member && game.s === "p") {
            if (index >= order.length) {
                if ((game.r || 1) >= rounds()) {
                    game.s = "r";
                    game.d = 0;
                    game.left = rankMs();
                    saveHost(game);
                    return;
                }
                game.r = (game.r || 1) + 1;
                game.i = 0;
            } else game.i = index;
            beginTurn(game);
            return;
        }
        saveHost(game);
    }
    function dropGone(game) {
        if (!game || game.s === "l") return;
        const players = game.p || [];
        for (let i = 0; i < players.length; i++) {
            const member = players[i];
            if (LSCharacter.online(member) && !LSCharacter.dataReady(member)) continue;
            const data = Store.of(member, key());
            if (Room.online(member) && Room.dataReady(member) && data && data.j) continue;
            dropPlayer(member);
            return;
        }
    }
    function acceptJoin(game) {
        if (!game || game.s !== "p") return;
        const people = LSCharacter.list();
        let dirty = false;
        const players = (game.p || []).slice();
        const order = (game.o || []).slice();
        const scores = (game.sc || []).slice();
        for (let i = 0; i < people.length; i++) {
            const member = people[i].member;
            const data = Store.of(member, key());
            if (!data || !data.j) continue;
            if (players.indexOf(member) >= 0) continue;
            if (players.length >= maxPlay()) continue;
            players.push(member);
            order.push(member);
            scores.push(0);
            dirty = true;
        }
        if (!dirty) return;
        game.p = players;
        game.o = order;
        game.sc = scores;
        saveHost(game);
    }
    function lobbyTick(game, list) {
        const ready = readyCount(list);
        if (list.length < minPlay()) {
            if (game.cLeft) {
                game.cLeft = 0;
                saveHost(game);
            }
            return;
        }
        if (ready === list.length) {
            startGame(list);
            return;
        }
        if (ready > list.length / 2) {
            if (!game.cLeft) {
                game.cLeft = countMs();
                LSPlayer.setLocal("@pcd", LSEvent.time + game.cLeft);
                saveHost(game);
            } else if (LSEvent.time >= Number(LSPlayer.getLocal("@pcd") || 0)) startGame(readyMembers(list));
            return;
        }
        if (game.cLeft) {
            game.cLeft = 0;
            LSPlayer.setLocal("@pcd", 0);
            saveHost(game);
        }
    }
    function hostTick() {
        if (!amHost()) return;
        let game = Store.mine(hostKey());
        const list = members();
        if (!game) {
            const snap = lsObj(LSPlayer.getLocal("@psnap"));
            if (snap && snap.s) {
                saveHost(snap);
                if (snap.s !== "l") dropGone(snap);
                return;
            }
            saveHost(emptyHost());
            return;
        }
        if (game.s === "l") {
            lobbyTick(game, list);
            return;
        }
        dropGone(game);
        game = Store.mine(hostKey()) || game;
        if (game.s === "p") acceptJoin(game);
        game = Store.mine(hostKey()) || game;
        // 截止时刻只存在房主本机。换了房主（例如来了个会员号更小的人）时本机没有它，
        // 不补上的话到点判断永远进不去，阶段会一直停在原地。
        if (game.s !== "l" && game.left > 0 && !Number(LSPlayer.getLocal("@pdl") || 0)) {
            LSPlayer.setLocal("@pdl", LSEvent.time + game.left);
        }
        const deadline = Number(LSPlayer.getLocal("@pdl") || 0);
        if (game.s === "p" && cfg && typeof cfg.tick === "function") {
            const acted = cfg.tick(copy(game));
            if (acted === "endTurn" || (acted && acted.endTurn)) {
                endTurn(Store.mine(hostKey()) || game);
                return;
            }
            if (acted === "rank") {
                game = Store.mine(hostKey()) || game;
                game.s = "r";
                game.left = rankMs();
                saveHost(game);
                return;
            }
            if (acted && typeof acted === "object") {
                game = Store.mine(hostKey()) || game;
                if (acted.ph != null) game.ph = String(acted.ph || "");
                if (acted.x) game.x = acted.x;
                if (acted.ms != null) {
                    game.left = Math.max(0, Math.floor(Number(acted.ms) || 0));
                    LSPlayer.setLocal("@pdl", game.left ? LSEvent.time + game.left : 0);
                }
                if (acted.d != null) game.d = acted.d;
                saveHost(game);
            }
        }
        game = Store.mine(hostKey()) || game;
        if (deadline && LSEvent.time >= deadline) {
            LSPlayer.setLocal("@pdl", 0);
            if (game.s === "r") {
                backLobby();
                return;
            }
            if (game.s === "p" && cfg && typeof cfg.phaseEnd === "function") {
                const ended = cfg.phaseEnd(copy(game));
                if (ended === "endTurn" || (ended && ended.endTurn)) {
                    endTurn(game);
                    return;
                }
                if (ended && typeof ended === "object") {
                    if (ended.ph != null) game.ph = String(ended.ph || "");
                    if (ended.x) game.x = ended.x;
                    if (ended.ms != null) {
                        game.left = Math.max(0, Math.floor(Number(ended.ms) || 0));
                        LSPlayer.setLocal("@pdl", game.left ? LSEvent.time + game.left : 0);
                    }
                    saveHost(game);
                    return;
                }
                return;
            }
            if (game.s === "p") endTurn(game);
        } else if (deadline && game.s !== "l") {
            const left = Math.max(0, deadline - LSEvent.time);
            if (Math.abs(left - (game.left || 0)) > 400) {
                game.left = left;
                saveHost(game);
            }
        }
    }
    function adopt() {
        if (!amHost() || Store.mine(hostKey())) return;
        const snap = lsObj(LSPlayer.getLocal("@psnap"));
        if (!snap || !snap.s) return;
        saveHost(snap);
        if (snap.s !== "l") dropGone(snap);
    }
    const api = {
        define(next) { cfg = next || {}; },
        onTick() {
            if (!cfg || !key()) return;
            if (!seated() && !LSUi.shown(cfg.ui || key())) {
                const game = host();
                if (game) LSPlayer.setLocal("@psnap", game);
                return;
            }
            adopt();
            const game = host();
            if (game) {
                LSPlayer.setLocal("@psnap", game);
                markSeen(game);
            }
            hostTick();
        },
        onMessage(member, params) {
            if (!cfg || !Room.fromHere() || !params || typeof params !== "object") return;
            if (params.k === "@pH") {
                if (!params.g || typeof params.g !== "object") return;
                if (nextHost(member) !== Room.me() && hostId() !== Room.me()) return;
                saveHost(params.g);
                if (params.g.s && params.g.s !== "l") dropPlayer(member);
                return;
            }
            if (params.k === "@px") {
                if (amHost()) dropPlayer(member);
                return;
            }
            if (cfg && typeof cfg.message === "function") cfg.message(member, params);
        },
        onPlayerLeave(member) {
            if (!amHost()) return;
            dropPlayer(member);
        },
        view() {
            const game = host() || emptyHost();
            markSeen(game);
            const clock = seen();
            const left = clock.left ? Math.max(0, clock.left - (LSEvent.time - clock.at)) : 0;
            const cLeft = clock.cLeft ? Math.max(0, clock.cLeft - (LSEvent.time - clock.at)) : 0;
            const lobby = members();
            const data = mine() || {};
            return {
                joined: seated(),
                host: hostId(),
                amHost: amHost(),
                stage: game.s || "l",
                phase: game.ph || "",
                round: game.r || 1,
                rounds: rounds(),
                turn: game.n || 0,
                actor: game.d || 0,
                index: game.i || 0,
                players: (game.s === "l" ? lobby : game.p || []).slice(),
                order: (game.o || []).slice(),
                scores: (game.sc || []).slice(),
                lobby: lobby,
                ready: Boolean(data.rd),
                readyCount: readyCount(lobby),
                left: left,
                countLeft: game.s === "l" ? cLeft : 0,
                state: copy(game.x) || {},
                me: data,
                canJoin: !seated(),
                canReady: seated() && game.s === "l",
                canLeave: seated(),
            };
        },
        join() {
            if (seated()) return "busy";
            const game = host();
            if (game && game.s === "p" && (game.p || []).indexOf(Room.me()) < 0 && (game.p || []).length >= maxPlay()) return "full";
            Store.save(key(), { j: 1, rd: 0 });
            return "";
        },
        leave() {
            const game = host();
            const me = Room.me();
            if (amHost()) {
                const next = nextHost(me);
                if (next && game) Room.tell(next, { k: "@pH", g: game });
                Store.clear(hostKey());
            } else if (game && game.s !== "l") {
                const id = hostId();
                if (id) Room.tell(id, { k: "@px" });
            }
            Store.clear(key());
            return "";
        },
        ready() {
            if (!seated()) return "busy";
            const game = host();
            if (game && game.s !== "l") return "busy";
            const data = mine() || { j: 1, rd: 0 };
            data.j = 1;
            data.rd = data.rd ? 0 : 1;
            Store.save(key(), data);
            return "";
        },
        patch(fields) {
            const data = mine() || { j: 1, rd: 0 };
            for (const name in fields) data[name] = fields[name];
            Store.save(key(), data);
        },
        patchHost(fields) {
            if (!amHost()) return false;
            const game = Store.mine(hostKey());
            if (!game) return false;
            if (!game.x || typeof game.x !== "object") game.x = {};
            for (const name in fields) game.x[name] = fields[name];
            saveHost(game);
            return true;
        },
        setScore(member, score) {
            if (!amHost()) return false;
            const game = Store.mine(hostKey());
            if (!game) return false;
            const at = (game.p || []).indexOf(member);
            if (at < 0) return false;
            game.sc[at] = score;
            saveHost(game);
            return true;
        },
        addScore(member, delta) {
            if (!amHost()) return false;
            const game = Store.mine(hostKey());
            if (!game) return false;
            const at = (game.p || []).indexOf(member);
            if (at < 0) return false;
            game.sc[at] = (game.sc[at] || 0) + delta;
            saveHost(game);
            return true;
        },
        endTurn() {
            if (!amHost()) return false;
            const game = Store.mine(hostKey());
            if (!game || game.s !== "p") return false;
            endTurn(game);
            return true;
        },
        backLobby() {
            if (!amHost()) return false;
            const game = Store.mine(hostKey());
            if (!game || game.s === "l") return false;
            backLobby();
            return true;
        },
        hostState() {
            return amHost() ? Store.mine(hostKey()) : host();
        },
        saveHost(game) {
            if (!amHost() || !game) return false;
            saveHost(game);
            // 阶段自己改 left 时，倒计时也要重开。只写 left 不改 @pdl 的话，
            // 公布阶段会沿用作画剩下的时间，作画到点后 @pdl 又是 0，公布永远不结束。
            const wait = Math.max(0, Math.floor(Number(game.left) || 0));
            LSPlayer.setLocal("@pdl", wait && game.s !== "l" ? LSEvent.time + wait : 0);
            return true;
        },
        tellHost(params) {
            const id = hostId();
            if (!id) return false;
            if (id === Room.me()) {
                api.onMessage(Room.me(), params);
                return true;
            }
            return Room.tell(id, params);
        },
    };
    return lsFreeze(api);
})();
