# 脚本编写指南

脚本是资产库里的一段 JavaScript，挂到图片、模型、基本体或文字上。编辑模式不执行，游玩时宿主按入口函数调用。范例在 `docs/samples/scripts`：`计数-count.js`（最小单机）、`井字棋-tictactoe.js`（双人回合制）、`你画我猜-drawguess.js`（多人、画布、大数据）、`斗地主-doudizhu.js`（三人、随机发牌人、筹码）、`谁是卧底-undercover.js`（3 到 20 人、私信发词、面板内发言转播公屏）。

本文是写脚本的唯一依据。文中写明的行为都由插件保证，没写的不要假设。

## 1. 宿主负责什么，脚本负责什么

宿主已经做好、脚本不要重做的事：

- 沙箱、超时、内存上限、报错提示（同一节点同一条错误 5 秒内只提示一次）。
- 上下文复用：同一节点、同一份脚本和参数，顶层变量在多次回调之间保留。
- 消息来源标记：每条消息都带发送方节点 id（`LSEvent.node`），脚本可以按来源筛选。
- 大数据分段、压缩、hash 核对、缺段补发、限流、进房补发。
- 同一次回调内的读缓存：`LSCharacter.*` 和 `LSPlayer.getData` 在一次回调里只跨边界取一次，读多次不额外耗时。读到的是副本，改它不影响存档。
- 写入校验：`setData`、`setLocal` 等写不进时返回 `false`，原值不变，不会截断。
- 房间隔离：`MapData` 里的脚本数据离房后进别的房间会清空；同房刷新或掉线重连保留。
- 界面排版、窗口拖动、关闭按钮、确认框、画布缩放、指针采样、批量画线。

脚本自己负责：游戏规则、谁是权威（房主）、状态版本号、超时判定、反作弊校验、界面内容。

## 2. 运行环境

- 引擎是 QuickJS，支持 ES2020 语法（`let`、`const`、箭头函数、类、解构、模板字符串）。
- 每次回调最多 40 毫秒，整个上下文最多 8 MB 内存。超时、爆内存、栈溢出时上下文被销毁，下次回调从头执行脚本，顶层变量回到初始值。
- 普通异常（`throw`、读 `undefined` 的属性）只中断这一次回调，顶层变量保留。
- 脚本源码改动、`@param` 值改动、节点从场景消失、离开游玩、离开房间，上下文都会销毁。
- 没有定时器。延时一律在 `onTick` 里对照 `LSEvent.time`。
- 禁止出现这些词（注释里可以，字符串里也算）：`import` `export` `eval` `Function` `window` `document` `globalThis` `Player` `Character` `ChatRoomCharacter` `ChatRoomData` `ServerSend` `fetch` `XMLHttpRequest` `WebSocket` `Worker` `require` `process` `setTimeout` `setInterval` `setImmediate`。出现任何一个，脚本整份不运行。按整词匹配：`myCharacter`、`players` 不受影响；字符串里的独立单词 `"Player"`、`"export"` 会触发，界面文字请换别的写法，例如 `"玩家"`。

## 3. 入口函数

只写需要的入口，没写的不会被调用。入口必须是顶层的 `function 名字(...)` 声明。

```js
function onNear() {}                    // 走进靠近范围时一次
function onClick() {}                   // 点中实体
function menuItems() { return []; }     // 点中时的菜单，返回 [{ label, entry }]
function onMenu(entry) {}               // 选中菜单项
function onTick() {}                    // 每帧（约 60 次/秒）
function onUi(id, value) {}             // 界面操作
function onMessage(member, params) {}   // 收到本节点的专用消息
function onBigData(member, key, text) {}// 别人的一项大数据同步完成
function onPlayerJoin(member) {}        // 有人进房
function onPlayerLeave(member) {}       // 有人离房
function uiTree() { return null; }      // 返回当前界面树，供宿主自动刷新
```

调用规则：

- 每个玩家的客户端各自运行同一份脚本。没有服务器端，任何一方都看不到别人的局部变量。
- `onTick` 对房间里每个开着插件的人都跑，不管他有没有参与游戏。开头先判断"我是否相关"，不相关就立刻 `return`，否则所有旁观者都会掉帧。
- 点中实体时：`menuItems()` 返回非空就弹菜单并同时执行 `onClick`；返回空就只执行 `onClick`。
- `onNear` 离开范围后再进入会再次触发。靠近半径见第 4 节。
- `onPlayerJoin` 只报游玩开始之后进来的人。开始游玩时已在房间里的人不会补报，需要名单就用 `LSCharacter.list()`。
- `onMessage` 群发时发送者自己也会收到。
- `uiTree()` 存在且本节点有窗口开着时，宿主在每次其他回调之后调用它并刷新界面，也就是窗口开着时每帧至少调用一次。所以 `uiTree()` 要便宜：只读状态、拼对象，不要写数据、不要发消息。窗口没开时不调用。画布正在被拖动绘制时跳过刷新。
- 一次回调里抛出的异常不影响其他节点，也不影响本节点下一次回调。

## 4. 可改参数（@param）

顶层 `let`/`var`/`const` 变量，同一行注释以 `@param` 开头，就会出现在检查器里供房主修改。只支持字面量：数字、字符串、数字数组、字符串数组。函数里的变量、表达式、对象都不算。

```js
let nearRange = 1.5;            // @param 靠近半径 [0.2, 8]
let title = "门口";             // @param 标题
let menuLabels = ["查看", ""];   // @param 菜单 [2]
let ranges = [1, 2, 3];         // @param 多段 [3] [0, 10]
let tickCount = 0;              // 普通注释，不是参数
```

- `@param` 后面的文字是检查器里的显示名，最长 32 字。只写 `// @param` 时显示变量名。
- 数字和数字数组可写 `[最小, 最大]`，检查器显示滑条。数组的范围作用到每一项。
- 数组可写 `[长度]` 固定项数，例如 `[3]`。`[3]` 是长度，`[0, 8]` 才是范围。
- 一份脚本最多 24 个参数，数组最多 16 项。
- 节点只存改过的值。执行前宿主把覆盖值替换进脚本。删掉变量后，节点上的覆盖值一起丢掉。
- 参数改动会让上下文重建。

靠近半径：优先读名为 `nearRange` 的顶层数字变量；没有时用第一个数字或数字数组参数。取所有正数里最大的一个作为半径，单位米。没有正数就不触发 `onNear`。

菜单的习惯写法：

```js
let menuLabels = ["查看", "坐下", ""]; // @param 菜单 [3]

function menuItems() {
    return menuLabels.map((label, entry) => ({ label, entry })).filter((item) => item.label);
}

function onMenu(entry) {
    LSUi.toast(menuLabels[entry] || "");
}
```

菜单最多 16 项，`label` 为空的项不显示。

## 5. 数据存放：三种存储怎么选

- `LSPlayer.setData`（公开小数据）：房间里所有人可读。最多 32 项，单个字符串 4000 字，整份角色 MapData 不超过 64000 字节。同房刷新、掉线重连保留；离房后进别的房间清空。适合对局状态、准备、分数。
- `LSPlayer.setBigData`（公开大文本）：房间里所有人可读。每项一个字符串，最长 16000 字。只在内存，离开游玩或离房清空。适合笔迹、长文本、大棋盘。
- `LSPlayer.setLocal`（本机私有）：只有自己可读，每个节点各一份。最多 32 项，单个字符串 16000 字。离开游玩或离房清空。适合界面开关、输入草稿、不能公开的答案。

通用规则：

- 键名去掉首尾空格后最多 32 字，超长部分被截掉。不同玩法共用一个玩家的 `setData` 空间，键名请带玩法前缀，例如 `"ttt"`、`"dg"`。
- 值只能是数字、字符串、布尔、`null`，以及最多四层、每层最多 32 项的数组或对象。函数、`undefined`、`NaN`、超长字符串都会让写入失败。
- 写入返回 `true` 表示已保存（值相同也算），返回 `false` 表示没写进，原值不变。重要的写入要检查返回值。
- 读不到时 `getData`、`getLocal` 返回 `null`，`getBigData` 返回 `""`。
- 读到的是副本。改了要重新 `setData` 才生效。

`setData` 的同步语义：

- 写入立刻改本机，再由宿主合并后广播给别人。短时间内连续写同一键，别人可能只看到最后一次，中间值会被跳过。所以不要把"事件"写进 `setData`（例如"刚落了一子"），要写"完整状态"（整盘棋），并带一个递增的版本号让读方判断新旧。
- 别人看到你的新值通常要几百毫秒。不能假设写完后对方马上读到。
- 节点从场景消失时，只有它写过的键被清掉。

`setBigData` 的同步语义：

- 每个键只保留最新一份。正文变化后宿主自动发给全房；新进房、刚连上的人由宿主按 hash 核对后自动补发。脚本只管 `setBigData`，不用自己补要。
- 对方收全后触发他的 `onBigData(你的会员编号, key, text)`；也可以随时用 `LSCharacter.getBigData(member, key)` 读最近一次收全的正文。
- `LSPlayer.getBigData(key)` 读自己最近一次写入的正文。`deleteBigData(key)` 删掉自己这项并清掉本机收到的同键缓存。
- 正文按节点隔离：别的节点用同一个键也互不干扰。
- `LSPlayer.requestBigData(member, key)` 主动向对方要一次，一般用不到。

## 6. 消息

`LSChatRoom.sendMessage(member, params)` 发给房间里一个人，`LSChatRoom.sendMessageAll(params)` 发给全房（包括自己）。消息不进聊天栏，交给接收方场景里**所有**写了 `onMessage(发送者, params)` 的节点，因此不同节点、不同脚本之间可以互相通信。

- 回调里 `LSEvent.node` 是发送方脚本所在的节点 id，`LSEvent.entity` 是自己的节点 id。
- 只想收本节点自己发的消息（大多数独立玩法），在 `onMessage` 第一行写 `if (LSEvent.node !== LSEvent.entity) return;`。
- 跨节点通信时，在 `params` 里约定一个频道字段（例如 `{ ch: "door", k: "open" }`），接收方先判断 `ch` 再处理；想只接受某个节点，比较 `LSEvent.node`。节点 id 可从 `LSScene.entities` 查到。
- 同一台客户端上，A 节点 `sendMessageAll` 也会触发本机 B 节点的 `onMessage`，可用于本机节点联动。

- `params` 规则同存储值；整段 JSON 最长 2000 字。不要使用键 `__bd`，那是宿主大数据协议保留的。
- 每次回调最多发 6 条消息、2 条公屏。超出、对方不在房间、参数不合法时返回 `false`。
- 消息尽力送达，可能丢失（对方掉线、限流）。不要靠消息保存状态；状态放 `setData`，消息只做"请求"和"通知"，丢了能从状态里恢复。
- 不能信任 `params` 里自称的身份。发送者以回调参数 `member` 为准，它由服务器给出，不能伪造。
- 对方没开插件、或脚本没写 `onMessage` 时收不到。

`LSChatRoom.sendAction(text)`、`LSChatRoom.sendActivity(text)` 在公屏发 Action 或 Activity，所有人可见。脚本收不到公屏消息。

### LSRandom

- `int(n)`：`[0, n)` 内的安全随机整数。
- `shuffle(list)`：返回打乱后的新数组。

### LSCrypto

见第 9.5 节。耗时运算返回任务号，之后用 `poll` 取结果。

## 7. API 参考

### LSEvent（本次回调的信息，只读）

- `entity`：当前节点 id。`hook`：当前入口名。
- `time`：本机时钟，毫秒。只适合算本机经过的时间；不同玩家的时钟不一致，不要把它写进共享状态后让别人拿自己的时钟去比。
- `entry`、`label`：菜单项编号和文字。
- `uiKey`：触发 `onUi` 的窗口 key。
- `from`、`target`、`params`、`node`：收到消息时的发送者、目标（群发为 0）、参数、发送方节点 id（宿主消息为空字符串）。
- `member`：`onPlayerJoin` / `onPlayerLeave` 的会员编号。

### LSScene

- `mode`：场景模式。`room`：当前房间名。
- `entities`：场景里的实体 `{ id, name, kind, x, y, z }` 列表，读到时才取。
- `book`：房间场景册，读到时才取。
- `addLocal(node)`、`updateLocal(id, patch)`、`removeLocal(id)`、`localList()`：本机个人节点，只自己看得到；生成它的实体消失后一起去掉。
- `addLocalAsset(asset)`、`updateLocalAsset(id, patch)`、`removeLocalAsset(id)`、`localAssets()`：本机个人资产。

### LSCharacter（房间里的人，只读）

- `list()`：当前房间所有人。`self()`：自己，取不到时为 `null`。`get(member)`：某人，不在房间为 `null`。
- 每个人：`member`、`name`、`nickname`（没有时为空字符串）、`labelColor`、`gender`、`x`、`y`、`z`、`yaw`、`self`、`arousal`（0 到 100）、`pos`、`dataReady`。读到 `appearance`、`items`、`lianScene` 时才取外观、可见物品、场景数据。
- `online(member)`：此人是否在房间。
- `dataReady(member)`：此人的场景数据是否已同步到本机。刚进房或重连的人会先 `online` 为真、`dataReady` 为假，这时读到的数据是空的，不代表他退出了游戏。对方数据到达，或等满 8 秒仍没有数据，就变为真。自己在本机场景就绪后为真。
- `getData(member, key)`：读此人 `setData` 写的值，没有为 `null`。
- `getBigData(member, key)`：读此人这项大数据最近一次收全的正文，没有为 `""`。

读不到账号、聊天、好友、锁、金钱、所有权、各种设置、未穿戴物品、全量 MapData。

### LSPlayer（自己，可写）

- `walkTo(x, z)`：走过去。`setPose({ x, z, yaw })`：瞬移。
- `getData(key)` / `setData(key, value)` / `deleteData(key)`：见第 5 节，写入返回布尔值。
- `getBigData(key)` / `setBigData(key, text)` / `deleteBigData(key)` / `requestBigData(member, key)`：见第 5 节。
- `getLocal(key)` / `setLocal(key, value)` / `deleteLocal(key)`：见第 5 节，写入返回布尔值。

### LSUi（本机界面）

- `toast(text)`：浮层提示，只自己看见。
- `alert(text)`：只有"确定"的弹窗。
- `confirm(id, text)`：确定/取消弹窗。之后执行 `onUi(id, true或false)`。
- `show(tree)`：打开或更新窗口。同节点同 `key` 是同一个窗口；没写 `key` 时用节点 id。每个节点最多 4 个窗口。
- `update(tree)`：只更新已开的窗口，窗口关着时什么也不做。
- `patch(id, fields, key)`：只改一个控件的 `label`、`text`、`value`、`hidden`、`disabled`、`min`、`max`、`color`、`background`、`fontSize`。
- `close(key)`：关窗口，不写 `key` 时关本节点所有窗口。`shown(key)`：窗口是否开着。
- `line(id, x1, y1, x2, y2, color, width)`：在画布上画一条线，两点相同画一个点。
- `lines(id, points, color, width)`：一次画一条折线，`points` 是扁平数组 `[x1, y1, x2, y2, ...]`，最多 4096 个点。重绘整幅画时用它，比循环调 `line` 快得多。
- `clearCanvas(id)`：清空画布。
- 画布坐标是 0 到 511 的正方形网格，`width` 默认 3。

### LSChatRoom

见第 6 节：`sendMessage`、`sendMessageAll`、`sendAction`、`sendActivity`，都返回布尔值。

## 8. 界面树

根节点是 `panel`，字段：`key`、`title`、`x`、`y`、`w`、`h`（相对房间画面的比例 0 到 1）、`css`、`children`。窗口右下角可以拖动缩放。初始宽高由脚本的 `w`、`h` 决定。

节点类型：

- 容器：`panel`、`row`（横排）、`col`（竖排）、`grid`（`cols` 列数 1 到 8，或 `tracks` 如 `"minmax(0,1fr) 200px"`）。
- 显示：`text`（`text`）、`image`（`asset` 场景图片资产 id 或 `url`）、`spacer`。
- 操作：`button`（`label`）、`input`（`value`，可写 `submit: "按钮id"` 让回车触发该按钮）、`slider`（`value`、`min`、`max`）、`check`（`label`、`value`）、`canvas`（`draw: true` 接收指针）。操作类节点必须有 `id`，没有 `id` 的会被丢掉。

通用字段：`id`（最长 32 字）、`hidden`、`disabled`、`color`、`background`、`font`、`fontSize`（12 到 32）、`align`、`gap`（0 到 40）、`grow`（0 到 8，分配剩余空间）、`wide`、`high`（像素 8 到 800）、`ratio`（宽高比 0.1 到 10）、`place`（`start` `center` `end` `stretch`）、`pack`（`start` `center` `end` `between`）、`wrap`、`fit`（`contain` `cover` `fill`）、`clip`（`hidden` `auto`）。

窄屏适配由宿主负责，脚本照常写桌面布局即可：

- `wide` 和 `high` 是想要的尺寸而不是死值。容器更窄时元素会自己缩，不会撑破同一行。
- 要保持形状的方格（棋盘格、牌面）写 `ratio` 而不是 `high`，高度按宽度算，窄屏上不会被压成细条。
- 面板内容区窄于 360 像素时，用固定像素轨道的 `grid`（侧栏加主区）自动变成单列，`row` 自动换行。`cols` 那种等分列不变，九宫格仍是三列。

限制：每个窗口最多 320 个节点、6 层；文字最长 200 字；面板 `css` 最长 4000 字，只能改颜色、字体、圆角、边框、阴影，作用域限定在本窗口。

节点的 `css` 字段写类名，可以写多个用空格分开，配合面板 `css` 里定义的样式用。类名只认字母或下划线开头，不能用 `lsu-` 开头。按钮和文字的自带外观优先级为零，所以脚本定义的底色、边框能盖过去。排版属性（位置、宽高、间距、弹性、网格）一律由节点字段决定，写在 `css` 里会被删掉。

事件：

- `button`：`onUi(id, true)`。
- `input`：失焦或回车时 `onUi(id, 文字)`。打字过程中不触发，宿主会保留未提交的草稿，界面刷新不会冲掉。写了 `submit` 时，回车先提交文字，再触发 `onUi(submit, true)`。
- `slider`：`onUi(id, 数字)`。`check`：`onUi(id, true或false)`。
- `canvas` 且 `draw: true`：`onUi(id, "d:12,40|m:13,41|u:14,42")`，`d` 按下、`m` 移动、`u` 抬起，坐标 0 到 511。拖动中按帧分批交出，一批可能含多个点。宿主不替脚本画线，脚本收到点后自己调用 `LSUi.line` / `LSUi.lines`。
- 标题栏 × 和 Escape：`onUi("close", true)`。写了 `onUi` 的脚本必须自己处理 `"close"`（通常调 `LSUi.close()`），否则窗口关不掉。没写 `onUi` 时宿主直接关。
- `disabled: true` 的控件不触发事件。

刷新：

- 写了 `uiTree()` 就让宿主刷新，打开时 `LSUi.show(uiTree())` 一次即可，不要在 `onTick` 里反复 `show`。
- 刷新时结构不变（每层节点类型、`id`、子节点数量相同）只改文字和数值，输入焦点和画布内容保留。结构变了会重建这个窗口的控件，但同 `id` 的画布内容仍保留。为了稳定，用 `hidden` 切换显隐，不要增删节点。
- 节点从场景消失时它的窗口立即关闭。

## 9. 基础库

插件自带几份版本化脚本库。在文件开头的注释里写 `// @use 名字@主版本`，宿主会在游戏正文之前把库装进同一个沙箱。库对象会被冻结，游戏里再声明同名变量会加载失败。

```js
// @use table@1
// @use table-ui@1
```

- 只认文件开头连续注释和空行里的 `@use`。名字或版本不认识时，整份脚本不运行，提示更新插件。
- 同一个 `@1` 只修不改协议的问题。改存档或消息格式会新增 `@2`，旧版本继续随插件发布。
- 库可以提供 `onTick`、`onMessage`、`onPlayerLeave`。游戏自己写了同名入口时，用自己的版本，并在里面调用 `Table.onTick()` 这类函数。
- `onClick`、`onUi`、`uiTree` 一律由游戏自己写。

### 9.1 core@1

`Room`、`Store`、`Gate`、`Rand`。`Rand.int` / `Rand.shuffle` 走宿主的安全随机数。

### 9.2 table@1

多桌并存的房主对局。游戏调用 `Table.define({ key, seats: { min, max }, empty, play })`，再用 `Table.view()` 读状态，用 `Table.create` / `join` / `ready` / `act` / `restart` / `finish` / `quit` 操作。动作失败时返回 `busy`、`full`、`notTurn`、`offline`、`watching`。

`finish` 散掉整桌，`quit` 只退自己这一席：客人用 `quit` 离开时这一局按 `leave` 收尾，桌子还在，重开后座位空出来让别人加入；房主调 `quit` 等同散桌。

可选：自定义阶段、`turnMs`、`timeout`、`Table.collect`、出局、`dealer`。桌主在没人行动时用 `Table.advance(played)` 推进局面，`played` 的写法和 `play` 的返回值相同。`table-ui@1` 只提供列表、座位、按钮等界面片段。

### 9.3 party@1

一个大厅、可交接的房主、准备倒计时、轮次和限时阶段。游戏调用 `Party.define(...)`，用 `Party.view()` 画界面。

### 9.4 deck@1 与 chips@1

`Cards.define({ secret: "host" })` 或 `"sealed"`。开局后由桌主调用 `Cards.deal({ deck, hands, rest })`，同一局重复调用无效；整副牌最多 64 张。底牌用 `Cards.giveRest(member)` 给人，`Cards.restShown()` 看底牌。发牌后用 `Cards.mine()`、`Cards.play()`、`Cards.shown()`。`host` 模式可由本局发牌人看见全部牌；`sealed` 模式谁都看不到别人的牌。三人 54 张的 sealed 发牌大约 3 到 5 秒，期间用 `Cards.progress()` 显示进度。

`Chips.define({ start: 1000 })`，`Chips.of(member)`，房主 `Chips.pay({...})`。筹码只在本房间、本桌有效。

### 9.5 宿主原语

- `LSRandom.int(n)`、`LSRandom.shuffle(list)`
- `LSCrypto`：`newKey`、`share`、`encode`、`lock`、`unlock`、`rekey`、`open`、`shuffle`、`poll`。私钥留在插件里，脚本只拿到钥匙编号。`rekey(旧钥匙, 新钥匙, 点)` 等于先解锁再上锁。`open(每张牌的钥匙列表, 点)` 一次解开一张牌上的全部锁。

## 10. 多人玩法的写法

优先用第 9 节的基础库。下面这些约定在不用库、自己写同步时仍然适用。插件只提供存储和消息，不提供"游戏服务器"。

### 10.1 单一权威（房主）

- 选一个人做房主，只有房主改对局状态，写进他自己的 `setData`。其他人只读房主的数据来显示。
- 其他人想操作时 `sendMessage(房主, { k: "move", ... })`，房主在 `onMessage` 里校验后更新状态。
- 房主选法要让每个客户端独立算出同一个结果，例如"已加入且 `dataReady` 的人里会员编号最小的"。不要用"谁先点"这种各端看法不同的规则。
- 房主离开（`onPlayerLeave` 或 `online` 为假）时，按同一规则选出新房主，新房主从旧状态接手。

### 10.2 状态而不是事件

- 共享状态写成完整快照，带递增版本号 `v` 和对局 id。读方只接受比自己见过的更新的版本。
- 因为 `setData` 会合并，同一帧连写两次只有最后一次可见。

### 10.3 校验与反作弊

- 房主处理每条请求时都要检查：发送者（回调里的 `member`）是否是对局成员、是不是轮到他、操作是否合法、对局 id 和版本是否匹配。不合法就忽略。
- 同一请求可能重复到达，处理要幂等：重复落同一格、重复提交同一答案不应重复计分。
- 不能公开的内容（谜底、手牌）不要写进 `setData` 或 `setBigData`，那是全房可读的。放在知道它的人的 `setLocal` 里，需要时只把结果（"答对了"）或摘要（字数、提示）公开。

### 10.4 时间

- 计时只由房主做：房主用自己的 `LSEvent.time` 算截止，到点后改状态。
- 要给别人显示倒计时，写"剩余毫秒数"或"阶段"，让各端用自己的时钟从收到时开始倒数，不要传绝对时间戳让别人比较。

### 10.5 加入、离开、重连

- 玩家是否在局里以房主状态里的名单为准，不以"窗口是否打开"为准。
- `online` 为假：人已离房。`online` 为真但 `dataReady` 为假：人在、数据还没回来，稍等，不要判他离开。
- 掉线重连回同一房间后，自己的 `setData` 会恢复，脚本按存档继续。上下文可能已重建，顶层变量要能从存档重算，不要只存在变量里。
- 进新房间时 `setData` 已被清空，但仍建议在状态里存 `rm: LSScene.room`，读到不是本房间的状态就当作没有。

### 10.6 性能

- `onTick` 每帧运行，房间里每个人都跑。先用最便宜的判断退出，例如 `if (!LSPlayer.getData(KEY) && !LSUi.shown()) return;`。
- 同一回调里重复读 `LSCharacter` 和 `getData` 不额外跨边界，可以放心读；但不要每帧扫描大数组、解析大字符串。解析结果按版本号缓存到顶层变量。
- 只有状态真的变了才 `setData`、`setBigData`。宿主会跳过相同值，但比较也有成本。
- 画布重绘用 `LSUi.lines` 一笔一次，不要逐点调用 `line`。

## 11. 完整示例：多人共享计数器

一个最小但完整的多人模式：房主持有状态，别人发请求，所有人看同一个数。

```js
let title = "共享计数"; // @param 标题

const KEY = "cnt";
const UI = "cnt";

function me() {
    const self = LSCharacter.self();
    return self ? self.member : 0;
}

// 每个加入的人各写一份 { j, rm, n, v }。房主的 n 是权威值，其他人把房主的新值抄进自己那份，
// 房主离开后，接任者手里已经有最新的数。
function recOf(member) {
    const value = LSCharacter.getData(member, KEY);
    return value && typeof value === "object" && value.j && value.rm === LSScene.room ? value : null;
}

function host() {
    let best = 0;
    for (const person of LSCharacter.list()) {
        if (!person.dataReady || !recOf(person.member)) continue;
        if (!best || person.member < best) best = person.member;
    }
    return best;
}

function view() {
    const lead = host();
    return lead ? recOf(lead) : null;
}

function save(n, v) {
    return LSPlayer.setData(KEY, { j: 1, rm: LSScene.room, n: n, v: v });
}

function onClick() {
    const mine = recOf(me());
    if (!mine) {
        const live = view();
        save(live ? live.n : 0, live ? live.v : 0);
    }
    LSUi.show(uiTree());
}

function onTick() {
    const mine = recOf(me());
    if (!mine) return;                       // 没加入的人什么也不做
    if (host() === me()) return;             // 房主自己就是权威
    const live = view();
    if (live && live.v > mine.v) save(live.n, live.v);
}

function onMessage(member, params) {
    if (LSEvent.node && LSEvent.node !== LSEvent.entity) return;   // 只收本节点的消息
    if (!params || params.k !== "add" || host() !== me()) return;
    if (!recOf(member)) return;              // 只接受已加入的人
    const mine = recOf(me());
    save(mine.n + 1, mine.v + 1);
}

function onUi(id) {
    if (id === "close") {
        LSPlayer.deleteData(KEY);            // 关窗即退出
        return LSUi.close(UI);
    }
    if (id === "add") {
        const lead = host();
        if (lead === me()) onMessage(me(), { k: "add" });   // 房主直接本地处理
        else if (lead) LSChatRoom.sendMessage(lead, { k: "add" });
    }
}

function uiTree() {
    const live = view();
    return {
        type: "panel", key: UI, title: title,
        x: 0.1, y: 0.15, w: 0.3, h: 0.3,
        children: [
            { type: "text", id: "num", text: "当前 " + (live ? live.n : 0) },
            { type: "button", id: "add", label: "加一", disabled: !live },
        ],
    };
}
```

要点：房主由各端独立算出；只有房主改数；别人发请求；版本号决定新旧；没加入的人 `onTick` 第一行就返回；房主离开后最小编号的下一人自动接任，因为他已经抄着最新值。

## 12. 写完自查

- 有没有出现第 2 节的禁用词，包括字符串里的独立单词？
- 写了 `onUi` 时有没有处理 `"close"`？
- `onMessage` 是否先按 `LSEvent.node` 或频道字段筛掉别的节点的消息？
- 没参与游戏的人 `onTick` 是否第一行就返回？
- 共享状态有没有版本号和 `rm`？是否只有房主改？
- 所有收到的请求是否校验了发送者、轮次、合法性？是否幂等？
- 谜底等秘密是否只在 `setLocal`？
- 计时是否只在房主端？
- 重要写入是否检查了返回值？`uiTree()` 里有没有写数据或发消息？
- 上下文重建（顶层变量清零）后，能否从 `setData` 恢复？
