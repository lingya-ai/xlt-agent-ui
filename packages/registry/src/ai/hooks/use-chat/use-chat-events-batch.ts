import {useCallback} from 'react';
import type {AgentsClient, AiChatEventsBatch} from '@lingya-ai/agents-sdk/browser';
import {useAiChatRequestSignal} from '../../agents/context';
export type {AiChatMessageEvent as ChatMessageEventOutput, AiChatEventsBatchSkipped as ChatEventsBatchSkippedOutput, AiChatEventsBatch as ChatEventsBatchResp} from '@lingya-ai/agents-sdk/browser';
export const BATCH_MAX_SIZE = 50;
export type UseChatEventsBatchOptions = {httpClient:AgentsClient};
/** SDK 批量历史事件查询；不对响应再作解析或补字段 */
export function useChatEventsBatch({httpClient}:UseChatEventsBatchOptions) {
 const providerSignal = useAiChatRequestSignal(httpClient);
 return useCallback(async (conversationId:string,messageIds:string[],signal?:AbortSignal):Promise<AiChatEventsBatch> => {
  if (typeof conversationId !== 'string' || conversationId.trim().length === 0) {
   throw new Error('批量获取消息事件缺少有效 conversationId');
  }
  if (!Array.isArray(messageIds) || messageIds.length === 0 || messageIds.length > BATCH_MAX_SIZE || messageIds.some((id) => typeof id !== 'string' || id.trim().length === 0)) {
   throw new Error(`批量获取消息事件参数 messageIds 须为 1-${BATCH_MAX_SIZE} 条非空字符串`);
  }
  return httpClient.events.getChatEventsBatch({conversationId,messageIds},{signal:signal??providerSignal});
 },[httpClient,providerSignal]);
}
