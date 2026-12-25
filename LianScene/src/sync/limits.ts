/**
 * 发送和接收上限，按 BC 客户端和官方服务器源码取值。
 * 客户端 Server.js：14 条 / 1200ms，聊天 Content 最长 2000。
 * 服务器 app.js：每秒 20 条会断开，Content 最长 2000，Dictionary 不另限长，整包 180000 字节。
 */

/** 客户端 ServerSend 窗口内最多发出这么多条。MapData、聊天、Hidden 共用。 */
export const BC_SEND_LIMIT = 14;
/** 客户端限速窗口，毫秒。 */
export const BC_SEND_WINDOW_MS = 1200;
/** 窗口里留给游戏自己的 MapData、姿势、公屏。插件普通发送不能占满。 */
export const BC_SEND_RESERVE = 4;
/** 服务器每秒超过这么多条会断开。插件按更严的客户端窗口 pacing。 */
export const SERVER_MSG_PER_SEC = 20;
/** Hidden / 聊天 Content 上限。LianScene 的 Content 是固定短名，正文在 Dictionary。 */
export const HIDDEN_CONTENT_MAX = 2000;
/** 脚本 sendMessage 的 JSON 正文上限，和 Content 同一档。 */
export const SCRIPT_JSON_MAX = 2000;
/**
 * 大数据协议 Hidden 的 JSON 上限。
 * 服务器不限制 Dictionary 长度，整包远小于 180000。取 20000，好让 16000 字正文一段装下。
 */
export const PROTOCOL_JSON_MAX = 20_000;
/** 大数据每一段正文上限。协议头和 JSON 外壳算进 PROTOCOL_JSON_MAX。 */
export const BIG_CHUNK = 16_000;
/** 插件发送队列最长这么多项。MapData 会合并成一项。 */
export const SEND_QUEUE_MAX = 48;
/** 协议接收队列、脚本接收队列各自最长这么多项。 */
export const RECEIVE_QUEUE_MAX = 128;
/** 一帧最多交出这么多条收到的 LianScene 消息，避免一次 Hidden 突发卡住画面。 */
export const RECEIVE_DRAIN_PER_FRAME = 24;
/** 同一发送者每秒最多收下这么多条脚本消息。对齐服务器单连接上限。 */
export const RECEIVE_SCRIPT_PER_SENDER = 20;
/** 同一发送者每秒最多收下这么多条大数据协议包。 */
export const RECEIVE_PROTOCOL_PER_SENDER = 20;
/** 全房间每秒最多处理这么多条脚本消息。 */
export const RECEIVE_SCRIPT_GLOBAL = 80;
/** 全房间每秒最多处理这么多条协议包。 */
export const RECEIVE_PROTOCOL_GLOBAL = 120;
