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

function onUi(id) {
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
    play(state, member, action, info) {
        const board = this.read(state).b;
        const cell = Number(action);
        if (!(cell >= 0 && cell <= 8) || board[cell]) return { ok: false };
        const seat = info.seat(member);
        board[cell] = seat === 0 ? 1 : 2;
        const next = { b: board };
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
                high: 92,
            });
        }
        return { type: "grid", cols: 3, gap: 8, children: cells };
    },
};

const Ui = {
    status(view) {
        if (!view.state && !view.seats.length) return "点左侧对局观看，确认后再加入";
        const names = view.seats.map(function (seat) { return seat.name; }).join(" vs ") || "等待加入";
        const prefix = view.watching ? "观战 · " : "";
        if (view.waitingFor) return prefix + names + " · 对方掉线，连回后可继续";
        if (view.stage === "w") return prefix + names + " · 准备后自动开始";
        if (view.stage === "p") return prefix + names + " · 轮到 " + Room.nameOf(view.turn);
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
                        TableUi.buttons(view),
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
    play: function (state, member, action, info) { return Logic.play(state, member, action, info); },
});
