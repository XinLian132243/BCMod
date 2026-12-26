let title = "井字棋"; // @param 标题

// 换游戏时先改这两块：
// Logic    规则：开局状态、读档、落子、胜负
// Content  内容：名称、棋盘怎么画、按钮对应哪一步操作
// 后面的 Room / Store / Lobby / Match / Ui 是双人对局框架，一般不用改。
// 脚本不能 import。宿主只调用下面的入口函数。
// 点中实体直接开局，不走菜单。

function onClick() {
    Ui.open();
}

function onTick() {
    Store.dropForeign();
    Match.hostTick();
    Match.guestTick();
    Lobby.watchTick();
}

function onMessage(member, params) {
    if (LSEvent.node !== LSEvent.entity) return;   // 只收本节点发出的消息
    if (!params || typeof params !== "object") return;
    const mine = Store.mine();
    if (!mine || !Store.sameRoom(mine)) return;
    if (mine.r === "g" && params.k === "x" && member === mine.h) {
        Store.clear();
        return;
    }
    if (mine.r !== "h") return;
    if (params.k === "m") Match.apply(member, params.i);
    if (params.k === "e" && (member === mine.g || member === Room.me())) Match.clear(false);
    if (params.k === "n" && member === mine.g) Match.restart();
}

function onUi(id) {
    if (id === "leave" || id === "close") return Ui.close();
    if (id === "create") return Match.create();
    if (id.indexOf("list") === 0) return Lobby.select(Number(id.slice(4)));
    if (id === "join") return Lobby.join();
    if (id === "ready") return Match.ready();
    if (id === "restart") return Match.requestRestart();
    if (id === "finish") return Match.finish();
    const action = Content.actionOf(id);
    if (action != null) Match.play(action);
}

function uiTree() {
    return Ui.tree();
}

// 游戏逻辑：只处理棋盘和胜负。框架把当前对局和操作交给这里。
const Logic = {
    empty() {
        return { b: [0, 0, 0, 0, 0, 0, 0, 0, 0] };
    },
    read(game) {
        const board = this.empty().b;
        const value = game && game.b;
        if (value && typeof value.length === "number") {
            for (let i = 0; i < 9; i++) board[i] = value[i] === 1 || value[i] === 2 ? value[i] : 0;
        }
        return { b: board };
    },
    mark(game, index) {
        return this.read(game).b[index] || 0;
    },
    line(board, a, b, c) {
        const mark = board[a];
        return mark && mark === board[b] && mark === board[c] ? mark : 0;
    },
    winner(board) {
        return this.line(board, 0, 1, 2)
            || this.line(board, 3, 4, 5)
            || this.line(board, 6, 7, 8)
            || this.line(board, 0, 3, 6)
            || this.line(board, 1, 4, 7)
            || this.line(board, 2, 5, 8)
            || this.line(board, 0, 4, 8)
            || this.line(board, 2, 4, 6);
    },
    full(board) {
        for (let i = 0; i < 9; i++) {
            if (!board[i]) return false;
        }
        return true;
    },
    play(game, member, host, action) {
        const board = this.read(game).b;
        const cell = Number(action);
        if (!(cell >= 0 && cell <= 8) || board[cell]) return { ok: false };
        board[cell] = member === host ? 1 : 2;
        const state = { b: board };
        if (this.winner(board)) return { ok: true, state: state, result: { e: "win", w: member } };
        if (this.full(board)) return { ok: true, state: state, result: { e: "draw", w: -1 } };
        return { ok: true, state: state, result: null };
    },
};

// 游戏内容：名称、提示、棋盘界面。换展示或换规则时改这里。
const Content = {
    key: "ttt",
    name() {
        return title;
    },
    watchBlocked: "观战中不能落子",
    actionOf(id) {
        if (!id || id.indexOf("cell") !== 0) return null;
        return Number(id.slice(4));
    },
    cellLabel(game, index) {
        const mark = Logic.mark(game, index);
        if (mark === 1) return "X";
        if (mark === 2) return "O";
        return "·";
    },
    cellLook(game, index) {
        const mark = Logic.mark(game, index);
        if (mark === 1) return { color: "#e7b15a", background: "#2a2114", fontSize: 32 };
        if (mark === 2) return { color: "#7ee0d6", background: "#142422", fontSize: 32 };
        return { color: "#ece8e1", background: "#101014", fontSize: 32 };
    },
    board(game) {
        const cells = [];
        for (let index = 0; index < 9; index++) {
            const look = this.cellLook(game, index);
            cells.push({
                type: "button",
                id: "cell" + index,
                label: this.cellLabel(game, index),
                color: look.color,
                background: look.background,
                fontSize: look.fontSize,
                high: 92,
            });
        }
        return { type: "grid", cols: 3, gap: 8, children: cells };
    },
};

// 房间：当前玩家、房间名、在线、掉线等待、公屏和专用消息。
const Room = {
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
    online(member) {
        return LSCharacter.online(member);
    },
    waiting(member) {
        return !LSCharacter.online(member) || !LSCharacter.dataReady(member);
    },
    say(text) {
        LSChatRoom.sendAction(text);
    },
    tell(member, params) {
        if (member) LSChatRoom.sendMessage(member, params);
    },
};

// 存档：房主写权威对局，客人写自己的准备和缓存。游戏字段由 Logic.read 提供。
const Store = {
    asGame(value) {
        return value && typeof value === "object" ? value : null;
    },
    mine() {
        return this.asGame(LSPlayer.getData(Content.key));
    },
    save(next) {
        LSPlayer.setData(Content.key, next);
    },
    clear() {
        LSPlayer.deleteData(Content.key);
    },
    sameRoom(game) {
        if (!game) return false;
        const room = Room.id();
        if (!room) return true;
        return game.rm === room;
    },
    hostOf(member) {
        const game = this.asGame(LSCharacter.getData(member, Content.key));
        return game && game.r === "h" && this.sameRoom(game) ? game : null;
    },
    guestOf(member, host) {
        const game = this.asGame(LSCharacter.getData(member, Content.key));
        return game && game.r === "g" && game.h === host && this.sameRoom(game) ? game : null;
    },
    listedAsGuest(member) {
        const people = LSCharacter.list();
        for (let i = 0; i < people.length; i++) {
            const game = this.hostOf(people[i].member);
            if (game && game.g === member && game.s !== "e") return true;
        }
        return false;
    },
    dropForeign() {
        const mine = this.mine();
        if (mine && !this.sameRoom(mine)) this.clear();
    },
    busy() {
        const mine = this.mine();
        if (mine && this.sameRoom(mine) && (mine.r === "h" || mine.r === "g")) return true;
        return this.listedAsGuest(Room.me());
    },
    watch() {
        const value = LSPlayer.getLocal("watch");
        return typeof value === "number" ? value : 0;
    },
    setWatch(host) {
        LSPlayer.setLocal("watch", host);
    },
    clearWatch() {
        LSPlayer.deleteLocal("watch");
    },
    view() {
        const mine = this.mine();
        if (mine && this.sameRoom(mine)) {
            if (mine.r === "h") return mine;
            if (mine.r === "g") {
                const live = this.hostOf(mine.h);
                if (live) return live;
                return mine.c && typeof mine.c === "object" ? mine.c : null;
            }
        }
        const host = this.watch();
        return host ? this.hostOf(host) : null;
    },
    watching() {
        const mine = this.mine();
        if (mine && this.sameRoom(mine) && (mine.r === "h" || mine.r === "g")) return false;
        return Boolean(this.view());
    },
    pack(game) {
        const packed = {
            r: "h",
            id: game.id || "",
            rm: game.rm || Room.id(),
            h: game.h || 0,
            g: game.g || 0,
            hr: game.hr ? 1 : 0,
            gr: game.gr ? 1 : 0,
            s: game.s || "w",
            t: game.t || 0,
            w: typeof game.w === "number" ? game.w : 0,
            e: game.e || "",
        };
        const play = Logic.read(game);
        for (const key in play) packed[key] = play[key];
        return packed;
    },
    saveHost(game) {
        this.save(this.pack(game));
    },
    saveGuest(host, ready, cache) {
        this.save({
            r: "g",
            id: String(host),
            rm: Room.id(),
            h: host,
            rd: ready ? 1 : 0,
            c: cache,
        });
    },
    fresh(host, guest) {
        const play = Logic.empty();
        const next = {
            id: String(host),
            rm: Room.id(),
            h: host,
            g: guest || 0,
            hr: 0,
            gr: 0,
            s: "w",
            t: host,
            w: 0,
            e: "",
        };
        for (const key in play) next[key] = play[key];
        return next;
    },
};

// 大厅：列出对局、先选再加入、观战目标失效后清掉。
const Lobby = {
    list() {
        const games = [];
        const people = LSCharacter.list();
        for (let i = 0; i < people.length; i++) {
            const person = people[i];
            const game = Store.hostOf(person.member);
            if (!game || game.s === "e") continue;
            games.push({
                host: person.member,
                guest: game.g || 0,
                status: game.s || "w",
                hostName: person.nickname || person.name || String(person.member),
                guestName: game.g ? Room.nameOf(game.g) : "",
            });
            if (games.length >= 4) break;
        }
        return games;
    },
    select(index) {
        if (Store.busy()) return;
        const item = this.list()[index];
        if (!item) return;
        Store.setWatch(item.host);
    },
    join() {
        Store.dropForeign();
        if (Store.busy()) {
            LSUi.toast("你已经在一局里");
            return;
        }
        const host = Store.watch();
        if (!host || host === Room.me()) {
            LSUi.toast("先点左侧选一局");
            return;
        }
        const live = Store.hostOf(host);
        if (!live || live.s !== "w" || live.g) {
            LSUi.toast("这局已经开始或满员");
            return;
        }
        if (Store.mine()) Store.clear();
        Store.saveGuest(host, 0, Store.pack(live));
        Store.clearWatch();
    },
    watchTick() {
        if (Store.busy()) return;
        const host = Store.watch();
        if (!host) return;
        if (Store.hostOf(host)) return;
        if (Room.waiting(host)) return;
        Store.clearWatch();
    },
};

// 对局：创建、准备、自动开始、落子、结束、重开。房主权威，客人只发请求。
const Match = {
    create() {
        Store.dropForeign();
        if (Store.busy()) {
            LSUi.toast("你已经在一局里");
            return;
        }
        if (Store.mine()) Store.clear();
        Store.saveHost(Store.fresh(Room.me(), 0));
        Store.clearWatch();
        Room.say(Room.myName() + " 创建了一场" + Content.name() + "游戏");
    },
    ready() {
        const mine = Store.mine();
        const game = Store.view();
        if (!mine || !game || !Store.sameRoom(mine) || game.s !== "w") return;
        if (mine.r === "h") {
            const next = {
                id: mine.id, rm: mine.rm, h: mine.h, g: mine.g || 0,
                hr: mine.hr ? 0 : 1, gr: mine.gr ? 1 : 0,
                s: "w", t: mine.t, w: 0, e: "",
            };
            const play = Logic.read(mine);
            for (const key in play) next[key] = play[key];
            Store.saveHost(next);
            this.maybeStart();
            return;
        }
        if (mine.r === "g") Store.saveGuest(mine.h, mine.rd ? 0 : 1, mine.c || Store.pack(game));
    },
    maybeStart() {
        const mine = Store.mine();
        if (!mine || mine.r !== "h" || mine.s !== "w" || !Store.sameRoom(mine)) return;
        if (!mine.g || !mine.hr || !mine.gr) return;
        if (Room.waiting(mine.g)) return;
        const next = Store.fresh(mine.h, mine.g);
        next.id = mine.id;
        next.rm = mine.rm;
        next.hr = 1;
        next.gr = 1;
        next.s = "p";
        Store.saveHost(next);
        Room.say(Room.nameOf(mine.h) + " 和 " + Room.nameOf(mine.g) + " 开始了一场" + Content.name() + "游戏");
    },
    play(action) {
        const mine = Store.mine();
        const game = Store.view();
        if (Store.watching()) {
            LSUi.toast(Content.watchBlocked);
            return;
        }
        if (!mine || !game || !Store.sameRoom(mine) || game.s !== "p") return;
        if (Room.waiting(game.h) || (game.g && Room.waiting(game.g))) {
            LSUi.toast("对方掉线，等待重连");
            return;
        }
        if (game.t !== Room.me()) {
            LSUi.toast("还没轮到你");
            return;
        }
        if (mine.r === "h") {
            this.apply(Room.me(), action);
            return;
        }
        if (mine.r === "g") Room.tell(mine.h, { k: "m", i: action });
    },
    apply(member, action) {
        const mine = Store.mine();
        if (!mine || mine.r !== "h" || mine.s !== "p" || !Store.sameRoom(mine)) return;
        if (mine.t !== member) return;
        if (member !== mine.h && member !== mine.g) return;
        const played = Logic.play(mine, member, mine.h, action);
        if (!played.ok) return;
        const next = {
            id: mine.id, rm: mine.rm, h: mine.h, g: mine.g,
            hr: 1, gr: 1, s: "p", t: member === mine.h ? mine.g : mine.h,
            w: 0, e: "",
        };
        for (const key in played.state) next[key] = played.state[key];
        if (played.result) {
            next.s = "e";
            next.w = played.result.w;
            next.e = played.result.e;
            next.t = 0;
            Store.saveHost(next);
            if (played.result.e === "draw") {
                Room.say(Room.nameOf(mine.h) + " 和 " + Room.nameOf(mine.g) + " 的" + Content.name() + "游戏平局");
            } else {
                Room.say(Room.nameOf(mine.h) + " 和 " + Room.nameOf(mine.g) + " 的" + Content.name() + "游戏中 " + Room.nameOf(member) + " 获胜");
            }
            return;
        }
        Store.saveHost(next);
    },
    finish() {
        const mine = Store.mine();
        const game = Store.view();
        if (!mine || !Store.sameRoom(mine)) return;
        if (mine.r === "h") {
            this.clear(true);
            return;
        }
        if (mine.r === "g") {
            if (game && game.s !== "e") Room.say(Room.myName() + " 结束了一场" + Content.name() + "游戏");
            if (Room.online(mine.h)) Room.tell(mine.h, { k: "e" });
            Store.clear();
        }
    },
    clear(announce) {
        const mine = Store.mine();
        if (!mine || mine.r !== "h") return;
        const guest = mine.g || 0;
        if (announce) Room.say(Room.myName() + " 结束了一场" + Content.name() + "游戏");
        if (guest && Room.online(guest)) Room.tell(guest, { k: "x" });
        Store.clear();
    },
    requestRestart() {
        const mine = Store.mine();
        const game = Store.view();
        if (!mine || !game || !Store.sameRoom(mine) || game.s !== "e" || (game.e !== "win" && game.e !== "draw")) return;
        if (mine.r === "h") {
            this.restart();
            return;
        }
        if (mine.r === "g") {
            Room.tell(mine.h, { k: "n" });
            const next = Store.fresh(mine.h, Room.me());
            next.id = mine.id;
            next.rm = mine.rm || Room.id();
            Store.saveGuest(mine.h, 0, Store.pack(next));
        }
    },
    restart() {
        const mine = Store.mine();
        if (!mine || mine.r !== "h" || !mine.g || !Store.sameRoom(mine)) return;
        if (Room.waiting(mine.g) || !Store.guestOf(mine.g, Room.me())) return;
        const next = Store.fresh(mine.h, mine.g);
        next.id = mine.id;
        next.rm = mine.rm;
        Store.saveHost(next);
    },
    hostTick() {
        const mine = Store.mine();
        if (!mine || mine.r !== "h" || !Store.sameRoom(mine)) return;
        let guest = mine.g || 0;
        let guestReady = mine.gr ? 1 : 0;
        let dirty = false;
        if (guest && Room.waiting(guest)) return;
        if (guest && !Store.guestOf(guest, Room.me())) {
            if (mine.s === "e") return;
            if (mine.s === "p") {
                this.clear(true);
                return;
            }
            guest = 0;
            guestReady = 0;
            dirty = true;
        }
        if (mine.s === "w" && !guest) {
            const people = LSCharacter.list();
            for (let i = 0; i < people.length; i++) {
                const person = people[i];
                if (person.member === Room.me()) continue;
                const data = Store.guestOf(person.member, Room.me());
                if (!data) continue;
                guest = person.member;
                guestReady = data.rd ? 1 : 0;
                dirty = true;
                break;
            }
        } else if (guest) {
            const data = Store.guestOf(guest, Room.me());
            if (data) {
                const ready = data.rd ? 1 : 0;
                if (ready !== guestReady && mine.s === "w") {
                    guestReady = ready;
                    dirty = true;
                }
            }
        }
        if (dirty) {
            const next = {
                id: mine.id, rm: mine.rm, h: mine.h, g: guest,
                hr: mine.hr ? 1 : 0, gr: guestReady,
                s: mine.s, t: mine.t, w: mine.w || 0, e: mine.e || "",
            };
            const play = Logic.read(mine);
            for (const key in play) next[key] = play[key];
            Store.saveHost(next);
        }
        this.maybeStart();
    },
    guestTick() {
        const mine = Store.mine();
        if (!mine || mine.r !== "g" || !Store.sameRoom(mine)) return;
        if (Room.waiting(mine.h)) {
            if (!Room.online(mine.h) && mine.c && mine.c.s === "e") Store.clear();
            return;
        }
        const live = Store.hostOf(mine.h);
        if (!live) {
            Store.clear();
            return;
        }
        if (live.g && live.g !== Room.me()) {
            Store.clear();
            return;
        }
        const packed = Store.pack(live);
        const before = mine.c ? JSON.stringify(mine.c) : "";
        if (before === JSON.stringify(packed) && !(live.s === "w" && mine.rd && !live.gr)) return;
        Store.saveGuest(mine.h, live.s === "w" ? mine.rd : 0, packed);
    },
};

// 界面：大厅、状态、按钮。棋盘由 Content.board 提供。开着时由宿主用 uiTree 刷新。
const Ui = {
    open() {
        LSUi.show(this.tree());
    },
    close() {
        LSUi.close(Content.key);
    },
    inGame() {
        const mine = Store.mine();
        const game = Store.view();
        return Boolean(mine && Store.sameRoom(mine) && (mine.r === "h" || mine.r === "g") && game && game.s !== "e");
    },
    status() {
        const game = Store.view();
        if (!game) return "点左侧对局观看，确认后再加入";
        const hostName = Room.nameOf(game.h);
        const guestName = game.g ? Room.nameOf(game.g) : "等待加入";
        const prefix = Store.watching() ? "观战 · " : "";
        if (game.g && (Room.waiting(game.h) || Room.waiting(game.g))) {
            return prefix + hostName + " vs " + guestName + " · 对方掉线，连回后可继续";
        }
        if (Store.watching()) {
            if (game.s === "w") return prefix + hostName + " vs " + guestName + (game.g ? " · 等待准备" : " · 可加入");
            if (game.s === "p") return prefix + hostName + " vs " + guestName + " · 轮到 " + Room.nameOf(game.t);
            if (game.w === -1) return prefix + hostName + " vs " + guestName + " · 平局";
            if (game.w) return prefix + hostName + " vs " + guestName + " · " + Room.nameOf(game.w) + " 获胜";
            return prefix + hostName + " vs " + guestName;
        }
        if (game.s === "w") {
            const ready = (game.hr ? 1 : 0) + (game.gr ? 1 : 0);
            return hostName + " vs " + guestName + " · 准备 " + ready + "/2，双方准备后自动开始";
        }
        if (game.s === "p") return hostName + " vs " + guestName + " · 轮到 " + Room.nameOf(game.t);
        if (game.w === -1) return hostName + " vs " + guestName + " · 平局";
        if (game.e === "stop") return hostName + " vs " + guestName + " · 已结束";
        if (game.w) return hostName + " vs " + guestName + " · " + Room.nameOf(game.w) + " 获胜";
        return hostName + " vs " + guestName;
    },
    listLabel(item, selected) {
        if (!item) return "空位";
        const right = item.guestName || "等待";
        const tag = item.status === "p" ? "进行中" : "未开始";
        return (selected ? "▶ " : "") + item.hostName + " vs " + right + " · " + tag;
    },
    tree() {
        const games = Lobby.list();
        const game = Store.view();
        const mine = Store.mine();
        const watchingNow = Store.watching();
        const playing = Boolean(game && game.s === "p" && this.inGame());
        const waiting = Boolean(game && game.s === "w" && this.inGame());
        const finished = Boolean(game && game.s === "e" && (game.e === "win" || game.e === "draw") && mine && Store.sameRoom(mine) && (mine.r === "h" || mine.r === "g"));
        const canJoin = Boolean(watchingNow && game && game.s === "w" && !game.g && game.h !== Room.me());
        const selected = Store.watch();
        const rows = [];
        for (let i = 0; i < 4; i++) {
            const on = Boolean(games[i] && games[i].host === selected);
            rows.push({
                type: "button",
                id: "list" + i,
                label: this.listLabel(games[i], on),
                hidden: !games[i],
                background: on ? "#2a2114" : "",
            });
        }
        const readyOn = mine && ((mine.r === "h" && mine.hr) || (mine.r === "g" && mine.rd));
        return {
            type: "panel",
            key: Content.key,
            x: 0.05, y: 0.08, w: 0.78, h: 0.78,
            title: title,
            children: [
                { type: "grid", tracks: "176px minmax(0,1fr)", gap: 12, grow: 1, children: [
                    { type: "col", gap: 6, children: [
                        { type: "text", id: "lobby", text: "对局" },
                        rows[0], rows[1], rows[2], rows[3],
                        { type: "button", id: "create", label: "创建游戏", hidden: Boolean(mine && Store.sameRoom(mine)) },
                    ]},
                    { type: "col", gap: 8, children: [
                        { type: "text", id: "status", text: this.status() },
                        Content.board(game),
                        { type: "row", gap: 6, children: [
                            { type: "button", id: "join", label: "加入", hidden: !canJoin },
                            { type: "button", id: "ready", label: readyOn ? "取消准备" : "准备", hidden: !waiting },
                            { type: "button", id: "restart", label: "重新开始", hidden: !finished },
                            { type: "button", id: "finish", label: "结束游戏", hidden: !(waiting || playing || finished) },
                            { type: "button", id: "leave", label: "关闭", hidden: playing },
                        ]},
                    ]},
                ]},
            ],
        };
    },
};
