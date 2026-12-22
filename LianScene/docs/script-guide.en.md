# Script writing guide

A function is a script in the asset library. Attach it to an image, model, primitive, or text node. Edit mode does not run scripts. While playing, the host calls only the entries the script actually defines.

## Entries

```js
function onNear() {}
function onClick() {}
function onMenu(entry) {}
function onTick() {}
function onUi(id, value) {}
function onMessage(member, params) {}
function menuItems() { return []; }
```

`onNear` runs once when you enter the range, and can run again after you leave and come back. `onClick` runs when the entity is clicked. If the menu has items, the menu opens first, then `onMenu(entry)` runs. `onTick` runs on the play refresh. Buttons, inputs, sliders, and checks on a script panel run `onUi(id, value)`. A LianScene Hidden message runs `onMessage(member, params)`, where `member` is the sender and `params` is the payload. Public Action and Activity messages do not run this callback.

Missing entries are not called. Do not write timers.

## Near and menu

The near radius reads a number from the panel, usually `nearRange`, in meters. Near does not run without a positive number. Use a number array for several ranges.

```js
let nearRange = 1.5; // Near radius [0.2, 8]
let ranges = [1, 2, 3]; // Ranges [0, 10]
```

Menu labels read a string array, usually `menuLabels`. `menuItems()` returns `{ label, entry }`. `label` uses the overridden array item. Empty strings are skipped.

```js
let menuLabels = ["Look", "Greet", ""]; // Menu [3]

function menuItems() {
    return menuLabels.map((label, entry) => ({ label, entry }));
}

function onMenu(entry) {
    LSUi.toast(menuLabels[entry] || "");
}
```

## Editable parameters

Do not add parameters in the panel. After save or check, the engine scans top-level variables with literal initial values. Numbers, text, number arrays, and string arrays are supported.

The comment on the same line is the alias. Aliases are not saved.

A number or number array may add `[min, max]` after the alias. The inspector then shows a slider. The range applies to every array item.

Array length comes from the initial array. You may also write `[length]` after the alias, for example `[3]`. Length is fixed. A node cannot add or remove items. `[3]` is a length. `[0, 8]` is a range.

```js
let nearRange = 1.5; // Near radius [0.2, 8]
let title = "Door"; // Title
let menuLabels = ["Look", "Greet", ""]; // Menu [3]
let ranges = [1, 2, 3]; // Ranges [3] [0, 10]
```

A node stores only overridden values. Unchanged values keep the script initials. Deleted variables drop their overrides. Overridden values are injected before the script runs.

A script may have at most 24 parameters, 16 array items, and 12000 characters.

## What a script can read

`LSScene`: mode, entity names, kinds, positions, and the scene book this plugin stores on the room.

`LSCharacter.list()`, `LSCharacter.self()`, `LSCharacter.get(member)`: member number, name, nickname, gender, position, facing, whether this is the current player, `ArousalSettings.Progress` (0 to 100), currently visible appearance, currently visible items, character `Pos`, and character `LianScene`.

`LSEvent`: entity, entry, menu `label` and `entry`, current `CurrentTime`, and the current panel `uiKey`. When a dedicated message arrives, it also has sender `from`, `target` (0 for a room broadcast), and `params`.

Hidden appearance and items are omitted. A missing nickname is an empty string.

## What a script cannot read

Account name, email, login, chat, whispers, friends, blacklist, notes, unworn items, lock passwords, money, ownership, lovers, arousal settings, gameplay settings, extension settings, reputation, room password, admin list, full `MapData`, `PrivateState`, and `Tether`.

Scripts also cannot see `window`, `Player`, `Character`, `ChatRoomCharacter`, `ChatRoomData`, or `ServerSend`.

## What a script can write

`LSPlayer.walkTo(x, z)`: walk the current player there.

`LSPlayer.setPose({ x, z, yaw })`: place the current player at that point.

`LSPlayer.setData(key, value)`, `LSPlayer.deleteData(key)`: change only the current player's `MapData.LianScene.data`.

`LSUi.toast(text)`: a local overlay only you can see.

`LSUi.show(tree)`: open a local panel. The same `tree.key` replaces that panel. Different keys can stay open together, up to 4. If key is omitted, the current entity id is used. Drag the title bar to move the panel. Closing and opening it again returns it to the position written by the script. Node types are `panel`, `row`, `col`, `text`, `button`, `input`, `slider`, `check`, `image`, and `spacer`. Buttons, inputs, sliders, and checks need an `id`. An image may use a scene asset `asset` or a `url`. URLs go through the download pipeline and the trust list. Nodes may set `color`, `background`, `font`, and `fontSize`. A panel may include a `css` string. CSS applies only inside that panel.

`LSUi.close(key)`: close one panel. If key is omitted, close the panels opened by the current entity.

`LSUi.patch(id, fields, key)`: change a control's text, value, or visibility.

Do not put functions in the tree. Handle actions in `onUi(id, value)`. Do not type passwords or account details into a script panel.

```js
let title = "Count"; // Title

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
            { type: "text", id: "num", text: "Now " + savedCount() },
            { type: "button", id: "plus", label: "Plus one" },
            { type: "button", id: "leave", label: "Leave" }
        ]
    });
}

function onUi(id) {
    if (id === "leave") LSUi.close("count");
    if (id !== "plus") return;
    const n = savedCount() + 1;
    LSPlayer.setData("count", n);
    LSUi.patch("num", { text: "Now " + n }, "count");
}
```

`LSChatRoom.sendAction(text)`, `LSChatRoom.sendActivity(text)`: send a public chat-room Action or Activity as the current player. One run may send at most two of these. They appear in the chat log. Scripts cannot listen for them in a callback.

`LSChatRoom.sendMessage(member, params)`: send a LianScene message to one player in the room. `LSChatRoom.sendMessageAll(params)`: send it to everyone in the room. Both go only through `ChatRoomMessageProcessHidden`. `Type` is fixed as `Hidden`, and `Content` is fixed as `LianScene`. They do not appear in the chat log. A script cannot change the message type or send any other Hidden message. Parameters may be numbers, text, booleans, null, and arrays or objects up to three levels deep. One run may send at most two dedicated messages. The other player needs this plugin, and the script must define `onMessage`, before the callback runs. A room broadcast is also delivered back to the sender.

Scripts cannot change the room scene, other people's data, arousal, or `Pos`.

## Tick and disconnect

Do not use `setTimeout` or `setInterval`. For delays, compare `LSEvent.time` inside `onTick`.

Tick runs only while the server is connected, you are in a chat room, and the scene is playing. Disconnect stops Tick at once. After reconnecting to the same room, continue from the synced player `MapData`. Store remembered state with `LSPlayer.setData`.

## Forbidden

No `import`, no dynamic loading, and no host names. A timeout or memory overflow stops the script and shows a message.
