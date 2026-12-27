// @use table@1
// @use table-ui@1
// @use deck@1
// @use chips@1
// 三人斗地主。每局随机一名发牌人，只有他看得到全部手牌，并负责核对出牌。
// 发牌人用私信把各人的牌发下去，出牌也交给他核对。叫地主之后可以抢地主，每抢一次倍数翻倍。
let title = "斗地主"; // @param 标题
let baseScore = 1; // @param 底分 [1, 100]
let turnSeconds = 30; // @param 每步秒数 [10, 120]

// 牌面样式。节点的 css 字段写类名，可以写多个用空格分开。
// 排版属性（宽高、间距、对齐）一律由节点字段决定，写进 css 会被删掉，所以这里只管颜色描边。
const CARD_CSS = [
    ".card{white-space:pre-line;text-align:center;border-radius:5px;",
    "border:1px solid #c8c2b6;box-shadow:0 1px 2px rgba(0,0,0,.35);line-height:1.02;font-weight:700}",
    // 按钮默认把文字竖直居中。padding 没被挡，用下内边距把字顶上去。
    ".hand{padding:1px 0 22px}",
    // 牌面一律白底，黑牌红牌只差文字颜色。手牌、底牌、上一手都用这套。
    ".face{background:#ffffff}",
    ".blk{color:#16161a}",
    ".red{color:#cc2a22}",
    // 选中的牌靠描边和投影区分，底色不变。
    ".on{border-color:#e7b15a;box-shadow:0 0 0 2px #e7b15a,0 7px 12px rgba(0,0,0,.55)}",
    ".back{background:repeating-linear-gradient(135deg,#1d3f78 0 6px,#16325f 6px 12px);",
    "color:#d5e4ff;border-color:#0e2244}",
].join("");
// 手牌尺寸。牌身细长、左右贴紧，像捏在手里叠着的一叠牌。
// 槽位比牌高出一格空位，选中的牌提到槽位顶上。
const CARD_W = 24;
const CARD_H = 58;
const CARD_LIFT = 18;
// 槽位比牌窄，后一张就压住前一张的右边。差值就是露出来的那条边。
const CARD_STEP = 18;

function onClick() {
    LSUi.show(uiTree());
}

function onTick() {
    Table.onTick();
    Cards.onTick();
    Chips.onTick();
    Host.tick();
    Judge.tick();
    // 轮次离开自己时清掉“已提交”，否则过牌后再轮到会一直卡在等待。
    const view = Table.view();
    if (view.state) Sent.waiting(view, Game.read(view.state));
    Auto.tick();
}

function onMessage(member, params) {
    Table.onMessage(member, params);
    Cards.onMessage(member, params);
}

function onPlayerLeave(member) {
    Table.onPlayerLeave(member);
}

function onUi(id) {
    const handled = TableUi.handle(id);
    if (handled === "close") {
        LSUi.close("ddz");
        return;
    }
    if (handled !== false) return;
    if (id === "clear") {
        LSPlayer.setLocal("sel", "");
        return;
    }
    if (id && id.indexOf("h") === 0) {
        Hand.toggle(Number(id.slice(1)));
        return;
    }
    Act.click(id);
}

function uiTree() {
    return Ui.tree();
}

const Rules = {
    ranks: ["3", "4", "5", "6", "7", "8", "9", "10", "J", "Q", "K", "A", "2"],
    suits: ["♠", "♥", "♣", "♦"],
    deck() {
        const out = [];
        for (let r = 0; r < this.ranks.length; r++) {
            for (let s = 0; s < this.suits.length; s++) out.push(this.ranks[r] + this.suits[s]);
        }
        out.push("小王", "大王");
        return out;
    },
    rank(card) {
        if (card === "小王") return 16;
        if (card === "大王") return 17;
        const suit = card.charAt(card.length - 1);
        const text = card.slice(0, card.length - 1);
        const at = this.ranks.indexOf(text);
        if (at < 0 || this.suits.indexOf(suit) < 0) return 0;
        return at + 3;
    },
    red(card) {
        return card === "大王" || card.indexOf("♥") >= 0 || card.indexOf("♦") >= 0;
    },
    label(card) {
        if (card === "大王") return "大\n王";
        if (card === "小王") return "小\n王";
        return card.slice(0, card.length - 1) + "\n" + card.charAt(card.length - 1);
    },
    // 牌面类名。手牌、底牌、上一手共用，保证三处长相一致。
    look(card) {
        if (!card) return "card back";
        return "card face " + (this.red(card) ? "red" : "blk");
    },
    sort(cards) {
        return cards.slice().sort((a, b) => this.rank(b) - this.rank(a) || (a < b ? -1 : a > b ? 1 : 0));
    },
    counts(cards) {
        const map = {};
        for (let i = 0; i < cards.length; i++) {
            const rank = this.rank(cards[i]);
            if (!rank) return null;
            map[rank] = (map[rank] || 0) + 1;
        }
        return map;
    },
    keys(map) {
        return Object.keys(map).map(Number).sort((a, b) => a - b);
    },
    run(ranks, need) {
        if (ranks.length < need) return false;
        for (let i = 0; i < ranks.length; i++) {
            if (ranks[i] < 3 || ranks[i] > 14) return false;
            if (i && ranks[i] !== ranks[i - 1] + 1) return false;
        }
        return true;
    },
    parse(cards) {
        if (!cards || !cards.length || cards.length > 20) return null;
        const seen = {};
        for (let i = 0; i < cards.length; i++) {
            if (seen[cards[i]] || !this.rank(cards[i])) return null;
            seen[cards[i]] = 1;
        }
        const map = this.counts(cards);
        if (!map) return null;
        const ranks = this.keys(map);
        const n = cards.length;
        if (n === 2 && map[16] === 1 && map[17] === 1) return { t: "rocket", k: 17, n: 2 };
        if (n === 4 && ranks.length === 1) return { t: "bomb", k: ranks[0], n: 4 };
        if (n === 1) return { t: "single", k: ranks[0], n: 1 };
        if (n === 2 && ranks.length === 1) return { t: "pair", k: ranks[0], n: 2 };
        if (n === 3 && ranks.length === 1) return { t: "triple", k: ranks[0], n: 3 };
        if (n === 4 && ranks.length === 2) {
            const three = ranks.filter((rank) => map[rank] === 3)[0];
            if (three) return { t: "triple1", k: three, n: 4 };
        }
        if (n === 5 && ranks.length === 2 && ranks.every((rank) => map[rank] === 3 || map[rank] === 2)) {
            const three = ranks.filter((rank) => map[rank] === 3)[0];
            if (three) return { t: "triple2", k: three, n: 5 };
        }
        if (n >= 5 && ranks.length === n && ranks.every((rank) => map[rank] === 1) && this.run(ranks, 5)) {
            return { t: "straight", k: ranks[ranks.length - 1], n: n };
        }
        if (n >= 6 && n % 2 === 0 && ranks.length === n / 2 && ranks.every((rank) => map[rank] === 2) && this.run(ranks, 3)) {
            return { t: "pairs", k: ranks[ranks.length - 1], n: n };
        }
        const plane = this.plane(map, ranks, n);
        if (plane) return plane;
        if (n === 6) {
            const four = ranks.filter((rank) => map[rank] === 4)[0];
            if (four) return { t: "four2", k: four, n: 6 };
        }
        if (n === 8) {
            const four = ranks.filter((rank) => map[rank] === 4)[0];
            const pairs = ranks.filter((rank) => rank !== four && map[rank] === 2);
            if (four && pairs.length === 2 && ranks.length === 3) return { t: "four4", k: four, n: 8 };
        }
        return null;
    },
    plane(map, ranks, n) {
        const triples = ranks.filter((rank) => map[rank] >= 3 && rank <= 14);
        for (let len = triples.length; len >= 2; len--) {
            for (let start = 0; start + len <= triples.length; start++) {
                const body = triples.slice(start, start + len);
                if (!this.run(body, 2)) continue;
                const left = {};
                for (let i = 0; i < ranks.length; i++) left[ranks[i]] = map[ranks[i]];
                for (let i = 0; i < body.length; i++) left[body[i]] -= 3;
                const rest = this.keys(left).filter((rank) => left[rank] > 0);
                let cards = 0;
                for (let i = 0; i < rest.length; i++) cards += left[rest[i]];
                const key = body[body.length - 1];
                if (cards === 0 && n === len * 3) return { t: "plane", k: key, n: n };
                if (cards === len && n === len * 4) return { t: "plane1", k: key, n: n };
                if (cards === len * 2 && n === len * 5 && rest.every((rank) => left[rank] === 2)) {
                    return { t: "plane2", k: key, n: n };
                }
            }
        }
        return null;
    },
    beats(next, last) {
        if (!next) return false;
        if (!last) return true;
        if (next.t === "rocket") return true;
        if (last.t === "rocket") return false;
        if (next.t === "bomb" && last.t !== "bomb") return true;
        if (next.t === "bomb" && last.t === "bomb") return next.k > last.k;
        if (last.t === "bomb") return false;
        return next.t === last.t && next.n === last.n && next.k > last.k;
    },
    name(kind) {
        const names = {
            rocket: "火箭", bomb: "炸弹", single: "单张", pair: "对子", triple: "三张",
            triple1: "三带一", triple2: "三带二", straight: "顺子", pairs: "连对",
            plane: "飞机", plane1: "飞机带单", plane2: "飞机带对", four2: "四带二", four4: "四带两对",
        };
        return names[kind] || "";
    },
};

const Game = {
    empty() {
        return { ph: "deal", first: 0, cand: 0, asked: 0, robbed: 0, asks: {}, lord: 0, mul: 1, cnt: {}, last: null, passes: 0, plays: {}, bombs: 0, ps: [], tries: 0, log: "", score: null, tag: "" };
    },
    read(state) {
        const base = this.empty();
        if (!state || typeof state !== "object") return base;
        const next = this.empty();
        next.ph = String(state.ph || "deal");
        next.first = Number(state.first) || 0;
        next.cand = Number(state.cand) || 0;
        next.asked = Number(state.asked) || 0;
        next.robbed = Number(state.robbed) || 0;
        next.lord = Number(state.lord) || 0;
        next.mul = Math.max(1, Number(state.mul) || 1);
        next.passes = Number(state.passes) || 0;
        next.bombs = Number(state.bombs) || 0;
        next.tries = Number(state.tries) || 0;
        next.log = String(state.log || "").slice(0, 80);
        next.tag = String(state.tag || "").slice(0, 16);
        next.score = state.score && typeof state.score === "object" ? this.nums(state.score) : null;
        next.ps = Array.isArray(state.ps) ? state.ps.map(Number) : [];
        next.cnt = this.nums(state.cnt);
        next.plays = this.nums(state.plays);
        next.asks = this.nums(state.asks);
        if (state.last && typeof state.last === "object") {
            next.last = {
                m: Number(state.last.m) || 0,
                c: Array.isArray(state.last.c) ? state.last.c.map(String).slice(0, 20) : [],
                t: String(state.last.t || ""),
                k: Number(state.last.k) || 0,
                n: Number(state.last.n) || 0,
            };
        }
        return next;
    },
    nums(value) {
        const out = {};
        if (!value || typeof value !== "object") return out;
        for (const key in value) out[key] = Number(value[key]) || 0;
        return out;
    },
    begin(state, players) {
        const next = this.read(state);
        next.ps = players.slice();
        next.first = players[Rand.int(players.length)] || players[0];
        for (let i = 0; i < players.length; i++) {
            next.cnt[players[i]] = 17;
            next.plays[players[i]] = 0;
        }
        return { ok: true, state: next, phase: "deal", next: 0 };
    },
    after(players, member) {
        const at = players.indexOf(member);
        if (at < 0) return players[0] || 0;
        return players[(at + 1) % players.length];
    },
    play(state, member, action, info) {
        const next = this.read(state);
        next.tries = 0;
        const act = action && typeof action === "object" ? action : {};
        if (next.ph === "bid") return this.bid(next, member, act, info);
        if (next.ph === "rob") return this.rob(next, member, act, info);
        if (next.ph === "play") return this.turn(next, member, act, info);
        return { ok: false };
    },
    bid(state, member, act, info) {
        if (act.bid !== 0 && act.bid !== 1) return { ok: false };
        state.asked += 1;
        if (act.bid === 1) {
            state.cand = member;
            state.lord = 0;
            state.robbed = 0;
            state.asks = {};
            state.ph = "rob";
            return { ok: true, state: state, phase: "rob", next: this.after(info.players, member) };
        }
        if (state.asked >= 3) return { ok: true, state: state, result: { winners: [], reason: "流局" } };
        return { ok: true, state: state, next: this.after(info.players, member) };
    },
    // 候选人之后的两人各问一次。有人抢过时，候选人最后还有一次反抢。
    rob(state, member, act, info) {
        if (act.rob !== 0 && act.rob !== 1) return { ok: false };
        if (state.asks[member]) return { ok: false };
        state.asks[member] = 1;
        if (act.rob === 1) {
            state.mul *= 2;
            state.lord = member;
            state.robbed += 1;
        }
        return this.robNext(state, member, info);
    },
    // 从“谁还没被问过”算下一个人。超时时轮到的人可能已经答过，这里能自己纠回来。
    robNext(state, member, info) {
        const order = info.players;
        const cand = state.cand;
        const one = this.after(order, cand);
        const two = this.after(order, one);
        if (member !== cand && !state.asks[one]) return { ok: true, state: state, next: one };
        if (member !== cand && !state.asks[two]) return { ok: true, state: state, next: two };
        if (state.robbed && !state.asks[cand]) return { ok: true, state: state, next: cand };
        return this.crown(state, state.lord || cand);
    },
    crown(state, lord) {
        state.lord = lord;
        state.ph = "rest";
        state.cnt[lord] = 20;
        // 底牌在发牌人手里。桌主若不是发牌人，这里发不出去，由发牌人在 Judge.tick 里发。
        Cards.giveRest(lord);
        return { ok: true, state: state, phase: "rest", next: 0 };
    },
    turn(state, member, act, info) {
        const lead = !state.last || state.passes >= 2 || state.last.m === member;
        if (act.pass) {
            if (lead) return { ok: false };
            state.passes += 1;
            if (state.passes >= 2) {
                const leader = state.last.m;
                state.passes = 0;
                state.last = null;
                return { ok: true, state: state, next: leader };
            }
            return { ok: true, state: state, next: this.after(info.players, member) };
        }
        const cards = Array.isArray(act.c) ? act.c.map(String) : [];
        const shape = Rules.parse(cards);
        if (!shape) return { ok: false };
        if ((state.cnt[member] || 0) < cards.length) return { ok: false };
        if (!lead && !Rules.beats(shape, state.last)) return { ok: false };
        state.cnt[member] = (state.cnt[member] || 0) - cards.length;
        state.plays[member] = (state.plays[member] || 0) + 1;
        state.passes = 0;
        state.last = { m: member, c: cards, t: shape.t, k: shape.k, n: shape.n };
        if (shape.t === "bomb" || shape.t === "rocket") {
            state.bombs += 1;
            state.mul *= 2;
        }
        if (state.cnt[member] <= 0) return this.finish(state, member);
        return { ok: true, state: state, next: this.after(info.players, member) };
    },
    finish(state, member) {
        const lord = state.lord;
        const farmers = state.ps.filter((id) => id !== lord);
        const lordWin = member === lord;
        let mul = state.mul;
        let tag = lordWin ? "地主胜" : "农民胜";
        if (lordWin && farmers.every((id) => !(state.plays[id] > 0))) {
            mul *= 2;
            tag = "春天";
        }
        if (!lordWin && (state.plays[lord] || 0) <= 1) {
            mul *= 2;
            tag = "反春";
        }
        state.mul = mul;
        const unit = baseScore * mul;
        const delta = {};
        for (let i = 0; i < farmers.length; i++) delta[farmers[i]] = lordWin ? -unit : unit;
        delta[lord] = lordWin ? unit * 2 : -unit * 2;
        const paid = Chips.pay(delta);
        state.log = tag + " · 倍数 " + mul + (paid ? "" : " · 筹码不足，只记分");
        // 结算存进局面，结束画面据此列名次和加减分。筹码查的是当前值，重开就没了。
        state.score = {};
        for (let i = 0; i < state.ps.length; i++) state.score[state.ps[i]] = delta[state.ps[i]] || 0;
        state.tag = tag;
        const winners = lordWin ? [lord] : farmers;
        return { ok: true, state: state, result: { winners: winners, reason: state.log } };
    },
    // 公屏播报，由桌主在局面写定后调一次。流局没有赢家，只说一句。
    say(game) {
        const state = this.read(game.g);
        const winners = Array.isArray(game.w) ? game.w : [];
        if (!winners.length) return "斗地主流局 · " + (state.log || "");
        const names = winners.map((id) => Room.nameOf(id)).join("和");
        const side = winners.indexOf(state.lord) >= 0 ? "地主" : "农民";
        return "斗地主中 " + side + " " + names + " 获胜 · " + state.tag + " · 倍数 " + state.mul;
    },
    // 超时一律把轮次交给下一个人。停在原地会让倒计时反复重开，整局卡住。
    timeout(state, member, info) {
        const next = this.read(state);
        next.tries += 1;
        if (next.tries >= 9) {
            next.log = "无人行动，本局作废";
            return { ok: true, state: next, result: { winners: [], reason: next.log } };
        }
        if (next.ph === "bid") return this.bid(next, member, { bid: 0 }, info);
        if (next.ph === "rob") {
            if (next.asks[member]) return this.robNext(next, member, info);
            return this.rob(next, member, { rob: 0 }, info);
        }
        if (next.ph === "play") return this.skip(next, member, info);
        return { ok: true, state: next, next: this.after(info.players, member) };
    },
    // 首引的人超时：这一手没人出，换下一家首引，避免整局停住。
    skip(state, member, info) {
        const lead = !state.last || state.passes >= 2 || state.last.m === member;
        if (!lead) return this.turn(state, member, { pass: 1 }, info);
        state.passes = 0;
        state.last = null;
        return { ok: true, state: state, next: this.after(info.players, member) };
    },
};

// 发牌人是本局唯一能看见全部手牌的人。底牌也由他发出去。
const Judge = {
    tick() {
        if (Table.dealer() !== Room.me()) return;
        const view = Table.view();
        if (view.stage !== "p" || !view.state) return;
        const state = Game.read(view.state);
        if (state.ph === "rest" && state.lord) Cards.giveRest(state.lord);
    },
};

const Host = {
    tick() {
        if (!Table.isHost()) return;
        const view = Table.view();
        if (view.stage !== "p" || !view.state) return;
        const state = Game.read(view.state);
        if (state.ph === "deal") {
            Cards.deal({ deck: Rules.deck(), hands: 17, rest: 3 });
            // host 模式下客人收到牌后不会把自己的 ok 标成 1，所以用公开张数判断发完。
            if (view.seats.length === 3 && view.seats.every((seat) => Cards.count(seat.member) === 17)) {
                const next = Game.read(state);
                next.ph = "bid";
                Table.advance({ ok: true, state: next, phase: "bid", next: next.first });
            }
            return;
        }
        if (state.ph === "rest" && Cards.restShown().length === 3 && Cards.count(state.lord) === 20) {
            const next = Game.read(state);
            next.ph = "play";
            Table.advance({ ok: true, state: next, phase: "play", next: next.lord });
            return;
        }
        const cheat = Cards.cheat();
        if (cheat) this.caught(state, cheat);
    },
    caught(state, cheat) {
        const seats = state.ps;
        if (seats.indexOf(cheat) < 0) {
            Table.advance({ ok: true, state: state, result: { winners: [], reason: "发牌失败" } });
            return;
        }
        const lord = state.lord;
        const winners = cheat === lord ? seats.filter((id) => id !== lord) : [lord || seats[0]];
        Table.advance({ ok: true, state: state, result: { winners: winners, reason: Room.nameOf(cheat) + " 出牌作弊" } });
    },
};

const Hand = {
    cards() {
        return Rules.sort(Cards.mine());
    },
    selected() {
        const text = LSPlayer.getLocal("sel");
        return typeof text === "string" && text ? text.split(",") : [];
    },
    save(list) {
        LSPlayer.setLocal("sel", list.join(","));
    },
    toggle(index) {
        const card = this.cards()[index];
        if (!card) return;
        const list = this.selected();
        const at = list.indexOf(card);
        if (at >= 0) list.splice(at, 1);
        else list.push(card);
        this.save(list);
    },
    picked() {
        const have = {};
        const cards = Cards.mine();
        for (let i = 0; i < cards.length; i++) have[cards[i]] = 1;
        return this.selected().filter((card) => have[card]);
    },
};

// 报给桌主到看见新局面要走一个来回，好几帧。期间先在本地记一笔，
// 按钮立刻收起、提示改成“已提交”，不用干等回包。
const Sent = {
    sig(view, state) {
        if (!view || !state) return "";
        const me = Room.me();
        const last = state.last ? state.last.m + ":" + state.last.n + ":" + state.last.k : "";
        return [view.n, state.ph, view.turn, state.asked, state.passes, state.plays[me] || 0, state.cnt[me] || 0, state.tries || 0, last].join(":");
    },
    mark(view, state) {
        LSPlayer.setLocal("sent", { s: this.sig(view, state), at: LSEvent.time });
    },
    clear() {
        LSPlayer.deleteLocal("sent");
    },
    /**
     * 还在等回包。轮次离开自己、局面变了、或等太久，都放开。
     * 只比对签名会卡住：过牌不改张数，轮回来时签名可能和上次过牌前一样。
     * 桌主拒收时局面也不变，所以超过几秒也要放开，让人重试。
     */
    waiting(view, state) {
        const box = LSPlayer.getLocal("sent");
        if (!box) return false;
        const sig = typeof box === "string" ? box : box.s;
        const at = typeof box === "object" ? Number(box.at) || 0 : 0;
        if (!view || !view.canAct || !sig || sig !== this.sig(view, state)) {
            this.clear();
            return false;
        }
        if (at && LSEvent.time - at > 4000) {
            this.clear();
            return false;
        }
        return true;
    },
};

const Act = {
    click(id) {
        const acts = { bid: { bid: 1 }, nobid: { bid: 0 }, rob: { rob: 1 }, norob: { rob: 0 }, pass: { pass: 1 } };
        if (id === "play") {
            this.play(Hand.picked());
            return;
        }
        if (!acts[id]) return;
        const view = Table.view();
        if (!view.canAct || !Cards.ready()) return;
        const state = Game.read(view.state);
        if (Sent.waiting(view, state)) return;
        Sent.mark(view, state);
        Table.act(acts[id]);
    },
    why(view, cards) {
        const state = Game.read(view.state);
        if (state.ph !== "play") return "现在不能出牌";
        if (Cards.mine().length < (state.cnt[Room.me()] || 0)) return "底牌还没到手";
        if (!cards.length) return "先选牌";
        const shape = Rules.parse(cards);
        if (!shape) return "不是合法牌型";
        const lead = !state.last || state.passes >= 2 || state.last.m === Room.me();
        if (!lead && !Rules.beats(shape, state.last)) return "压不过上一手";
        if (!Cards.canPlay(cards)) return "手里没有这些牌";
        return "";
    },
    play(cards) {
        const view = Table.view();
        if (this.why(view, cards)) return;
        const state = Game.read(view.state);
        if (Sent.waiting(view, state)) return;
        Sent.mark(view, state);
        // 先报给桌主推进回合。发牌人随后按自己手里的全副牌核对这些牌是不是真在出牌人手里。
        if (Table.act({ c: cards })) return;
        if (!Cards.play(cards)) return;
        Hand.save([]);
    },
};

const Auto = {
    tick() {
        const view = Table.view();
        if (!view.canAct || !view.state || view.state.ph !== "play" || !Cards.ready()) return;
        if (Sent.waiting(view, Game.read(view.state))) return;
        if (view.left > 2500) return;
        const state = Game.read(view.state);
        // 每人每手只自动一次。张数会随出牌变化，用它分辨是不是同一手。
        const turn = view.n + ":" + state.plays[Room.me()] + ":" + (state.cnt[Room.me()] || 0) + ":" + state.passes + ":" + state.tries;
        if (!Gate.pass("auto", turn)) return;
        const lead = !state.last || state.passes >= 2 || state.last.m === Room.me();
        if (!lead) {
            Table.act({ pass: 1 });
            return;
        }
        const cards = Hand.cards();
        if (cards.length) Act.play([cards[cards.length - 1]]);
    },
};

const Ui = {
    tree() {
        const view = Table.view();
        const state = view.state ? Game.read(view.state) : null;
        return {
            type: "panel",
            key: "ddz",
            title: title,
            x: 0.03, y: 0.04, w: 0.94, h: 0.9,
            css: CARD_CSS,
            children: [{
                type: "grid",
                tracks: "168px minmax(0,1fr)",
                gap: 10,
                grow: 1,
                children: [this.side(view), this.main(view, state)],
            }],
        };
    },
    side(view) {
        return {
            type: "col",
            gap: 6,
            children: [
                { type: "text", text: "对局" },
                TableUi.list(view),
                { type: "button", id: "create", label: "创建", hidden: !view.canCreate },
            ],
        };
    },
    main(view, state) {
        const playing = view.stage === "p" && state;
        return {
            type: "col",
            gap: 6,
            grow: 1,
            children: [
                TableUi.status(this.status(view, state)),
                this.seats(view, state),
                this.board(view, state),
                this.kitty(view, state),
                this.last(state),
                this.prompt(view, state),
                this.hand(view),
                this.actions(view, state),
                TableUi.buttons(view),
            ],
        };
    },
    status(view, state) {
        if (!view.state && !view.seats.length) return "点左侧对局观看，或创建一桌";
        if (view.stage === "w") return "三人准备后开始";
        if (view.stage === "e") return view.reason || "本局结束";
        if (!state) return "";
        if (state.ph === "deal") return "正在发牌 " + Math.round(Cards.progress() * 100) + "%";
        if (state.ph === "bid") return "叫地主 · 轮到 " + Room.nameOf(view.turn);
        if (state.ph === "rob") return "抢地主 · 倍数 " + state.mul + " · 轮到 " + Room.nameOf(view.turn);
        if (state.ph === "rest") return "正在亮底牌";
        const lead = !state.last || state.passes >= 2;
        return (lead ? "首引 " : "跟牌 ") + this.who(state, view.turn) + " · 倍数 " + state.mul + " · " + Math.ceil(view.left / 1000) + " 秒";
    },
    // 出牌阶段标明这一手是地主还是农民。
    who(state, member) {
        const name = Room.nameOf(member);
        if (!state || !state.lord || !member) return name;
        return name + "（" + (member === state.lord ? "地主" : "农民") + "）";
    },
    seats(view, state) {
        const cells = [];
        for (let i = 0; i < 3; i++) {
            const seat = view.seats[i];
            let text = "空位";
            if (seat && view.stage !== "p") {
                text = seat.name + " · " + Chips.of(seat.member) + " · " + (seat.ready ? "已准备" : "未准备");
            } else if (seat) {
                const role = state && state.lord ? (seat.member === state.lord ? "地主" : "农民") : "";
                const left = state ? (state.cnt[seat.member] || 0) : 0;
                text = seat.name + (role ? " · " + role : "") + " · " + left + " 张 · " + Chips.of(seat.member);
                if (view.turn === seat.member) text = "▶ " + text;
            }
            cells.push({ type: "text", text: text, color: seat && view.stage === "p" && view.turn === seat.member ? "#e7b15a" : "" });
        }
        return { type: "row", gap: 8, wrap: true, children: cells };
    },
    // 结束后让位给结算表，不要立刻翻回底牌。
    kitty(view, state) {
        const shown = Cards.restShown();
        const kids = [{ type: "text", text: "底牌" }];
        for (let i = 0; i < 3; i++) kids.push(this.mini(shown[i] || ""));
        const off = !state || view.stage === "e" || state.ph === "deal" || state.ph === "bid" || state.ph === "rob";
        return { type: "row", gap: 4, place: "center", children: kids, hidden: off };
    },
    // 结束画面：按本局得分排名次，列出加减分。
    board(view, state) {
        const score = state && state.score ? state.score : null;
        const rows = [];
        const order = score ? Object.keys(score).map(Number) : [];
        order.sort((a, b) => (score[b] || 0) - (score[a] || 0));
        rows.push({ type: "text", text: state && state.tag ? "本局结算 · " + state.tag + " · 倍数 " + state.mul : "本局结算" });
        for (let i = 0; i < 3; i++) {
            const id = order[i];
            const delta = id ? (score[id] || 0) : 0;
            const role = id && state && id === state.lord ? "地主" : "农民";
            const win = view.winners.indexOf(id) >= 0;
            const text = id
                ? (i + 1) + ". " + Room.nameOf(id) + " · " + role + " · " + (delta >= 0 ? "+" : "") + delta + " · 共 " + Chips.of(id)
                : "";
            rows.push({ type: "text", text: text, color: win ? "#e7b15a" : "", hidden: !id });
        }
        return { type: "col", gap: 4, children: rows, hidden: !(view.stage === "e" && score) };
    },
    last(state) {
        const cards = state && state.last ? Rules.sort(state.last.c) : [];
        const kids = [{ type: "text", text: state && state.last ? Room.nameOf(state.last.m) + " · " + Rules.name(state.last.t) : "上一手" }];
        for (let i = 0; i < 20; i++) {
            const node = this.mini(cards[i] || "");
            node.hidden = !cards[i];
            kids.push(node);
        }
        return { type: "row", gap: 3, wrap: true, place: "center", children: kids, hidden: !state || state.ph !== "play" };
    },
    // text 节点的文字本来就从顶上排，不用像按钮那样压内边距。
    mini(card) {
        return { type: "text", text: card ? Rules.label(card) : "🂠", css: Rules.look(card), wide: 26, high: 50, fontSize: 16 };
    },
    // 轮到自己时在手牌上方提示，带上剩余秒数。报出去还没收到回包时改成等待。
    prompt(view, state) {
        const ph = state ? state.ph : "";
        const ask = { bid: "请叫地主", rob: "请抢地主", play: "请出牌" };
        if (!(view.canAct && Cards.ready()) || !ask[ph]) {
            return { type: "text", text: "", align: "center", hidden: true };
        }
        const sent = Sent.waiting(view, state);
        const text = sent ? "已提交，等待其他玩家" : ask[ph] + " · " + Math.ceil(view.left / 1000) + " 秒";
        return { type: "text", text: text, color: sent ? "#9a958c" : "#e7b15a", align: "center" };
    },
    hand(view) {
        const cards = Hand.cards();
        const picked = Hand.picked();
        const kids = [];
        for (let i = 0; i < 20; i++) kids.push(this.slot(view, cards[i], picked.indexOf(cards[i]) >= 0, i));
        return { type: "row", gap: 0, wrap: true, place: "end", children: kids, hidden: view.stage === "e" };
    },
    // 槽位比牌高出一格。没选中的牌贴着槽位底，选中的提到顶上，空出下面那格。
    // 槽位比牌窄，相邻的牌就压住前一张的右边，像手里叠着的一叠。
    slot(view, card, on, index) {
        const button = {
            type: "button",
            id: "h" + index,
            label: card ? Rules.label(card) : "",
            css: Rules.look(card) + " hand" + (on ? " on" : ""),
            wide: CARD_W,
            high: CARD_H,
            fontSize: 17,
            disabled: view.stage !== "p",
        };
        return {
            type: "col",
            gap: 0,
            grow: 0,
            wide: CARD_STEP,
            high: CARD_H + CARD_LIFT,
            pack: on ? "start" : "end",
            place: "start",
            hidden: !card,
            // 外层也要写 disabled：宿主会按外层的值去设里面那颗按钮。
            disabled: view.stage !== "p",
            children: [button],
        };
    },
    actions(view, state) {
        // 报出去还没收到回包时先收起按钮，点一下就有反馈，不用等一个来回。
        const mine = view.canAct && Cards.ready() && !Sent.waiting(view, state);
        const ph = state ? state.ph : "";
        const cards = Hand.picked();
        const blocked = Boolean(Act.why(view, cards));
        return {
            type: "row",
            gap: 6,
            wrap: true,
            children: [
                { type: "button", id: "bid", label: "叫地主", hidden: !(mine && ph === "bid") },
                { type: "button", id: "nobid", label: "不叫", hidden: !(mine && ph === "bid") },
                { type: "button", id: "rob", label: "抢地主", hidden: !(mine && ph === "rob") },
                { type: "button", id: "norob", label: "不抢", hidden: !(mine && ph === "rob") },
                { type: "button", id: "play", label: "出牌", hidden: !(mine && ph === "play" && !blocked) },
                { type: "button", id: "pass", label: "不出", hidden: !(mine && ph === "play" && state && state.last && state.passes < 2 && state.last.m !== Room.me()) },
                { type: "button", id: "clear", label: "重选", hidden: !(ph === "play" && cards.length) },
            ],
        };
    },
};

Cards.define({ secret: "host" });
Chips.define({ start: 1000 });
Table.define({
    key: "ddz",
    title: function () { return title; },
    seats: { min: 3, max: 3 },
    dealer: function (players) { return players[Rand.int(players.length)] || players[0] || 0; },
    empty: function () { return Game.empty(); },
    read: function (state) { return Game.read(state); },
    begin: function (state, players) { return Game.begin(state, players); },
    play: function (state, member, action, info) { return Game.play(state, member, action, info); },
    timeout: function (state, member, info) { return Game.timeout(state, member, info); },
    sayEnd: function (game) { return Game.say(game); },
    turnMs: function (state) {
        const ph = state && state.ph;
        return ph === "bid" || ph === "rob" || ph === "play" ? turnSeconds * 1000 : 0;
    },
    leave: function (state) {
        return { ok: true, state: state, result: { winners: [], reason: "有人离开" } };
    },
});
