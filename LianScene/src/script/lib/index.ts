import coreSource from "./core.js?raw";
import tableSource from "./table.js?raw";
import tableUiSource from "./tableUi.js?raw";
import partySource from "./party.js?raw";
import deckSource from "./deck.js?raw";
import chipsSource from "./chips.js?raw";

export interface ScriptLib {
    name: string;
    version: number;
    source: string;
    deps: string[];
    hooks: string[];
    globals: string[];
}

function lib(name: string, source: string, deps: string[], hooks: string[], globals: string[]): ScriptLib {
    return { name, version: 1, source, deps, hooks, globals };
}

/** 内置库。主版本对应一份固定协议，改协议就加新版本，旧版本继续留着。 */
export const SCRIPT_LIBS: ScriptLib[] = [
    lib("core", coreSource, [], [], ["Room", "Store", "Gate", "Rand"]),
    lib("table", tableSource, ["core@1"], ["onTick", "onMessage", "onPlayerLeave"], ["Table"]),
    lib("table-ui", tableUiSource, ["table@1"], [], ["TableUi"]),
    lib("party", partySource, ["core@1"], ["onTick", "onMessage", "onPlayerLeave"], ["Party"]),
    lib("deck", deckSource, ["table@1"], ["onTick", "onMessage", "onPlayerLeave"], ["Cards"]),
    lib("chips", chipsSource, ["table@1"], ["onTick"], ["Chips"]),
];

const byId = new Map(SCRIPT_LIBS.map((item) => [`${item.name}@${item.version}`, item]));

export function findLib(id: string): ScriptLib | undefined {
    return byId.get(id);
}

export function libId(item: ScriptLib): string {
    return `${item.name}@${item.version}`;
}
