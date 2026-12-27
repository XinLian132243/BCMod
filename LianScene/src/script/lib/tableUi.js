// table-ui@1：拼对局界面用的部件。依赖 table@1。
const TableUi = (function () {
    function look(opts) {
        return opts && typeof opts === "object" ? opts : {};
    }
    function stageText(stage, text) {
        if (text && text[stage]) return text[stage];
        if (stage === "p") return "进行中";
        if (stage === "e") return "已结束";
        return "等人";
    }
    const api = {
        list(view, opts) {
            const o = look(opts);
            const rows = [];
            const games = view && view.tables || [];
            const selected = view && view.host || 0;
            const max = Math.max(1, Math.floor(Number(o.max) || 4));
            for (let i = 0; i < max; i++) {
                const item = games[i];
                const on = Boolean(item && item.host === selected);
                const label = item
                    ? ((on ? "▶ " : "") + item.hostName + " · " + item.count + "/" + item.max + " · " + stageText(item.stage, o.text))
                    : (o.empty || "空位");
                rows.push({
                    type: "button",
                    id: (o.prefix || "list") + i,
                    label: label,
                    hidden: !item && !o.keepEmpty,
                    background: on ? (o.on || "#2a2114") : (o.off || ""),
                    color: o.color || "",
                });
            }
            return { type: "col", gap: o.gap == null ? 6 : o.gap, children: rows };
        },
        seats(view, opts) {
            const o = look(opts);
            const rows = [];
            const seats = view && view.seats || [];
            for (let i = 0; i < seats.length; i++) {
                const seat = seats[i];
                let tag = seat.ready ? (o.ready || "已准备") : (o.wait || "未准备");
                if (view.stage === "p") tag = seat.out ? (o.out || "出局") : (seat.turn ? (o.turn || "行动") : "");
                if (!seat.online) tag = o.offline || "掉线";
                rows.push({
                    type: "text",
                    id: (o.prefix || "seat") + i,
                    text: seat.name + (tag ? " · " + tag : ""),
                    color: seat.turn ? (o.turnColor || "#e7b15a") : (o.color || ""),
                });
            }
            if (!rows.length) rows.push({ type: "text", id: (o.prefix || "seat") + "0", text: o.empty || "还没有人入座" });
            return { type: "col", gap: o.gap == null ? 4 : o.gap, children: rows };
        },
        status(text, opts) {
            const o = look(opts);
            return { type: "text", id: o.id || "status", text: String(text || ""), color: o.color || "" };
        },
        buttons(view, opts) {
            const o = look(opts);
            const text = o.text || {};
            return {
                type: "row",
                gap: o.gap == null ? 6 : o.gap,
                children: [
                    { type: "button", id: "join", label: text.join || "加入", hidden: !(view && view.canJoin) },
                    { type: "button", id: "ready", label: view && view.ready ? (text.unready || "取消准备") : (text.ready || "准备"), hidden: !(view && view.canReady) },
                    { type: "button", id: "restart", label: text.restart || "重新开始", hidden: !(view && view.canRestart) },
                    { type: "button", id: "finish", label: text.finish || "结束游戏", hidden: !(view && view.canFinish) },
                    { type: "button", id: "leave", label: text.close || "关闭", hidden: Boolean(view && view.stage === "p" && !view.watching) },
                ],
            };
        },
        handle(id) {
            if (!id) return false;
            if (id === "leave" || id === "close") return "close";
            if (id === "create") return Table.create();
            if (id.indexOf("list") === 0) {
                const view = Table.view();
                const item = view.tables[Number(id.slice(4))];
                if (item) return Table.watch(item.host);
                return "full";
            }
            if (id === "join") return Table.join();
            if (id === "ready") return Table.ready();
            if (id === "restart") return Table.restart();
            if (id === "finish") return Table.finish();
            return false;
        },
    };
    return lsFreeze(api);
})();
