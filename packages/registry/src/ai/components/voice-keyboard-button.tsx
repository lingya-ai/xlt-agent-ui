"use client";

import { KeyboardIcon } from "lucide-react";
import { PromptInputButton } from "./prompt-input";

export type VoiceKeyboardButtonProps = {
  /** 无障碍标签与悬浮提示 */
  label: string;
  /** 结束录音态，切回文字输入 */
  onClick: () => void;
};

/**
 * 录音态下发送位的键盘入口。
 *
 * 语音入口与发送按钮共用输入框右下角这一个位置，所以进入录音态后该位置换成键盘按钮：
 * 用户不需要在录音条里另找「取消」，退出录音态的动作就发生在进入录音态的同一个点上。
 *
 * 必须是 `type="button"`：`PromptInputSubmit` 在非生成态恒为 `type="submit"`，复用它会让点击提交消息，
 * 也会让 Enter 的 `button[type="submit"]:disabled` 判定在录音态失效。
 *
 * @param props 标签与点击回调
 * @returns 键盘图标按钮
 */
export function VoiceKeyboardButton({
  label,
  onClick,
}: VoiceKeyboardButtonProps) {
  return (
    <PromptInputButton
      type="button"
      size="icon-sm"
      variant="ghost"
      className="cursor-pointer"
      aria-label={label}
      title={label}
      onClick={onClick}
    >
      <KeyboardIcon aria-hidden="true" className="size-4" />
    </PromptInputButton>
  );
}
