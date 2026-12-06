"use client";

import { MicIcon } from "lucide-react";
import { PromptInputButton } from "./prompt-input";

export type VoiceInputButtonProps = {
  /** 无障碍标签与悬浮提示 */
  label: string;
  /** 能力未就绪或当前不可执行 */
  disabled?: boolean;
  /** 进入录音态；无文字时的发送位入口 */
  onClick: () => void;
};

/**
 * 发送位的语音入口。
 *
 * 必须是 `type="button"`：`PromptInputSubmit` 在非生成态恒为 `type="submit"`，复用它会让点击触发提交，
 * 也会让 Enter 的 `button[type="submit"]:disabled` 判定卡在录音态。
 *
 * @param props 标签、禁用与点击回调
 * @returns 麦克风按钮
 */
export function VoiceInputButton({
  label,
  disabled = false,
  onClick,
}: VoiceInputButtonProps) {
  return (
    <PromptInputButton
      type="button"
      size="icon-sm"
      variant="ghost"
      className="cursor-pointer"
      aria-label={label}
      title={label}
      disabled={disabled}
      onClick={onClick}
    >
      <MicIcon aria-hidden="true" className="size-4" />
    </PromptInputButton>
  );
}
