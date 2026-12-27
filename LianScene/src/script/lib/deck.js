// deck@1：发暗牌。host 由本局发牌人发，sealed 用可交换加密。依赖 table@1。
// 私有状态整份存成一个 JSON 字符串，避开宿主对数组和对象每层 32 项的限制。
const Cards = (function () {
    let cfg = { secret: "host", know: [] };
    function secret() { return cfg.secret === "sealed" ? "sealed" : "host"; }
    function tableKey() { return Table.key ? Table.key() : ""; }
    function pubKey() { return tableKey() + "c"; }
    function readText(key) {
        const text = LSPlayer.getLocal(key);
        if (typeof text !== "string" || !text) return null;
        try {
            return JSON.parse(text);
        } catch (err) {
            return null;
        }
    }
    function priv() { return lsObj(readText("@dk")) || {}; }
    function savePriv(value) { return LSPlayer.setLocal("@dk", JSON.stringify(value || {})); }
    function deckPts() { const list = readText("@dd"); return Array.isArray(list) ? list : null; }
    function saveDeckPts(list) { LSPlayer.setLocal("@dd", JSON.stringify(list)); }
    function pubOf(member) { return Store.of(member, pubKey()) || {}; }
    function savePub(fields) {
        const cur = Store.mine(pubKey()) || {};
        const next = { rm: Room.id(), n: cur.n || 0, c: cur.c || 0, p: cur.p || [], ok: cur.ok || 0 };
        for (const name in fields) next[name] = fields[name];
        Store.save(pubKey(), next);
    }
    function view() { return Table.view(); }
    function seats() {
        const list = view() && view().seats || [];
        const out = [];
        for (let i = 0; i < list.length; i++) if (!list[i].out) out.push(list[i].member);
        return out;
    }
    function matchN() { const v = view(); return v ? v.n || 0 : 0; }
    function playing() { const v = view(); return Boolean(v && v.stage === "p"); }
    function amDealer() {
        if (secret() !== "host") return false;
        const d = Table.dealer();
        return Boolean(d && d === Room.me());
    }
    function hostRec() {
        const v = view();
        if (!v || !v.host) return null;
        return Store.of(v.host, tableKey());
    }
    function forMatch(value) {
        return value && typeof value === "object" && value.n === matchN() ? value : null;
    }
    function spec() {
        const rec = hostRec();
        const deal = rec && forMatch(rec.deal);
        if (!deal) return null;
        let deck = [];
        try {
            deck = JSON.parse(String(deal.d || "[]"));
        } catch (err) {
            deck = [];
        }
        return { n: deal.n, deck: Array.isArray(deck) ? deck.map(String) : [], hands: deal.hands || 0, rest: deal.rest || 0 };
    }
    function hostWrite(fields) {
        if (!Table.isHost()) return false;
        const rec = Table.hostRecord();
        if (!rec) return false;
        for (const name in fields) rec[name] = fields[name];
        return Table.writeHost(rec);
    }
    function reportCheat(member) {
        if (Table.isHost()) hostWrite({ dx: { n: matchN(), m: member } });
        else if (view().host) Room.tell(view().host, { k: "@dx", n: matchN(), m: member });
    }
    function dropKeys(box) {
        if (!box || box.mode !== "sealed") return;
        if (box.key) LSCrypto.drop(box.key);
        const keys = box.cardKeys || [];
        for (let i = 0; i < keys.length; i++) LSCrypto.drop(keys[i]);
    }
    function clearAll() {
        dropKeys(priv());
        LSPlayer.deleteLocal("@dk");
        LSPlayer.deleteLocal("@dd");
        LSPlayer.deleteBigData("@dp");
        LSPlayer.deleteBigData("@dg");
        Store.clear(pubKey());
    }

    // ---- host：本局发牌人持有全部牌 ----
    function dealHost(plan) {
        const players = seats();
        if (!players.length) return;
        const deck = Rand.shuffle(plan.deck.slice()) || plan.deck.slice();
        const hands = Math.max(0, Math.floor(Number(plan.hands) || 0));
        const restN = Math.max(0, Math.floor(Number(plan.rest) || 0));
        const dealt = {};
        let at = 0;
        for (let i = 0; i < players.length; i++) {
            dealt[players[i]] = deck.slice(at, at + hands);
            at += hands;
        }
        const n = matchN();
        const mine = (dealt[Room.me()] || []).slice();
        savePriv({ n: n, mode: "host", all: dealt, rest: deck.slice(at, at + restN), mine: mine, ack: {}, allies: null, cheat: null, shown: {} });
        savePub({ n: n, c: mine.length, p: [], ok: 0 });
        for (let i = 0; i < players.length; i++) {
            if (players[i] !== Room.me()) Room.tell(players[i], { k: "@dh", n: n, cards: dealt[players[i]] || [] });
        }
        if (cfg.know.length) sendKnow(dealt, n);
        markReadyHost();
    }
    function sendKnow(dealt, n) {
        const groups = {};
        for (const member in dealt) {
            const card = (dealt[member] || [])[0];
            if (!card || cfg.know.indexOf(card) < 0) continue;
            if (!groups[card]) groups[card] = [];
            groups[card].push(Number(member));
        }
        const myCard = ((dealt[Room.me()] || [])[0]) || "";
        const box = priv();
        box.allies = myCard && groups[myCard] ? groups[myCard].filter(function (id) { return id !== Room.me(); }) : [];
        savePriv(box);
        let sent = 0;
        for (const member in dealt) {
            const id = Number(member);
            if (id === Room.me() || sent >= 5) continue;
            const card = (dealt[member] || [])[0];
            const list = card && groups[card] ? groups[card].filter(function (who) { return who !== id; }) : [];
            Room.tell(id, { k: "@dK", n: n, a: list });
            sent += 1;
        }
    }
    function markReadyHost() {
        const box = priv();
        const players = seats();
        let ok = 1;
        for (let i = 0; i < players.length; i++) {
            if (players[i] !== Room.me() && !(box.ack && box.ack[players[i]])) ok = 0;
        }
        box.ready = ok;
        savePriv(box);
        savePub({ n: box.n, ok: ok, c: (box.mine || []).length });
    }
    function takeHand(member, params) {
        if (secret() !== "host" || params.n !== matchN()) return;
        const dealer = Table.dealer();
        if (dealer && member !== dealer) return;
        const box = priv();
        const cards = Array.isArray(params.cards) ? params.cards.map(String) : [];
        if (box.n === params.n && box.mode === "host" && box.got) {
            Room.tell(member, { k: "@da", n: params.n });
            return;
        }
        savePriv({ n: params.n, mode: "host", got: 1, mine: cards, rest: [], all: null, allies: box.n === params.n ? box.allies : null, cheat: null, shown: {} });
        savePub({ n: params.n, c: cards.length, p: [], ok: 0 });
        Room.tell(member, { k: "@da", n: params.n });
    }
    function takeAck(member, params) {
        if (!amDealer() || params.n !== matchN()) return;
        const box = priv();
        if (!box.ack) box.ack = {};
        box.ack[member] = 1;
        savePriv(box);
        markReadyHost();
    }
    function retryHands() {
        if (!amDealer()) return;
        const box = priv();
        if (!box.all || box.n !== matchN()) return;
        const players = seats();
        let sent = 0;
        for (let i = 0; i < players.length && sent < 4; i++) {
            const member = players[i];
            if (member === Room.me() || (box.ack && box.ack[member])) continue;
            if (!Gate.pass("dh" + member, box.n, 800)) continue;
            Room.tell(member, { k: "@dh", n: box.n, cards: box.all[member] || [] });
            sent += 1;
        }
    }
    function playHost(cards) {
        const box = priv();
        const mine = (box.mine || []).slice();
        for (let i = 0; i < cards.length; i++) {
            const at = mine.indexOf(cards[i]);
            if (at < 0) return false;
            mine.splice(at, 1);
        }
        box.mine = mine;
        if (!box.shown) box.shown = {};
        box.shown[Room.me()] = cards.slice();
        savePriv(box);
        savePub({ n: box.n, c: mine.length, p: cards.slice() });
        const dealer = Table.dealer() || view().host;
        if (dealer && dealer !== Room.me()) Room.tell(dealer, { k: "@dp", n: box.n, cards: cards });
        else verifyHostPlay(Room.me(), cards);
        return true;
    }
    function verifyHostPlay(member, cards) {
        if (!amDealer()) return;
        const box = priv();
        const hand = ((box.all && box.all[member]) || []).slice();
        for (let i = 0; i < cards.length; i++) {
            const at = hand.indexOf(cards[i]);
            if (at < 0) {
                box.cheat = member;
                savePriv(box);
                reportCheat(member);
                return;
            }
            hand.splice(at, 1);
        }
        if (box.all) box.all[member] = hand;
        if (!box.shown) box.shown = {};
        box.shown[member] = cards.slice();
        savePriv(box);
    }
    function giveRestHost(member) {
        if (!amDealer()) return false;
        const box = priv();
        const rest = (box.rest || []).slice();
        if (!rest.length) return false;
        if (member === Room.me()) {
            box.mine = (box.mine || []).concat(rest);
            savePub({ c: box.mine.length });
        } else {
            Room.tell(member, { k: "@dR", n: box.n, cards: rest });
            if (box.all) box.all[member] = (box.all[member] || []).concat(rest);
        }
        box.restShown = rest;
        box.rest = [];
        savePriv(box);
        if (Table.isHost()) hostWrite({ dr: { n: box.n, c: rest } });
        else if (view().host) Room.tell(view().host, { k: "@dS", n: box.n, cards: rest });
        return true;
    }

    // ---- sealed：可交换加密，谁都看不到别人的牌 ----
    function jobWait(id) {
        const box = priv();
        if (!id) {
            box.cheat = box.cheat == null ? 0 : box.cheat;
            box.stall = 1;
            savePriv(box);
            return false;
        }
        box.job = id;
        savePriv(box);
        return true;
    }
    // 只用来认出“这份出牌已经验过”，存短摘要，不存整段文本。
    function digest(text) {
        let h = 5381;
        for (let i = 0; i < text.length; i++) h = ((h * 33) ^ text.charCodeAt(i)) >>> 0;
        return text.length + ":" + h;
    }
    function readBig(member, tag) {
        const text = member === Room.me() ? LSPlayer.getBigData(tag) : LSCharacter.getBigData(member, tag);
        if (!text) return null;
        try {
            const data = JSON.parse(text);
            return data && data.n === matchN() ? { data: data, raw: digest(text) } : null;
        } catch (err) {
            return null;
        }
    }
    function publish(tag, pts) {
        LSPlayer.setBigData(tag, JSON.stringify({ n: matchN(), p: pts }));
    }
    function sealedStart(plan) {
        const players = seats();
        const seat = players.indexOf(Room.me());
        if (seat < 0 || plan.deck.length < 1) return;
        dropKeys(priv());
        LSPlayer.deleteLocal("@dd");
        LSPlayer.deleteBigData("@dp");
        LSPlayer.deleteBigData("@dg");
        const key = LSCrypto.newKey();
        if (!key) return;
        const n = matchN();
        savePriv({
            n: n, mode: "sealed", step: seat === 0 ? "enc" : "wait1", key: key, cardKeys: [],
            deck: plan.deck.slice(), hands: Math.max(0, Math.floor(Number(plan.hands) || 0)),
            rest: Math.max(0, Math.floor(Number(plan.rest) || 0)),
            order: players, seat: seat, mine: [], slots: [], keysIn: {}, ack: {}, sent: {},
            shown: {}, seen: {}, cheat: null, job: "", final: null, restOwner: 0, restSent: 0, restDone: 0, task: null,
        });
        savePub({ n: n, c: 0, p: [], ok: 0 });
        if (seat === 0) jobWait(LSCrypto.encode(plan.deck));
    }
    function ownerOf(box, index) {
        const players = box.order || [];
        const hands = box.hands || 0;
        if (index < players.length * hands) return players[Math.floor(index / hands)];
        return 0;
    }
    function handIdx(box) {
        const out = [];
        const start = box.seat * (box.hands || 0);
        for (let i = 0; i < (box.hands || 0); i++) out.push(start + i);
        return out;
    }
    function restIdx(box) {
        const out = [];
        const base = (box.order || []).length * (box.hands || 0);
        for (let i = 0; i < (box.rest || 0); i++) out.push(base + i);
        return out;
    }
    function shareOf(box, index) {
        return LSCrypto.share((box.cardKeys || [])[index]);
    }
    // 每一跳用同一个玩家的钥匙一次解开一批点，跳数等于人数。
    function hopKeys(box, idx, from) {
        const players = box.order || [];
        const hops = [];
        for (let p = 0; p < players.length; p++) {
            const keys = [];
            for (let j = 0; j < idx.length; j++) {
                if (players[p] === Room.me()) keys.push(box.cardKeys[idx[j]]);
                else keys.push(from(idx[j], players[p]));
            }
            hops.push(keys);
        }
        return hops;
    }
    function startTask(box, kind, member, idx, hops, names, raw) {
        const pts = [];
        for (let i = 0; i < idx.length; i++) pts.push(box.final[idx[i]]);
        box.task = { kind: kind, member: member, idx: idx, hops: hops, hop: 0, pts: pts, names: names || null, raw: raw || "" };
        savePriv(box);
        jobWait(LSCrypto.unlock(hops[0], pts));
    }
    function taskGot(got) {
        const box = priv();
        const task = box.task;
        if (!task) return;
        if (!got) {
            finishTask(box, null);
            return;
        }
        task.pts = got;
        task.hop += 1;
        if (task.hop < task.hops.length) {
            box.task = task;
            savePriv(box);
            jobWait(LSCrypto.unlock(task.hops[task.hop], got));
            return;
        }
        const list = deckPts();
        if (!list) return;
        const names = [];
        for (let i = 0; i < got.length; i++) {
            const at = list.indexOf(got[i]);
            names.push(at >= 0 ? box.deck[at] : "");
        }
        finishTask(box, names);
    }
    function finishTask(box, names) {
        const task = box.task;
        box.task = null;
        const bad = !names || names.indexOf("") >= 0;
        if (task.kind === "hand") {
            if (bad) {
                box.cheat = 0;
            } else {
                box.mine = names;
                box.slots = task.idx.slice();
            }
            box.step = "done";
            savePriv(box);
            savePub({ n: box.n, c: (box.mine || []).length, ok: bad ? 0 : 1 });
            return;
        }
        if (task.kind === "play") {
            let match = !bad;
            for (let i = 0; match && i < names.length; i++) if (names[i] !== task.names[i]) match = false;
            if (!box.seen) box.seen = {};
            box.seen[task.member] = task.raw;
            if (match) {
                if (!box.shown) box.shown = {};
                box.shown[task.member] = names;
            } else {
                box.cheat = task.member;
                savePriv(box);
                reportCheat(task.member);
                return;
            }
            savePriv(box);
            return;
        }
        if (task.kind === "rest") {
            box.restDone = 1;
            if (bad) {
                box.cheat = 0;
            } else {
                box.restShown = names;
                if (box.restOwner === Room.me()) {
                    box.mine = (box.mine || []).concat(names);
                    box.slots = (box.slots || []).concat(task.idx);
                    savePub({ c: box.mine.length });
                }
            }
            savePriv(box);
        }
    }
    function sendKeys(box) {
        let budget = 4;
        const total = (box.final || []).length;
        for (let i = 0; i < total && budget > 0; i++) {
            const owner = ownerOf(box, i);
            if (!owner || owner === Room.me()) continue;
            const mark = owner + ":" + i;
            if (box.ack[mark]) continue;
            if (box.sent[mark] && !Gate.pass("dk" + mark, box.n, 700)) continue;
            const share = shareOf(box, i);
            if (!share) continue;
            if (Room.tell(owner, { k: "@dk", n: box.n, i: i, s: share })) {
                box.sent[mark] = 1;
                budget -= 1;
            }
        }
        savePriv(box);
    }
    function haveHandKeys(box) {
        const idx = handIdx(box);
        const players = box.order || [];
        for (let n = 0; n < idx.length; n++) {
            const got = box.keysIn[String(idx[n])] || {};
            for (let p = 0; p < players.length; p++) {
                if (players[p] !== Room.me() && !got[players[p]]) return false;
            }
        }
        return true;
    }
    function playSealed(cards) {
        const box = priv();
        if (box.step !== "done" || box.task) return false;
        const mine = (box.mine || []).slice();
        const slots = (box.slots || []).slice();
        const idx = [];
        for (let i = 0; i < cards.length; i++) {
            const at = mine.indexOf(cards[i]);
            if (at < 0 || slots[at] == null) return false;
            idx.push(slots[at]);
            mine.splice(at, 1);
            slots.splice(at, 1);
        }
        const restKeys = restShares();
        const reveal = [];
        for (let i = 0; i < idx.length; i++) {
            const keys = [];
            const players = box.order || [];
            for (let p = 0; p < players.length; p++) {
                if (players[p] === Room.me()) keys.push(shareOf(box, idx[i]));
                else keys.push(keyFrom(box, restKeys, idx[i], players[p]));
            }
            reveal.push({ i: idx[i], c: cards[i], k: keys });
        }
        box.mine = mine;
        box.slots = slots;
        if (!box.shown) box.shown = {};
        box.shown[Room.me()] = cards.slice();
        savePriv(box);
        savePub({ n: box.n, c: mine.length, p: cards.slice() });
        LSPlayer.setBigData("@dp", JSON.stringify({ n: box.n, v: reveal }));
        return true;
    }
    function restShares() {
        const box = priv();
        const out = {};
        const players = box.order || [];
        for (let p = 0; p < players.length; p++) {
            if (players[p] === Room.me()) continue;
            const got = readBig(players[p], "@dg");
            if (got && Array.isArray(got.data.k)) out[players[p]] = got.data.k;
        }
        return out;
    }
    function keyFrom(box, restKeys, index, member) {
        const base = (box.order || []).length * (box.hands || 0);
        if (index >= base) {
            const list = restKeys[member];
            return list ? list[index - base] : "";
        }
        const got = box.keysIn[String(index)] || {};
        return got[member] || "";
    }
    function verifyNext(box) {
        const players = box.order || [];
        for (let p = 0; p < players.length; p++) {
            const member = players[p];
            if (member === Room.me()) continue;
            const got = readBig(member, "@dp");
            if (!got || !Array.isArray(got.data.v) || !got.data.v.length) continue;
            if (box.seen && box.seen[member] === got.raw) continue;
            const items = got.data.v.slice(0, 32);
            const idx = [];
            const names = [];
            const base = players.length * (box.hands || 0);
            let bad = false;
            for (let i = 0; i < items.length; i++) {
                const at = Math.floor(Number(items[i].i));
                const ok = at >= 0 && at < (box.final || []).length && (ownerOf(box, at) === member || (at >= base && box.restOwner === member));
                const keys = Array.isArray(items[i].k) ? items[i].k : [];
                if (!ok || keys.length !== players.length || keys[box.seat] !== shareOf(box, at)) bad = true;
                idx.push(at);
                names.push(String(items[i].c || ""));
            }
            if (bad) {
                box.cheat = member;
                if (!box.seen) box.seen = {};
                box.seen[member] = got.raw;
                savePriv(box);
                reportCheat(member);
                return;
            }
            const hops = [];
            for (let h = 0; h < players.length; h++) {
                const keys = [];
                for (let i = 0; i < items.length; i++) keys.push(String(items[i].k[h] || ""));
                hops.push(keys);
            }
            startTask(box, "play", member, idx, hops, names, got.raw);
            return;
        }
    }
    function restTick(box) {
        const rec = hostRec();
        const give = rec && forMatch(rec.dg);
        if (!give || !(box.rest > 0)) return false;
        if (!box.restOwner) {
            box.restOwner = give.m;
            savePriv(box);
        }
        if (!box.restSent) {
            const shares = [];
            const idx = restIdx(box);
            for (let i = 0; i < idx.length; i++) shares.push(shareOf(box, idx[i]));
            LSPlayer.setBigData("@dg", JSON.stringify({ n: box.n, k: shares }));
            box.restSent = 1;
            savePriv(box);
        }
        if (box.restDone) return false;
        const keys = restShares();
        const players = box.order || [];
        for (let p = 0; p < players.length; p++) {
            if (players[p] === Room.me()) continue;
            if (!keys[players[p]]) {
                LSPlayer.requestBigData(players[p], "@dg");
                return false;
            }
        }
        const idx = restIdx(box);
        startTask(box, "rest", 0, idx, hopKeys(box, idx, function (index, member) { return keyFrom(box, keys, index, member); }));
        return true;
    }
    function waitFor(box, member, tag, next) {
        const got = readBig(member, tag);
        if (!got || !Array.isArray(got.data.p)) {
            if (member !== Room.me() && Gate.pass("rq" + tag, box.n, 1500)) LSPlayer.requestBigData(member, tag);
            return false;
        }
        next(got.data.p);
        return true;
    }
    function sealedTick() {
        let box = priv();
        if (box.mode !== "sealed" || box.n !== matchN()) return;
        if (box.job) {
            const got = LSCrypto.poll(box.job);
            if (got === null) return;
            box.job = "";
            savePriv(box);
            if (got === false) {
                if (box.task) {
                    finishTask(box, null);
                    return;
                }
                box.cheat = box.cheat == null ? 0 : box.cheat;
                savePriv(box);
                return;
            }
            sealedGot(got);
            return;
        }
        box = priv();
        if (box.task) return;
        const last = box.order[box.order.length - 1];
        if (box.step === "wait1") {
            waitFor(box, box.order[box.seat - 1], "@d" + (box.seat - 1), function (pts) {
                box.step = "lock1";
                savePriv(box);
                jobWait(LSCrypto.lock(box.key, pts));
            });
            return;
        }
        if (box.step === "waitR") {
            waitFor(box, last, "@d" + (box.order.length - 1), function (pts) {
                box.step = "unlock";
                savePriv(box);
                jobWait(LSCrypto.unlock(box.key, pts));
            });
            return;
        }
        if (box.step === "wait2") {
            waitFor(box, box.order[box.seat - 1], "@r" + (box.seat - 1), function (pts) {
                box.step = "unlock";
                savePriv(box);
                jobWait(LSCrypto.unlock(box.key, pts));
            });
            return;
        }
        if (box.step === "final") {
            waitFor(box, last, "@r" + (box.order.length - 1), function (pts) {
                box.final = pts;
                box.step = "keys";
                savePriv(box);
            });
            return;
        }
        if (box.step === "keys") {
            sendKeys(box);
            box = priv();
            if (!haveHandKeys(box)) return;
            if (!deckPts()) {
                box.step = "names";
                savePriv(box);
                jobWait(LSCrypto.encode(box.deck));
                return;
            }
            box.step = "decode";
            savePriv(box);
            const idx = handIdx(box);
            if (!idx.length) {
                box.step = "done";
                savePriv(box);
                savePub({ n: box.n, c: 0, ok: 1 });
                return;
            }
            startTask(box, "hand", Room.me(), idx, hopKeys(box, idx, function (index, member) { return (box.keysIn[String(index)] || {})[member]; }));
            return;
        }
        if (box.step === "done") {
            sendKeys(box);
            box = priv();
            if (restTick(box)) return;
            verifyNext(priv());
        }
    }
    function sealedGot(got) {
        const box = priv();
        if (box.task) {
            taskGot(got);
            return;
        }
        if (box.step === "enc") {
            saveDeckPts(got);
            box.step = "lock1";
            savePriv(box);
            jobWait(LSCrypto.lock(box.key, got));
            return;
        }
        if (box.step === "lock1") {
            const mixed = LSCrypto.shuffle(got) || got;
            publish("@d" + box.seat, mixed);
            box.step = box.seat === 0 ? "waitR" : "wait2";
            if (box.seat === box.order.length - 1 && box.seat !== 0) box.step = "wait2";
            savePriv(box);
            return;
        }
        if (box.step === "unlock") {
            const keys = [];
            for (let i = 0; i < got.length; i++) {
                const id = LSCrypto.newKey();
                if (!id) {
                    jobWait("");
                    return;
                }
                keys.push(id);
            }
            box.cardKeys = keys;
            box.step = "rekey";
            savePriv(box);
            jobWait(LSCrypto.lock(keys, got));
            return;
        }
        if (box.step === "rekey") {
            publish("@r" + box.seat, got);
            if (box.seat === box.order.length - 1) {
                box.final = got;
                box.step = "keys";
            } else box.step = "final";
            savePriv(box);
            return;
        }
        if (box.step === "names") {
            saveDeckPts(got);
            box.step = "keys";
            savePriv(box);
        }
    }

    const api = {
        define(opts) {
            cfg = {
                secret: opts && opts.secret === "sealed" ? "sealed" : "host",
                know: opts && Array.isArray(opts.know) ? opts.know.map(String) : [],
            };
        },
        deal(plan) {
            if (!playing() || !Table.isHost()) return false;
            const deck = plan && Array.isArray(plan.deck) ? plan.deck.map(String) : [];
            if (!deck.length || deck.length > 64) return false;
            const text = JSON.stringify(deck);
            if (text.length > 3800) return false;
            const cur = spec();
            if (cur && cur.n === matchN()) return true;
            return hostWrite({ deal: { n: matchN(), d: text, hands: Math.max(0, Math.floor(Number(plan.hands) || 0)), rest: Math.max(0, Math.floor(Number(plan.rest) || 0)) } });
        },
        ready() {
            if (!playing()) return false;
            const box = priv();
            if (box.n !== matchN()) return false;
            if (secret() === "host") return Boolean((box.mine || []).length) && (amDealer() ? Boolean(box.ready) : true);
            return box.step === "done" && !box.task;
        },
        progress() {
            if (api.ready()) return 1;
            const box = priv();
            if (box.n !== matchN()) return 0;
            if (secret() === "host") return box.mine && box.mine.length ? 0.6 : 0.1;
            const steps = { enc: 0.05, wait1: 0.1, lock1: 0.2, waitR: 0.3, wait2: 0.35, unlock: 0.45, rekey: 0.55, final: 0.65, keys: 0.75, names: 0.8, decode: 0.9, done: 0.95 };
            return steps[box.step] || 0;
        },
        mine() {
            const box = priv();
            return box.n === matchN() ? (box.mine || []).slice() : [];
        },
        count(member) {
            const data = pubOf(member);
            return data && data.n === matchN() ? Number(data.c) || 0 : 0;
        },
        play(cards) {
            const list = Array.isArray(cards) ? cards.map(String) : [];
            if (!list.length) return false;
            return secret() === "host" ? playHost(list) : playSealed(list);
        },
        shown(member) {
            const box = priv();
            if (box.n !== matchN()) return [];
            if (box.shown && box.shown[member]) return box.shown[member].slice();
            if (secret() === "sealed") return [];
            const data = pubOf(member);
            return data && data.n === matchN() && Array.isArray(data.p) ? data.p.slice() : [];
        },
        giveRest(member) {
            if (secret() === "host") return giveRestHost(member);
            if (!Table.isHost()) return false;
            const rec = Table.hostRecord();
            if (rec && forMatch(rec.dg)) return false;
            return hostWrite({ dg: { n: matchN(), m: Number(member) || 0 } });
        },
        restShown() {
            const rec = hostRec();
            const shown = rec && forMatch(rec.dr);
            if (shown && Array.isArray(shown.c)) return shown.c.slice();
            const box = priv();
            return box.n === matchN() && box.restShown ? box.restShown.slice() : [];
        },
        cheat() {
            const rec = hostRec();
            const found = rec && forMatch(rec.dx);
            if (found) return found.m;
            const box = priv();
            return box.n === matchN() && box.cheat != null ? box.cheat : null;
        },
        all() {
            if (secret() !== "host" || !amDealer()) return null;
            const box = priv();
            if (box.n !== matchN() || !box.all) return null;
            const out = {};
            for (const id in box.all) out[id] = (box.all[id] || []).slice();
            return out;
        },
        allies() {
            if (!cfg.know.length) return [];
            const box = priv();
            if (box.n !== matchN() || box.allies == null) return null;
            return box.allies.slice();
        },
        onTick() {
            if (!tableKey()) return;
            if (!playing()) {
                if (LSPlayer.getLocal("@dk") != null) clearAll();
                return;
            }
            const box = priv();
            if (box.n && box.n !== matchN()) clearAll();
            const plan = spec();
            if (plan) {
                const cur = priv();
                if (secret() === "host" && amDealer() && !(cur.all && cur.n === matchN())) dealHost(plan);
                if (secret() === "sealed" && !(cur.mode === "sealed" && cur.n === matchN())) sealedStart(plan);
            }
            if (secret() === "host") {
                retryHands();
                const cur = priv();
                if (!amDealer() && cur.mode === "host" && cur.allies == null && cfg.know.length) {
                    const dealer = Table.dealer();
                    if (dealer && Gate.pass("dK", matchN(), 800)) Room.tell(dealer, { k: "@dQ", n: matchN() });
                }
                return;
            }
            sealedTick();
        },
        onMessage(member, params) {
            if (!Room.fromHere() || !params || typeof params !== "object") return;
            const k = params.k;
            if (k === "@dh") takeHand(member, params);
            if (k === "@da") takeAck(member, params);
            if (k === "@dK" && params.n === matchN() && member === Table.dealer()) {
                const box = priv();
                box.allies = Array.isArray(params.a) ? params.a.map(Number) : [];
                savePriv(box);
            }
            if (k === "@dQ" && amDealer() && params.n === matchN()) {
                const box = priv();
                if (box.all && Gate.pass("dQ" + member, box.n, 500)) sendKnow(box.all, box.n);
            }
            if (k === "@dp" && params.n === matchN()) verifyHostPlay(member, Array.isArray(params.cards) ? params.cards.map(String) : []);
            if (k === "@dR" && params.n === matchN() && member === Table.dealer()) {
                const box = priv();
                const cards = Array.isArray(params.cards) ? params.cards.map(String) : [];
                if (box.restGot) return;
                box.mine = (box.mine || []).concat(cards);
                box.restShown = cards;
                box.restGot = 1;
                savePriv(box);
                savePub({ c: box.mine.length });
            }
            if (k === "@dx" && Table.isHost() && params.n === matchN()) {
                const seatList = seats();
                if (seatList.indexOf(member) >= 0) hostWrite({ dx: { n: params.n, m: Number(params.m) || 0 } });
            }
            if (k === "@dS" && Table.isHost() && params.n === matchN() && member === Table.dealer()) {
                hostWrite({ dr: { n: params.n, c: Array.isArray(params.cards) ? params.cards.map(String) : [] } });
            }
            if (k === "@dk") {
                const box = priv();
                if (box.mode !== "sealed" || params.n !== box.n) return;
                if ((box.order || []).indexOf(member) < 0) return;
                const slot = String(Math.floor(Number(params.i)));
                if (!box.keysIn[slot]) box.keysIn[slot] = {};
                box.keysIn[slot][member] = String(params.s || "");
                savePriv(box);
                Room.tell(member, { k: "@dka", n: box.n, i: params.i });
            }
            if (k === "@dka") {
                const box = priv();
                if (box.mode !== "sealed" || params.n !== box.n) return;
                box.ack[member + ":" + params.i] = 1;
                savePriv(box);
            }
        },
        onPlayerLeave() {},
    };
    return lsFreeze(api);
})();
