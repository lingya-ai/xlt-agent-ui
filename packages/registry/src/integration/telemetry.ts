// 与宿主诊断采集器约定的事件名；Registry 只负责派发，不内置上报实现。

/** AI 流式诊断事件，由共享聊天包派发、浏览器诊断采集器消费。 */
export const CLIENT_TELEMETRY_EVENT_NAME = "xiaolingtong:sse-diagnostic";

/** AI 流健康状态事件，由共享聊天包派发、浏览器诊断采集器消费。 */
export const CHAT_STREAM_HEALTH_EVENT_NAME = "xiaolingtong:chat-stream-health";
