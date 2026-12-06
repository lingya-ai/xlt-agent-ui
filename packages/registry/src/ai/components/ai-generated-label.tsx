"use client";

import { useAgentMessages } from "../../i18n/runtime";

import { cn } from "../../ui/lib/utils";

export type AiGeneratedLabelProps = {
  className?: string;
};

/**
 * 人工智能生成合成内容的交互场景界面显式标识。
 *
 * 依据 GB 45438—2025《网络安全技术 人工智能生成合成内容标识方法》：
 * - 第 5.6 条允许在交互场景界面顶部、底部、背景等适当位置持续显示提示文字，
 *   并要求字型与颜色清晰可辨；
 * - 第 5.1 条要求提示文字同时包含「人工智能」或「AI」以及「生成」和/或「合成」要素。
 *
 * 因此该标识常驻聊天输入框底部：不随生成状态、会话或权限变化隐藏，也不提供关闭入口，
 * 避免用户误以为可以关闭法定标识。文案由 `ai-generated-label` 字典维护。
 */
export function AiGeneratedLabel({ className }: AiGeneratedLabelProps) {
  const t = useAgentMessages("ai-generated-label");

  return (
    <p
      className={cn(
        "px-2 pt-2 pb-1 text-center text-xs text-muted-foreground",
        className,
      )}
      data-slot="ai-generated-label"
    >
      {t.notice}
    </p>
  );
}
