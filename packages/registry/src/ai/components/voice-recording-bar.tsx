"use client";

import { useAgentMessages } from "../../i18n/runtime";
import { SquareIcon } from "lucide-react";
import { Spinner } from "../../ui/components/spinner";
import { useLongPress } from "../hooks/use-chat/use-long-press";
import type {
  VoiceInputError,
  VoiceInputState,
} from "../hooks/use-chat/use-voice-input";
import { PromptInputButton } from "./prompt-input";

export type VoiceRecordingBarProps = {
  /** 录音状态机当前状态 */
  state: VoiceInputState;
  /** 已录制毫秒数 */
  elapsedMillis: number;
  /** 单次录音上限（毫秒） */
  maxDurationMillis: number;
  /** 最近一次错误 */
  error: VoiceInputError | null;
  /** 长按达到阈值，开始采集 */
  onStart: () => void;
  /** 长按生效后松手，结束采集并提交 */
  onEnd: () => void;
  /** 长按生效后手势被系统取消（来电、手势导航、pointercancel）时丢弃本次录音，仍留在录音态 */
  onAbort: () => void;
};

/**
 * 录音态面板：替换输入区展示，长按开始、松手结束。
 *
 * 面板只负责录音，不提供退出入口：退出录音态统一由输入框发送位的键盘按钮完成，
 * 那个位置本来就是语音入口，用户不需要在两处之间寻找取消操作。
 *
 * 移动端约束：`touch-none` 只作用在本按钮上（避免整页无法滚动），`select-none` 与
 * `-webkit-touch-callout: none` 抑制 iOS 长按放大镜，`onContextMenu` 抑制 Android 上下文菜单。
 *
 * @param props 状态、上限与回调
 * @returns 录音面板
 */
export function VoiceRecordingBar({
  state,
  elapsedMillis,
  maxDurationMillis,
  error,
  onStart,
  onEnd,
  onAbort,
}: VoiceRecordingBarProps) {
  const t = useAgentMessages("agents-chat-input");
  const longPress = useLongPress({
    onStart,
    onEnd,
    onCancel: onAbort,
  });
  const remainingMillis = Math.max(0, maxDurationMillis - elapsedMillis);
  const message = error
    ? errorMessage(error, {
        permission: t.voicePermissionDenied.value,
        unsupported: t.voiceUnsupported.value,
        tooShort: t.voiceTooShort.value,
        failed: t.voiceFailed.value,
      })
    : state === "processing"
      ? t.voiceTranscribing.value
      : state === "recording"
        ? t.voiceReleaseToSend.value
        : t.voiceHoldToTalk.value;

  return (
    <div className="flex min-h-10 min-w-0 items-center gap-2 py-1">
      <PromptInputButton
        type="button"
        className="h-9 min-w-0 flex-1 touch-none cursor-pointer select-none [-webkit-touch-callout:none]"
        aria-label={message}
        title={message}
        disabled={state === "processing"}
        {...longPress}
      >
        {state === "processing" ? (
          <Spinner />
        ) : (
          <SquareIcon aria-hidden="true" className="size-4" />
        )}
        <span className="truncate">{message}</span>
        {state === "recording" && (
          <span className="shrink-0 tabular-nums opacity-70">
            {formatDuration(elapsedMillis)} / {formatDuration(maxDurationMillis)}
          </span>
        )}
        {state === "processing" && (
          <span className="shrink-0 tabular-nums opacity-70">
            {formatDuration(remainingMillis)}
          </span>
        )}
      </PromptInputButton>
    </div>
  );
}

function formatDuration(millis: number): string {
  const totalSeconds = Math.max(0, Math.round(millis / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${seconds.toString().padStart(2, "0")}`;
}

function errorMessage(
  error: VoiceInputError,
  labels: {
    permission: string;
    unsupported: string;
    tooShort: string;
    failed: string;
  },
): string {
  switch (error.code) {
    case "permission_denied":
      return labels.permission;
    case "unsupported":
      return labels.unsupported;
    case "too_short":
      return labels.tooShort;
    default:
      return labels.failed;
  }
}
