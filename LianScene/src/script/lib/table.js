// table@1：房主开桌对局。依赖 core@1。
const Table = (function () {
    let cfg = null;
    const HOST_KEYS = { v: 1, rm: 1, r: 1, h: 1, p: 1, rd: 1, o: 1, s: 1, ph: 1, t: 1, left: 1, w: 1, e: 1, n: 1, ver: 1, g: 1, col: 1 };
    function key() { return cfg && cfg.key ? String(cfg.key) : ""; }
    function minSeats() { return Math.max(2, Math.floor(Number(cfg && cfg.seats && cfg.seats.min) || 2)); }
    function maxSeats() {
        const max = cfg && cfg.seats && cfg.seats.max;
        return max == null ? 16 : Math.max(minSeats(), Math.floor(Number(max) || minSeats()));
    }
    function title() {
        if (!cfg) return "";
        return typeof cfg.title === "function" ? String(cfg.title() || "") : String(cfg.title || "");
    }
    function copy(value) {
        return value && typeof value === "object" ? JSON.parse(JSON.stringify(value)) : value;
    }
    function hostOf(member) {
        const game = Store.of(member, key());
        return game && game.r === "h" && Store.sameRoom(game) ? game : null;
    }
    function guestOf(member, host) {
        const game = Store.of(member, key());
        return game && game.r === "g" && game.h === host && Store.sameRoom(game) ? game : null;
    }
    function mine() { return Store.mine(key()); }
    function watch() {
        const value = LSPlayer.getLocal("@tw");
        return typeof value === "number" ? value : 0;
    }
    function setWatch(host) { LSPlayer.setLocal("@tw", host); }
    function clearWatch() { LSPlayer.deleteLocal("@tw"); }
    function cacheOf() { return lsObj(LSPlayer.getLocal("@tc")); }
    function saveCache(game) { if (game) LSPlayer.setLocal("@tc", game); }
    function dealerMem() { return lsObj(LSPlayer.getLocal("@tdealer")); }
    function setDealer(n, d) { LSPlayer.setLocal("@tdealer", { n: n, d: d }); }
    function clearDealer() { LSPlayer.deleteLocal("@tdealer"); }
    function answers() { return lsObj(LSPlayer.getLocal("@tcol")) || {}; }
    function saveAnswers(value) { LSPlayer.setLocal("@tcol", value); }
    function clearAnswers() { LSPlayer.deleteLocal("@tcol"); }
    function seen() { return lsObj(LSPlayer.getLocal("@tv")) || { ver: 0, at: 0, left: 0 }; }
    function markSeen(game) {
        if (!game) return;
        const cur = seen();
        if (cur.ver === game.ver) return;
        LSPlayer.setLocal("@tv", { ver: game.ver || 0, at: LSEvent.time, left: Number(game.left) || 0 });
    }
    function live() {
        const mineGame = mine();
        if (mineGame && Store.sameRoom(mineGame)) {
            if (mineGame.r === "h") return mineGame;
            if (mineGame.r === "g") {
                const host = hostOf(mineGame.h);
                if (host) return host;
                return cacheOf();
            }
        }
        const host = watch();
        return host ? hostOf(host) : null;
    }
    function extras(from, into) {
        if (!from) return into;
        for (const name in from) {
            if (!HOST_KEYS[name]) into[name] = from[name];
        }
        return into;
    }
    function pack(game) {
        const packed = {
            v: 1, rm: game.rm || Room.id(), r: "h", h: game.h || 0,
            p: (game.p || []).slice(), rd: (game.rd || []).slice(), o: (game.o || []).slice(),
            s: game.s || "w", ph: game.ph || "", t: game.t || 0, left: Number(game.left) || 0,
            w: Array.isArray(game.w) ? game.w.slice() : [], e: game.e || "",
            n: game.n || 1, ver: game.ver || 1, g: copy(game.g) || {},
            col: game.col ? copy(game.col) : null,
        };
        return extras(game, packed);
    }
    function saveHost(game, bump) {
        // 倒计时刷新不算新局面。每次都加版本号的话，客人手里的版本会落后，
        // 他们点的叫地主、出牌会被桌主当成过期动作丢掉。
        if (bump !== false) game.ver = (game.ver || 0) + 1;
        const packed = pack(game);
        Store.save(key(), packed);
        saveCache(packed);
        markSeen(packed);
        return packed;
    }
    function saveGuest(host, ready, n, cache) {
        Store.save(key(), { v: 1, rm: Room.id(), r: "g", h: host, rd: ready ? 1 : 0, n: n || 1, c: cache || null });
        if (cache) saveCache(cache);
    }
    function fresh(host) {
        return { v: 1, rm: Room.id(), r: "h", h: host, p: [host], rd: [0], o: [0], s: "w", ph: "", t: 0, left: 0, w: [], e: "", n: 1, ver: 0, g: {}, col: null };
    }
    function seatOf(game, member) {
        const p = game && game.p || [];
        for (let i = 0; i < p.length; i++) if (p[i] === member) return i;
        return -1;
    }
    function active(game) {
        const out = [];
        const p = game.p || [];
        for (let i = 0; i < p.length; i++) if (!(game.o && game.o[i])) out.push(p[i]);
        return out;
    }
    function nextSeat(game, from) {
        const p = game.p || [];
        if (!p.length) return 0;
        let at = seatOf(game, from);
        for (let i = 1; i <= p.length; i++) {
            const idx = (at + i + p.length) % p.length;
            if (!(game.o && game.o[idx])) return p[idx];
        }
        return 0;
    }
    function infoOf(game) {
        return {
            players: (game.p || []).slice(),
            out: (game.o || []).slice(),
            host: game.h,
            dealer: dealerId(),
            n: game.n,
            phase: game.ph || "",
            seat: function (member) { return seatOf(game, member); },
        };
    }
    function dealerId() {
        const mem = dealerMem();
        const game = live();
        if (!mem || !game || mem.n !== game.n) return 0;
        return mem.d || 0;
    }
    function turnMs(game) {
        if (!cfg) return 0;
        if (typeof cfg.turnMs === "function") return Math.max(0, Math.floor(Number(cfg.turnMs(game.g, infoOf(game))) || 0));
        return Math.max(0, Math.floor(Number(cfg.turnMs) || 0));
    }
    function applyResult(game, played) {
        if (!played || played.ok === false) return false;
        if (played.state) game.g = cfg.read ? cfg.read(played.state) : played.state;
        if (played.out && played.out.length) {
            for (let i = 0; i < played.out.length; i++) {
                const at = seatOf(game, played.out[i]);
                if (at >= 0) game.o[at] = 1;
            }
        }
        if (played.phase != null) game.ph = String(played.phase || "");
        if (played.collect) openCollect(game, played.collect);
        if (played.result) {
            game.s = "e";
            game.w = Array.isArray(played.result.winners) ? played.result.winners.slice() : [];
            game.e = String(played.result.reason || "");
            game.t = 0;
            game.left = 0;
            game.col = null;
            clearAnswers();
            if (cfg.sayEnd) Room.say(String(cfg.sayEnd(game, infoOf(game)) || ""));
            return true;
        }
        if (played.next === 0) game.t = 0;
        else if (played.next) game.t = played.next;
        else game.t = nextSeat(game, game.t);
        const wait = played.ms != null ? Math.max(0, Math.floor(Number(played.ms) || 0)) : turnMs(game);
        game.left = wait;
        LSPlayer.setLocal("@tdl", wait ? LSEvent.time + wait : 0);
        return true;
    }
    function openCollect(game, spec) {
        const members = Array.isArray(spec.members) ? spec.members.slice() : active(game);
        game.col = { k: String(spec.kind || spec.k || ""), m: members, d: [] };
        game.t = 0;
        const ms = Math.max(0, Math.floor(Number(spec.ms) || 0));
        game.left = ms;
        LSPlayer.setLocal("@tdl", ms ? LSEvent.time + ms : 0);
        saveAnswers({ n: game.n, k: game.col.k, a: {} });
    }
    function collector() {
        const d = dealerId();
        const game = live();
        if (d) return d;
        return game ? game.h : 0;
    }
    function listedAsGuest(member) {
        const people = LSCharacter.list();
        for (let i = 0; i < people.length; i++) {
            const game = hostOf(people[i].member);
            if (game && seatOf(game, member) > 0) return true;
        }
        return false;
    }
    function busy() {
        const game = mine();
        if (game && Store.sameRoom(game) && (game.r === "h" || game.r === "g")) return true;
        return listedAsGuest(Room.me());
    }
    function allReady(game) {
        if (!game || (game.p || []).length < minSeats()) return false;
        for (let i = 0; i < game.p.length; i++) {
            if (!game.rd[i]) return false;
            if (Room.waiting(game.p[i])) return false;
        }
        return true;
    }
    function beginMatch(game, dealer) {
        const players = game.p.slice();
        game.s = "p";
        game.ph = "";
        game.w = [];
        game.e = "";
        game.o = players.map(function () { return 0; });
        game.g = cfg.empty ? cfg.empty(players) : {};
        if (cfg.read) game.g = cfg.read(game.g);
        game.t = players[0] || 0;
        game.col = null;
        const pick = dealer || (typeof cfg.dealer === "function" ? cfg.dealer(players) : 0) || game.h;
        setDealer(game.n, pick);
        for (let i = 0; i < players.length; i++) {
            if (players[i] !== Room.me()) Room.tell(players[i], { k: "@tD", n: game.n, d: pick });
        }
        const started = typeof cfg.begin === "function" ? cfg.begin(game.g, players, infoOf(game)) : null;
        if (started) applyResult(game, started.ok === false ? { ok: true, state: game.g } : started);
        else {
            const wait = turnMs(game);
            game.left = wait;
            LSPlayer.setLocal("@tdl", wait ? LSEvent.time + wait : 0);
        }
        saveHost(game);
        if (cfg.sayStart) Room.say(String(cfg.sayStart(game, infoOf(game)) || ""));
        else Room.say(Room.nameOf(game.h) + " 开始了一场" + title());
    }
    function applyPlay(member, action, ver) {
        let game = mine();
        if (!game || game.r !== "h" || game.s !== "p" || !Store.sameRoom(game)) return;
        if (ver && game.ver !== ver) return;
        if (game.col) return;
        if (game.t !== member) return;
        const at = seatOf(game, member);
        if (at < 0 || (game.o && game.o[at])) return;
        if (typeof cfg.play !== "function") return;
        const played = cfg.play(copy(game.g), member, action, infoOf(game));
        if (!played || played.ok === false) return;
        game = pack(mine() || game);
        applyResult(game, played);
        saveHost(game);
    }
    function applySubmit(member, kind, answer, n) {
        const game = live();
        if (!game || game.s !== "p" || !game.col || game.col.k !== kind || game.n !== n) return;
        if ((game.col.m || []).indexOf(member) < 0) return;
        const box = answers();
        if (box.n !== n || box.k !== kind) return;
        if (box.a[member] != null) return;
        box.a[member] = answer;
        saveAnswers(box);
        const host = mine();
        if (host && host.r === "h" && host.col) {
            if (host.col.d.indexOf(member) < 0) host.col.d.push(member);
            saveHost(host);
        }
        maybeResolve();
    }
    function maybeResolve() {
        const game = live();
        if (!game || !game.col) return;
        const box = answers();
        const need = game.col.m || [];
        let got = 0;
        for (let i = 0; i < need.length; i++) if (box.a && box.a[need[i]] != null) got += 1;
        const timed = game.left && seen().left && (LSEvent.time - seen().at >= seen().left);
        if (got < need.length && !timed) return;
        const who = collector();
        if (who !== Room.me()) return;
        if (typeof cfg.resolve !== "function") return;
        const resolved = cfg.resolve(copy(game.g), game.col.k, copy(box.a || {}), infoOf(game));
        if (who === game.h) {
            const host = pack(mine() || game);
            host.col = null;
            clearAnswers();
            if (resolved) applyResult(host, resolved.ok === false ? { ok: true, state: host.g } : resolved);
            saveHost(host);
            return;
        }
        Room.tell(game.h, { k: "@tr", n: game.n, kind: game.col.k, result: resolved || null });
        clearAnswers();
    }
    function applyResolve(member, params) {
        const game = mine();
        if (!game || game.r !== "h" || !game.col) return;
        if (member !== dealerId() || params.n !== game.n || params.kind !== game.col.k) return;
        game.col = null;
        clearAnswers();
        if (params.result) applyResult(game, params.result.ok === false ? { ok: true, state: game.g } : params.result);
        saveHost(game);
    }
    function defaultLeave(game, member) {
        const at = seatOf(game, member);
        if (at >= 0) game.o[at] = 1;
        const left = active(game);
        if (left.length < minSeats()) return { ok: true, state: game.g, result: { winners: left, reason: "leave" } };
        if (game.t === member) return { ok: true, state: game.g, next: nextSeat(game, member) };
        return { ok: true, state: game.g, next: game.t };
    }
    function dropMember(game, member) {
        if (game.s === "w") {
            const at = seatOf(game, member);
            if (at > 0) {
                game.p.splice(at, 1);
                game.rd.splice(at, 1);
                game.o.splice(at, 1);
            }
            return;
        }
        if (game.s !== "p") return;
        if (dealerId() === member) {
            const lost = typeof cfg.onDealerLost === "function" ? cfg.onDealerLost(copy(game.g), infoOf(game)) : null;
            game.s = "w";
            game.t = 0;
            game.left = 0;
            game.col = null;
            game.n = (game.n || 1) + 1;
            for (let i = 0; i < game.rd.length; i++) game.rd[i] = 0;
            if (lost && lost.state) game.g = lost.state;
            clearDealer();
            return;
        }
        const played = typeof cfg.leave === "function" ? cfg.leave(copy(game.g), member, infoOf(game)) : defaultLeave(game, member);
        applyResult(game, played || defaultLeave(game, member));
    }
    function hostTick() {
        let game = mine();
        if (!game || game.r !== "h" || !Store.sameRoom(game)) return;
        game = pack(game);
        let dirty = false;
        let clockOnly = false;
        if (game.s === "w") {
            for (let i = game.p.length - 1; i >= 1; i--) {
                const member = game.p[i];
                if (Room.waiting(member)) continue;
                if (!guestOf(member, Room.me())) {
                    game.p.splice(i, 1);
                    game.rd.splice(i, 1);
                    game.o.splice(i, 1);
                    dirty = true;
                }
            }
            const people = LSCharacter.list();
            for (let i = 0; i < people.length; i++) {
                const member = people[i].member;
                if (member === Room.me() || seatOf(game, member) >= 0) continue;
                const guest = guestOf(member, Room.me());
                if (!guest) continue;
                if (game.p.length >= maxSeats()) continue;
                game.p.push(member);
                game.rd.push(guest.n === game.n && guest.rd ? 1 : 0);
                game.o.push(0);
                dirty = true;
            }
            for (let i = 1; i < game.p.length; i++) {
                const guest = guestOf(game.p[i], Room.me());
                const ready = guest && guest.n === game.n && guest.rd ? 1 : 0;
                if (ready !== game.rd[i]) {
                    game.rd[i] = ready;
                    dirty = true;
                }
            }
        } else if (game.s === "p") {
            for (let i = 0; i < game.p.length; i++) {
                const member = game.p[i];
                if (game.o[i]) continue;
                if (!Room.online(member)) {
                    dropMember(game, member);
                    dirty = true;
                    break;
                }
                if (!Room.dataReady(member)) continue;
                if (member !== Room.me() && !guestOf(member, Room.me())) {
                    dropMember(game, member);
                    dirty = true;
                    break;
                }
            }
            const deadline = Number(LSPlayer.getLocal("@tdl") || 0);
            if (deadline && LSEvent.time >= deadline) {
                LSPlayer.setLocal("@tdl", 0);
                if (game.col) {
                    maybeResolve();
                    // 收取结果可能已经写过存档，这里重新读。
                    game = pack(mine() || game);
                } else if (typeof cfg.timeout === "function") {
                    const timed = cfg.timeout(copy(game.g), game.t, infoOf(game));
                    if (timed && timed.ok !== false) applyResult(game, timed);
                    else applyResult(game, { ok: true, state: game.g });
                    dirty = true;
                } else {
                    applyResult(game, { ok: true, state: game.g });
                    dirty = true;
                }
            } else if (deadline) {
                const left = Math.max(0, deadline - LSEvent.time);
                if (Math.abs(left - (game.left || 0)) > 400) {
                    game.left = left;
                    clockOnly = !dirty;
                    dirty = true;
                }
            }
            if (game.col) {
                const d = dealerId();
                if (d && d !== Room.me() && (!Room.online(d) || (Room.dataReady(d) && !guestOf(d, Room.me()) && d !== game.h))) {
                    dropMember(game, d);
                    dirty = true;
                    clockOnly = false;
                }
            }
        }
        if (dirty) saveHost(game, !clockOnly);
        game = mine();
        if (game && game.r === "h" && game.s === "w" && allReady(game) && cfg.autoStart !== false) beginMatch(pack(game));
        const host = mine();
        if (host && host.r === "h" && host.s === "p") {
            const mem = dealerMem();
            if (!mem || mem.n !== host.n) {
                const pick = (typeof cfg.dealer === "function" ? cfg.dealer(host.p) : 0) || host.h;
                setDealer(host.n, pick);
            }
            for (let i = 0; i < host.p.length; i++) {
                const member = host.p[i];
                if (member === Room.me()) continue;
                const guest = guestOf(member, Room.me());
                if (guest && guest.dack === host.n) continue;
                if (Gate.pass("d" + member, host.n, 1000)) Room.tell(member, { k: "@tD", n: host.n, d: dealerId() || host.h });
            }
        }
    }
    function guestTick() {
        const game = mine();
        if (!game || game.r !== "g" || !Store.sameRoom(game)) return;
        if (Room.waiting(game.h)) {
            if (!Room.online(game.h) && game.c && game.c.s === "e") Store.clear(key());
            return;
        }
        const host = hostOf(game.h);
        if (!host) {
            Store.clear(key());
            clearDealer();
            return;
        }
        if (seatOf(host, Room.me()) < 0 && host.s === "w") {
            // 还没被收进座位，继续等。
        } else if (seatOf(host, Room.me()) < 0 && host.s !== "w") {
            Store.clear(key());
            return;
        }
        saveCache(host);
        markSeen(host);
        const ready = host.s === "w" ? game.rd : 0;
        const packed = JSON.stringify(host);
        const before = game.c ? JSON.stringify(game.c) : "";
        const mem = dealerMem();
        const dack = mem && mem.n === host.n ? host.n : 0;
        if (before === packed && game.n === host.n && game.dack === dack && !(host.s === "w" && game.rd && seatOf(host, Room.me()) >= 0 && !host.rd[seatOf(host, Room.me())])) return;
        Store.save(key(), { v: 1, rm: Room.id(), r: "g", h: game.h, rd: ready ? 1 : 0, n: host.n, c: host, dack: dack });
        if (host.col) maybeResolve();
    }
    function watchTick() {
        if (busy()) return;
        const host = watch();
        if (!host) return;
        if (hostOf(host)) return;
        if (Room.waiting(host)) return;
        clearWatch();
    }
    const api = {
        define(next) {
            cfg = next || {};
        },
        key() {
            return key();
        },
        onTick() {
            if (!cfg || !key()) return;
            Store.dropForeign(key());
            hostTick();
            guestTick();
            watchTick();
            const game = live();
            if (game) markSeen(game);
        },
        onMessage(member, params) {
            if (!cfg || !Room.fromHere() || !params || typeof params !== "object") return;
            const k = params.k;
            if (k === "@tx") {
                const game = mine();
                if (game && game.r === "g" && member === game.h) {
                    Store.clear(key());
                    clearDealer();
                }
                return;
            }
            if (k === "@tD") {
                const game = mine();
                if (!game || game.r !== "g" || member !== game.h) return;
                setDealer(params.n, params.d);
                Store.patch(key(), { dack: params.n });
                return;
            }
            const host = mine();
            if (!host || host.r !== "h") {
                if (k === "@ts") applySubmit(member, String(params.kind || ""), params.a, params.n);
                return;
            }
            if (k === "@ta") applyPlay(member, params.a, params.ver);
            if (k === "@ts") applySubmit(member, String(params.kind || ""), params.a, params.n);
            if (k === "@tr") applyResolve(member, params);
            if (k === "@tn" && seatOf(host, member) >= 0) api.restart();
            if (k === "@te" && seatOf(host, member) >= 0) api.finish();
        },
        onPlayerLeave(member) {
            const game = mine();
            if (!game || game.r !== "h" || !Store.sameRoom(game)) return;
            if (seatOf(game, member) < 0) return;
            const next = pack(game);
            dropMember(next, member);
            saveHost(next);
        },
        view() {
            const tables = [];
            const people = LSCharacter.list();
            for (let i = 0; i < people.length; i++) {
                const game = hostOf(people[i].member);
                if (!game) continue;
                tables.push({
                    host: game.h,
                    hostName: Room.nameOf(game.h),
                    count: (game.p || []).length,
                    max: maxSeats(),
                    stage: game.s || "w",
                    n: game.n || 1,
                });
            }
            const game = live();
            const mineGame = mine();
            const watching = Boolean(game && !(mineGame && Store.sameRoom(mineGame) && (mineGame.r === "h" || mineGame.r === "g")));
            const seats = [];
            if (game) {
                for (let i = 0; i < (game.p || []).length; i++) {
                    const member = game.p[i];
                    seats.push({
                        member: member,
                        name: Room.nameOf(member),
                        ready: Boolean(game.rd && game.rd[i]),
                        out: Boolean(game.o && game.o[i]),
                        online: Room.online(member),
                        turn: game.t === member,
                    });
                }
            }
            markSeen(game);
            const clock = seen();
            const left = clock.left ? Math.max(0, clock.left - (LSEvent.time - clock.at)) : 0;
            const role = mineGame && Store.sameRoom(mineGame) ? mineGame.r : "";
            const stage = game ? game.s : "";
            const mySeat = game ? seatOf(game, Room.me()) : -1;
            let readyOn = false;
            if (role === "h" && game) readyOn = Boolean(game.rd && game.rd[0]);
            if (role === "g" && mineGame) readyOn = Boolean(mineGame.rd);
            const waitingOff = [];
            if (game && game.s === "p") {
                for (let i = 0; i < game.p.length; i++) {
                    if (!(game.o && game.o[i]) && Room.waiting(game.p[i])) waitingOff.push(game.p[i]);
                }
            }
            return {
                tables: tables,
                mine: role === "h" ? "host" : role === "g" ? "guest" : watching ? "watch" : "",
                host: game ? game.h : 0,
                seats: seats,
                stage: stage,
                phase: game ? game.ph || "" : "",
                turn: game ? game.t || 0 : 0,
                winners: game && Array.isArray(game.w) ? game.w.slice() : [],
                reason: game ? game.e || "" : "",
                left: left,
                n: game ? game.n || 1 : 0,
                state: game ? copy(game.g) : null,
                collect: game && game.col ? { kind: game.col.k, members: (game.col.m || []).slice(), done: (game.col.d || []).slice() } : null,
                watching: watching,
                ready: readyOn,
                waitingFor: waitingOff.length ? "offline" : "",
                canCreate: !busy(),
                canJoin: Boolean(watching && game && game.s === "w" && game.p.length < maxSeats() && game.h !== Room.me()),
                canReady: Boolean((role === "h" || role === "g") && stage === "w"),
                canAct: Boolean((role === "h" || role === "g") && stage === "p" && game && game.t === Room.me() && !game.col && mySeat >= 0 && !(game.o && game.o[mySeat]) && !waitingOff.length),
                canSubmit: Boolean((role === "h" || role === "g") && game && game.col && (game.col.m || []).indexOf(Room.me()) >= 0 && (game.col.d || []).indexOf(Room.me()) < 0),
                canRestart: Boolean((role === "h" || role === "g") && stage === "e"),
                canFinish: Boolean(role === "h" || role === "g"),
                canLeave: Boolean(role === "g" || watching),
            };
        },
        create() {
            if (!cfg) return "busy";
            Store.dropForeign(key());
            if (busy()) return "busy";
            if (mine()) Store.clear(key());
            saveHost(fresh(Room.me()));
            clearWatch();
            if (cfg.sayCreate) Room.say(String(cfg.sayCreate() || ""));
            else Room.say(Room.myName() + " 创建了一场" + title());
            return "";
        },
        watch(host) {
            if (busy()) return "busy";
            if (!hostOf(host)) return "full";
            setWatch(host);
            return "";
        },
        join(host) {
            Store.dropForeign(key());
            if (busy()) return "busy";
            const target = host || watch();
            if (!target || target === Room.me()) return "watching";
            const game = hostOf(target);
            if (!game || game.s !== "w") return "full";
            if ((game.p || []).length >= maxSeats()) return "full";
            if (mine()) Store.clear(key());
            saveGuest(target, 0, game.n, game);
            clearWatch();
            return "";
        },
        ready() {
            const game = mine();
            const liveGame = live();
            if (!game || !liveGame || liveGame.s !== "w") return "busy";
            if (game.r === "h") {
                const next = pack(game);
                next.rd[0] = next.rd[0] ? 0 : 1;
                saveHost(next);
                if (allReady(mine()) && cfg.autoStart !== false) beginMatch(pack(mine()));
                return "";
            }
            if (game.r === "g") {
                saveGuest(game.h, game.rd ? 0 : 1, liveGame.n, liveGame);
                return "";
            }
            return "watching";
        },
        start(opts) {
            const game = mine();
            if (!game || game.r !== "h" || game.s !== "w") return "busy";
            if ((game.p || []).length < minSeats()) return "full";
            beginMatch(pack(game), opts && opts.dealer);
            return "";
        },
        act(action) {
            const view = api.view();
            if (view.watching) return "watching";
            if (view.waitingFor) return "offline";
            if (!view.canAct) return "notTurn";
            const game = mine();
            if (game && game.r === "h") {
                applyPlay(Room.me(), action, 0);
                return "";
            }
            if (game && game.r === "g") {
                Room.tell(game.h, { k: "@ta", a: action, ver: live() ? live().ver : 0 });
                return "";
            }
            return "busy";
        },
        collect(kind, members, ms) {
            const game = mine();
            if (!game || game.r !== "h" || game.s !== "p") return "busy";
            const next = pack(game);
            openCollect(next, { kind: kind, members: members, ms: ms });
            saveHost(next);
            return "";
        },
        submit(answer) {
            const view = api.view();
            if (!view.canSubmit) return "busy";
            const game = live();
            const who = collector();
            applySubmit(Room.me(), game.col.k, answer, game.n);
            if (who && who !== Room.me()) Room.tell(who, { k: "@ts", kind: game.col.k, a: answer, n: game.n });
            const host = mine();
            if (host && host.r === "h" && host.col && host.col.d.indexOf(Room.me()) < 0) {
                host.col.d.push(Room.me());
                saveHost(host);
            }
            return "";
        },
        restart() {
            const game = mine();
            const liveGame = live();
            if (!liveGame || liveGame.s !== "e") return "busy";
            if (game && game.r === "h") {
                const next = pack(game);
                next.s = "w";
                next.t = 0;
                next.left = 0;
                next.w = [];
                next.e = "";
                next.ph = "";
                next.col = null;
                next.n = (next.n || 1) + 1;
                next.g = cfg.empty ? cfg.empty(next.p) : {};
                for (let i = 0; i < next.rd.length; i++) next.rd[i] = 0;
                for (let i = 0; i < next.o.length; i++) next.o[i] = 0;
                clearDealer();
                clearAnswers();
                saveHost(next);
                return "";
            }
            if (game && game.r === "g") {
                Room.tell(game.h, { k: "@tn" });
                return "";
            }
            return "watching";
        },
        finish() {
            const game = mine();
            if (!game || !Store.sameRoom(game)) return "busy";
            if (game.r === "h") {
                const packed = pack(game);
                if (cfg.sayFinish) Room.say(String(cfg.sayFinish() || ""));
                else Room.say(Room.myName() + " 结束了一场" + title());
                for (let i = 1; i < packed.p.length; i++) {
                    if (Room.online(packed.p[i])) Room.tell(packed.p[i], { k: "@tx" });
                }
                Store.clear(key());
                clearDealer();
                clearAnswers();
                return "";
            }
            if (game.r === "g") {
                if (Room.online(game.h)) Room.tell(game.h, { k: "@te" });
                Store.clear(key());
                clearDealer();
                return "";
            }
            return "watching";
        },
        leave() {
            const game = mine();
            if (game && game.r === "g") return api.finish();
            if (watch()) {
                clearWatch();
                return "";
            }
            return "busy";
        },
        /**
         * 只退自己这一席，不散桌。客人用它离开：房主下一拍发现这家没了，
         * 按 leave 收尾这一局，座位空出来让别人重进。房主退出只能散桌，所以转给 finish。
         */
        quit() {
            const game = mine();
            if (!game || !Store.sameRoom(game)) {
                if (watch()) {
                    clearWatch();
                    return "";
                }
                return "busy";
            }
            if (game.r === "h") return api.finish();
            if (game.r !== "g") return "watching";
            Store.clear(key());
            clearDealer();
            clearAnswers();
            clearWatch();
            return "";
        },
        dealer() {
            return dealerId();
        },
        isHost() {
            const game = mine();
            return Boolean(game && game.r === "h" && Store.sameRoom(game));
        },
        hostRecord() {
            const game = mine();
            return game && game.r === "h" ? pack(game) : null;
        },
        writeHost(game) {
            if (!api.isHost() || !game) return false;
            saveHost(pack(game));
            return true;
        },
        /** 桌主在没人行动时推进局面，例如等发牌结束。played 的写法和 play 的返回值相同。 */
        advance(played) {
            if (!api.isHost() || !played || played.ok === false) return false;
            const game = mine();
            if (!game || game.r !== "h" || game.s !== "p" || !Store.sameRoom(game)) return false;
            const next = pack(game);
            if (!applyResult(next, played)) return false;
            saveHost(next);
            return true;
        },
        seatOf(member) {
            const game = live();
            return game ? seatOf(game, member) : -1;
        },
    };
    return lsFreeze(api);
})();
