# 脚本编写指南

功能是资产库里的脚本，挂到图片、模型、基本体或文字上。编辑模式不执行。游玩时，脚本里写了哪个入口，宿主就调用哪个。

## 入口

```js
function onNear() {}
function onClick() {}
function onMenu(entry) {}
function onTick() {}
function onUi(id, value) {}
function onMessage(member, params) {}
function menuItems() { return []; }
```

走进靠近范围执行一次 `onNear`，离开后再进入可以再执行。点中实体执行 `onClick`。有菜单项时先弹出菜单，选中后再执行 `onMenu(entry)`。`onTick` 在游玩刷新时执行。界面上的按钮、输入、滑条、勾选会执行 `onUi(id, value)`。收到 LianScene 专用 Hidden 消息时执行 `onMessage(member, params)`，`member` 是发送者会员编号，`params` 是携带的参数。公屏 Action、Activity 不会进这个回调。

脚本里没有的入口不会被调用。不要自己写延时器。

## 靠近和菜单

靠近半径读面板上的数值，习惯写成 `nearRange`，单位米。没有有效正数就不跑靠近。多段范围写成数值数组。

```js
let nearRange = 1.5; // 靠近半径 [0.2, 8]
let ranges = [1, 2, 3]; // 多段 [0, 10]
```

菜单文字读字符串数组，习惯写成 `menuLabels`。`menuItems()` 返回 `{ label, entry }`。`label` 用覆盖后的数组项。空字符串不进菜单。

```js
let menuLabels = ["查看", "坐下", ""]; // 菜单 [3]

function menuItems() {
    return menuLabels.map((label, entry) => ({ label, entry }));
}

function onMenu(entry) {
    LSUi.toast(menuLabels[entry] || "");
}
```

## 可改参数

不用在面板里添加参数。保存或检查之后，引擎扫描顶层带字面初始值的变量。支持数值、文字、数值数组、字符串数组。

同一行 `//` 后面的文字是别名。别名不进存档。

数值或数值数组可以在别名后写 `[最小, 最大]`，检查器会出滑动条。数组的范围作用到每一项。

数组长度由初始数组决定。也可以在别名后写 `[长度]`，例如 `[3]`。长度固定，节点上不能加减项。`[3]` 是长度，`[0, 8]` 才是范围。

```js
let nearRange = 1.5; // 靠近半径 [0.2, 8]
let title = "门口"; // 标题
let menuLabels = ["查看", "打招呼", ""]; // 菜单 [3]
let ranges = [1, 2, 3]; // 多段 [3] [0, 10]
```

节点只存改过的覆盖值。没改过就用脚本初始值。代码里删掉的变量，节点上的覆盖值也丢掉。执行前把覆盖后的变量注入脚本。

一份脚本最多 24 个参数，数组最多 16 项，正文最多 12000 字。

## 能读什么

`LSScene`：模式、实体名称、种类、位置，以及房间里本插件保存的场景册。

`LSCharacter.list()`、`LSCharacter.self()`、`LSCharacter.get(会员编号)`：会员编号、名字、昵称、性别、位置、朝向、是否当前玩家、`ArousalSettings.Progress`（0 到 100）、当前可见外观、当前可见物品、角色 `Pos`、角色 `LianScene`。

`LSEvent`：实体、入口、菜单的 `label` 和 `entry`、当前 `CurrentTime`、当前界面的 `uiKey`。收到专用消息时还有发送者 `from`、目标 `target`（群发为 0）、参数 `params`。

看不见的外观和物品不提供。昵称没有时是空字符串。

## 不能读什么

账号名、邮箱、登录信息、聊天、悄悄话、好友、黑名单、备注、没穿上的物品、锁密码、金钱、所有权、恋人、兴奋设置、玩法设置、扩展设置、名声、房间密码、管理名单、全量 `MapData`、`PrivateState`、`Tether`。

脚本也拿不到 `window`、`Player`、`Character`、`ChatRoomCharacter`、`ChatRoomData`、`ServerSend`。

## 能写什么

`LSPlayer.walkTo(x, z)`：当前玩家走过去。

`LSPlayer.setPose({ x, z, yaw })`：把当前玩家放到该点。

`LSPlayer.setData(key, value)`、`LSPlayer.deleteData(key)`：只改当前玩家 `MapData.LianScene.data`。

`LSUi.toast(text)`：本地浮层提示，只有自己看得到。

`LSUi.show(tree)`：打开一块本地界面。`tree.key` 相同就替换同一块，不同可以同时开，最多 4 块。没写 key 时用当前实体。拖标题栏可以移动这块界面，关掉再打开会回到脚本写的位置。节点类型是 `panel`、`row`、`col`、`text`、`button`、`input`、`slider`、`check`、`image`、`spacer`。按钮、输入、滑条、勾选要有 `id`。图片可写场景资产 `asset` 或 `url`。网址走下载和白名单。可写 `color`、`background`、`font`、`fontSize`，面板可带一段 `css`。CSS 只作用在这块面板里。

`LSUi.close(key)`：关掉一块。不写 key 时关掉当前实体的界面。

`LSUi.patch(id, fields, key)`：改某一块里的控件文字、数值或显隐。

界面树里不要放函数。操作结果在 `onUi(id, value)` 里处理。不要在脚本界面里填密码或账号。

```js
let title = "计数"; // 标题

function savedCount() {
    const me = LSCharacter.self();
    const data = me && me.lianScene ? me.lianScene.data : null;
    return data && typeof data.count === "number" ? data.count : 0;
}

function onClick() {
    LSUi.show({
        type: "panel",
        key: "count",
        x: 0.08, y: 0.12, w: 0.42, h: 0.4,
        title: title,
        children: [
            { type: "text", id: "num", text: "当前 " + savedCount() },
            { type: "button", id: "plus", label: "加一" },
            { type: "button", id: "leave", label: "离开" }
        ]
    });
}

function onUi(id) {
    if (id === "leave") LSUi.close("count");
    if (id !== "plus") return;
    const n = savedCount() + 1;
    LSPlayer.setData("count", n);
    LSUi.patch("num", { text: "当前 " + n }, "count");
}
```

`LSChatRoom.sendAction(text)`、`LSChatRoom.sendActivity(text)`：公屏发送 Action 或 Activity，发送者是当前玩家。一次执行最多发两条。这两条会出现在聊天栏，脚本不能在回调里监听它们。

`LSChatRoom.sendMessage(member, params)`：给房间里指定玩家发一条 LianScene 专用消息。`LSChatRoom.sendMessageAll(params)`：群发给房间内玩家。这两条只走 `ChatRoomMessageProcessHidden`，`Type` 固定 `Hidden`，`Content` 固定为 `LianScene`，不会出现在聊天栏。脚本不能改消息类型，也不能发别的 Hidden。参数只能是数字、文字、是否、空值，以及最多三层的数组或对象。一次执行最多发两条专用消息。对方要开着本插件，并且脚本写了 `onMessage`，才会进回调。群发时发送者自己也会收到。

不能改房间场景，不能改别人的数据，不能改兴奋值，不能改 `Pos`。

## Tick 和掉线

不要使用 `setTimeout` 或 `setInterval`。需要延时就在 `onTick` 里对照 `LSEvent.time`。

只有连着服务器、人在聊天室、场景正在游玩时才跑 Tick。掉线立刻停。重连回到同一房间后，以同步回来的玩家 `MapData` 继续。要记住的状态写进 `LSPlayer.setData`。

## 禁止

不能 `import`，不能动态加载，不能碰宿主名字。超时或超内存会停掉并提示。
