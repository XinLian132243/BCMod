# Script writing guide

A function is a script in the asset library. Attach it to an image, model, primitive, or text node. Edit mode does not run scripts. While playing, the host calls only the entries the script actually defines. When creating a function, open the Examples tab. Example files live in `docs/samples/scripts`, named Chinese-English. `docs/samples` can also hold other kinds of examples later. Choosing an example creates a new inline script from that source.

## Entries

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

`onNear` runs once when you enter the range, and can run again after you leave and come back. `onClick` runs when the entity is clicked. If the menu has items, the menu opens first, then `onMenu(entry)` runs. `onTick` runs on the play refresh. Buttons, inputs, sliders, and checks on a script panel run `onUi(id, value)`. A LianScene Hidden message runs `onMessage(member, params)`, where `member` is the sender and `params` is the payload. A completed big-data sync runs `onBigData(member, key, text)`. Public Action and Activity messages do not run this callback. `onPlayerJoin(member)` runs when someone enters the room. `onPlayerLeave(member)` runs when someone leaves. People already in the room when play starts do not get a join event. `uiTree()` returns a panel tree. While that panel is open, the host refreshes it after related callbacks, so `onTick` does not need to call `show` or `update`.

Missing entries are not called. Do not write timers.

## Near and menu

The near radius reads a number from the panel, usually `nearRange`, in meters. Near does not run without a positive number. Use a number array for several ranges.

```js
let nearRange = 1.5; // @param Near radius [0.2, 8]
let ranges = [1, 2, 3]; // @param Ranges [0, 10]
```

Menu labels read a string array, usually `menuLabels`. `menuItems()` returns `{ label, entry }`. `label` uses the overridden array item. Empty strings are skipped.

```js
let menuLabels = ["Look", "Greet", ""]; // @param Menu [3]

function menuItems() {
    return menuLabels.map((label, entry) => ({ label, entry }));
}

function onMenu(entry) {
    LSUi.toast(menuLabels[entry] || "");
}
```

## Editable parameters

Do not add parameters in the panel. After save or check, the engine treats only top-level variables whose same-line comment starts with `@param` as editable parameters. An ordinary comment does not turn a variable into a parameter. Numbers, text, number arrays, and string arrays are supported.

The text after `@param` is the alias. Aliases are not saved. A bare `// @param` is enough; the panel then shows the variable name.

A number or number array may add `[min, max]` after the alias. The inspector then shows a slider. The range applies to every array item.

Array length comes from the initial array. You may also write `[length]` after the alias, for example `[3]`. Length is fixed. A node cannot add or remove items. `[3]` is a length. `[0, 8]` is a range.

```js
let nearRange = 1.5; // @param Near radius [0.2, 8]
let title = "Door"; // @param Title
let menuLabels = ["Look", "Greet", ""]; // @param Menu [3]
let ranges = [1, 2, 3]; // @param Ranges [3] [0, 10]
let tickCount = 0; // Internal counter
```

`tickCount` has only an ordinary comment, so it is not an editable parameter.

A node stores only overridden values. Unchanged values keep the script initials. Deleted variables drop their overrides. Overridden values are injected before the script runs.

A script may have at most 24 parameters and 16 array items. Source length is not capped on its own. Saving only checks the whole room packet limit.

## What a script can read

`LSScene`: mode, current room name `room`, entity names, kinds, positions, and the scene book this plugin stores on the room. The entity list and the scene book are loaded when `LSScene.entities` or `LSScene.book` is read.

`LSCharacter.list()`, `LSCharacter.self()`, `LSCharacter.get(member)`: member number, name, nickname, name color `labelColor`, gender, position, facing, whether this is the current player, `ArousalSettings.Progress` (0 to 100), currently visible appearance, currently visible items, character `Pos`, and character `LianScene`. `labelColor` matches the scene nameplate: the character `LabelColor` when it is a valid color, otherwise `White`. Appearance, items, and `LianScene` are loaded when those fields are read. Reading only the member number or nickname does not include them.

`LSCharacter.online(member)`: whether that person is still in the room. `LSCharacter.dataReady(member)`: whether that player's `MapData.LianScene` is ready. After a reconnect to the same room, the person can appear before the data arrives; then `online` is true and `dataReady` is false. `LSCharacter.getData(member, key)`: read one item from that player's `MapData.LianScene.data`, or `null` if it is missing. `LSCharacter.getBigData(member, key)`: read the latest completed big-data body for that player and key, or an empty string. Check `dataReady` before treating missing match data as a leave.

`LSEvent`: entity, entry, menu `label` and `entry`, current `CurrentTime`, and the current panel `uiKey`. When a dedicated message arrives, it also has sender `from`, `target` (0 for a room broadcast), and `params`. Join and leave events also have `member`.

Hidden appearance and items are omitted. A missing nickname is an empty string.

## What a script cannot read

Account name, email, login, chat, whispers, friends, blacklist, notes, unworn items, lock passwords, money, ownership, lovers, arousal settings, gameplay settings, extension settings, reputation, room password, admin list, full `MapData`, `PrivateState`, and `Tether`.

Scripts also cannot see `window`, `Player`, `Character`, `ChatRoomCharacter`, `ChatRoomData`, or `ServerSend`.

## What a script can write

`LSPlayer.walkTo(x, z)`: walk the current player there.

`LSPlayer.setPose({ x, z, yaw })`: place the current player at that point.

`LSPlayer.getData(key)`, `LSPlayer.setData(key, value)`, `LSPlayer.deleteData(key)`: read and write the current player's `MapData.LianScene.data`. `getData` returns `null` when the key is missing. This data syncs to other people in the room. At most 32 keys. One string may be at most 4000 characters. Objects and arrays may be at most four levels deep, with at most 32 items per level. A write is refused when the whole character MapData would exceed 64000 bytes. When a node leaves the scene, keys only that node wrote are cleared. If another node still in the scene also wrote the same key, that key stays.

`LSPlayer.getBigData(key)`, `LSPlayer.setBigData(key, text)`, `LSPlayer.deleteBigData(key)`: read and write the current player's big data for that key. This is a sync mechanism. One key keeps only the latest body, at most 16000 characters. The host splits by the Hidden protocol packet limit, so one chunk usually holds the whole body. A changed body is broadcast once and costs the sender one slot. Each body carries a hash. The receiver checks it against the hash of the body it already has. If they differ, the host asks with its local hash and any missing chunks. The sender stays silent when the hash already matches and nothing is missing, resends only the missing chunks when that is enough, and otherwise unicasts the current full body. While idle it announces only the hash, and it announces again when someone enters the room. Bodies, hashes, and requests all enter the shared send queue, paced at the client limit of 14 sends per 1200ms, with room left for walking MapData. An unsent older packet for the same key is replaced by the newer one. For the same hash, a receiver may ask and a sender may resend to one player at most 4 times, so the two sides cannot loop forever. If the same key is still syncing, only the latest body is kept. The script only calls `setBigData`; it does not poll to repair gaps. `LSPlayer.requestBigData(member, key)`: ask that player for the current body. It is usually unnecessary, because the host already checks the hash and asks. Read someone else's completed body with `LSCharacter.getBigData`. This data does not go into MapData, and it is cleared when play stops or you leave the room.

`LSPlayer.getLocal(key)`, `LSPlayer.setLocal(key, value)`, `LSPlayer.deleteLocal(key)`: local only, stored per entity. At most 32 keys. One string may be at most 16000 characters. Cleared when play stops or you leave the room. Other players cannot read it, and it is not saved. Use it for panel flags that do not need to sync.

`LSScene.addLocalAsset(asset)`, `LSScene.updateLocalAsset(id, patch)`, `LSScene.removeLocalAsset(id)`, `LSScene.localAssets()`: local personal assets. They stay on this machine and are not synced.

`LSScene.addLocal(node)`, `LSScene.updateLocal(id, patch)`, `LSScene.removeLocal(id)`, `LSScene.localList()`: local personal nodes, including post nodes. They stay on this machine. When the entity that created them disappears, those local nodes are removed too.

`LSUi.toast(text)`: a local overlay only you can see.

`LSUi.alert(text)`: a local prompt with only OK. `LSUi.confirm(id, text)`: a local confirm prompt with OK and Cancel. After the choice, `onUi(id, value)` runs. OK is `true`. Cancel, the backdrop, or Escape is `false`. While the prompt is open, Escape only closes the prompt.

`LSUi.show(tree)`: open a local panel. The panel belongs to the current entity. The same `tree.key` on that entity updates the panel in place. Different entities may reuse the same key. Different keys can stay open together, up to 4. If key is omitted, the current entity id is used. When the entity leaves the scene, its panels close immediately. Drag the title bar to move the panel across the whole room picture, including the character area on the right. Closing and opening it again returns it to the position written by the script. Node types are `panel`, `row`, `col`, `grid`, `text`, `button`, `input`, `slider`, `check`, `image`, `canvas`, and `spacer`. `grid` uses `cols` for the column count, default 2, max 8. It may also set `tracks`, for example `minmax(0,1fr) 200px`. Only `fr`, `px`, `%`, `auto`, and `minmax(0,1fr)` are accepted. Buttons, inputs, sliders, checks, and canvases need an `id`. An input may set `submit`; Enter commits the input, then fires `onUi` for that button `id`. Buttons, inputs, sliders, and checks may set `disabled: true`; the control turns gray and no longer fires. An image may use a scene asset `asset` or a `url`. URLs go through the download pipeline and the trust list. Nodes may set `color`, `background`, `font`, and `fontSize`. A panel may include a `css` string. CSS applies only inside that panel. A node may set `grow`: `0` means do not stretch, and a value above `0` shares leftover space. `wide` and `high` are pixel sizes. `w` and `h` are still fractions of the panel. `place` is the cross axis: `start`, `center`, `end`, or `stretch`. `pack` is the main axis: `start`, `center`, `end`, or `between`. `wrap` true allows wrapping. `fit` is for canvas and image: `contain`, `cover`, or `fill`. A canvas defaults to `contain` and sits at the top-left of its frame. `clip` is `hidden` or `auto`. The host lays these fields out. Panel `css` may change color, font, and radius only. It cannot change size, position, flex, wrapping, or clipping, and it cannot target the host's internal class names. A `canvas` keeps its pixels. The host wraps it in a layout frame that takes the leftover space. The picture becomes a square in the top-left of that frame, so the script does not size it. When `draw` is true, local pointer down, move, and up go to `onUi(id, value)`. `value` is the raw uncompressed points, for example `d:12,40|m:13,41|u:14,42`, with coordinates from 0 to 511. While the pointer is held, those points arrive once per frame and do not wait for release. The host only delivers these points and does not draw the trail. The script draws with `LSUi.line` after it receives the points. Refreshing the panel keeps the picture for the same `id`.

`LSUi.update(tree)`: change a panel that is already open. If the structure is unchanged, only text, color, visibility, and values change. The window and buttons stay. If the panel is closed, this does nothing and does not open it again. If the script defines `uiTree()`, the host refreshes the open panel. Without `uiTree()`, use `update` for frequent refresh. Do not call `show` from `onTick`.

`LSUi.close(key)`: close one panel. If key is omitted, close the panels opened by the current entity. The × on the title bar and Escape run `onUi("close", true)`. If the script defines `onUi`, the script decides whether to close. If it does not, the host closes the panel.

`LSUi.shown(key)`: whether that panel is open. If key is omitted, whether the current entity has an open panel.

`LSUi.patch(id, fields, key)`: change a control's text, value, color, or visibility. This also updates the existing control and does not close the panel.

`LSUi.line(id, x1, y1, x2, y2, color, width)`: draw a line on that canvas. Coordinates run from 0 to 511. `width` is the stroke width, and defaults to 3. The same point twice draws a dot. `LSUi.clearCanvas(id)`: clear that canvas, including while the pointer is held.

Do not put functions in the tree. Handle actions in `onUi(id, value)`. Do not type passwords or account details into a script panel.

```js
let title = "Count"; // @param Title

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
            { type: "text", id: "num", text: "Now " + savedCount() },
            { type: "button", id: "plus", label: "Plus one" },
            { type: "button", id: "leave", label: "Leave" }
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

`LSChatRoom.sendAction(text)`, `LSChatRoom.sendActivity(text)`: send a public chat-room Action or Activity as the current player. One run may send at most two of these. They appear in the chat log. Scripts cannot listen for them in a callback.

`LSChatRoom.sendMessage(member, params)`: send a LianScene message to one player in the room. `LSChatRoom.sendMessageAll(params)`: send it to everyone in the room. Both go only through `ChatRoomMessageProcessHidden`. `Type` is fixed as `Hidden`, and `Content` is fixed as `LianScene`. They do not appear in the chat log. A script cannot change the message type or send any other Hidden message. Parameters may be numbers, text, booleans, null, and arrays or objects up to four levels deep. One string may be at most 4000 characters. The whole JSON body may be at most 2000 characters. Character data and local values use the same depth. One run may send at most six dedicated messages. The other player needs this plugin, and the script must define `onMessage`, before the callback runs. A room broadcast is also delivered back to the sender. Do not use `__bd` in a parameter object. The host reserves that key for big-data sync packets.

Scripts cannot change the room scene, other people's data, arousal, or `Pos`.

## Tick and disconnect

Do not use `setTimeout` or `setInterval`. For delays, compare `LSEvent.time` inside `onTick`.

Tick runs only while the server is connected, you are in a chat room, and the scene is playing. Disconnect stops Tick at once. After reconnecting to the same room, the host restores and republishes the local `MapData.LianScene`. Wait until `LSCharacter.dataReady` is true before reading someone else's data. Leaving the room or switching to another room clears that snapshot, so it does not follow you. Store small state other people must see with `LSPlayer.setData`. Store a body that exceeds the MapData limit with `LSPlayer.setBigData`. Store temporary local state with `LSPlayer.setLocal`.

## Forbidden

No `import`, no dynamic loading, and no host names. A timeout or memory overflow stops the script and shows a message.
