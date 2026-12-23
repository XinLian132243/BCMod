let menuLabels = ["井字棋", "", ""]; // @param 菜单 [3]
let title = "井字棋"; // @param 标题

function menuItems() {
    return [{ label: menuLabels[0] || title, entry: 0 }];
}

function onMenu(entry) {
    if (entry === 0) openGame();
}

function onClick() {
    openGame();
}

function onTick() {
    dropForeignRoom();
    hostTick();
    guestTick();
    watchTick();
}

function onMessage(member, params) {
    if (!params || typeof params !== "object") return;
    const mine = myGame();
    if (!mine || !sameRoom(mine)) return;
    if (mine.r === "g" && params.k === "x" && member === mine.h) {
        clearSelf();
        return;
    }
    if (mine.r !== "h") return;
    if (params.k === "m") applyMove(member, params.i);
    if (params.k === "e" && (member === mine.g || member === myId())) clearMatch(false);
    if (params.k === "n" && member === mine.g) restartGame();
}

function onUi(id) {
    if (id === "leave") {
        LSUi.close("ttt");
        return;
    }
    if (id === "create") {
        createGame();
        return;
    }
    if (id.indexOf("list") === 0) {
        selectGame(Number(id.slice(4)));
        return;
    }
    if (id === "join") {
        joinGame();
        return;
    }
    if (id === "ready") {
        toggleReady();
        return;
    }
    if (id === "restart") {
        requestRestart();
        return;
    }
    if (id === "finish") {
        requestFinish();
        return;
    }
    if (id.indexOf("cell") === 0) playCell(Number(id.slice(4)));
}

function myId() {
    const self = LSCharacter.self();
    return self ? self.member : 0;
}

function myName() {
    const self = LSCharacter.self();
    if (!self) return "";
    return self.nickname || self.name || String(self.member);
}

function roomId() {
    return LSScene && LSScene.room ? String(LSScene.room) : "";
}

function asGame(value) {
    return value && typeof value === "object" ? value : null;
}

function myGame() {
    return asGame(LSPlayer.getData("ttt"));
}

function saveGame(next) {
    LSPlayer.setData("ttt", next);
}

function clearSelf() {
    LSPlayer.deleteData("ttt");
}

function nameOf(member) {
    const person = LSCharacter.get(member);
    if (!person) return String(member || "");
    return person.nickname || person.name || String(member);
}

function online(member) {
    return LSCharacter.online(member);
}

function dataReady(member) {
    return LSCharacter.dataReady(member);
}

function peerWaiting(member) {
    return !online(member) || !dataReady(member);
}

function say(text) {
    LSChatRoom.sendAction(text);
}

function emptyBoard() {
    return [0, 0, 0, 0, 0, 0, 0, 0, 0];
}

function readBoard(value) {
    const board = emptyBoard();
    if (!value || typeof value.length !== "number") return board;
    for (let i = 0; i < 9; i++) board[i] = value[i] === 1 || value[i] === 2 ? value[i] : 0;
    return board;
}

function sameRoom(game) {
    if (!game) return false;
    const room = roomId();
    if (!room) return true;
    return game.rm === room;
}

function hostRecord(member) {
    const game = asGame(LSCharacter.getData(member, "ttt"));
    return game && game.r === "h" && sameRoom(game) ? game : null;
}

function guestRecord(member, host) {
    const game = asGame(LSCharacter.getData(member, "ttt"));
    return game && game.r === "g" && game.h === host && sameRoom(game) ? game : null;
}

function listedAsGuest(member) {
    const people = LSCharacter.list();
    for (let i = 0; i < people.length; i++) {
        const game = hostRecord(people[i].member);
        if (game && game.g === member && game.s !== "e") return true;
    }
    return false;
}

function dropForeignRoom() {
    const mine = myGame();
    if (!mine) return;
    if (!sameRoom(mine)) clearSelf();
}

function busy() {
    const mine = myGame();
    if (mine && sameRoom(mine) && (mine.r === "h" || mine.r === "g")) return true;
    return listedAsGuest(myId());
}

function listGames() {
    const games = [];
    const people = LSCharacter.list();
    for (let i = 0; i < people.length; i++) {
        const person = people[i];
        const game = hostRecord(person.member);
        if (!game || game.s === "e") continue;
        games.push({
            host: person.member,
            guest: game.g || 0,
            status: game.s || "w",
            hostName: person.nickname || person.name || String(person.member),
            guestName: game.g ? nameOf(game.g) : "",
        });
        if (games.length >= 4) break;
    }
    return games;
}

function watchHost() {
    const value = LSPlayer.getLocal("watch");
    return typeof value === "number" ? value : 0;
}

function viewGame() {
    const mine = myGame();
    if (mine && sameRoom(mine)) {
        if (mine.r === "h") return mine;
        if (mine.r === "g") {
            const live = hostRecord(mine.h);
            if (live) return live;
            return mine.c && typeof mine.c === "object" ? mine.c : null;
        }
    }
    const host = watchHost();
    return host ? hostRecord(host) : null;
}

function watching() {
    const mine = myGame();
    if (mine && sameRoom(mine) && (mine.r === "h" || mine.r === "g")) return false;
    return Boolean(viewGame());
}

function cacheOf(game) {
    return {
        r: "h",
        id: game.id || "",
        rm: game.rm || roomId(),
        h: game.h || 0,
        g: game.g || 0,
        hr: game.hr ? 1 : 0,
        gr: game.gr ? 1 : 0,
        s: game.s || "w",
        t: game.t || 0,
        b: readBoard(game.b),
        w: typeof game.w === "number" ? game.w : 0,
        e: game.e || "",
    };
}

function hostSave(game) {
    saveGame({
        r: "h",
        id: game.id || String(game.h || myId()),
        rm: game.rm || roomId(),
        h: game.h || myId(),
        g: game.g || 0,
        hr: game.hr ? 1 : 0,
        gr: game.gr ? 1 : 0,
        s: game.s || "w",
        t: game.t || 0,
        b: readBoard(game.b),
        w: typeof game.w === "number" ? game.w : 0,
        e: game.e || "",
    });
}

function createGame() {
    dropForeignRoom();
    if (busy()) {
        LSUi.toast("你已经在一局里");
        return;
    }
    if (myGame()) clearSelf();
    const id = myId();
    hostSave({
        id: String(id), rm: roomId(), h: id, g: 0, hr: 0, gr: 0,
        s: "w", t: id, b: emptyBoard(), w: 0, e: "",
    });
    LSPlayer.deleteLocal("watch");
    say(myName() + " 创建了一场井字棋游戏");
}

function selectGame(index) {
    if (busy()) return;
    const games = listGames();
    const item = games[index];
    if (!item) return;
    LSPlayer.setLocal("watch", item.host);
}

function joinGame() {
    dropForeignRoom();
    if (busy()) {
        LSUi.toast("你已经在一局里");
        return;
    }
    const host = watchHost();
    if (!host || host === myId()) {
        LSUi.toast("先点左侧选一局");
        return;
    }
    const live = hostRecord(host);
    if (!live || live.s !== "w" || live.g) {
        LSUi.toast("这局已经开始或满员");
        return;
    }
    if (myGame()) clearSelf();
    saveGame({
        r: "g",
        id: String(host),
        rm: roomId(),
        h: host,
        rd: 0,
        c: cacheOf(live),
    });
    LSPlayer.deleteLocal("watch");
    LSChatRoom.sendMessage(host, { k: "j", g: myId() });
}

function toggleReady() {
    const mine = myGame();
    const game = viewGame();
    if (!mine || !game || !sameRoom(mine) || game.s !== "w") return;
    if (mine.r === "h") {
        hostSave({
            id: mine.id, rm: mine.rm, h: mine.h, g: mine.g || 0,
            hr: mine.hr ? 0 : 1, gr: mine.gr ? 1 : 0,
            s: "w", t: mine.t, b: readBoard(mine.b), w: 0, e: "",
        });
        maybeStart();
        return;
    }
    if (mine.r === "g") {
        saveGame({ r: "g", id: mine.id, rm: mine.rm || roomId(), h: mine.h, rd: mine.rd ? 0 : 1, c: mine.c || cacheOf(game) });
    }
}

function maybeStart() {
    const mine = myGame();
    if (!mine || mine.r !== "h" || mine.s !== "w" || !sameRoom(mine)) return;
    if (!mine.g || !mine.hr || !mine.gr) return;
    if (peerWaiting(mine.g)) return;
    hostSave({
        id: mine.id, rm: mine.rm, h: mine.h, g: mine.g,
        hr: 1, gr: 1, s: "p", t: mine.h,
        b: emptyBoard(), w: 0, e: "",
    });
    say(nameOf(mine.h) + " 和 " + nameOf(mine.g) + " 开始了一场井字棋游戏");
}

function playCell(index) {
    const mine = myGame();
    const game = viewGame();
    if (watching()) {
        LSUi.toast("观战中不能落子");
        return;
    }
    if (!mine || !game || !sameRoom(mine) || game.s !== "p") return;
    if (index < 0 || index > 8) return;
    if (peerWaiting(game.h) || (game.g && peerWaiting(game.g))) {
        LSUi.toast("对方掉线，等待重连");
        return;
    }
    if (game.t !== myId()) {
        LSUi.toast("还没轮到你");
        return;
    }
    if (mine.r === "h") {
        applyMove(myId(), index);
        return;
    }
    if (mine.r === "g") LSChatRoom.sendMessage(mine.h, { k: "m", i: index });
}

function applyMove(member, index) {
    const mine = myGame();
    if (!mine || mine.r !== "h" || mine.s !== "p" || !sameRoom(mine)) return;
    const cell = Number(index);
    if (!(cell >= 0 && cell <= 8)) return;
    if (mine.t !== member) return;
    if (member !== mine.h && member !== mine.g) return;
    const board = readBoard(mine.b);
    if (board[cell]) return;
    board[cell] = member === mine.h ? 1 : 2;
    const win = winnerOf(board);
    const next = {
        id: mine.id, rm: mine.rm, h: mine.h, g: mine.g,
        hr: 1, gr: 1, s: "p", t: member === mine.h ? mine.g : mine.h,
        b: board, w: 0, e: "",
    };
    if (win) {
        next.s = "e";
        next.w = member;
        next.e = "win";
        next.t = 0;
        hostSave(next);
        say(nameOf(mine.h) + " 和 " + nameOf(mine.g) + " 的井字棋游戏中 " + nameOf(member) + " 获胜");
        return;
    }
    if (board.every(function (mark) { return mark !== 0; })) {
        next.s = "e";
        next.w = -1;
        next.e = "draw";
        next.t = 0;
        hostSave(next);
        say(nameOf(mine.h) + " 和 " + nameOf(mine.g) + " 的井字棋游戏平局");
        return;
    }
    hostSave(next);
}

function requestFinish() {
    const mine = myGame();
    const game = viewGame();
    if (!mine || !sameRoom(mine)) return;
    if (mine.r === "h") {
        clearMatch(true);
        return;
    }
    if (mine.r === "g") {
        if (game && game.s !== "e") say(myName() + " 结束了一场井字棋游戏");
        if (online(mine.h)) LSChatRoom.sendMessage(mine.h, { k: "e" });
        clearSelf();
    }
}

function clearMatch(announce) {
    const mine = myGame();
    if (!mine || mine.r !== "h") return;
    const guest = mine.g || 0;
    if (announce) say(myName() + " 结束了一场井字棋游戏");
    if (guest && online(guest)) LSChatRoom.sendMessage(guest, { k: "x" });
    clearSelf();
}

function requestRestart() {
    const mine = myGame();
    const game = viewGame();
    if (!mine || !game || !sameRoom(mine) || game.s !== "e" || (game.e !== "win" && game.e !== "draw")) return;
    if (mine.r === "h") {
        restartGame();
        return;
    }
    if (mine.r === "g") {
        LSChatRoom.sendMessage(mine.h, { k: "n" });
        saveGame({ r: "g", id: mine.id, rm: mine.rm || roomId(), h: mine.h, rd: 0, c: cacheOf({
            r: "h", id: mine.id, rm: mine.rm || roomId(), h: mine.h, g: myId(),
            hr: 0, gr: 0, s: "w", t: mine.h,
            b: emptyBoard(), w: 0, e: "",
        }) });
    }
}

function restartGame() {
    const mine = myGame();
    if (!mine || mine.r !== "h" || !mine.g || !sameRoom(mine)) return;
    if (peerWaiting(mine.g) || !guestRecord(mine.g, myId())) return;
    hostSave({
        id: mine.id, rm: mine.rm, h: mine.h, g: mine.g,
        hr: 0, gr: 0, s: "w", t: mine.h,
        b: emptyBoard(), w: 0, e: "",
    });
}

function lineWin(board, a, b, c) {
    const mark = board[a];
    return mark && mark === board[b] && mark === board[c] ? mark : 0;
}

function winnerOf(board) {
    return lineWin(board, 0, 1, 2)
        || lineWin(board, 3, 4, 5)
        || lineWin(board, 6, 7, 8)
        || lineWin(board, 0, 3, 6)
        || lineWin(board, 1, 4, 7)
        || lineWin(board, 2, 5, 8)
        || lineWin(board, 0, 4, 8)
        || lineWin(board, 2, 4, 6);
}

function hostTick() {
    const mine = myGame();
    if (!mine || mine.r !== "h" || !sameRoom(mine)) return;
    let guest = mine.g || 0;
    let guestReady = mine.gr ? 1 : 0;
    let dirty = false;
    if (guest && peerWaiting(guest)) return;
    if (guest && !guestRecord(guest, myId())) {
        if (mine.s === "e") return;
        if (mine.s === "p") {
            clearMatch(true);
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
            if (person.member === myId()) continue;
            const data = guestRecord(person.member, myId());
            if (!data) continue;
            guest = person.member;
            guestReady = data.rd ? 1 : 0;
            dirty = true;
            break;
        }
    } else if (guest) {
        const data = guestRecord(guest, myId());
        if (data) {
            const ready = data.rd ? 1 : 0;
            if (ready !== guestReady && mine.s === "w") {
                guestReady = ready;
                dirty = true;
            }
        }
    }
    if (dirty) {
        hostSave({
            id: mine.id, rm: mine.rm, h: mine.h, g: guest,
            hr: mine.hr ? 1 : 0, gr: guestReady,
            s: mine.s, t: mine.t, b: readBoard(mine.b),
            w: mine.w || 0, e: mine.e || "",
        });
    }
    maybeStart();
}

function guestTick() {
    const mine = myGame();
    if (!mine || mine.r !== "g" || !sameRoom(mine)) return;
    if (peerWaiting(mine.h)) {
        if (!online(mine.h) && mine.c && mine.c.s === "e") clearSelf();
        return;
    }
    const live = hostRecord(mine.h);
    if (!live) {
        clearSelf();
        return;
    }
    if (live.g && live.g !== myId()) {
        clearSelf();
        return;
    }
        const ready = (game.hr ? 1 : 0) + (game.gr ? 1 : 0);
        return hostName + " vs " + guestName + " · 准备 " + ready + "/2，双方准备后自动开始";
    }
    if (game.s === "p") return hostName + " vs " + guestName + " · 轮到 " + nameOf(game.t);
    if (game.w === -1) return hostName + " vs " + guestName + " · 平局";
    if (game.e === "stop") return hostName + " vs " + guestName + " · 已结束";
    if (game.w) return hostName + " vs " + guestName + " · " + nameOf(game.w) + " 获胜";
    return hostName + " vs " + guestName;
}

function cellMark(game, index) {
    if (peerWaiting(host)) return;
    LSPlayer.deleteLocal("watch");
}

function statusText() {
    const game = viewGame();
    if (!game) return "点左侧对局观看，确认后再加入";
    const hostName = nameOf(game.h);
    const guestName = game.g ? nameOf(game.g) : "等待加入";
    const prefix = watching() ? "观战 · " : "";
    if (game.g && (peerWaiting(game.h) || peerWaiting(game.g))) return prefix + hostName + " vs " + guestName + " · 对方掉线，连回后可继续";
function cellLook(game, index) {
    const mark = cellMark(game, index);
    if (mark === 1) return { color: "#e7b15a", background: "#2a2114", fontSize: 32 };
    if (mark === 2) return { color: "#7ee0d6", background: "#142422", fontSize: 32 };
    return { color: "#ece8e1", background: "#101014", fontSize: 32 };
}

function listLabel(item, selected) {
    if (!item) return "空位";
    const right = item.guestName || "等待";
    const tag = item.status === "p" ? "进行中" : "未开始";
    return (selected ? "▶ " : "") + item.hostName + " vs " + right + " · " + tag;
}

function inGame() {
    const mine = myGame();
    const game = viewGame();
    return Boolean(mine && sameRoom(mine) && (mine.r === "h" || mine.r === "g") && game && game.s !== "e");
}

function uiTree() {
    const games = listGames();
    const game = viewGame();
    const mine = myGame();
    const watchingNow = watching();
    const playing = Boolean(game && game.s === "p" && inGame());
    const waiting = Boolean(game && game.s === "w" && inGame());
    const finished = Boolean(game && game.s === "e" && (game.e === "win" || game.e === "draw") && mine && sameRoom(mine) && (mine.r === "h" || mine.r === "g"));
    const canJoin = Boolean(watchingNow && game && game.s === "w" && !game.g && game.h !== myId());
    const selected = watchHost();
    const rows = [];
    for (let i = 0; i < 4; i++) {
        const on = Boolean(games[i] && games[i].host === selected);
        rows.push({
            type: "button",
            id: "list" + i,
            label: listLabel(games[i], on),
            hidden: !games[i],
            background: on ? "#2a2114" : "",
        });
    }
    const cells = [];
    for (let index = 0; index < 9; index++) {
        const look = cellLook(game, index);
        cells.push({
            type: "button",
            id: "cell" + index,
            label: cellLabel(game, index),
            color: look.color,
            background: look.background,
            fontSize: look.fontSize,
            high: 92,
        });
    }
    const readyOn = mine && ((mine.r === "h" && mine.hr) || (mine.r === "g" && mine.rd));
    return {
        type: "panel",
        key: "ttt",
        x: 0.05, y: 0.08, w: 0.78, h: 0.78,
        title: title,
        children: [
            { type: "row", gap: 12, children: [
                { type: "col", gap: 6, grow: 0, wide: 176, children: [
                    { type: "text", id: "lobby", text: "对局" },
                    rows[0], rows[1], rows[2], rows[3],
                    { type: "button", id: "create", label: "创建游戏", hidden: Boolean(mine && sameRoom(mine)) },
                ]},
                { type: "col", gap: 8, grow: 1, children: [
                    { type: "text", id: "status", text: statusText() },
                    { type: "grid", cols: 3, gap: 8, children: cells },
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
}

function openGame() {
    LSUi.show(uiTree());
}
