"use client";

import { useEffect, useRef } from "react";
import { useDebounceFn, useLatest, useMemoizedFn } from "ahooks";

import {
  CHAT_INPUT_DRAFT_WRITE_DELAY_MS,
  type ChatInputDraftAttachment,
  type ChatInputDraftImageEditIntent,
  createChatInputDraftAttachmentSignature,
  createChatInputDraftImageEditIntentsSignature,
  createChatInputDraftKey,
  createChatInputDraftSignature,
  createNewConversationDraftKey,
  pruneExpiredChatInputDrafts,
  readChatInputDraftEntry,
  removeChatInputDraft,
  writeChatInputDraft,
} from "../../lib/chat-input-draft";

/** 没有附件时复用的空数组，避免每次渲染都产生新引用。 */
const EMPTY_DRAFT_ATTACHMENTS: ChatInputDraftAttachment[] = [];
/** 没有图片编辑意图时复用的空数组，避免每次渲染都产生新引用。 */
const EMPTY_DRAFT_IMAGE_EDIT_INTENTS: ChatInputDraftImageEditIntent[] = [];

export type UseChatInputDraftOptions = {
  /** 当前会话标识；存在时按会话隔离草稿。 */
  conversationId?: string | null;
  /**
   * 新会话（尚无 conversationId）的草稿作用域。
   *
   * 新会话没有天然唯一标识，同一个 origin 下可能有多个输入框；宿主必须给出能区分入口的
   * 稳定值（例如 `portal:chat`、`portal:skill:12`）。缺省时不缓存新会话草稿。
   */
  draftScope?: string | null;
  /** 输入框当前内容。 */
  text: string;
  /**
   * 输入框里已经上传成功的附件引用。
   *
   * 只记录服务端文件标识，供切换会话或刷新后恢复附件列表；上传中的附件不进入草稿。
   */
  attachments?: readonly ChatInputDraftAttachment[];
  /**
   * 输入框里已挂载的图片编辑意图元数据。
   *
   * 仅记录源图引用、选区坐标或蒙版文件 ID，不保存大尺寸二进制内容。
   */
  imageEditIntents?: readonly ChatInputDraftImageEditIntent[];
  /** 挂载或切换作用域后恢复出的草稿内容。 */
  onRestore: (text: string) => void;
  /** 挂载或切换作用域后恢复出的附件引用；缺省时忽略附件。 */
  onRestoreAttachments?: (attachments: ChatInputDraftAttachment[]) => void;
  /** 挂载或切换作用域后恢复出的图片编辑意图；缺省时忽略。 */
  onRestoreImageEditIntents?: (intents: ChatInputDraftImageEditIntent[]) => void;
};

export type UseChatInputDraftResult = {
  /** 发送成功后丢弃当前草稿。 */
  clearDraft: () => void;
  /** 发送失败等场景立即落盘当前内容，不等待防抖。 */
  flushDraft: () => void;
};

type DraftSnapshot = {
  key: string;
  text: string;
  attachments: readonly ChatInputDraftAttachment[];
  imageEditIntents: readonly ChatInputDraftImageEditIntent[];
  signature: string;
};

const EMPTY_DRAFT_SIGNATURE = createChatInputDraftSignature(
  "",
  EMPTY_DRAFT_ATTACHMENTS,
  EMPTY_DRAFT_IMAGE_EDIT_INTENTS,
);

/**
 * 会话输入框草稿缓存。
 *
 * - 输入过程中按 `CHAT_INPUT_DRAFT_WRITE_DELAY_MS` 防抖写盘，避免每次按键都触发存储写入。
 * - 组件卸载、切换作用域、页面隐藏时同步落盘，覆盖防抖窗口尚未写完的输入。
 * - 恢复只在挂载后执行且不覆盖已有内容，避免首屏读取存储导致的 hydration 差异。
 * - 会话草稿按会话标识隔离；新会话草稿按宿主提供的作用域隔离，缺省不缓存。
 * - 正文与已上传附件引用一起保存；附件只记引用，恢复时不重新上传。
 * - 发送成功由调用方清除草稿；发送失败由调用方立即回写，切走再回来可继续编辑。
 */
export function useChatInputDraft({
  conversationId,
  draftScope,
  text,
  attachments = EMPTY_DRAFT_ATTACHMENTS,
  imageEditIntents = EMPTY_DRAFT_IMAGE_EDIT_INTENTS,
  onRestore,
  onRestoreAttachments,
  onRestoreImageEditIntents,
}: UseChatInputDraftOptions): UseChatInputDraftResult {
  const draftKey = resolveDraftKey(conversationId, draftScope);
  const attachmentSignature = createChatInputDraftAttachmentSignature(attachments);
  const imageEditIntentsSignature =
    createChatInputDraftImageEditIntentsSignature(imageEditIntents);
  const draftKeyRef = useLatest(draftKey);
  const textRef = useLatest(text);
  const attachmentsRef = useLatest(attachments);
  const imageEditIntentsRef = useLatest(imageEditIntents);
  const onRestoreRef = useLatest(onRestore);
  const onRestoreAttachmentsRef = useLatest(onRestoreAttachments);
  const onRestoreImageEditIntentsRef = useLatest(onRestoreImageEditIntents);
  // 已落盘内容指纹；与当前值相同则跳过重复写入
  const persistedRef = useRef<string | null>(null);
  // 防抖窗口内等待写入的快照，卸载或切换作用域时同步落盘
  const pendingRef = useRef<DraftSnapshot | null>(null);
  // 已完成恢复前不接受文本变更，避免把空输入写回存储
  const readyRef = useRef(false);
  // 最近一次处理草稿作用域时的存储键，用于丢弃切换渲染时旧文本对新键的写入
  const scopeRef = useRef<string | null>(null);
  // 当前输入内容所属的存储键；切换作用域时据此判断是否需要替换输入框内容
  const textScopeRef = useRef<string | null>(null);
  // 本实例写过内容的存储键：发送成功时连同旧作用域一起清理
  const writtenKeysRef = useRef<Set<string>>(new Set());

  /** 把一份快照同步提交到存储；正文、附件与图片编辑意图都为空时等价于删除。 */
  const commit = useMemoizedFn((snapshot: DraftSnapshot) => {
    pendingRef.current = null;
    if (persistedRef.current === snapshot.signature) return;
    persistedRef.current = snapshot.signature;
    if (
      snapshot.text ||
      snapshot.attachments.length > 0 ||
      snapshot.imageEditIntents.length > 0
    ) {
      writtenKeysRef.current.add(snapshot.key);
    } else {
      writtenKeysRef.current.delete(snapshot.key);
    }
    writeChatInputDraft(
      snapshot.key,
      snapshot.text,
      snapshot.attachments,
      Date.now(),
      snapshot.imageEditIntents,
    );
  });

  const { run: scheduleCommit, cancel: cancelCommit } = useDebounceFn(commit, {
    wait: CHAT_INPUT_DRAFT_WRITE_DELAY_MS,
  });

  /** 立即写入防抖窗口内待落盘的内容。 */
  const flushPending = useMemoizedFn(() => {
    cancelCommit();
    const pending = pendingRef.current;
    if (!pending) return;
    commit(pending);
  });

  // 输入变更：正文或附件引用变化后防抖写盘
  useEffect(() => {
    if (!readyRef.current || !draftKey) return;
    if (scopeRef.current !== draftKey) return;
    textScopeRef.current = draftKey;
    const currentText = textRef.current;
    const currentAttachments = attachmentsRef.current;
    const currentImageEditIntents = imageEditIntentsRef.current;
    const signature = createChatInputDraftSignature(
      currentText,
      currentAttachments,
      currentImageEditIntents,
    );
    if (signature === persistedRef.current) {
      pendingRef.current = null;
      return;
    }
    pendingRef.current = {
      key: draftKey,
      text: currentText,
      attachments: currentAttachments,
      imageEditIntents: currentImageEditIntents,
      signature,
    };
    scheduleCommit(pendingRef.current);
  }, [
    draftKey,
    text,
    attachmentSignature,
    imageEditIntentsSignature,
    scheduleCommit,
    attachmentsRef,
    imageEditIntentsRef,
    textRef,
  ]);

  // 草稿作用域：挂载或切换时先落盘旧作用域，再恢复新作用域
  useEffect(() => {
    flushPending();
    const previousScope = textScopeRef.current;
    readyRef.current = false;
    persistedRef.current = null;
    scopeRef.current = draftKey;

    if (!draftKey) {
      // 没有会话标识也没有作用域：不缓存，保持输入框原样
      textScopeRef.current = null;
      return;
    }

    pruneExpiredChatInputDrafts();
    const entry = readChatInputDraftEntry(draftKey);
    const restoredText = entry?.text ?? "";
    const restoredAttachments = entry?.attachments ?? EMPTY_DRAFT_ATTACHMENTS;
    const restoredImageEditIntents =
      entry?.imageEditIntents ?? EMPTY_DRAFT_IMAGE_EDIT_INTENTS;
    persistedRef.current = createChatInputDraftSignature(
      restoredText,
      restoredAttachments,
      restoredImageEditIntents,
    );
    if (previousScope !== draftKey) {
      textScopeRef.current = draftKey;
      // 已缓存作用域之间切换时必须替换内容（目标为空则清空）；
      // 从「未缓存的新会话输入」进入会话时，只在目标确有草稿时替换，避免清掉用户刚打的字。
      if (restoredText || previousScope !== null) {
        onRestoreRef.current(restoredText);
      }
      if (restoredAttachments.length > 0 || previousScope !== null) {
        onRestoreAttachmentsRef.current?.(restoredAttachments);
      }
      if (restoredImageEditIntents.length > 0 || previousScope !== null) {
        onRestoreImageEditIntentsRef.current?.(restoredImageEditIntents);
      }
    }
    readyRef.current = true;

    return () => {
      flushPending();
    };
  }, [
    draftKey,
    flushPending,
    onRestoreRef,
    onRestoreAttachmentsRef,
    onRestoreImageEditIntentsRef,
  ]);

  // 页面隐藏或离开时同步落盘，避免浏览器丢弃防抖中的写入
  useEffect(() => {
    const handlePageHide = () => flushPending();
    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") flushPending();
    };
    window.addEventListener("pagehide", handlePageHide);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.removeEventListener("pagehide", handlePageHide);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [flushPending]);

  const clearDraft = useMemoizedFn(() => {
    cancelCommit();
    pendingRef.current = null;
    persistedRef.current = EMPTY_DRAFT_SIGNATURE;
    // 发送期间作用域可能已经从「新会话」变成真实会话，两个键都要清，避免旧槽位残留已发送内容。
    const keys = new Set(writtenKeysRef.current);
    const currentKey = draftKeyRef.current;
    if (currentKey) keys.add(currentKey);
    writtenKeysRef.current.clear();
    for (const key of keys) removeChatInputDraft(key);
  });

  const flushDraft = useMemoizedFn(() => {
    const key = draftKeyRef.current;
    if (!key) return;
    cancelCommit();
    const currentText = textRef.current;
    const currentAttachments = attachmentsRef.current;
    const currentImageEditIntents = imageEditIntentsRef.current;
    commit({
      key,
      text: currentText,
      attachments: currentAttachments,
      imageEditIntents: currentImageEditIntents,
      signature: createChatInputDraftSignature(
        currentText,
        currentAttachments,
        currentImageEditIntents,
      ),
    });
  });

  return { clearDraft, flushDraft };
}

/** 会话优先；没有会话时使用宿主作用域；两者都没有则不缓存。 */
function resolveDraftKey(
  conversationId: string | null | undefined,
  draftScope: string | null | undefined,
): string | null {
  if (conversationId) return createChatInputDraftKey(conversationId);
  if (draftScope) return createNewConversationDraftKey(draftScope);
  return null;
}
