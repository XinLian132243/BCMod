# 脚本编写指南

功能是资产库里的脚本，挂到图片、模型、基本体或文字上。编辑模式不执行。游玩时，脚本里写了哪个入口，宿主就调用哪个。创建功能时可以打开「范例」页签。范例文件在 `docs/samples/scripts`，文件名是中文-英文。`docs/samples` 以后也可以放其他类型的范例。选中一个范例，就会按这份正文新建一条内嵌脚本。

## 入口

```js
function onNear() {}
function onClick() {}
function onMenu(entry) {}
function onTick() {}
function onUi(id, value) {}
function onMessage(member, params) {}
function onBigData(member, key, text) {}
function onPlayerJoin(member) {}
function onPlayerLeave(member) {}
function menuItems() { return []; }
function uiTree() { return null; }
```

走进靠近范围执行一次 `onNear`，离开后再进入可以再执行。点中实体执行 `onClick`。有菜单项时先弹出菜单，选中后再执行 `onMenu(entry)`。`onTick` 在游玩刷新时执行。界面上的按钮、输入、滑条、勾选会执行 `onUi(id, value)`。收到 LianScene 专用 Hidden 消息时执行 `onMessage(member, params)`，`member` 是发送者会员编号，`params` 是携带的参数。一项大数据同步完成后执行 `onBigData(member, key, text)`。公屏 Action、Activity 不会进这个回调。有人进房执行 `onPlayerJoin(member)`，有人离房执行 `onPlayerLeave(member)`。开始游玩时已经在房间里的人不会补发进入。`uiTree()` 返回界面树。这块界面开着时，宿主在每次相关回调后用它刷新，不必在 `onTick` 里反复 `show` 或 `update`。

脚本里没有的入口不会被调用。不要自己写延时器。

## 靠近和菜单

靠近半径读面板上的数值，习惯写成 `nearRange`，单位米。没有有效正数就不跑靠近。多段范围写成数值数组。

```js
let nearRange = 1.5; // @param 靠近半径 [0.2, 8]
let ranges = [1, 2, 3]; // @param 多段 [0, 10]
```

菜单文字读字符串数组，习惯写成 `menuLabels`。`menuItems()` 返回 `{ label, entry }`。`label` 用覆盖后的数组项。空字符串不进菜单。

```js
let menuLabels = ["查看", "坐下", ""]; // @param 菜单 [3]

function menuItems() {
    return menuLabels.map((label, entry) => ({ label, entry }));
}

function onMenu(entry) {
    LSUi.toast(menuLabels[entry] || "");
}
```

## 可改参数

不用在面板里添加参数。保存或检查之后，引擎只把同行注释以 `@param` 开头的顶层变量收成可改参数。普通注释不会把变量变成参数，避免和别人的注释习惯冲突。支持数值、文字、数值数组、字符串数组。

`@param` 后面的文字是别名。别名不进存档。只写 `// @param` 也可以，面板上显示变量名。

数值或数值数组可以在别名后写 `[最小, 最大]`，检查器会出滑动条。数组的范围作用到每一项。

数组长度由初始数组决定。也可以在别名后写 `[长度]`，例如 `[3]`。长度固定，节点上不能加减项。`[3]` 是长度，`[0, 8]` 才是范围。

```js
let nearRange = 1.5; // @param 靠近半径 [0.2, 8]
let title = "门口"; // @param 标题
let menuLabels = ["查看", "打招呼", ""]; // @param 菜单 [3]
let ranges = [1, 2, 3]; // @param 多段 [3] [0, 10]
let tickCount = 0; // 内部计数
```

上面的 `tickCount` 只有普通注释，不是编辑参数。

节点只存改过的覆盖值。没改过就用脚本初始值。代码里删掉的变量，节点上的覆盖值也丢掉。执行前把覆盖后的变量注入脚本。

一份脚本最多 24 个参数，数组最多 16 项。正文不单独限字数，保存时只看房间整包上限。

## 能读什么

`LSScene`：模式、当前房间名 `room`、实体名称、种类、位置，以及房间里本插件保存的场景册。实体列表和场景册在读到 `LSScene.entities`、`LSScene.book` 时才取。

`LSCharacter.list()`、`LSCharacter.self()`、`LSCharacter.get(会员编号)`：会员编号、名字、昵称、名字颜色 `labelColor`、性别、位置、朝向、是否当前玩家、`ArousalSettings.Progress`（0 到 100）、当前可见外观、当前可见物品、角色 `Pos`、角色 `LianScene`。`labelColor` 与场景名牌相同：角色 `LabelColor` 合法时用该颜色，否则为 `White`。外观、物品和 `LianScene` 在读到对应字段时才取；只看会员编号或昵称时不会带上这些内容。

`LSCharacter.online(会员编号)`：这个人现在是否还在房间里。`LSCharacter.dataReady(会员编号)`：这个人的 `MapData.LianScene` 是否已经就绪。同房重连后，人先回到房间、数据稍后才同步回来，这时 `online` 为真、`dataReady` 为假。`LSCharacter.getData(会员编号, key)`：读该玩家 `MapData.LianScene.data` 里的一项，没有则是 `null`。`LSCharacter.getBigData(会员编号, key)`：读该玩家这项大数据最近一次同步完成的正文，没有则是空字符串。读对局状态前先看 `dataReady`，不要把尚未同步回来的空数据当成对方已经离开。

`LSEvent`：实体、入口、菜单的 `label` 和 `entry`、当前 `CurrentTime`、当前界面的 `uiKey`。收到专用消息时还有发送者 `from`、目标 `target`（群发为 0）、参数 `params`。进出房间时还有 `member`。

看不见的外观和物品不提供。昵称没有时是空字符串。

## 不能读什么

账号名、邮箱、登录信息、聊天、悄悄话、好友、黑名单、备注、没穿上的物品、锁密码、金钱、所有权、恋人、兴奋设置、玩法设置、扩展设置、名声、房间密码、管理名单、全量 `MapData`、`PrivateState`、`Tether`。

脚本也拿不到 `window`、`Player`、`Character`、`ChatRoomCharacter`、`ChatRoomData`、`ServerSend`。

## 能写什么

`LSPlayer.walkTo(x, z)`：当前玩家走过去。

`LSPlayer.setPose({ x, z, yaw })`：把当前玩家放到该点。

`LSPlayer.getData(key)`、`LSPlayer.setData(key, value)`、`LSPlayer.deleteData(key)`：读写当前玩家 `MapData.LianScene.data`。没有该项时 `getData` 返回 `null`。这份数据会同步给房间里的其他人。最多 32 项，单个字符串最长 4000 字，对象和数组最多四层、每层最多 32 项。整份角色 MapData 超过 64000 字节时这次写入会被拒绝。节点从场景里消失后，只有它写过的键会清掉；别的还在场的节点也写过同一键时，这项留下。

`LSPlayer.getBigData(key)`、`LSPlayer.setBigData(key, text)`、`LSPlayer.deleteBigData(key)`：读写当前玩家这项大数据。这是同步机制，同一键只保留最新正文，最长 16000 字。宿主按 Hidden 协议包上限分段，一段通常能装下整份正文。正文变化时群发一次，只占发送方一条额度。每份正文带 hash。接收方用自己已有正文的 hash 核对；对不上就由宿主带上本地 hash 和缺段向对方索取。对方 hash 已相同且没有缺段就不回；只缺几段就只补那几段；否则才单播当前完整正文。空闲时只广播 hash，有人进房也会再广播一次 hash。正文、hash 和索取都进统一发送队列，按客户端 14 条 / 1200ms 限流，并给走路 MapData 留额度。同一键上未发出的旧包会被新包替换。同一 hash 上索取和按人补发最多 4 次，避免来回空转。同一键上一代还没结束时，只保留最新一份。脚本只要 `setBigData`，不必自己轮询补要。`LSPlayer.requestBigData(会员编号, key)`：向对方要这项当前正文，一般不用；宿主已经按 hash 核对并索取。别人写好的内容用 `LSCharacter.getBigData` 读取。这项数据不进 MapData，离开游玩或离开房间后清空。

`LSPlayer.getLocal(key)`、`LSPlayer.setLocal(key, value)`、`LSPlayer.deleteLocal(key)`：只存在本机，按当前实体分开。最多 32 项，单个字符串最长 16000 字。离开游玩或离开房间后清空。别人读不到，也不进存档。适合记界面开关这类不必同步的状态。

`LSScene.addLocalAsset(asset)`、`LSScene.updateLocalAsset(id, patch)`、`LSScene.removeLocalAsset(id)`、`LSScene.localAssets()`：本机个人资产。只存在本机，不同步。

`LSScene.addLocal(node)`、`LSScene.updateLocal(id, patch)`、`LSScene.removeLocal(id)`、`LSScene.localList()`：本机个人节点，种类和分享节点相同，也可以是后处理。只存在本机。生成它的实体消失后，这些本地节点一起去掉。

`LSUi.toast(text)`：本地浮层提示，只有自己看得到。

`LSUi.alert(text)`：本地提示弹窗，只有确定。`LSUi.confirm(id, text)`：本地确认弹窗，有确定和取消。点完后执行 `onUi(id, value)`，确定为 `true`，取消、点空白或 Escape 为 `false`。弹窗开着时 Escape 只关弹窗。

`LSUi.show(tree)`：打开一块本地界面。窗口只属于当前实体。同一实体里 `tree.key` 相同就更新同一块，不会先关掉再打开。不同实体可以用相同 key。不同 key 可以同时开，最多 4 块。没写 key 时用当前实体。实体从场景里消失后，它的窗口会立刻关掉。拖标题栏可以在整幅房间画面里移动，包括右侧角色区域。关掉再打开会回到脚本写的位置。节点类型是 `panel`、`row`、`col`、`grid`、`text`、`button`、`input`、`slider`、`check`、`image`、`canvas`、`spacer`。`grid` 用 `cols` 指定列数，默认 2，最多 8。也可以写 `tracks`，例如 `minmax(0,1fr) 200px`，只接受 `fr`、`px`、`%`、`auto` 和 `minmax(0,1fr)`。按钮、输入、滑条、勾选、画布要有 `id`。输入可写 `submit`，回车时先提交输入，再按该按钮 `id` 触发一次 `onUi`。按钮、输入、滑条、勾选可写 `disabled: true`，控件变灰且不再触发操作。图片可写场景资产 `asset` 或 `url`。网址走下载和白名单。可写 `color`、`background`、`font`、`fontSize`，面板可带一段 `css`。CSS 只作用在这块面板里。节点可写 `grow`：`0` 表示不拉伸，大于 `0` 表示按比例分配剩余空间。`wide`、`high` 是像素宽高。`w`、`h` 仍是相对面板的比例。`place` 是交叉方向，取值 `start`、`center`、`end`、`stretch`。`pack` 是主方向，取值 `start`、`center`、`end`、`between`。`wrap` 为真时允许换行。`fit` 用于画布和图片，取值 `contain`、`cover`、`fill`。画布默认 `contain`，并靠在框的左上。`clip` 取值 `hidden` 或 `auto`。这些字段由宿主排版。面板 `css` 只能改颜色、字体和圆角，不能改宽高、定位、伸缩、换行和裁切，也不能改宿主的内部类名。`canvas` 是一块可保留画面的画布。宿主会给它套一个布局框，框占剩余空间，画面按框的宽高收成左上角的正方形，脚本不用自己算尺寸。`draw: true` 时，本机指针按下、移动、抬起会交给 `onUi(id, value)`，`value` 是未压缩的原始点，例如 `d:12,40|m:13,41|u:14,42`，坐标范围 0 到 511。拖动过程中宿主会按帧交出这些点，不必等到抬起。宿主只交出这些点，不替脚本画线。脚本收到点后自己调用 `LSUi.line`。界面刷新时同一 `id` 的画面保留。

`LSUi.update(tree)`：只改已经打开的同一块界面。结构不变时只改文字、颜色、显隐和数值，窗口和按钮都留着。界面已经关掉时什么也不做，不会重新打开。脚本写了 `uiTree()` 时，开着的界面由宿主刷新。没有 `uiTree()` 时，频繁刷新用 `update`，不要在 `onTick` 里反复 `show`。

`LSUi.close(key)`：关掉一块。不写 key 时关掉当前实体的界面。标题栏的 × 和 Escape 会执行 `onUi("close", true)`。脚本写了 `onUi` 时由脚本决定是否关闭；没写 `onUi` 时宿主直接关掉。

`LSUi.shown(key)`：这块界面现在是否开着。不写 key 时看当前实体有没有开着的界面。

`LSUi.patch(id, fields, key)`：改某一块里的控件文字、数值、颜色或显隐。同样只改现有控件，不关窗。

`LSUi.line(id, x1, y1, x2, y2, color, width)`：在指定画布上画一条线。坐标范围 0 到 511。`width` 是线宽，不写时为 3。两点相同时画一个点。`LSUi.clearCanvas(id)`：清空指定画布，拖动过程中也可以清。

界面树里不要放函数。操作结果在 `onUi(id, value)` 里处理。不要在脚本界面里填密码或账号。

```js
let title = "计数"; // @param 标题

function savedCount() {
    const value = LSPlayer.getData("count");
    return typeof value === "number" ? value : 0;
}

function uiTree() {
    return {
        type: "panel",
        key: "count",
        x: 0.08, y: 0.12, w: 0.42, h: 0.4,
        title: title,
        children: [
            { type: "text", id: "num", text: "当前 " + savedCount() },
            { type: "button", id: "plus", label: "加一" },
            { type: "button", id: "leave", label: "离开" }
        ]
    };
}

function onClick() {
    LSUi.show(uiTree());
}

function onUi(id) {
    if (id === "leave") LSUi.close("count");
    if (id !== "plus") return;
    LSPlayer.setData("count", savedCount() + 1);
}
```

`LSChatRoom.sendAction(text)`、`LSChatRoom.sendActivity(text)`：公屏发送 Action 或 Activity，发送者是当前玩家。一次执行最多发两条。这两条会出现在聊天栏，脚本不能在回调里监听它们。

`LSChatRoom.sendMessage(member, params)`：给房间里指定玩家发一条 LianScene 专用消息。`LSChatRoom.sendMessageAll(params)`：群发给房间内玩家。这两条只走 `ChatRoomMessageProcessHidden`，`Type` 固定 `Hidden`，`Content` 固定为 `LianScene`，不会出现在聊天栏。脚本不能改消息类型，也不能发别的 Hidden。参数只能是数字、文字、是否、空值，以及最多四层的数组或对象。单个字符串最长 4000 字，整段 JSON 最长 2000 字。角色数据和本机 local 也按这个深度收。一次执行最多发六条专用消息。对方要开着本插件，并且脚本写了 `onMessage`，才会进回调。群发时发送者自己也会收到。参数对象不要使用 `__bd`，这是宿主大数据同步协议占用的键。

不能改房间场景，不能改别人的数据，不能改兴奋值，不能改 `Pos`。

## Tick 和掉线

不要使用 `setTimeout` 或 `setInterval`。需要延时就在 `onTick` 里对照 `LSEvent.time`。

只有连着服务器、人在聊天室、场景正在游玩时才跑 Tick。掉线立刻停。重连回到同一房间后，宿主会恢复并重播本机 `MapData.LianScene`，别人要等 `LSCharacter.dataReady` 为真再读对方数据。离开房间或换到别的房间时，这份快照清空，不会带到新房间。要让别人看见的小状态写进 `LSPlayer.setData`。超过 MapData 上限的正文用 `LSPlayer.setBigData`。只给自己看的临时状态写进 `LSPlayer.setLocal`。

## 禁止

不能 `import`，不能动态加载，不能碰宿主名字。超时或超内存会停掉并提示。
