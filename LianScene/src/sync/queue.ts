/** 旧入口。收发实现已经拆到 net / sendQueue / recvQueue。 */
export { clearNet as clearMessageQueues, dropPlayNet as dropPlayTraffic, noteServerSend } from "./net";
export { drainSceneMessages, enqueueSceneMessage } from "./recvQueue";
export { pumpSendQueue } from "./sendQueue";
export type { SendClass as SendPriority } from "./sendQueue";
