// @use table@1
// @use table-ui@1
let title = "井字棋"; // @param 标题

function onClick() {
    LSUi.show(uiTree());
}

function onTick() {
    Table.onTick();
}

function onMessage(member, params) {
    Table.onMessage(member, params);
}

function onPlayerLeave(member) {
    Table.onPlayerLeave(member);
}

function onUi(id, value) {
    // 右上角的叉。坐在桌上时先问一句，免得手滑打断别人的棋局。
    if (id === "close") return Ui.askClose();
    if (id === "closeAsk") {
        if (value) Ui.quit();
        return;
    }
    // 客人那颗“离开”只退自己这一席，别走库里散桌的 finish。
    if (id === "finish" && Table.view().mine === "guest") {
        Table.quit();
        LSUi.close("ttt");
        return;
    }
    const handled = TableUi.handle(id);
    if (handled === "close") {
        LSUi.close("ttt");
        return;
    }
    if (handled !== false) return;
    const action = Content.actionOf(id);
    if (action != null) Table.act(action);
}

function uiTree() {
    return Ui.tree();
}

const Logic = {
    // f 是先手的座位号（0 或 1）。先手执 X，所以它定了谁是 X 谁是 O。
    empty() {
        return { b: [0, 0, 0, 0, 0, 0, 0, 0, 0], f: 0 };
    },
    read(game) {
        const board = this.empty().b;
        const value = game && game.b;
        if (value && typeof value.length === "number") {
            for (let i = 0; i < 9; i++) board[i] = value[i] === 1 || value[i] === 2 ? value[i] : 0;
        }
        return { b: board, f: game && game.f === 1 ? 1 : 0 };
    },
    mark(game, index) {
        return this.read(game).b[index] || 0;
    },
    /**
     * 先手座位。新桌第一局随机，之后每次重新开始都反过来。
     * 记录存在桌主本机：begin 只在桌主身上跑。按桌主和局数分辨，
     * 换一桌时上一桌的记录不算数，同一局重复调也给同一个答案。
     */
    first(info) {
        const box = Store.asObj(LSPlayer.getLocal("tttF"));
        const same = box && box.h === info.host;
        const last = same && (box.f === 0 || box.f === 1) ? box.f : -1;
        let seat;
        if (last < 0) seat = Rand.int(2);
        else if (box.n === info.n) seat = last;
        else seat = last === 0 ? 1 : 0;
        LSPlayer.setLocal("tttF", { h: info.host, n: info.n, f: seat });
        return seat;
    },
    begin(state, players, info) {
        const seat = this.first(info);
        const next = this.read(state);
        next.f = seat;
        return { ok: true, state: next, next: players[seat] || players[0] };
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
    play(state, member, action, info) {
        const cur = this.read(state);
        const board = cur.b;
        const cell = Number(action);
        if (!(cell >= 0 && cell <= 8) || board[cell]) return { ok: false };
        // 先手执 X。谁先手由局面里的 f 决定，不再写死 0 号座位。
        board[cell] = info.seat(member) === cur.f ? 1 : 2;
        const next = { b: board, f: cur.f };
        if (this.winner(board)) return { ok: true, state: next, result: { winners: [member], reason: "win" } };
        if (this.full(board)) return { ok: true, state: next, result: { winners: [], reason: "draw" } };
        return { ok: true, state: next };
    },
};

const Content = {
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
                // 不写死高度：窄屏上格子会被压窄，高度不变就成了细长条。
                // 用 ratio 让宿主按宽度保持正方形。
                ratio: 1,
            });
        }
        return { type: "grid", cols: 3, gap: 8, children: cells };
    },
};

const Ui = {
    // 没入座就直接关窗；坐在桌上则先确认，确认后退出这一桌。
    askClose() {
        if (Table.view().mine !== "host" && Table.view().mine !== "guest") {
            LSUi.close("ttt");
            return;
        }
        LSUi.confirm("closeAsk", "确认退出游戏？");
    },
    quit() {
        // 房主退出会散桌，客人退出只退自己这一席：这一局算打断，座位空出来让别人重进。
        Table.quit();
        LSUi.close("ttt");
    },
    // 去掉关闭按钮，用右上角的叉退出。客人的那颗叫“离开”：按下只打断这一局，不散桌。
    buttons(view) {
        const row = TableUi.buttons(view, { text: { finish: view.mine === "guest" ? "离开" : "结束游戏" } });
        row.children = row.children.filter(function (item) { return item.id !== "leave"; });
        return row;
    },
    // 谁执 X 谁执 O。先手执 X，每局轮换，所以写出来才看得清。
    sides(view) {
        const state = view.state ? Logic.read(view.state) : null;
        if (!state || view.seats.length < 2) return "";
        const x = view.seats[state.f];
        const o = view.seats[state.f === 0 ? 1 : 0];
        if (!x || !o) return "";
        return x.name + " 执 X 先手 · " + o.name + " 执 O";
    },
    status(view) {
        if (!view.state && !view.seats.length) return "点左侧对局观看，确认后再加入";
        const names = view.seats.map(function (seat) { return seat.name; }).join(" vs ") || "等待加入";
        const prefix = view.watching ? "观战 · " : "";
        if (view.waitingFor) return prefix + names + " · 对方掉线，连回后可继续";
        if (view.stage === "w") return prefix + names + " · 准备后自动开始";
        if (view.stage === "p") return prefix + this.sides(view) + " · 轮到 " + Room.nameOf(view.turn);
        if (view.reason === "draw") return prefix + names + " · 平局";
        if (view.winners && view.winners.length) return prefix + names + " · " + Room.nameOf(view.winners[0]) + " 获胜";
        return prefix + names;
    },
    tree() {
        const view = Table.view();
        return {
            type: "panel",
            key: "ttt",
            x: 0.05, y: 0.08, w: 0.78, h: 0.78,
            title: title,
            children: [
                { type: "grid", tracks: "176px minmax(0,1fr)", gap: 12, grow: 1, children: [
                    { type: "col", gap: 6, children: [
                        { type: "text", id: "lobby", text: "对局" },
                        TableUi.list(view),
                        { type: "button", id: "create", label: "创建游戏", hidden: !view.canCreate },
                    ]},
                    { type: "col", gap: 8, children: [
                        TableUi.status(this.status(view)),
                        Content.board(view.state),
                        this.buttons(view),
                    ]},
                ]},
            ],
        };
    },
};

Table.define({
    key: "ttt",
    title: function () { return title; },
    seats: { min: 2, max: 2 },
    empty: function () { return Logic.empty(); },
    read: function (state) { return Logic.read(state); },
    begin: function (state, players, info) { return Logic.begin(state, players, info); },
    play: function (state, member, action, info) { return Logic.play(state, member, action, info); },
});
