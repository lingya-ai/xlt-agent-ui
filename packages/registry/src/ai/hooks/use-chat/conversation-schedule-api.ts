import type { AgentsClient } from "@lingya-ai/agents-sdk/browser";

import { CHAT_CONTROL_TIMEOUT_MS } from "./chat-control-policy";
import {
  conversationScheduleFirePageSchema,
  conversationSchedulePageSchema,
  conversationScheduleSchema,
  type CancelConversationScheduleInput,
  type ConversationScheduleFiresInput,
  type ConversationScheduleListInput,
  type PauseConversationScheduleInput,
  type ResumeConversationScheduleInput,
  type UpdateConversationScheduleInput,
} from "./conversation-schedule-schema";

/** 会话日程控制面；请求由 SDK 发起，返回值仍按本地 schema 校验。 */
export function conversationScheduleApi(client: AgentsClient) {
  const options = { timeoutMs: CHAT_CONTROL_TIMEOUT_MS };
  return {
    list: async (
      conversationId: string,
      input: ConversationScheduleListInput = {},
    ) =>
      conversationSchedulePageSchema.parse(
        await client.conversations.listConversationSchedules(conversationId, {
          ...input,
          ...options,
        }),
      ),
    detail: async (conversationId: string, scheduleUk: string) =>
      conversationScheduleSchema.parse(
        await client.conversations.getConversationSchedule(
          conversationId,
          scheduleUk,
          options,
        ),
      ),
    fires: async (
      conversationId: string,
      scheduleUk: string,
      input: ConversationScheduleFiresInput = {},
    ) =>
      conversationScheduleFirePageSchema.parse(
        await client.conversations.listConversationScheduleFires(
          conversationId,
          scheduleUk,
          { ...input, ...options },
        ),
      ),
    pause: async (
      conversationId: string,
      scheduleUk: string,
      input: PauseConversationScheduleInput,
    ) =>
      conversationScheduleSchema.parse(
        await client.conversations.pauseConversationSchedule(
          conversationId,
          scheduleUk,
          input,
          options,
        ),
      ),
    resume: async (
      conversationId: string,
      scheduleUk: string,
      input: ResumeConversationScheduleInput,
    ) =>
      conversationScheduleSchema.parse(
        await client.conversations.resumeConversationSchedule(
          conversationId,
          scheduleUk,
          input,
          options,
        ),
      ),
    update: async (
      conversationId: string,
      scheduleUk: string,
      input: UpdateConversationScheduleInput,
    ) =>
      conversationScheduleSchema.parse(
        await client.conversations.updateConversationSchedule(
          conversationId,
          scheduleUk,
          input,
          options,
        ),
      ),
    cancel: async (
      conversationId: string,
      scheduleUk: string,
      input: CancelConversationScheduleInput,
    ) =>
      conversationScheduleSchema.parse(
        await client.conversations.cancelConversationSchedule(
          conversationId,
          scheduleUk,
          input,
          options,
        ),
      ),
  };
}

export type ConversationScheduleApi = ReturnType<typeof conversationScheduleApi>;
