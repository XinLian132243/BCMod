# Script Guide

A script is a piece of JavaScript in the asset library, attached to an image, model, primitive or text. It does not run in edit mode; in play mode the host calls its entry functions. Samples live in `docs/samples/scripts`: `计数-count.js` (minimal, single player), `井字棋-tictactoe.js` (two-player turns), `你画我猜-drawguess.js` (multiplayer, canvas, big data), `斗地主-doudizhu.js` (three players, random dealer, chips), `谁是卧底-undercover.js` (3 to 20 players, words sent by private message, panel speech relayed to public chat).

This guide is the only reference you need. Behavior stated here is guaranteed by the plugin; do not assume anything that is not written.

## 1. What the host does, what the script does

Already handled by the host. Do not reimplement:

- Sandbox, time limit, memory limit, error toasts (the same error from the same node is shown at most once per 5 seconds).
- Context reuse: for the same node and the same script and parameters, top-level variables survive between callbacks.
- Message source tag: every message carries the sender's node id (`LSEvent.node`), so scripts can filter by source.
- Big data chunking, compression, hash checks, resending missing chunks, rate limiting, resending to newcomers.
- Per-callback read cache: `LSCharacter.*` and `LSPlayer.getData` cross the host boundary once per callback. Repeated reads are free. You get copies; mutating them does not change saved data.
- Write validation: `setData`, `setLocal` and friends return `false` when a value cannot be stored. The old value stays and nothing is truncated.
- Room isolation: script data in `MapData` is cleared when you leave and enter a different room. A refresh or reconnect in the same room keeps it.
- Window layout, dragging, close button, confirm dialogs, canvas scaling, pointer sampling, batch line drawing.

The script owns: game rules, who is the authority (host), state versions, timeouts, anti-cheat checks, and UI content.

## 2. Runtime

- The engine is QuickJS with ES2020 syntax (`let`, `const`, arrow functions, classes, destructuring, template strings).
- Each callback may run for at most 40 ms; the context may use at most 8 MB. On timeout, out of memory or stack overflow the context is destroyed and the script reruns from the top on the next callback, so top-level variables reset.
- A normal exception (`throw`, reading a property of `undefined`) only aborts that one callback. Top-level variables are kept.
- The context is also destroyed when the source changes, a `@param` value changes, the node leaves the scene, play mode ends, or you leave the room.
- There are no timers. Do delays in `onTick` by comparing `LSEvent.time`.
- These words are forbidden outside comments, including inside strings: `import` `export` `eval` `Function` `window` `document` `globalThis` `Player` `Character` `ChatRoomCharacter` `ChatRoomData` `ServerSend` `fetch` `XMLHttpRequest` `WebSocket` `Worker` `require` `process` `setTimeout` `setInterval` `setImmediate`. If any appears, the whole script does not run. Matching is by whole word: `myCharacter` and `players` are fine, but a standalone `"Player"` or `"export"` in a string triggers it. Use other wording in UI text, for example `"Players"` or `"Gamer"`.

## 3. Entry functions

Write only the ones you need; missing ones are never called. Entries must be top-level `function name(...)` declarations.

```js
function onNear() {}                    // once when entering the near radius
function onClick() {}                   // entity clicked
function menuItems() { return []; }     // click menu, returns [{ label, entry }]
function onMenu(entry) {}               // menu item picked
function onTick() {}                    // every frame (about 60 per second)
function onUi(id, value) {}             // UI action
function onMessage(member, params) {}   // message for this node received
function onBigData(member, key, text) {}// someone's big data item fully received
function onPlayerJoin(member) {}        // someone entered the room
function onPlayerLeave(member) {}       // someone left the room
function uiTree() { return null; }      // current UI tree, used for automatic refresh
```

Dispatch rules:

- Every player's client runs the same script independently. There is no server; nobody can see another client's local variables.
- `onTick` runs for everyone in the room who has the plugin, whether they take part or not. Check "am I involved" first and `return` immediately if not, or every spectator loses frame rate.
- On click: if `menuItems()` returns a non-empty list, the menu opens and `onClick` also runs. Otherwise only `onClick` runs.
- `onNear` fires again after leaving and re-entering. See section 4 for the radius.
- `onPlayerJoin` reports only people who arrive after play starts. People already present are not reported; use `LSCharacter.list()` for the roster.
- `sendMessageAll` also delivers to the sender's own `onMessage`.
- When `uiTree()` exists and this node has a window open, the host calls it after every other callback and refreshes the window, so at least once per frame while open. Keep `uiTree()` cheap: read state and build objects only, never write data or send messages. It is not called while no window is open, and it is skipped while a canvas is being drawn on.
- An exception in one callback affects neither other nodes nor this node's next callback.

## 4. Editable parameters (@param)

A top-level `let`/`var`/`const` whose same-line comment starts with `@param` appears in the inspector for the room owner to edit. Only literals are supported: number, string, number array, string array. Variables inside functions, expressions and objects do not count.

```js
let nearRange = 1.5;            // @param Near radius [0.2, 8]
let title = "Door";             // @param Title
let menuLabels = ["Look", ""];  // @param Menu [2]
let ranges = [1, 2, 3];         // @param Steps [3] [0, 10]
let tickCount = 0;              // plain comment, not a parameter
```

- The text after `@param` is the inspector label, up to 32 characters. A bare `// @param` shows the variable name.
- Numbers and number arrays may add `[min, max]` to get a slider. For arrays the range applies to every item.
- Arrays may add `[length]` to fix the item count, e.g. `[3]`. `[3]` is a length; `[0, 8]` is a range.
- At most 24 parameters per script and 16 items per array.
- The node stores only changed values. The host substitutes them into the source before running. Deleting a variable drops its stored override.
- Changing a parameter rebuilds the context.

Near radius: the host uses a top-level number named `nearRange` if present, otherwise the first number or number-array parameter. The largest positive value is the radius in meters. With no positive value, `onNear` never fires.

Typical menu:

```js
let menuLabels = ["Look", "Sit", ""]; // @param Menu [3]

function menuItems() {
    return menuLabels.map((label, entry) => ({ label, entry })).filter((item) => item.label);
}

function onMenu(entry) {
    LSUi.toast(menuLabels[entry] || "");
}
```

At most 16 menu items; items with an empty `label` are not shown.

## 5. Storage: which one to use

- `LSPlayer.setData` (public, small): readable by everyone in the room. Up to 32 keys, 4000 characters per string, whole character MapData at most 64000 bytes. Survives a same-room refresh or reconnect; cleared after leaving and entering another room. For game state, ready flags, scores.
- `LSPlayer.setBigData` (public, large text): readable by everyone in the room. One string per key, up to 16000 characters. Memory only; cleared when play ends or you leave the room. For strokes, long text, large boards.
- `LSPlayer.setLocal` (private to this client): only you can read it, one bag per node. Up to 32 keys, 16000 characters per string. Cleared when play ends or you leave the room. For UI toggles, input drafts, secret answers.

Common rules:

- Keys are trimmed and cut to 32 characters. All games share one player's `setData` space, so prefix keys per game, e.g. `"ttt"`, `"dg"`.
- Values may be numbers, strings, booleans, `null`, and arrays or objects up to four levels deep with at most 32 items per level. Functions, `undefined`, `NaN` and over-long strings make the write fail.
- A write returns `true` when stored (an unchanged value counts) and `false` when not; the old value stays. Check the result of important writes.
- Missing values read as `null` from `getData` and `getLocal`, and as `""` from `getBigData`.
- Reads return copies. Call `setData` again after changing one.

`setData` sync semantics:

- A write updates your client at once; the host then merges and broadcasts it. Rapid writes to the same key may reach others as only the last value. So do not write events ("just placed a piece") into `setData`; write the full state (the whole board) with an increasing version number so readers can tell old from new.
- Others usually see a new value after a few hundred milliseconds. Never assume they read it immediately.
- When a node leaves the scene, only the keys it wrote are cleared.

`setBigData` sync semantics:

- Each key keeps only the latest text. After a change the host sends it to the room; newcomers and reconnecting players get it automatically after a hash check. Just call `setBigData`; never poll or re-request yourself.
- When a peer has received it in full, their `onBigData(your member number, key, text)` runs. Anyone can also read the latest complete text with `LSCharacter.getBigData(member, key)` at any time.
- `LSPlayer.getBigData(key)` reads your own latest text. `deleteBigData(key)` removes yours and clears received copies of that key on your client.
- Texts are isolated per node: another node using the same key does not interfere.
- `LSPlayer.requestBigData(member, key)` asks a peer once. You rarely need it.

## 6. Messages

`LSChatRoom.sendMessage(member, params)` sends to one person in the room; `LSChatRoom.sendMessageAll(params)` sends to the whole room, sender included. Messages never appear in chat; on the receiving client they go to **every** node whose script defines `onMessage(sender, params)`, so different nodes and different scripts can talk to each other.

- In the callback, `LSEvent.node` is the sender's node id and `LSEvent.entity` is your own node id.
- To accept only messages from your own node (most standalone games), start `onMessage` with `if (LSEvent.node !== LSEvent.entity) return;`.
- For cross-node messaging, agree on a channel field in `params` (e.g. `{ ch: "door", k: "open" }`) and check `ch` first; to accept one specific node, compare `LSEvent.node`. Node ids are listed in `LSScene.entities`.
- On the same client, node A's `sendMessageAll` also triggers node B's `onMessage` locally, which is handy for linking nodes.

- `params` follows the storage value rules; the whole JSON is at most 2000 characters. Do not use the key `__bd`; the host's big data protocol reserves it.
- Each callback may send at most 6 messages and 2 chat lines. Beyond that, when the target is not in the room, or when params are invalid, the call returns `false`.
- Delivery is best effort and messages can be lost (disconnects, rate limits). Do not keep state in messages. Put state in `setData` and use messages only for requests and notifications that can be recovered from state if lost.
- Never trust an identity claimed inside `params`. The sender is the callback's `member` argument, which comes from the server and cannot be forged.
- A peer without the plugin, or whose script lacks `onMessage`, receives nothing.

`LSChatRoom.sendAction(text)` and `LSChatRoom.sendActivity(text)` post an Action or Activity to the public chat. Scripts cannot receive chat messages.

### LSRandom

- `int(n)`: a secure random integer in `[0, n)`.
- `shuffle(list)`: returns a new shuffled array.

### LSCrypto

See section 9.5. Slow operations return a job id; read the result later with `poll`.

## 7. API reference

### LSEvent (info about this callback, read only)

- `entity`: current node id. `hook`: current entry name.
- `time`: local clock in milliseconds. Use it only to measure elapsed time on this client. Clocks differ between players, so never write it into shared state for others to compare against their own clock.
- `entry`, `label`: menu item index and text.
- `uiKey`: key of the window that triggered `onUi`.
- `from`, `target`, `params`, `node`: sender, target (0 for broadcast), params and sender node id (empty for host messages) of a received message.
- `member`: member number for `onPlayerJoin` / `onPlayerLeave`.

### LSScene

- `mode`: scene mode. `room`: current room name.
- `entities`: list of scene entities `{ id, name, kind, x, y, z }`, fetched on read.
- `book`: the room's scene book, fetched on read.
- `addLocal(node)`, `updateLocal(id, patch)`, `removeLocal(id)`, `localList()`: personal nodes visible only on this client; removed together with the entity that created them.
- `addLocalAsset(asset)`, `updateLocalAsset(id, patch)`, `removeLocalAsset(id)`, `localAssets()`: personal assets.

### LSCharacter (people in the room, read only)

- `list()`: everyone in the room. `self()`: yourself, or `null` if unavailable. `get(member)`: one person, `null` if not in the room.
- Each person has `member`, `name`, `nickname` (empty string if none), `labelColor`, `gender`, `x`, `y`, `z`, `yaw`, `self`, `arousal` (0 to 100), `pos`, `dataReady`. `appearance`, `items` and `lianScene` are fetched only when read.
- `online(member)`: whether this person is in the room.
- `dataReady(member)`: whether this person's scene data has synced to this client. Someone who just joined or reconnected is first `online` true and `dataReady` false; empty data at that point does not mean they left the game. It turns true when their data arrives, or after 8 seconds with no data. For yourself it is true once your local scene is ready.
- `getData(member, key)`: a value this person wrote with `setData`, or `null`.
- `getBigData(member, key)`: the latest fully received text of this person's big data item, or `""`.

Not readable: account, chat, friends, locks, money, ownership, settings, unworn items, full MapData.

### LSPlayer (yourself, writable)

- `walkTo(x, z)`: walk there. `setPose({ x, z, yaw })`: teleport.
- `getData(key)` / `setData(key, value)` / `deleteData(key)`: see section 5; writes return a boolean.
- `getBigData(key)` / `setBigData(key, text)` / `deleteBigData(key)` / `requestBigData(member, key)`: see section 5.
- `getLocal(key)` / `setLocal(key, value)` / `deleteLocal(key)`: see section 5; writes return a boolean.

### LSUi (local UI)

- `toast(text)`: floating hint, visible only to you.
- `alert(text)`: dialog with only an OK button.
- `confirm(id, text)`: OK/Cancel dialog, followed by `onUi(id, true or false)`.
- `show(tree)`: open or update a window. Same node plus same `key` means the same window; without `key` the node id is used. At most 4 windows per node.
- `update(tree)`: update an open window only; does nothing when it is closed.
- `patch(id, fields, key)`: change only `label`, `text`, `value`, `hidden`, `disabled`, `min`, `max`, `color`, `background`, `fontSize` of one control.
- `close(key)`: close a window; without `key`, close all windows of this node. `shown(key)`: whether a window is open.
- `line(id, x1, y1, x2, y2, color, width)`: draw a line on a canvas; equal points draw a dot.
- `lines(id, points, color, width)`: draw one polyline; `points` is a flat array `[x1, y1, x2, y2, ...]` of up to 4096 points. Use it when redrawing a whole picture; it is far faster than looping `line`.
- `clearCanvas(id)`: clear a canvas.
- Canvas coordinates are a square 0 to 511 grid; `width` defaults to 3.

### LSChatRoom

See section 6: `sendMessage`, `sendMessageAll`, `sendAction`, `sendActivity`, all returning a boolean.

## 8. UI tree

The root is a `panel` with `key`, `title`, `x`, `y`, `w`, `h` (fractions 0 to 1 of the room view), `css`, `children`. The bottom-right corner resizes the window. Starting width and height come from the script `w` and `h`.

Node types:

- Containers: `panel`, `row` (horizontal), `col` (vertical), `grid` (`cols` 1 to 8, or `tracks` such as `"minmax(0,1fr) 200px"`).
- Display: `text` (`text`), `image` (`asset` = scene image asset id, or `url`), `spacer`.
- Controls: `button` (`label`), `input` (`value`; `submit: "buttonId"` makes Enter trigger that button), `slider` (`value`, `min`, `max`), `check` (`label`, `value`), `canvas` (`draw: true` to receive pointer input). Controls must have an `id`; controls without one are dropped.

Common fields: `id` (up to 32 characters), `hidden`, `disabled`, `color`, `background`, `font`, `fontSize` (12 to 32), `align`, `gap` (0 to 40), `grow` (0 to 8, share of leftover space), `wide`, `high` (pixels 8 to 800), `ratio` (width ÷ height, 0.1 to 10), `place` (`start` `center` `end` `stretch`), `pack` (`start` `center` `end` `between`), `wrap`, `fit` (`contain` `cover` `fill`), `clip` (`hidden` `auto`).

The host handles narrow screens, so scripts can just write the desktop layout:

- `wide` and `high` are desired sizes, not fixed ones. In a narrower container the element shrinks instead of overflowing its row.
- For squares that must keep their shape (board cells, cards) use `ratio` instead of `high`; the height follows the width, so nothing collapses into a thin strip.
- When the panel body is narrower than 360 pixels, a `grid` with fixed pixel tracks (sidebar plus main area) becomes a single column and `row` wraps. Even `cols` tracks are left alone, so a 3×3 board stays three wide.

Limits: at most 320 nodes and 6 levels per window; text up to 200 characters; panel `css` up to 4000 characters, limited to colors, fonts, radii, borders and shadows, scoped to this window.

A node's `css` field holds class names, several separated by spaces, matching styles defined in the panel `css`. A name must start with a letter or underscore and cannot start with `lsu-`. The built-in look of buttons and text carries zero specificity, so script-defined backgrounds and borders override it. Layout properties (position, size, spacing, flex, grid) always come from node fields; writing them in `css` strips them.

Events:

- `button`: `onUi(id, true)`.
- `input`: `onUi(id, text)` on blur or Enter. Typing does not fire events; the host keeps the uncommitted draft so refreshes do not wipe it. With `submit`, Enter first commits the text, then fires `onUi(submit, true)`.
- `slider`: `onUi(id, number)`. `check`: `onUi(id, true or false)`.
- `canvas` with `draw: true`: `onUi(id, "d:12,40|m:13,41|u:14,42")`; `d` is down, `m` move, `u` up, coordinates 0 to 511. While dragging, points are delivered in per-frame batches, possibly several per batch. The host does not draw for you; call `LSUi.line` / `LSUi.lines` yourself.
- Title bar × and Escape: `onUi("close", true)`. A script with `onUi` must handle `"close"` itself (usually `LSUi.close()`), or the window cannot be closed. Without `onUi` the host closes it directly.
- Controls with `disabled: true` fire no events.

Refresh:

- Define `uiTree()` and let the host refresh. Call `LSUi.show(uiTree())` once when opening; never `show` repeatedly in `onTick`.
- If the structure is unchanged (same node types, `id`s and child counts at every level), only text and values change and input focus and canvas content are kept. A structural change rebuilds that window's controls, but canvas content with the same `id` is still kept. For stability toggle `hidden` instead of adding or removing nodes.
- A node's windows close immediately when the node leaves the scene.

## 9. Built-in libraries

The plugin ships versioned script libraries. Put `// @use name@major` in the leading comments. The host loads those libraries into the same sandbox before the game source. Library objects are frozen; redeclaring the same name in the game fails to load.

```js
// @use table@1
// @use table-ui@1
```

- Only `@use` lines in the leading comments and blank lines count. An unknown name or version stops the whole script and asks the player to update the plugin.
- A given `@1` only gets protocol-compatible fixes. A save or message change ships as `@2`, and the old version stays in the plugin.
- Libraries may provide `onTick`, `onMessage` and `onPlayerLeave`. If the game writes the same entry, that version wins; call `Table.onTick()` from it when needed.
- `onClick`, `onUi` and `uiTree` always belong to the game.

### 9.1 core@1

`Room`, `Store`, `Gate`, `Rand`. `Rand.int` / `Rand.shuffle` use the host's secure random source.

### 9.2 table@1

Host-owned tables that can coexist in one room. Call `Table.define({ key, seats: { min, max }, empty, play })`, read `Table.view()`, and act with `Table.create` / `join` / `ready` / `act` / `restart` / `finish` / `quit`. Failed actions return `busy`, `full`, `notTurn`, `offline` or `watching`.

`finish` tears the whole table down; `quit` only gives up your own seat. When a guest calls `quit` the current match ends through `leave`, the table stays, and after a restart the empty seat is open again. A host calling `quit` tears the table down.

Optional: custom phases, `turnMs`, `timeout`, `Table.collect`, knock-outs, `dealer`. The host advances the match while nobody is acting with `Table.advance(played)`; `played` has the same shape as the value `play` returns. `table-ui@1` only builds list, seat and button fragments.

### 9.3 party@1

One lobby, a host that can hand over, ready countdown, rounds and timed phases. Call `Party.define(...)` and draw from `Party.view()`.

### 9.4 deck@1 and chips@1

`Cards.define({ secret: "host" })` or `"sealed"`. Once the match starts, the table host calls `Cards.deal({ deck, hands, rest })`; repeated calls in the same match do nothing, and a deck holds at most 64 cards. Give the leftover cards with `Cards.giveRest(member)` and read them with `Cards.restShown()`. After the deal use `Cards.mine()`, `Cards.play()`, `Cards.shown()`. In `host` mode the dealer of that match can see every card; in `sealed` mode nobody sees another player's cards. A sealed deal of 54 cards for three players takes about 3 to 5 seconds; show `Cards.progress()` meanwhile.

`Chips.define({ start: 1000 })`, `Chips.of(member)`, and host-only `Chips.pay({...})`. Chips stay on this table in this room.

### 9.5 Host primitives

- `LSRandom.int(n)`, `LSRandom.shuffle(list)`
- `LSCrypto`: `newKey`, `share`, `encode`, `lock`, `unlock`, `rekey`, `open`, `shuffle`, `poll`. Private keys stay in the plugin; the script only gets a key id. `rekey(oldKey, newKey, points)` unlocks and locks in one step. `open(keyLists, points)` removes every lock on each card at once.

## 10. Writing multiplayer games

Prefer the libraries in section 9. The rules below still apply when you write sync yourself. The plugin provides storage and messages, not a game server.

### 10.1 Single authority (host)

- Pick one host. Only the host changes match state, stored in the host's own `setData`. Everyone else reads the host's data for display.
- Others request actions with `sendMessage(host, { k: "move", ... })`; the host validates them in `onMessage` and updates state.
- The host rule must give the same answer on every client independently, e.g. "the lowest member number among joined people who are `dataReady`". Never use rules such as "whoever clicked first" that clients see differently.
- When the host leaves (`onPlayerLeave`, or `online` false), the same rule picks a new host who continues from the old state.

### 10.2 State, not events

- Write shared state as a full snapshot with an increasing version `v` and a match id. Readers accept only versions newer than the ones they have seen.
- Because `setData` merges, two writes in the same frame show only the last one.

### 10.3 Validation and anti-cheat

- For every request the host checks: is the sender (the callback's `member`) in the match, is it their turn, is the action legal, do match id and version match. Ignore anything invalid.
- A request may arrive twice, so handling must be idempotent: placing on the same cell twice or submitting the same answer twice must not score twice.
- Never put secrets (answers, hands of cards) in `setData` or `setBigData`; the whole room can read them. Keep them in the knower's `setLocal` and publish only results ("correct") or summaries (length, hints).

### 10.4 Time

- Only the host keeps time: it computes deadlines from its own `LSEvent.time` and changes state when they pass.
- To show a countdown to others, publish "remaining milliseconds" or a phase and let each client count down from when it received it with its own clock. Never send absolute timestamps for others to compare.

### 10.5 Joining, leaving, reconnecting

- Whether someone is in the match is decided by the roster in the host's state, not by whether their window is open.
- `online` false: the person left. `online` true but `dataReady` false: they are here but data has not arrived yet; wait, do not treat them as gone.
- After reconnecting to the same room your `setData` is restored and the script continues from it. The context may have been rebuilt, so top-level variables must be recomputable from stored data; never keep state only in variables.
- `setData` is already cleared on entering a new room, but still store `rm: LSScene.room` in state and treat state from another room as absent.

### 10.6 Performance

- `onTick` runs every frame for everyone in the room. Exit with the cheapest check first, e.g. `if (!LSPlayer.getData(KEY) && !LSUi.shown()) return;`.
- Repeated `LSCharacter` and `getData` reads within one callback do not cross the boundary again, so read freely; but never scan large arrays or parse large strings every frame. Cache parsed results in top-level variables keyed by version.
- Call `setData` / `setBigData` only when state actually changed. The host skips equal values, but the comparison still costs time.
- Redraw a canvas with one `LSUi.lines` per stroke, never point by point with `line`.

## 11. Full example: shared multiplayer counter

A minimal but complete multiplayer pattern: the host owns the state, others send requests, everyone sees the same number.

```js
let title = "Shared counter"; // @param Title

const KEY = "cnt";
const UI = "cnt";

function me() {
    const self = LSCharacter.self();
    return self ? self.member : 0;
}

// Every joined person writes their own { j, rm, n, v }. The host's n is authoritative; others copy
// the host's newer value into their own record, so whoever takes over already has the latest number.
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
    if (!mine) return;                       // not joined: do nothing
    if (host() === me()) return;             // the host is the authority
    const live = view();
    if (live && live.v > mine.v) save(live.n, live.v);
}

function onMessage(member, params) {
    if (LSEvent.node && LSEvent.node !== LSEvent.entity) return;   // only this node's messages
    if (!params || params.k !== "add" || host() !== me()) return;
    if (!recOf(member)) return;              // only joined people may ask
    const mine = recOf(me());
    save(mine.n + 1, mine.v + 1);
}

function onUi(id) {
    if (id === "close") {
        LSPlayer.deleteData(KEY);            // closing the window leaves the game
        return LSUi.close(UI);
    }
    if (id === "add") {
        const lead = host();
        if (lead === me()) onMessage(me(), { k: "add" });   // host handles it locally
        else if (lead) LSChatRoom.sendMessage(lead, { k: "add" });
    }
}

function uiTree() {
    const live = view();
    return {
        type: "panel", key: UI, title: title,
        x: 0.1, y: 0.15, w: 0.3, h: 0.3,
        children: [
            { type: "text", id: "num", text: "Now " + (live ? live.n : 0) },
            { type: "button", id: "add", label: "+1", disabled: !live },
        ],
    };
}
```

Key points: every client computes the host independently; only the host changes the number; others send requests; versions decide what is newer; non-participants return on the first line of `onTick`; when the host leaves, the next lowest member takes over because they already hold the latest value.

## 12. Self-check

- Does any forbidden word from section 2 appear, including as a standalone word inside strings?
- If you wrote `onUi`, does it handle `"close"`?
- Does `onMessage` first filter out other nodes' messages by `LSEvent.node` or a channel field?
- Do non-participants return on the first line of `onTick`?
- Does shared state carry a version and `rm`? Does only the host change it?
- Does every received request validate sender, turn and legality? Is it idempotent?
- Are secrets such as answers kept only in `setLocal`?
- Is timing done only on the host?
- Are important write results checked? Does `uiTree()` avoid writing data or sending messages?
- After a context rebuild (top-level variables reset), can the script recover from `setData`?
