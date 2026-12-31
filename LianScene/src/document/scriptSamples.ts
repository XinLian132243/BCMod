import countSource from "../../docs/samples/scripts/计数-count.js";
import tictactoeSource from "../../docs/samples/scripts/井字棋-tictactoe.js";
import drawguessSource from "../../docs/samples/scripts/你画我猜-drawguess.js";
import doudizhuSource from "../../docs/samples/scripts/斗地主-doudizhu.js";
import undercoverSource from "../../docs/samples/scripts/谁是卧底-undercover.js";

export interface ScriptSample {
    id: string;
    name: string;
    source: string;
}

/** 范例脚本放在 docs/samples/scripts，文件名是 中文-英文。选中后按新建内嵌处理。 */
export const SCRIPT_SAMPLES: ScriptSample[] = [
    { id: "count", name: "计数-count", source: countSource },
    { id: "tictactoe", name: "井字棋-tictactoe", source: tictactoeSource },
    { id: "drawguess", name: "你画我猜-drawguess", source: drawguessSource },
    { id: "doudizhu", name: "斗地主-doudizhu", source: doudizhuSource },
    { id: "undercover", name: "谁是卧底-undercover", source: undercoverSource },
];
