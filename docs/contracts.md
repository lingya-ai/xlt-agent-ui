# OpenAPI 契约覆盖表

SDK 1.3.0，契约 1.3.0。81 个 HTTP 操作及 1 个 WebSocket 入口与后端快照逐项关联。SDK 是类型、请求、认证和流解析的标准实现；UI 不再维护响应 Schema 或路由请求转换层。来源见 provenance/source.json 与 provenance/sdk.json。

| 后端操作 | 相对 /chat 路由 | 后端来源 | SDK Schema | SDK 客户端 | 组件条目 |
|---|---|---|---|---|---|
| presign | POST /presign | OpenApiChannelChatController.kt:117 | OpenApiToken | client.configuration.createOpenApiToken | agent-client |
| getAgentsConfig | GET /config | AbstractAgentsController.kt:480 | AgentsConfig | client.configuration.getAgentsConfig | agent-client |
| transcribeSpeech | POST /speech/transcriptions | AbstractAgentsController.kt:549 | SpeechTranscription | client.chat.transcribeSpeech | agent-voice |
| getConversationConfig | GET /conversations/{conversationId}/config | AbstractAgentsController.kt:589 | ConversationConfig | client.configuration.getConversationConfig | agent-conversations |
| createChatStream | POST / | AbstractAgentsController.kt:618 | AiChatSubmission | client.chat.createChat | agent-client |
| continueChat | POST /conversations/{conversationId} | AbstractAgentsController.kt:635 | AiChatSubmission | client.chat.continueChat | agent-conversations |
| getGoal | GET /conversations/{conversationId}/goal | AbstractAgentsController.kt:1450 | AgentGoalView | client.chat.getGoal | agent-goal |
| listConversationSchedules | GET /conversations/{conversationId}/schedules | AbstractAgentsController.kt:1460 | ConversationSchedulePage | client.conversations.listConversationSchedules | agent-schedules |
| getConversationSchedule | GET /conversations/{conversationId}/schedules/{scheduleUk} | AbstractAgentsController.kt:1478 | ConversationSchedule | client.conversations.getConversationSchedule | agent-schedules |
| listConversationScheduleFires | GET /conversations/{conversationId}/schedules/{scheduleUk}/fires | AbstractAgentsController.kt:1489 | ConversationScheduleFirePage | client.conversations.listConversationScheduleFires | agent-schedules |
| pauseConversationSchedule | POST /conversations/{conversationId}/schedules/{scheduleUk}/pause | AbstractAgentsController.kt:1507 | ConversationSchedule | client.conversations.pauseConversationSchedule | agent-schedules |
| resumeConversationSchedule | POST /conversations/{conversationId}/schedules/{scheduleUk}/resume | AbstractAgentsController.kt:1524 | ConversationSchedule | client.conversations.resumeConversationSchedule | agent-schedules |
| updateConversationSchedule | PATCH /conversations/{conversationId}/schedules/{scheduleUk} | AbstractAgentsController.kt:1540 | ConversationSchedule | client.conversations.updateConversationSchedule | agent-schedules |
| cancelConversationSchedule | POST /conversations/{conversationId}/schedules/{scheduleUk}/cancel | AbstractAgentsController.kt:1563 | ConversationSchedule | client.conversations.cancelConversationSchedule | agent-schedules |
| getGoalHistory | GET /conversations/{conversationId}/goal/history | AbstractAgentsController.kt:1580 | AgentGoalHistory | client.chat.getGoalHistory | agent-goal |
| editGoal | PATCH /conversations/{conversationId}/goal | AbstractAgentsController.kt:1592 | AgentGoal | client.chat.editGoal | agent-goal |
| pauseGoal | POST /conversations/{conversationId}/goal/pause | AbstractAgentsController.kt:1603 | AgentGoal | client.chat.pauseGoal | agent-goal |
| resumeGoal | POST /conversations/{conversationId}/goal/resume | AbstractAgentsController.kt:1614 | AgentGoal | client.chat.resumeGoal | agent-goal |
| clearGoal | POST /conversations/{conversationId}/goal/clear | AbstractAgentsController.kt:1627 | AgentGoal | client.chat.clearGoal | agent-goal |
| interruptByConversation | DELETE /conversations/{conversationId}/interrupt | AbstractAgentsController.kt:1640 | SDK 空响应或下载字节 | client.chat.interruptConversation | agent-conversations |
| getExecution | GET /conversations/{conversationId}/execution | AbstractAgentsController.kt:1670 | ConversationExecutionState | client.conversations.getConversationExecution | agent-conversations |
| compactByConversation | POST /conversations/{conversationId}/compact | AbstractAgentsController.kt:1687 | SDK 空响应或下载字节 | client.chat.compactConversation | agent-conversations |
| getConversationContextUsage | GET /conversations/{conversationId}/context-usage | AbstractAgentsController.kt:1705 | ConversationContextUsage | client.conversations.getConversationContextUsage | agent-conversations |
| getConversations | GET /conversations | AbstractAgentsController.kt:1742 | ConversationSummaryList | client.conversations.listConversations | agent-conversations |
| getConversationSummary | GET /conversations/{conversationId} | AbstractAgentsController.kt:1752 | ConversationSummary | client.conversations.getConversationSummary | agent-conversations |
| getConversationReferenceCandidates | GET /conversation-reference-candidates | AbstractAgentsController.kt:1782 | ConversationReferenceCandidateList | client.conversations.listConversationReferenceCandidates | agent-conversations |
| getConversationGroups | GET /conversation-groups | AbstractAgentsController.kt:1797 | ConversationGroupList | client.conversations.listConversationGroups | agent-conversations |
| createConversationGroup | POST /conversation-groups | AbstractAgentsController.kt:1802 | ConversationGroup | client.conversations.createConversationGroup | agent-conversations |
| renameConversationGroup | PATCH /conversation-groups/{groupId} | AbstractAgentsController.kt:1812 | ConversationGroup | client.conversations.renameConversationGroup | agent-conversations |
| deleteConversationGroup | DELETE /conversation-groups/{groupId} | AbstractAgentsController.kt:1824 | ConversationGroupDeleted | client.conversations.deleteConversationGroup | agent-conversations |
| moveConversationToGroup | PATCH /conversations/{conversationId}/group | AbstractAgentsController.kt:1834 | ConversationMetadata | client.conversations.moveConversationToGroup | agent-conversations |
| getActiveConversations | GET /conversations/active | AbstractAgentsController.kt:1853 | ConversationIds | client.conversations.listActiveConversations | agent-conversations |
| getUnreadConversations | GET /conversations/unread | AbstractAgentsController.kt:1860 | ConversationIds | client.conversations.listUnreadConversations | agent-conversations |
| getConversationActivities | POST /conversations/activity/query | AbstractAgentsController.kt:1867 | ConversationActivityList | client.conversations.queryConversationActivities | agent-conversations |
| markConversationRead | PUT /conversations/{conversationId}/read-receipt | AbstractAgentsController.kt:1878 | ConversationReadReceipt | client.conversations.markConversationRead | agent-conversations |
| getConversationStats | GET /conversations/stats | AbstractAgentsController.kt:1904 | ConversationStats | client.conversations.getConversationStats | agent-conversations |
| getConversationTitle | GET /conversations/{conversationId}/title | AbstractAgentsController.kt:1925 | ConversationTitle | client.conversations.getConversationTitle | agent-conversations |
| updateConversationTitle | PATCH /conversations/{conversationId}/title | AbstractAgentsController.kt:1937 | ConversationMetadata | client.conversations.updateConversationTitle | agent-conversations |
| updateConversationStatus | PATCH /conversations/{conversationId}/status | AbstractAgentsController.kt:1951 | SDK 空响应或下载字节 | client.conversations.updateConversationStatus | agent-conversations |
| deleteConversation | DELETE /conversations/{conversationId} | AbstractAgentsController.kt:1964 | SDK 空响应或下载字节 | client.conversations.deleteConversation | agent-conversations |
| getSqlQueryResult | GET /conversations/{conversationId}/sql-query-results/{resultId} | AbstractAgentsController.kt:1984 | SqlQueryResultPage | client.sql.getSqlQueryResult | agent-sql |
| getSqlQueryChartData | GET /conversations/{conversationId}/sql-query-results/{resultId}/chart-data | AbstractAgentsController.kt:1998 | SqlChartDataset | client.sql.getSqlQueryChartData | agent-sql |
| exportSqlQueryResult | GET /conversations/{conversationId}/sql-query-results/{resultId}/export | AbstractAgentsController.kt:2010 | SDK 空响应或下载字节 | client.sql.exportSqlQueryResult | agent-sql |
| getConversationMessages | GET /conversations/{conversationId}/messages | AbstractAgentsController.kt:2026 | ConversationMessagePage | client.messages.listConversationMessages | agent-conversations |
| syncConversationMessages | GET /conversations/{conversationId}/messages/sync | AbstractAgentsController.kt:2038 | ConversationMessageSync | client.messages.syncConversationMessages | agent-conversations |
| getConversationMessage | GET /conversations/{conversationId}/messages/{messageId} | AbstractAgentsController.kt:2060 | ConversationMessage | client.messages.getConversationMessage | agent-conversations |
| getConversationAsyncTasks | GET /conversations/{conversationId}/async-tasks | AbstractAgentsController.kt:2072 | AsyncTaskPage | client.messages.listConversationAsyncTasks | agent-async-tasks |
| syncConversationAsyncTasks | GET /conversations/{conversationId}/async-tasks/sync | AbstractAgentsController.kt:2084 | AgentAsyncTaskSync | client.messages.syncConversationAsyncTasks | agent-async-tasks |
| getConversationAsyncTask | GET /conversations/{conversationId}/async-tasks/{asyncTaskId} | AbstractAgentsController.kt:2096 | AsyncTask | client.messages.getConversationAsyncTask | agent-async-tasks |
| getConversationSubagents | GET /conversations/{conversationId}/subagents | AbstractAgentsController.kt:2108 | SubagentTaskPage | client.messages.listConversationSubagents | agent-subagents |
| syncConversationSubagents | GET /conversations/{conversationId}/subagents/sync | AbstractAgentsController.kt:2120 | SubagentTaskSync | client.messages.syncConversationSubagents | agent-subagents |
| getConversationSubagent | GET /conversations/{conversationId}/subagents/{subagentTaskId} | AbstractAgentsController.kt:2132 | SubagentTask | client.messages.getConversationSubagent | agent-subagents |
| getConversationSubagentResult | GET /conversations/{conversationId}/subagents/{subagentTaskId}/result | AbstractAgentsController.kt:2144 | SubagentTaskResult | client.messages.getConversationSubagentResult | agent-subagents |
| getCollaborationChildConversation | GET /conversations/{conversationId}/collaboration/children/{childConversationId} | AbstractAgentsController.kt:2156 | CollaborationChildConversation | client.messages.getCollaborationChildConversation | agent-subagents |
| getCollaborationChildEventsBatch | POST /conversations/{conversationId}/collaboration/children/{childConversationId}/events/batch | AbstractAgentsController.kt:2171 | AiChatEventsBatch | client.messages.getCollaborationChildEventsBatch | agent-subagents |
| syncCollaborationChildMessages | GET /conversations/{conversationId}/collaboration/children/{childConversationId}/messages/sync | AbstractAgentsController.kt:2189 | ConversationMessageSync | client.messages.syncCollaborationChildMessages | agent-subagents |
| cancelConversationSubagent | DELETE /conversations/{conversationId}/subagents/{subagentTaskId} | AbstractAgentsController.kt:2238 | SubagentTask | client.messages.cancelConversationSubagent | agent-subagents |
| cancelQueuedMessage | DELETE /conversations/{conversationId}/messages/{messageId}/queue | AbstractAgentsController.kt:2250 | ConversationMessage | client.messages.cancelQueuedMessage | agent-conversations |
| updateQueuedMessage | PATCH /conversations/{conversationId}/messages/{messageId}/queue | AbstractAgentsController.kt:2266 | ConversationMessage | client.messages.updateQueuedMessage | agent-conversations |
| getChatEvents | GET /events | AbstractAgentsController.kt:2281 | AiChatBriefEventList | client.events.getChatEvents | agent-session |
| getChatEventsBatch | POST /events/batch | AbstractAgentsController.kt:2293 | AiChatEventsBatch | client.events.getChatEventsBatch | agent-session |
| approvePlan | POST /plan/approve | AbstractAgentsController.kt:2308 | PlanApprovalResult | client.interactions.approvePlan | agent-interactions |
| getPlanStatus | GET /plan/{planId}/status | AbstractAgentsController.kt:2330 | PlanStatus | client.interactions.getPlanStatus | agent-interactions |
| getMessagePlanStatus | GET /conversations/{conversationId}/messages/{messageId}/plan/status | AbstractAgentsController.kt:2348 | PlanStatus | client.interactions.getMessagePlanStatus | agent-interactions |
| getUserInputStatus | GET /user-input/{questionId}/status | AbstractAgentsController.kt:2363 | UserInputStatus | client.interactions.getUserInputStatus | agent-interactions |
| submitUserInputAnswer | POST /user-input/answer | AbstractAgentsController.kt:2389 | OperationResult | client.interactions.answerUserInput | agent-interactions |
| getClientToolCallStatus | GET /client-tool/{callId}/status | AbstractAgentsController.kt:2453 | ClientToolCallStatusOutput | client.interactions.getClientToolStatus | agent-client-tools |
| submitClientToolResult | POST /client-tool/result | AbstractAgentsController.kt:2485 | ClientToolResultOutput | client.interactions.submitClientToolResult | agent-client-tools |
| generatePreSignedWriteUrl | POST /files/pre-signed-url/write | AbstractAgentsController.kt:2525 | GeneratePreSignedUrlOutput | client.files.createPreSignedUpload | agent-files |
| confirmPreSignedUrlUpload | POST /files/pre-signed-url/confirm | AbstractAgentsController.kt:2550 | AgentFile | client.files.confirmPreSignedUpload | agent-files |
| createFile | POST /files/contentMd5 | AbstractAgentsController.kt:2564 | AgentFile | client.files.createFileByContentMd5 | agent-files |
| existsMetaByContentMd5 | GET /files/meta/contentMd5 | AbstractAgentsController.kt:2578 | FileExists | client.files.fileExistsByContentMd5 | agent-files |
| generatePreSignedReadUrlSimple | GET /conversations/{conversationId}/files/{fileId}/preview | AbstractAgentsController.kt:2589 | PreSignedReadUrl | client.files.getConversationFilePreview | agent-files |
| generatePlanIntermediateFilePreviewUrl | GET /conversations/{conversationId}/messages/{messageId}/plan-intermediate-files/{fileId}/preview | AbstractAgentsController.kt:2601 | PreSignedReadUrl | client.files.getPlanIntermediateFilePreview | agent-interactions |
| batchGetCitationMetadata | POST /knowledge-bases/citations/metadata | AbstractAgentsController.kt:2619 | CitationMetadataList | client.knowledge.getCitationMetadataBatch | agent-citations |
| getCitationMetadata | GET /knowledge-bases/citations/{citationType}/{referenceId}/metadata | AbstractAgentsController.kt:2630 | CitationMetadata | client.knowledge.getCitationMetadata | agent-citations |
| listWorkspaceFiles | GET /conversations/{conversationId}/workspace/files | AbstractAgentsController.kt:2640 | WorkspaceArtifactList | client.workspace.listWorkspaceArtifacts | agent-workspace |
| listWorkspaceFileVersions | GET /conversations/{conversationId}/workspace/files/versions | AbstractAgentsController.kt:2652 | WorkspaceFileVersionPage | client.workspace.listWorkspaceFileVersions | agent-workspace |
| generateWorkspaceFilePreviewUrl | GET /conversations/{conversationId}/workspace/files/preview | AbstractAgentsController.kt:2664 | PreSignedReadUrl | client.workspace.getWorkspaceFilePreview | agent-workspace |
| getChatStreamBySseConversation | POST /conversations/{conversationId}/stream | AbstractAgentsStreamController.kt:125 | AiChatBriefEvent | client.chat.streamChatEvents | agent-session |
| getChatStreamByWsConversation | WS /conversations/{conversationId}/stream/ws | AbstractAgentsStreamController.kt:142 | SDK AiChatBriefEvent / ConnectionEvent / StreamCloseInfo | client.chat.subscribeChatEvents(..., {transport:"websocket"}) | agent-session |
| streamProbe | POST /stream-probe | AbstractAgentsStreamController.kt:190 | ChatStreamProbeEvent | client.chat.probeEventStream | agent-session |

基础查询可直接调用 SDK，或将 SDK 方法回调传入 useOpenApiOperation；流由 chat.subscribeChatEvents 提供。缓存、重连和 UI 归并由组件负责。

验证边界：本检查仅证明快照路径、SDK 方法与安装实现逐项对应，不代表每个接口已完成运行验证。tests/sdk-ui.test.tsx 覆盖部分直接接入行为；真实渠道测试及全量 UI 验收仍须独立执行。

不适用：渠道管理、发布和 AK/SK 管理不属于公开聊天契约。异步任务没有独立取消操作；子 Agent 使用 cancelConversationSubagent。
