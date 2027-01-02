// @use party@1
// 谁是卧底。3 到 20 人，平民拿一个词、卧底拿相近的另一个词，白板什么都没有。
// 轮流描述、投票出局。脚本收不到公屏消息，所以发言走面板：校验通过后再转播公屏，
// 这样「不能说出自己的词」「出局后禁言」这些规则才真的拦得住。
let title = "谁是卧底"; // @param 标题
let wordBank = "丝袜,秋裤|泳裤,内裤|恐龙,母老虎|呵呵,嘿嘿|菊花,桃花|妻管严,吃软饭|螺蛳粉,臭豆腐|母老虎,母夜叉|买一送一,再来一瓶|暗恋,备胎|情敌,前任|失恋,离婚|相亲,约会|搭讪,勾搭|女友,老婆|男友,老公|分居,离婚|媳妇,老婆|表白,求婚|我想你,我爱你|吃软饭,倒插门|保安,保镖|口罩,面具|足浴,泡脚|眉毛,胡须|双人床,高低床|高跟鞋,增高鞋|牛奶,豆浆|可乐,雪碧|包子,饺子|钢琴,吉他|地铁,公交|医生,护士|台灯,蜡烛|咖啡,奶茶|篮球,足球|雨伞,帽子|空调,风扇|手机,相机|西瓜,冬瓜|电影院,剧院|番茄,柿子|雪糕,冰棍|薯片,薯条|火锅,烧烤|麻辣烫,冒菜|馒头,花卷|烧饼,煎饼|米粉,米线|拉面,刀削面|馄饨,汤圆|油条,麻花|酸奶,果冻|果汁,汽水|绿茶,红茶|豆奶,椰奶|蛋糕,面包|月饼,粽子|爆米花,棉花糖|火腿,香肠|煎蛋,炒蛋|白粥,小米粥|荔枝,龙眼|樱桃,草莓|核桃,花生|瓜子,开心果|冰糖,白糖|番茄酱,辣椒酱|蜂蜜,果酱|豆腐,豆干|香菇,平菇|土豆,红薯|芋头,山药|莲藕,白萝卜|丝瓜,苦瓜|泡面,拌面|卤蛋,茶叶蛋|蛋挞,泡芙|布丁,奶昔|酸梅汤,绿豆汤|皮蛋,咸蛋|海带,紫菜|洗发水,沐浴露|牙膏,牙刷|香皂,洗手液|毛巾,浴巾|枕头,抱枕|被子,毯子|窗帘,门帘|拖鞋,凉鞋|皮鞋,运动鞋|毛衣,卫衣|羽绒服,棉袄|围巾,丝巾|手表,手环|眼镜,墨镜|钱包,背包|剪刀,指甲刀|梳子,镜子|牙签,牙线|拖把,扫把|水杯,水壶|保鲜膜,保鲜袋|垃圾袋,购物袋|插排,充电器|键盘,鼠标|灯泡,灯管|电饭煲,高压锅|榨汁机,豆浆机|加湿器,净化器|吹风机,卷发棒|电蚊香,蚊帐|手套,袜子|衣架,晾衣杆|衬衫,外套|沙发,躺椅|餐桌,书桌|水龙头,花洒|图书馆,书店|医院,药店|银行,邮局|超市,菜市场|机场,火车站|酒店,民宿|公园,广场|动物园,植物园|博物馆,美术馆|游乐园,水上乐园|教室,办公室|厨房,阳台|楼梯,电梯|宿舍,公寓|食堂,餐厅|律师,法官|警察,交警|演员,歌手|画家,摄影师|厨师,服务员|司机,快递员|程序员,设计师|记者,主持人|消防员,救生员|理发师,化妆师|农民,渔民|宇航员,飞行员|狮子,老虎|蜜蜂,蝴蝶|企鹅,鸭子|乌龟,甲鱼|松鼠,仓鼠|鹦鹉,八哥|金鱼,锦鲤|猫,狗|兔子,刺猬|海豚,鲸鱼|长颈鹿,斑马|大象,犀牛|羽毛球,乒乓球|排球,网球|台球,保龄球|围棋,象棋|麻将,扑克|跳绳,呼啦圈|瑜伽,体操|游泳,跳水|滑雪,滑冰|冲浪,划船|蹦极,跳伞|剧本杀,密室逃脱|电影,电视剧|相声,小品|小说,漫画|春节,元宵节|端午节,中秋节|圣诞节,万圣节|情人节,七夕|儿童节,青年节|春天,秋天|下雨,下雪|台风,龙卷风|闪电,打雷|雾霾,沙尘暴|高铁,飞机|自行车,电动车|出租车,网约车|轮船,帆船|热气球,滑翔伞|电视,投影仪|平板,笔记本电脑|耳机,音箱|微信,QQ|淘宝,拼多多|快递,外卖|密码,验证码|打印机,复印机|洗衣机,洗碗机|唇膏,口红|纸巾,湿巾|自行车,摩托车|汉堡包,肉夹馍|鸭舌帽,遮阳帽|烤肉,涮肉|过山车,碰碰车|男朋友,前男友|情人节,光棍节|泡泡糖,棒棒糖"; // @param 词库
let blankOn = true; // @param 启用白板
let guessOn = true; // @param 白板出局后可猜词翻盘
let describeSeconds = 30; // @param 描述秒数 [10, 120]
let voteSeconds = 30; // @param 投票秒数 [10, 120]
let guessSeconds = 30; // @param 白板猜词秒数 [10, 60]
let countSeconds = 10; // @param 开局倒计时 [3, 30]

function onClick() {
    Ui.open();
}

function onTick() {
    Party.onTick();
    Flow.tick();
    Flow.askWord();
}

function onPlayerLeave(member) {
    Party.onPlayerLeave(member);
}

function uiTree() {
    return Ui.tree();
}

function onMessage(member, params) {
    Party.onMessage(member, params);
    if (!params || typeof params !== "object") return;
    // 发词是房主私信给本人的，只存本机，公开数据里永远没有词。
    if (params.k === "ucWord") {
        LSPlayer.setLocal("ucRole", String(params.r || ""));
        LSPlayer.setLocal("ucWord", String(params.w || ""));
        Ui.freshLocal();
        return;
    }
    if (params.k === "ucEnd") {
        Flow.holdEnd(params);
        return;
    }
    if (params.k === "ucUnready") {
        Party.patch({ rd: 0 });
        return;
    }
    if (!Party.view().amHost) return;
    if (params.k === "ucAsk") Flow.resendWord(member);
    if (params.k === "ucSay") Flow.takeSay(member, params.t);
    if (params.k === "ucVote") Flow.takeVote(member, Number(params.v) || 0);
    if (params.k === "ucGuess") Flow.takeGuess(member, params.t);
}

function onUi(id, value) {
    if (id === "close") return Ui.askClose();
    if (id === "closeAsk") {
        if (value) Ui.leave();
        return;
    }
    if (id === "enter") return Party.join();
    if (id === "sit") return Ui.sitOut();
    if (id === "ready") {
        const view = Party.view();
        const on = Ui.readyOn(view) ? 0 : 1;
        LSPlayer.setLocal("ucReadyPend", on);
        if (Ui.holdingEnd()) return;
        return Party.ready();
    }
    if (id === "draft") {
        if (Ui.saidOn(Party.view()) || Ui.spoke(Party.view())) return;
        return LSPlayer.setLocal("ucDraft", String(value || ""));
    }
    if (id === "guessDraft" || id === "guessText") {
        if (LSPlayer.getLocal("ucGuessPend")) return;
        return LSPlayer.setLocal("ucGuessDraft", String(value || ""));
    }
    if (id === "send") return Say.submit();
    if (id === "guess") return Say.guess();
    if (id === "blank") return Ui.toggleBlank();
    if (id === "guessRule") return Ui.toggleGuess();
    if (id === "lobby") return Flow.askLobby();
    if (id === "like") return Say.react(1);
    if (id === "dislike") return Say.react(-1);
    if (id === "doubt") return Say.react(2);
    if (typeof id === "string" && id.indexOf("vt") === 0) Say.vote(Number(id.slice(2)) || 0);
}

const Content = {
    key: "uc",
    hostKey: "uch",
    ui: "uc",
    maxPlay: 20,
    minPlay: 3,
    sayMax: 80,
    logMax: 20,
    revMax: 28,
    seatMax: 20,
    descMs() { return Math.max(10, Math.min(120, Number(describeSeconds) || 30)) * 1000; },
    voteMs() { return Math.max(10, Math.min(120, Number(voteSeconds) || 30)) * 1000; },
    guessMs() { return Math.max(10, Math.min(60, Number(guessSeconds) || 30)) * 1000; },
    countMs() { return Math.max(3, Math.min(30, Number(countSeconds) || 10)) * 1000; },
    showMs() { return 8000; },
    // 比对猜词前归一化：去掉空格和常见标点，不做同义词。
    plain(text) {
        return String(text || "").replace(/[\s,.!?;:'"，。！？；：、（）]/g, "");
    },
    // 词库写成「平民词,卧底词|下一组」。
    pairs() {
        const raw = String(wordBank || "").split("|");
        const out = [];
        for (let i = 0; i < raw.length && out.length < 60; i++) {
            const pair = raw[i].split(",");
            const a = String(pair[0] || "").trim().slice(0, 12);
            const b = String(pair[1] || "").trim().slice(0, 12);
            if (a && b && a !== b) out.push([a, b]);
        }
        return out.length ? out : [["牛奶", "豆浆"]];
    },
    // 抽一组词，避开最近用过的几组。
    pick() {
        const list = this.pairs();
        const used = String(LSPlayer.getLocal("ucUsed") || "");
        const fresh = [];
        for (let i = 0; i < list.length; i++) {
            if (used.indexOf("[" + list[i][0] + "]") < 0) fresh.push(list[i]);
        }
        const pool = fresh.length ? fresh : list;
        const got = pool[Rand.int(pool.length)] || list[0];
        let mark = used + "[" + got[0] + "]";
        if (mark.length > 300) mark = mark.slice(mark.length - 300);
        LSPlayer.setLocal("ucUsed", mark);
        return got;
    },
};

// 角色按比例分：卧底四分之一向下取整、至少 1 个，并保证平民严格多于卧底。
// 白板按房规加 1 个，3 人局强制不开。
const Roles = {
    plan(total, blank) {
        const n = Math.max(0, Math.floor(Number(total) || 0));
        if (n < 3) return { spy: 0, blank: 0, civ: n };
        const useBlank = Boolean(blank) && n >= 4 ? 1 : 0;
        let spy = Math.max(1, Math.floor(n / 4));
        let civ = n - spy - useBlank;
        while (spy > 1 && civ <= spy) {
            spy -= 1;
            civ = n - spy - useBlank;
        }
        return { spy: spy, blank: useBlank, civ: civ };
    },
    // 洗牌发角色。整局第一个说话的人不能是白板，所以把白板从队首挪开。
    deal(players, blank) {
        const plan = this.plan(players.length, blank);
        const bag = [];
        for (let i = 0; i < plan.civ; i++) bag.push("civ");
        for (let i = 0; i < plan.spy; i++) bag.push("spy");
        if (plan.blank) bag.push("blank");
        const mixed = Rand.shuffle(bag) || bag;
        const list = [];
        for (let i = 0; i < players.length; i++) {
            list.push({ m: players[i], r: mixed[i] || "civ" });
        }
        return this.headNotBlank(list);
    },
    // 白板排在队首时和后面第一个非白板对调。全是白板则不动。
    headNotBlank(list) {
        if (!list.length || list[0].r !== "blank") return list;
        for (let i = 1; i < list.length; i++) {
            if (list[i].r !== "blank") {
                const head = list[0];
                list[0] = list[i];
                list[i] = head;
                return list;
            }
        }
        return list;
    },
};

// 出局名单自己维护在 x.out，和库里「离房」是两回事：
// 离房的人从 p 里消失，被票出局的人留在 p 里、只进 out。
const Flow = {
    host() { return Party.hostState(); },
    x(game) {
        return game && game.x && typeof game.x === "object" ? game.x : {};
    },
    out(game) {
        const list = this.x(game).out;
        return Array.isArray(list) ? list.slice() : [];
    },
    dead(member, game) {
        return this.out(game).indexOf(member) >= 0;
    },
    // 身份表和词只在房主本机，别人读不到。
    roles() {
        const map = LSPlayer.getLocal("ucRoles");
        return map && typeof map === "object" ? map : {};
    },
    pair() {
        const got = LSPlayer.getLocal("ucPair");
        return got && typeof got === "object" ? got : { c: "", s: "" };
    },
    role(member) {
        const map = this.roles();
        return map && map[member] ? String(map[member]) : "";
    },
    alive(game) {
        const gone = this.out(game);
        const list = [];
        // 只算开局发过词的人。局中途加入的人等下一局，不进发言和投票。
        const players = this.seated(game);
        for (let i = 0; i < players.length; i++) {
            if (gone.indexOf(players[i]) < 0) list.push(players[i]);
        }
        return list;
    },
    seated(game) {
        const box = this.x(game);
        if (Array.isArray(box.od) && box.od.length) return box.od.slice();
        return ((game && game.p) || []).slice();
    },
    inRound(member, game) {
        return this.seated(game || this.host()).indexOf(member) >= 0;
    },
    names(list) {
        const out = [];
        for (let i = 0; i < (list || []).length; i++) out.push(Room.nameOf(list[i]));
        return out.join("、");
    },
    // 阶段切换都走这里：ph 和 left 一起写，倒计时才会重开。
    phase(game, name, ms, fields) {
        const box = this.x(game);
        const next = {};
        for (const k in box) next[k] = box[k];
        for (const k in (fields || {})) next[k] = fields[k];
        game.ph = name;
        game.left = Math.max(0, Math.floor(Number(ms) || 0));
        game.x = next;
        Party.saveHost(game);
    },
    // 开局：定角色和词，返回给库写进局面。词只私信给本人，不进公开数据。
    begin(game) {
        const players = (game.p || []).slice(0, Content.seatMax);
        // 人不够就别开，否则角色分配会排出空袋子。
        if (players.length < Content.minPlay) return null;
        const pair = Content.pick();
        // 开局这一刻按在座玩家的票定下房规，整局都按它走。
        const tally = this.countRules(Party.view(), players);
        const roster = Roles.deal(players, tally.b.on);
        const map = {};
        const order = [];
        for (let i = 0; i < roster.length; i++) {
            map[roster[i].m] = roster[i].r;
            order.push(roster[i].m);
        }
        // 身份和词只留在房主本机。写进 x 就等于公开，全房都能读。
        LSPlayer.setLocal("ucRoles", map);
        LSPlayer.setLocal("ucPair", { c: pair[0], s: pair[1] });
        // 返回给库去写，库会在这之后自己存档。
        return {
            ph: "deal",
            ms: 0,
            x: {
                od: order, si: 0, sp: 0, sent: [], said: [], hist: "",
                out: [], vt: {}, pk: null, rd: 1,
                win: "", dead: 0, idle: {},
                rb: tally.b.on ? 1 : 0, rg: tally.b.on && tally.g.on ? 1 : 0,
            },
        };
    },
    // 发词：每帧最多 6 条私信，20 人约 4 帧发完。发过的记在 sent 里。
    dealTick(game) {
        const box = this.x(game);
        const players = (game.p || []).slice(0, Content.seatMax);
        const order = Array.isArray(box.od) && box.od.length ? box.od : players;
        const sent = Array.isArray(box.sent) ? box.sent.slice() : [];
        const before = sent.length;
        let budget = 5;
        for (let i = 0; i < order.length && budget > 0; i++) {
            const member = order[i];
            if (sent.indexOf(member) >= 0) continue;
            const role = this.roles()[member] || "civ";
            const pair = this.pair();
            let word = "";
            if (role === "civ") word = String(pair.c || "");
            if (role === "spy") word = String(pair.s || "");
            if (!this.sendWord(member, role, word)) continue;
            sent.push(member);
            budget -= 1;
        }
        if (sent.length === before) return;
        if (sent.length >= order.length) this.openDescribe(game, sent);
        else Party.patchHost({ sent: sent });
    },
    sendWord(member, role, word) {
        if (member === Room.me()) {
            LSPlayer.setLocal("ucRole", role);
            LSPlayer.setLocal("ucWord", word);
            Ui.freshLocal();
            return true;
        }
        return Room.tell(member, { k: "ucWord", r: role, w: word });
    },
    // 词是私信，可能丢。本局玩家还没拿到身份时向房主要一次。
    askWord() {
        const view = Party.view();
        if (view.stage !== "p" || !view.joined || view.amHost) return;
        if (LSPlayer.getLocal("ucRole")) return;
        const box = view.state || {};
        const order = Array.isArray(box.od) ? box.od : [];
        if (order.indexOf(Room.me()) < 0) return;
        if (!Gate.pass("ucAsk", Number(box.rd) || 1, 1000)) return;
        Room.tell(view.host, { k: "ucAsk" });
    },
    resendWord(member) {
        const game = this.host();
        if (!game || game.s !== "p") return;
        const box = this.x(game);
        const order = Array.isArray(box.od) ? box.od : [];
        if (order.indexOf(member) < 0) return;
        const role = this.roles()[member] || "";
        if (!role) return;
        const pair = this.pair();
        let word = "";
        if (role === "civ") word = String(pair.c || "");
        if (role === "spy") word = String(pair.s || "");
        this.sendWord(member, role, word);
    },
    // 发词发完就开始描述。首位发言人在 Roles.deal 里已经保证不是白板。
    openDescribe(game, sent) {
        const box = this.x(game);
        const order = Array.isArray(box.od) ? box.od : [];
        this.phase(game, "d", Content.descMs(), {
            sent: sent || box.sent, si: 0, sp: order[0] || 0,
        });
    },
    // 房主收发言：只认当前发言人，记进发言册再换下一位。
    takeSay(member, text) {
        const game = this.host();
        if (!game || game.ph !== "d") return;
        const box = this.x(game);
        if (box.sp !== member || this.dead(member, game)) return;
        const said = Array.isArray(box.said) ? box.said.slice() : [];
        const line = String(text || "").slice(0, Content.sayMax);
        said.push(Room.nameOf(member) + "：" + line);
        while (said.length > Content.logMax * 2) said.shift();
        let hist = String(box.hist || "");
        hist += (hist ? "\n" : "") + member + "\t" + line;
        if (hist.length > 3600) hist = hist.slice(hist.length - 3600);
        const idle = this.clearIdle(box, member);
        this.nextSpeaker(game, { said: said, hist: hist, idle: idle });
    },
    // 说完一位换下一位，出局的人跳过，都说完就进投票。
    nextSpeaker(game, fields) {
        const box = this.x(game);
        const order = Array.isArray(box.od) ? box.od : [];
        const gone = this.out(game);
        let at = (Number(box.si) || 0) + 1;
        while (at < order.length && gone.indexOf(order[at]) >= 0) at += 1;
        const more = {};
        for (const k in (fields || {})) more[k] = fields[k];
        if (at >= order.length) {
            more.vt = {};
            more.pk = null;
            this.phase(game, "v", Content.voteMs(), more);
            return;
        }
        more.si = at;
        more.sp = order[at];
        this.phase(game, "d", Content.descMs(), more);
    },
    // 房主收票：只认存活的人，不能投自己，不能改票。PK 时只能投被 PK 的人。
    takeVote(member, target) {
        const game = this.host();
        if (!game || game.ph !== "v") return;
        const box = this.x(game);
        if (this.dead(member, game) || this.dead(target, game)) return;
        if (!target || target === member) return;
        if (!this.inRound(member, game) || !this.inRound(target, game)) return;
        const alive = this.alive(game);
        if (alive.indexOf(member) < 0 || alive.indexOf(target) < 0) return;
        const pk = Array.isArray(box.pk) ? box.pk : null;
        if (pk && pk.indexOf(target) < 0) return;
        const votes = box.vt && typeof box.vt === "object" ? box.vt : {};
        if (votes[member]) return;
        const next = {};
        for (const k in votes) next[k] = votes[k];
        next[member] = target;
        Party.patchHost({ vt: next, idle: this.clearIdle(box, member) });
        this.checkVotes();
    },
    // 存活的人都投完就立刻唱票，不必等倒计时走完。
    // 离房改变人数后也要再查一次，否则会空等到超时。
    checkVotes() {
        const game = this.host();
        if (!game || game.ph !== "v") return;
        const box = this.x(game);
        const votes = box.vt && typeof box.vt === "object" ? box.vt : {};
        const alive = this.alive(game);
        if (!alive.length) return;
        let done = 0;
        for (let i = 0; i < alive.length; i++) if (votes[alive[i]]) done += 1;
        if (done >= alive.length) Vote.settle(game);
    },
    // 出局。白板出局且开了翻盘就给他一次猜词机会，否则直接判胜负。
    eliminate(game, member) {
        const box = this.x(game);
        const gone = this.out(game).slice();
        if (gone.indexOf(member) < 0) gone.push(member);
        const role = this.roles()[member] || "";
        // 按开局锁定的房规，不看房主当下的参数。
        if (role === "blank" && box.rg !== 0) {
            this.phase(game, "g", Content.guessMs(), { out: gone, dead: member });
            return;
        }
        this.phase(game, "v", 0, { out: gone, dead: member });
        this.judge(this.host() || game);
    },
    // 白板猜词：只认刚出局的白板本人，猜中直接获胜。
    takeGuess(member, text) {
        const game = this.host();
        if (!game || game.ph !== "g") return;
        const box = this.x(game);
        if (box.dead !== member) return;
        const want = Content.plain(this.pair().c);
        const got = Content.plain(text);
        if (want && got === want) {
            this.finish(game, "b", Room.nameOf(member) + " 猜中了平民词");
            return;
        }
        this.phase(game, "v", 0, {});
        this.judge(this.host() || game);
    },
    // 判胜负：卧底全出局则平民胜；卧底人数追平其余人则卧底胜。都不满足就下一轮。
    judge(game) {
        const alive = this.alive(game);
        // 人走光了就按平民收场，别留个空局卡在那里。
        if (!alive.length) return this.finish(game, "c", "场上无人");
        let spy = 0;
        let rest = 0;
        for (let i = 0; i < alive.length; i++) {
            if (this.roles()[alive[i]] === "spy") spy += 1;
            else rest += 1;
        }
        if (spy === 0) return this.finish(game, "c", "卧底全部出局");
        if (spy >= rest) return this.finish(game, "s", "卧底人数追平其余玩家");
        this.nextRound(game);
    },
    // 下一轮：轮次加一，按存活顺序重新排发言。只写一次存档。
    nextRound(game, note) {
        const order = this.alive(game);
        // 平票等路径会绕过 judge，这里再兜一次，免得排出空的发言顺序。
        if (!order.length) return this.finish(game, "c", "场上无人");
        const box = this.x(game);
        this.phase(game, "d", Content.descMs(), {
            rd: (Number(box.rd) || 1) + 1,
            od: order,
            si: 0,
            sp: order[0] || 0,
            said: [],
            vt: {},
            pk: null,
        });
    },
    // 终局：公开身份和词。公共局面随后回到大厅，界面仍停在结算，等人本地点切换。
    finish(game, side, note) {
        const box = this.x(game);
        const tag = this.winTag(side);
        const names = this.names(this.winners(game, side));
        Room.say(title + "：" + tag + "。胜利玩家：" + (names || "无") + (note ? "。" + note : ""));
        const pair = this.pair();
        const civ = String(pair.c || "");
        const spy = String(pair.s || "");
        Room.say(title + "：平民词「" + civ + "」，卧底词「" + spy + "」");
        // 到这一步才把身份和词写进公开数据，供结束画面对照。
        this.phase(game, "o", 0, {
            win: side, note: note || "",
            rl: this.roles(), cw: civ, sw: spy,
            rs: this.winLine(side) + "：" + (names || "无"),
            hist: String(box.hist || ""),
        });
    },
    winTag(side) {
        return side === "s" ? "卧底获胜" : (side === "b" ? "白板获胜" : "平民获胜");
    },
    winLine(side) {
        return side === "s" ? "卧底胜利" : (side === "b" ? "白板胜利" : "平民胜利");
    },
    // 唱票后把本轮谁投了谁写进回顾。
    noteVote(game, votes, tail) {
        const box = this.x(game);
        const rd = Number(box.rd) || 1;
        const pk = Array.isArray(box.pk) && box.pk.length;
        const bits = [];
        for (const key in (votes || {})) {
            const from = Number(key) || 0;
            const to = Number(votes[key]) || 0;
            if (from && to) bits.push(Room.nameOf(from) + "投" + Room.nameOf(to));
        }
        let line = "第" + rd + "轮" + (pk ? "加赛" : "投票") + "：" + (bits.join("、") || "无人投票");
        if (tail) line += "，" + tail;
        let hist = String(box.hist || "");
        hist += (hist ? "\n" : "") + line;
        if (hist.length > 3600) hist = hist.slice(hist.length - 3600);
        return hist;
    },
    winners(game, side) {
        const want = side === "s" ? "spy" : (side === "b" ? "blank" : "civ");
        const map = this.roles();
        const players = (game && game.p) || [];
        const out = [];
        for (let i = 0; i < players.length; i++) {
            if (map[players[i]] === want) out.push(players[i]);
        }
        return out;
    },
    // 连续两次没动作就记为托管：描述自动跳过、投票自动弃票，免得卡死整桌。
    bumpIdle(box, member) {
        const idle = box.idle && typeof box.idle === "object" ? box.idle : {};
        const next = {};
        for (const k in idle) next[k] = idle[k];
        if (member) next[member] = (Number(next[member]) || 0) + 1;
        return next;
    },
    clearIdle(box, member) {
        const idle = box.idle && typeof box.idle === "object" ? box.idle : {};
        const next = {};
        for (const k in idle) next[k] = idle[k];
        if (member) next[member] = 0;
        return next;
    },
    // 阶段到点。描述超时算过麦，投票超时按已有的票唱，白板没猜就算没中。
    phaseEnd(game) {
        const box = this.x(game);
        if (game.ph === "deal") return null;
        if (game.ph === "d") {
            this.nextSpeaker(game, { idle: this.bumpIdle(box, box.sp) });
            return null;
        }
        if (game.ph === "v") {
            Vote.settle(game);
            return null;
        }
        if (game.ph === "t") {
            this.applyReveal(game);
            return null;
        }
        if (game.ph === "g") {
            this.phase(game, "v", 0, {});
            this.judge(this.host() || game);
            return null;
        }
        if (game.ph === "o") return null;
        return null;
    },
    // 唱票后先停一会儿，让大家看清票型和谁出局。
    openReveal(game, fields) {
        const next = { rs: "", nx: "peace", dead: 0 };
        for (const k in (fields || {})) next[k] = fields[k];
        if (next.rs) Room.say(title + "：" + next.rs);
        this.phase(game, "t", Content.showMs(), next);
    },
    applyReveal(game) {
        const box = this.x(game);
        if (box.nx === "out" && box.dead) return this.eliminate(game, box.dead);
        if (box.nx === "pk") {
            this.phase(game, "v", Content.voteMs(), { vt: {}, pk: (box.pk || []).slice(), rs: "", nx: "", dead: 0 });
            return;
        }
        this.nextRound(game, box.rs || "本轮无人出局");
    },
    // 只改自己的画面。公共局面此时已经是大厅。
    askLobby() {
        if (!Ui.holdingEnd() && Party.view().phase !== "o") return;
        LSPlayer.setLocal("ucHoldOff", 1);
        LSPlayer.deleteLocal("ucEnd");
        LSPlayer.deleteLocal("ucReadyPend");
        Party.patch({ rd: 0 });
    },
    holdEnd(pack) {
        if (!pack || LSPlayer.getLocal("ucHoldOff")) return;
        LSPlayer.setLocal("ucEnd", {
            cw: pack.cw || "",
            sw: pack.sw || "",
            rl: pack.rl || {},
            rs: pack.rs || "",
            win: pack.win || "",
            out: pack.out || [],
            p: pack.p || [],
            rd: pack.rd || 1,
            hist: pack.hist || "",
        });
    },
    // 结算写进各人本机后，公共局面立刻回大厅。界面仍由本地点击切换。
    openPublicLobby(game) {
        const box = this.x(game);
        const pack = {
            k: "ucEnd",
            cw: box.cw || "",
            sw: box.sw || "",
            rl: box.rl || {},
            rs: box.rs || "",
            win: box.win || "",
            out: box.out || [],
            p: (game.p || []).slice(),
            rd: box.rd || 1,
            hist: box.hist || "",
        };
        Room.tellAll(pack);
        this.holdEnd(pack);
        Party.backLobby();
        Party.patch({ rd: 0 });
        Room.tellAll({ k: "ucUnready" });
    },
    // 清点房规票。大厅里谁都能投，过半才算通过（半数不够，要严格多于一半）。
    // 参数里关掉的选项不参与投票，直接视为关。
    countRules(view, who) {
        const list = who && who.length ? who : ((view && view.lobby) || []);
        let blank = 0;
        let guess = 0;
        for (let i = 0; i < list.length; i++) {
            const data = Store.of(list[i], Content.key);
            if (data && data.rb) blank += 1;
            if (data && data.rg) guess += 1;
        }
        const total = list.length;
        const half = total / 2;
        const need = Math.floor(half) + 1;
        return {
            total: total,
            b: { yes: blank, need: need, on: Boolean(blankOn) && blank > half },
            g: { yes: guess, need: need, on: Boolean(guessOn) && guess > half },
        };
    },
    // 有人离房：从发言顺序和票型里清掉他。库调这个时还没存档，所以只返回 x。
    // 他正好在发言时，把轮次让给下一位；投票阶段则重新算是否已投齐。
    onLeave(game, member) {
        const box = this.x(game);
        const next = {};
        for (const k in box) next[k] = box[k];
        const order = (Array.isArray(box.od) ? box.od : []).slice();
        const at = order.indexOf(member);
        if (at >= 0) {
            order.splice(at, 1);
            next.od = order;
            if (at < (Number(box.si) || 0)) next.si = Math.max(0, (Number(box.si) || 0) - 1);
        }
        const votes = {};
        for (const k in (box.vt || {})) {
            if (Number(k) === member) continue;
            if (Number(box.vt[k]) === member) continue;
            votes[k] = box.vt[k];
        }
        next.vt = votes;
        const pk = Array.isArray(box.pk) ? box.pk.filter(function (id) { return id !== member; }) : null;
        next.pk = pk && pk.length > 1 ? pk : null;
        // 他正在发言就顺位给下一个人，别停在空位上。
        const si = Number(next.si) || 0;
        const list = Array.isArray(next.od) ? next.od : [];
        if (box.sp === member) next.sp = list[si] || list[0] || 0;
        return { x: next };
    },
    tick() {
        const view = Party.view();
        if (view.stage !== "p" || !view.amHost) return;
        const game = this.host();
        if (!game) return;
        if (game.ph === "deal") this.dealTick(game);
        // 离房清掉票之后，剩下的人可能已经投齐了，这里补查一次。
        if (game.ph === "v") this.checkVotes();
        if (game.ph === "d" && !this.alive(game).length) this.judge(game);
        if (game.ph === "o") this.openPublicLobby(game);
    },
};

// 唱票。平票且还没 PK 过就进 PK，PK 还平票则本轮无人出局。
const Vote = {
    tally(game) {
        const box = Flow.x(game);
        const votes = box.vt && typeof box.vt === "object" ? box.vt : {};
        const count = {};
        for (const who in votes) {
            const target = Number(votes[who]) || 0;
            if (!target) continue;
            count[target] = (count[target] || 0) + 1;
        }
        let best = 0;
        let tied = [];
        for (const key in count) {
            const n = count[key];
            if (n > best) {
                best = n;
                tied = [Number(key)];
            } else if (n === best) {
                tied.push(Number(key));
            }
        }
        return { best: best, tied: tied, count: count };
    },
    settle(game) {
        const box = Flow.x(game);
        const got = this.tally(game);
        const votes = box.vt && typeof box.vt === "object" ? box.vt : {};
        if (!got.best) {
            return Flow.openReveal(game, {
                rs: "无人投票，本轮无人出局", nx: "peace", vt: votes,
                hist: Flow.noteVote(game, votes, "本轮无人出局"),
            });
        }
        if (got.tied.length > 1) {
            if (box.pk) {
                return Flow.openReveal(game, {
                    rs: "再次平票，本轮无人出局", nx: "peace", vt: votes,
                    hist: Flow.noteVote(game, votes, "再次平票，本轮无人出局"),
                });
            }
            // 平票的人数等于存活人数时再投一次也是同样结果，直接跳过 PK。
            if (got.tied.length >= Flow.alive(game).length) {
                return Flow.openReveal(game, {
                    rs: "全场平票，本轮无人出局", nx: "peace", vt: votes,
                    hist: Flow.noteVote(game, votes, "全场平票，本轮无人出局"),
                });
            }
            return Flow.openReveal(game, {
                rs: "平票：" + Flow.names(got.tied),
                nx: "pk",
                pk: got.tied.slice(),
                vt: votes,
                hist: Flow.noteVote(game, votes, Flow.names(got.tied) + "平票"),
            });
        }
        const dead = got.tied[0];
        Flow.openReveal(game, {
            rs: Room.nameOf(dead) + " 得 " + got.best + " 票，被投出",
            nx: "out",
            dead: dead,
            vt: votes,
            hist: Flow.noteVote(game, votes, Room.nameOf(dead) + "得票" + got.best + "被投出"),
        });
    },
};

// 发言走面板：本地先校验，通过才转播公屏并报给房主。
// 脚本收不到公屏消息，所以这是唯一能真正执行规则的路径。
const Say = {
    // 退回的理由，空串表示可以发。只看 view()，因为非房主读不到房主存档。
    why(view, text) {
        const box = view.state || {};
        if (view.phase !== "d") return "现在不是描述阶段";
        if (box.sp !== Room.me()) return "还没轮到你";
        if ((box.out || []).indexOf(Room.me()) >= 0) return "出局后不能发言";
        const clean = String(text || "").trim();
        if (!clean) return "先写一句描述";
        if (clean.length > Content.sayMax) return "最多 " + Content.sayMax + " 个字";
        const word = String(LSPlayer.getLocal("ucWord") || "");
        if (word && clean.indexOf(word) >= 0) return "不能直接说出自己的词";
        return "";
    },
    submit() {
        const view = Party.view();
        if (Ui.saidOn(view)) return;
        const text = String(LSPlayer.getLocal("ucDraft") || "").trim();
        const bad = this.why(view, text);
        if (bad) {
            LSPlayer.setLocal("ucNote", bad);
            return;
        }
        const box = view.state || {};
        LSPlayer.deleteLocal("ucNote");
        LSPlayer.deleteLocal("ucDraft");
        LSPlayer.setLocal("ucSayPend", { rd: Number(box.rd) || 1, si: Number(box.si) || 0 });
        Room.say(Room.myName() + "（" + title + "）：" + text);
        if (view.amHost) Flow.takeSay(Room.me(), text);
        else Room.tell(view.host, { k: "ucSay", t: text });
    },
    vote(target) {
        const view = Party.view();
        if (view.phase !== "v" || !target) return;
        const box = view.state || {};
        LSPlayer.setLocal("ucVotePend", {
            t: target,
            rd: Number(box.rd) || 1,
            pk: Array.isArray(box.pk) ? 1 : 0,
        });
        if (view.amHost) Flow.takeVote(Room.me(), target);
        else Room.tell(view.host, { k: "ucVote", v: target });
    },
    guess() {
        const view = Party.view();
        const box = view.state || {};
        const text = String(LSPlayer.getLocal("ucGuessDraft") || "").trim();
        if (view.phase !== "g" || box.dead !== Room.me()) return;
        if (LSPlayer.getLocal("ucGuessPend")) return;
        if (!text) {
            LSPlayer.setLocal("ucNote", "先写下你猜的词");
            return;
        }
        LSPlayer.deleteLocal("ucNote");
        LSPlayer.deleteLocal("ucGuessDraft");
        LSPlayer.setLocal("ucGuessPend", 1);
        if (view.amHost) Flow.takeGuess(Room.me(), text);
        else Room.tell(view.host, { k: "ucGuess", t: text });
    },
    // 每一轮可以表态一次：赞、踩或疑惑。
    react(dir) {
        const view = Party.view();
        const box = view.state || {};
        if (view.stage !== "p" || !view.joined) return;
        if (view.phase === "deal" || view.phase === "o") return;
        const rd = Number(box.rd) || 1;
        if ((Number(LSPlayer.getLocal("ucReactRd")) || 0) === rd) return;
        LSPlayer.setLocal("ucReactRd", rd);
        const name = Room.nameOf(Room.me());
        if (dir === 1) Room.say("👍 " + name + " 点了一个赞");
        else if (dir === -1) Room.say("👎 " + name + " 点了一个踩");
        else Room.say("❓ " + name + " 表示疑惑");
    },
};

const Ui = {
    open() { LSUi.show(this.tree()); },
    askClose() {
        if (!Party.view().joined) {
            LSUi.close(Content.ui);
            return;
        }
        LSUi.confirm("closeAsk", "确认退出游戏？");
    },
    leave() {
        Party.leave();
        this.clearLocal();
        LSUi.close(Content.ui);
    },
    // 退席转观战，面板留着，之后还能再加入。
    // 房主在大厅里开关白板。写进本机参数，开局时由 Roles.deal 读。
    // 房规每人一票，投给自己的成员记录。开局时过半才生效。
    toggleBlank() {
        const view = Party.view();
        if (!view.joined || view.stage !== "l" || this.holdingEnd()) return;
        const next = this.myRule(view, "rb") ? 0 : 1;
        LSPlayer.setLocal("ucRbPend", next);
        Party.patch({ rb: next });
    },
    toggleGuess() {
        const view = Party.view();
        if (!view.joined || view.stage !== "l" || this.holdingEnd()) return;
        const next = this.myRule(view, "rg") ? 0 : 1;
        LSPlayer.setLocal("ucRgPend", next);
        Party.patch({ rg: next });
    },
    myRule(view, name) {
        const pend = LSPlayer.getLocal(name === "rb" ? "ucRbPend" : "ucRgPend");
        if (pend === 0 || pend === 1) return pend === 1;
        return Boolean(view.me && view.me[name]);
    },
    readyOn(view) {
        const pend = LSPlayer.getLocal("ucReadyPend");
        if (pend === 0 || pend === 1) return pend === 1;
        return Boolean(view.ready);
    },
    votedOn(view) {
        const box = view.state || {};
        if (box.vt && box.vt[Room.me()]) return true;
        const pend = LSPlayer.getLocal("ucVotePend");
        if (!pend || typeof pend !== "object") return false;
        if (view.phase !== "v") return false;
        if ((Number(pend.rd) || 1) !== (Number(box.rd) || 1)) return false;
        const pk = Array.isArray(box.pk) ? 1 : 0;
        return (Number(pend.pk) || 0) === pk;
    },
    holdingEnd() {
        return Boolean(LSPlayer.getLocal("ucEnd")) && !LSPlayer.getLocal("ucHoldOff");
    },
    localLobby(view) {
        return this.holdingEnd();
    },
    asView(view) {
        if (!this.holdingEnd()) return view;
        const end = LSPlayer.getLocal("ucEnd") || {};
        const next = {};
        for (const k in view) next[k] = view[k];
        next.stage = "p";
        next.phase = "o";
        next.players = Array.isArray(end.p) && end.p.length ? end.p : (view.players || []);
        next.state = {
            cw: end.cw || "",
            sw: end.sw || "",
            rl: end.rl || {},
            rs: end.rs || "",
            win: end.win || "",
            out: end.out || [],
            rd: end.rd || 1,
            hist: end.hist || "",
        };
        return next;
    },
    clearPend(view) {
        if (view.stage === "p" && view.phase !== "o") {
            LSPlayer.deleteLocal("ucEnd");
            LSPlayer.deleteLocal("ucHoldOff");
        }
        if (view.stage === "l" && !this.holdingEnd()) {
            LSPlayer.deleteLocal("ucBackPend");
        }
        if (view.phase !== "v") LSPlayer.deleteLocal("ucVotePend");
        const box = view.state || {};
        if (box.vt && box.vt[Room.me()]) LSPlayer.deleteLocal("ucVotePend");
        if (this.saidOn(view) || this.spoke(view)) LSPlayer.deleteLocal("ucDraft");
        if (!this.saidOn(view)) LSPlayer.deleteLocal("ucSayPend");
        if (LSPlayer.getLocal("ucGuessPend")) LSPlayer.deleteLocal("ucGuessDraft");
        if (view.phase !== "g") LSPlayer.deleteLocal("ucGuessPend");
        if (view.phase === "deal" || (view.stage === "l" && !this.holdingEnd())) this.freshLocal();
        if (view.stage !== "l" || this.holdingEnd()) {
            LSPlayer.deleteLocal("ucReadyPend");
            LSPlayer.deleteLocal("ucRbPend");
            LSPlayer.deleteLocal("ucRgPend");
            return;
        }
        if (LSPlayer.getLocal("ucReadyPend") === (view.ready ? 1 : 0)) LSPlayer.deleteLocal("ucReadyPend");
        if (view.me && LSPlayer.getLocal("ucRbPend") === (view.me.rb ? 1 : 0)) LSPlayer.deleteLocal("ucRbPend");
        if (view.me && LSPlayer.getLocal("ucRgPend") === (view.me.rg ? 1 : 0)) LSPlayer.deleteLocal("ucRgPend");
    },
    // 开局后看局面里锁定的房规；大厅里看实时票数。
    rules(view) {
        const box = view.state || {};
        if (view.stage !== "l") return { b: box.rb === 1, g: box.rg === 1 };
        const tally = Flow.countRules(view);
        return { b: tally.b.on, g: tally.g.on };
    },
    sitOut() {
        Party.leave();
        this.clearLocal();
    },
    clearLocal() {
        LSPlayer.deleteLocal("ucRole");
        LSPlayer.deleteLocal("ucWord");
        this.freshLocal();
        LSPlayer.deleteLocal("ucNote");
        LSPlayer.deleteLocal("ucVotePend");
        LSPlayer.deleteLocal("ucReadyPend");
        LSPlayer.deleteLocal("ucRbPend");
        LSPlayer.deleteLocal("ucRgPend");
        LSPlayer.deleteLocal("ucBackPend");
        LSPlayer.deleteLocal("ucEnd");
        LSPlayer.deleteLocal("ucHoldOff");
        LSPlayer.deleteLocal("ucSayPend");
        LSPlayer.deleteLocal("ucGuessPend");
    },
    // 新开一局时清掉上一局留下的输入，避免第二局输入框还带着旧句子。
    freshLocal() {
        LSPlayer.deleteLocal("ucDraft");
        LSPlayer.deleteLocal("ucGuessDraft");
        LSPlayer.deleteLocal("ucSayPend");
        LSPlayer.deleteLocal("ucGuessPend");
        LSPlayer.deleteLocal("ucReactRd");
        LSPlayer.deleteLocal("ucNote");
    },
    saidOn(view) {
        const pend = LSPlayer.getLocal("ucSayPend");
        if (!pend || typeof pend !== "object") return false;
        if (view.phase !== "d") return false;
        const box = view.state || {};
        if ((Number(pend.rd) || 1) !== (Number(box.rd) || 1)) return false;
        if ((Number(pend.si) || 0) !== (Number(box.si) || 0)) return false;
        return box.sp === Room.me();
    },
    // 这一轮已经发过言。输入框不再留着刚发出去的句子。
    spoke(view) {
        const box = view.state || {};
        if (view.phase !== "d" || !view.joined) return false;
        const order = Array.isArray(box.od) ? box.od : [];
        const at = order.indexOf(Room.me());
        return at >= 0 && at < (Number(box.si) || 0);
    },
    tree() {
        const raw = Party.view();
        if (raw.phase === "o") Flow.holdEnd({
            cw: (raw.state || {}).cw,
            sw: (raw.state || {}).sw,
            rl: (raw.state || {}).rl,
            rs: (raw.state || {}).rs,
            win: (raw.state || {}).win,
            out: (raw.state || {}).out,
            p: raw.players,
            rd: (raw.state || {}).rd,
            hist: (raw.state || {}).hist,
        });
        this.clearPend(raw);
        const view = this.asView(raw);
        return {
            type: "panel",
            key: Content.ui,
            x: 0.05, y: 0.06, w: 0.5, h: 0.86,
            title: title,
            children: [{
                type: "grid",
                tracks: "150px minmax(0,1fr)",
                gap: 10,
                grow: 1,
                children: [this.left(view), this.main(view)],
            }],
        };
    },
    // 左列固定 20 行，多的藏起来。行数和 id 都不随人数变，
    // 否则刷新时宿主会重建整列控件，后进来的人显示不出。
    left(view) {
        const rows = [];
        for (let i = 0; i < Content.seatMax; i++) rows.push(this.seat(view, i));
        const list = view.stage === "l" ? (view.lobby || []) : (view.players || []);
        rows.push({
            type: "text",
            id: "seatNone",
            text: "还没有人加入",
            hidden: list.length > 0,
        });
        return { type: "col", gap: 4, clip: "auto", grow: 1, children: rows };
    },
    seat(view, index) {
        const box = view.state || {};
        const lobby = view.stage === "l";
        const list = lobby ? (view.lobby || []) : (view.players || []);
        const member = list[index];
        const gone = (box.out || []).indexOf(member) >= 0;
        return {
            type: "text",
            id: "seat" + index,
            text: member ? this.seatText(view, member, box, lobby, gone) : "",
            color: gone ? "#6c6760" : (view.phase === "d" && member === box.sp ? "#e7b15a" : "#d8d2c6"),
            hidden: !member,
        };
    },
    // 投票阶段只显示投没投，不显示投给谁，统一到唱票时才亮。
    seatText(view, member, box, lobby, gone) {
        const name = Room.nameOf(member);
        if (lobby) {
            const data = Store.of(member, Content.key);
            return name + " · " + (data && data.rd ? "已准备" : "未准备");
        }
        if (view.stage === "p" && Array.isArray(box.od) && box.od.length && box.od.indexOf(member) < 0) {
            return name + " · 下局";
        }
        if (view.phase === "o") {
            const role = (box.rl || {})[member] || (box.rl || {})[String(member)] || "";
            const tag = role === "spy" ? "卧底" : (role === "blank" ? "白板" : "平民");
            const won = this.won(member, box);
            return name + " · " + tag + (gone ? " · 出局" : "") + (won ? " · 胜" : "");
        }
        if (gone) return name + " · 出局";
        if (view.phase === "v") {
            const voted = box.vt && box.vt[member] ? "已投" : "未投";
            return name + " · " + voted;
        }
        if (view.phase === "t") {
            let n = 0;
            for (const who in (box.vt || {})) {
                if (Number(box.vt[who]) === member) n += 1;
            }
            return name + " · " + n + "票";
        }
        const idle = Number((box.idle || {})[member]) || 0;
        const mark = member === box.sp ? "▶ " : ((box.said || []).some(function (line) {
            return String(line).indexOf(name + "：") === 0;
        }) ? "✓ " : "");
        return mark + name + (idle >= 2 ? " · 托管" : "");
    },
    main(view) {
        return { type: "col", gap: 8, grow: 1, children: [
            this.status(view), this.word(view), this.log(view), this.review(view),
            this.acts(view), this.note(view), this.leaveRow(view),
        ] };
    },
    status(view) {
        const box = view.state || {};
        const secs = Math.ceil((view.left || 0) / 1000);
        if (view.stage === "l") {
            return { type: "text", id: "status", text: "大厅 · 准备后开始，人数至少 " + Content.minPlay, color: "#d8d2c6" };
        }
        const names = {
            deal: "发词中", d: "描述中", v: "投票中", t: "公布投票", g: "白板猜词", o: "本局结束",
        };
        let text = "第 " + (Number(box.rd) || 1) + " 轮 · " + (names[view.phase] || "进行中");
        if (view.phase === "d" && box.sp) text += " · " + Room.nameOf(box.sp);
        if (secs > 0) text += " · " + secs + " 秒";
        text += " · 存活 " + ((view.players || []).length - (box.out || []).length);
        return { type: "text", id: "status", text: text, color: "#d8d2c6" };
    },
    // 我的词用最大字号，是整个面板最醒目的一块。
    word(view) {
        const role = String(LSPlayer.getLocal("ucRole") || "");
        const mine = String(LSPlayer.getLocal("ucWord") || "");
        let text = "";
        if (role === "blank") text = "你是白板";
        else if (mine) text = mine;
        if (view.phase === "o") {
            const box = view.state || {};
            text = this.winText(view, box) + "\n平民词：" + (box.cw || "") + "\n卧底词：" + (box.sw || "");
        }
        return {
            type: "text",
            id: "word",
            text: text,
            fontSize: view.phase === "o" ? 24 : 32,
            align: "center",
            color: role === "blank" ? "#7ee0d6" : "#e7b15a",
            hidden: !text || view.stage === "l",
        };
    },
    // 发言记录固定 10 行，不够的藏起来。
    log(view) {
        const box = view.state || {};
        const said = Array.isArray(box.said) ? box.said : [];
        const rows = [];
        for (let i = 0; i < Content.logMax; i++) {
            const line = said[said.length - Content.logMax + i];
            rows.push({
                type: "text",
                id: "log" + i,
                text: line ? String(line) : "",
                color: "#b8b2a6",
                hidden: !line,
            });
        }
        return { type: "col", gap: 2, grow: 1, clip: "auto", high: 180, children: rows, hidden: view.stage === "l" || view.phase === "o" };
    },
    // 结算时回顾整局发言和每轮投票。人名后面补上身份和词语。
    review(view) {
        const box = view.state || {};
        const lines = String(box.hist || "").split("\n").filter(function (line) { return Boolean(line); });
        const rows = [{ type: "text", id: "revTip", text: "回顾", color: "#9a958c", hidden: view.phase !== "o" }];
        for (let i = 0; i < Content.revMax; i++) {
            const line = lines[lines.length - Content.revMax + i];
            rows.push({
                type: "text",
                id: "rev" + i,
                text: line ? this.reviewText(line, box) : "",
                color: "#d8d2c6",
                hidden: view.phase !== "o" || !line,
            });
        }
        return { type: "col", gap: 2, grow: 1, clip: "auto", high: 180, children: rows, hidden: view.phase !== "o" };
    },
    reviewText(line, box) {
        if (String(line).indexOf("\t") < 0) return String(line);
        const tab = String(line).indexOf("\t");
        const member = tab >= 0 ? Number(line.slice(0, tab)) || 0 : 0;
        const text = tab >= 0 ? line.slice(tab + 1) : String(line);
        const role = member ? String((box.rl || {})[member] || (box.rl || {})[String(member)] || "") : "";
        const tag = role === "spy" ? "卧底" : (role === "blank" ? "白板" : "平民");
        const word = role === "spy" ? String(box.sw || "") : (role === "blank" ? "" : String(box.cw || ""));
        const who = (member ? Room.nameOf(member) : "") + "（" + tag + (word ? " " + word : "") + "）";
        return who + "：" + text;
    },
    // 各阶段的控件全部预先建好，只用 hidden 切换。
    // 增删节点会让宿主重建整个窗口的控件，输入框焦点会丢。
    acts(view) {
        return { type: "col", gap: 6, children: [
            this.taskLine(view), this.resultLine(view), this.lobbyRow(view), this.ruleBlock(view), this.sayRow(view),
            this.voteRow(view), this.guessRow(view), this.reactRow(view),
        ] };
    },
    // 输入框和投票按钮上方写明这一步该做什么，避免对着空框不知道点哪里。
    taskLine(view) {
        const text = this.taskText(view);
        return { type: "text", id: "task", text: text, color: "#e7b15a", hidden: !text };
    },
    taskText(view) {
        const box = view.state || {};
        const me = Room.me();
        let text = "";
        if (!view.joined) text = "观战中。加入后才能发言和投票";
        else if (view.stage === "p" && Array.isArray(box.od) && box.od.length && box.od.indexOf(me) < 0) {
            text = "本局已开始，下一局再加入";
        } else if (view.stage === "l") {
            text = this.readyOn(view) ? "已准备。等人齐后开始，也可给房规投票" : "点准备开始。也可给下面的房规投票";
        } else if (view.phase === "deal") text = "正在发词，请稍候";
        else if ((box.out || []).indexOf(me) >= 0 && view.phase !== "g" && view.phase !== "o") {
            text = "你已出局，继续观察其他人";
        } else if (view.phase === "d") {
            if (box.sp === me) text = this.saidOn(view) ? "已发送，等待下一位" : "轮到你描述。不能直接说出自己的词";
            else if (this.notYet(view)) text = "观察其他发言。还没轮到你，可以先打草稿";
            else text = "观察其他发言";
        } else if (view.phase === "v") {
            if (this.votedOn(view)) text = "已投票，等待其他人";
            else if (Array.isArray(box.pk) && box.pk.length) text = "平票。从这几人里选出一名投出";
            else text = "选出一名玩家作为卧底投出";
        } else if (view.phase === "t") text = "查看本轮投票结果";
        else if (view.phase === "o") text = "本局结束。点回到大厅重新准备";
        else if (view.phase === "g") {
            if (box.dead === me) text = "你是白板。猜中平民词可以翻盘";
            else text = "白板正在猜词，请等待";
        }
        return this.withClock(view, text);
    },
    // 只有自己要发言、要投票还没投、或白板要猜词时，才在提示后面写倒计时。
    withClock(view, text) {
        if (!text || !this.myTurnClock(view)) return text || "";
        const secs = Math.ceil((view.left || 0) / 1000);
        if (secs <= 0) return text;
        return text + "（" + secs + "秒）";
    },
    myTurnClock(view) {
        const box = view.state || {};
        const me = Room.me();
        if (!view.joined || view.stage === "l") return false;
        if (Array.isArray(box.od) && box.od.length && box.od.indexOf(me) < 0) return false;
        if ((box.out || []).indexOf(me) >= 0 && view.phase !== "g") return false;
        if (view.phase === "d") return box.sp === me && !this.saidOn(view);
        if (view.phase === "v") return !this.votedOn(view);
        if (view.phase === "g") return box.dead === me && !LSPlayer.getLocal("ucGuessPend");
        return false;
    },
    resultLine(view) {
        const box = view.state || {};
        const text = view.phase === "t" ? String(box.rs || "") : "";
        return { type: "text", id: "result", text: text, color: "#e7b15a", hidden: !text };
    },
    winText(view, box) {
        const names = [];
        const list = view.players || [];
        for (let i = 0; i < list.length; i++) {
            if (this.won(list[i], box)) names.push(Room.nameOf(list[i]));
        }
        return Flow.winLine(box.win) + "：" + (names.join("、") || "无");
    },
    won(member, box) {
        const want = box.win === "s" ? "spy" : (box.win === "b" ? "blank" : "civ");
        const role = (box.rl || {})[member] || (box.rl || {})[String(member)] || "";
        return Boolean(box.win) && role === want;
    },
    lobbyRow(view) {
        const seated = view.joined;
        return { type: "row", gap: 6, wrap: true, hidden: view.stage !== "l" && seated, children: [
            { type: "button", id: "enter", label: "加入", hidden: seated },
            { type: "button", id: "ready", label: this.readyOn(view) ? "取消准备" : "准备", hidden: !seated || view.stage !== "l" },
        ] };
    },
    // 离开单独放右下角，避免和发言、投票按钮挤在一起误触。
    leaveRow(view) {
        return { type: "row", gap: 6, pack: "end", children: [
            { type: "button", id: "lobby", label: "回到大厅", hidden: view.phase !== "o" },
            { type: "button", id: "sit", label: "离开", hidden: !view.joined },
        ] };
    },
    // 房规分行写：名称：说明，右边是投票按钮。
    ruleBlock(view) {
        const tally = Flow.countRules(view);
        const seated = Boolean(view.joined) && view.stage === "l";
        const mineB = this.myRule(view, "rb");
        const mineG = this.myRule(view, "rg");
        const total = tally.total || 0;
        return { type: "col", gap: 4, hidden: view.stage !== "l", children: [
            { type: "text", id: "ruleTip", text: "房规投票", color: "#9a958c" },
            { type: "row", gap: 6, wrap: true, hidden: !blankOn, children: [
                { type: "text", id: "ruleBlank", text: "白板：加入一名没有词的玩家", color: "#d8d2c6", grow: 1 },
                {
                    type: "button",
                    id: "blank",
                    label: !seated ? "加入后投票" : ((mineB ? "已投 " : "投票 ") + tally.b.yes + "/" + total),
                    disabled: !seated || !blankOn,
                },
            ] },
            { type: "row", gap: 6, wrap: true, hidden: !guessOn, children: [
                { type: "text", id: "ruleGuess", text: "翻盘：白板出局后可猜平民词", color: "#d8d2c6", grow: 1 },
                {
                    type: "button",
                    id: "guessRule",
                    label: !seated ? "加入后投票" : ((mineG ? "已投 " : "投票 ") + tally.g.yes + "/" + total),
                    disabled: !seated || !guessOn,
                },
            ] },
        ] };
    },
    // 还没轮到的人也能先打草稿，只是发送按钮灰着。
    // 已经说过的人和出局的人不给输入。
    sayRow(view) {
        const box = view.state || {};
        const turn = view.phase === "d" && box.sp === Room.me();
        const waiting = this.notYet(view);
        const sent = this.saidOn(view);
        const spoke = this.spoke(view);
        return { type: "row", gap: 6, wrap: true, hidden: view.phase !== "d", children: [
            {
                type: "input",
                id: "draft",
                value: sent || spoke ? "" : String(LSPlayer.getLocal("ucDraft") || ""),
                submit: "send",
                grow: 1,
                disabled: sent || (!turn && !waiting),
            },
            { type: "button", id: "send", label: sent ? "已发送" : (turn ? "发言" : "暂未轮到"), disabled: !turn || sent, hidden: !turn && !waiting },
        ] };
    },
    // 这一轮还没发言、也没出局，就算在等着说。
    notYet(view) {
        const box = view.state || {};
        if (view.phase !== "d" || !view.joined) return false;
        if ((box.out || []).indexOf(Room.me()) >= 0) return false;
        const order = Array.isArray(box.od) ? box.od : [];
        const at = order.indexOf(Room.me());
        if (at < 0) return false;
        return at > (Number(box.si) || 0);
    },
    // 投票按钮固定 20 个，不按人数增减。不能投自己、不能投出局的人。
    voteRow(view) {
        const box = view.state || {};
        const players = view.players || [];
        const gone = box.out || [];
        const voted = this.votedOn(view) || (Array.isArray(box.od) && box.od.length && box.od.indexOf(Room.me()) < 0);
        const pk = Array.isArray(box.pk) ? box.pk : null;
        const kids = [];
        for (let i = 0; i < Content.seatMax; i++) {
            const member = players[i];
            const ok = Boolean(member) && member !== Room.me()
                && gone.indexOf(member) < 0
                && (!pk || pk.indexOf(member) >= 0);
            kids.push({
                type: "button",
                // 按钮 id 必须带会员号。点击时按会员号投票，不能用座位序号。
                id: member ? "vt" + member : "vh" + i,
                label: member ? Room.nameOf(member) : "",
                hidden: !ok,
                disabled: voted || Flow.dead(Room.me(), { x: box }),
            });
        }
        return { type: "row", gap: 6, wrap: true, hidden: view.phase !== "v", children: kids };
    },
    // 白板翻盘：只有刚出局的白板本人能输入。
    guessRow(view) {
        const box = view.state || {};
        const mine = view.phase === "g" && box.dead === Room.me();
        const sent = Boolean(LSPlayer.getLocal("ucGuessPend"));
        return { type: "row", gap: 6, wrap: true, hidden: view.phase !== "g", children: [
            {
                type: "input",
                id: "guessDraft",
                value: sent ? "" : String(LSPlayer.getLocal("ucGuessDraft") || ""),
                submit: "guess",
                grow: 1,
                disabled: !mine || sent,
            },
            { type: "button", id: "guess", label: sent ? "已提交" : "猜平民词", hidden: !mine, disabled: sent },
        ] };
    },
    reactRow(view) {
        const box = view.state || {};
        const rd = Number(box.rd) || 1;
        const open = view.joined && view.stage === "p" && view.phase !== "deal" && view.phase !== "o"
            && (Number(LSPlayer.getLocal("ucReactRd")) || 0) !== rd;
        return { type: "row", id: "react", gap: 6, wrap: true, hidden: !open, children: [
            { type: "button", id: "like", label: "👍 点赞" },
            { type: "button", id: "dislike", label: "👎 点踩" },
            { type: "button", id: "doubt", label: "❓ 疑惑" },
        ] };
    },
    note(view) {
        const text = String(LSPlayer.getLocal("ucNote") || "");
        return { type: "text", id: "note", text: text, color: "#d98b7a", hidden: !text };
    },
};

Party.define({
    key: Content.key,
    hostKey: Content.hostKey,
    ui: Content.ui,
    maxPlayers: Content.maxPlay,
    minPlayers: Content.minPlay,
    countMs: function () { return Content.countMs(); },
    rankMs: 0,
    empty: function () {
        return { ph: "deal", rd: 1, out: [], said: [], vt: {}, rb: 0, rg: 0 };
    },
    // 每一轮开头都会调。这个玩法自己管轮次，所以只在第一轮发词，
    // 之后的轮次由 Flow.nextRound 推进。
    // 库每轮开头都会调这个。本玩法自己管轮次（Flow.nextRound），
    // 所以只认第一次：再发一次词会把大家的身份和词全换掉。
    turnStart: function (game) {
        if ((game.r || 1) > 1) return null;
        return Flow.begin(game);
    },
    phaseEnd: function (game) {
        return Flow.phaseEnd(game);
    },
    // 有人离房。库已经把他从 p 里删了，这里要把他从发言顺序、票型里清掉，
    // 否则轮到他时会一直卡着，或者永远凑不齐票数。
    leave: function (game, member) {
        return Flow.onLeave(game, member);
    },
});
