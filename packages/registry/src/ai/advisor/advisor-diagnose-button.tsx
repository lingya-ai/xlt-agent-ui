"use client";

import { Sparkles } from "lucide-react";

import { useAgentMessages } from "../../i18n/runtime";
import { Button } from "../../ui/components/button";
import { cn } from "../../ui/lib/utils";

import { useAdvisorDrawer } from "./advisor-drawer-context";

export interface AdvisorDiagnoseButtonProps {
  /** 点击后自动展开 AI 顾问并提交的诊断提示词（严禁携带密钥或敏感凭据）。 */
  prompt: string;
  /** 按钮文案，缺省从内置双语字典 `ai-advisor` 读取。 */
  label?: string;
  className?: string;
  size?: "sm" | "default";
}

/**
 * 业务报错或诊断卡片上的一键呼唤 AI 顾问快捷按钮：
 * - 当后端关闭内置顾问（`enabled=false` / `visible=false` / `configured=false`）或未挂载宿主时返回 `null`（零 DOM 残留）；
 * - 点击后调用 `openAndSubmit(prompt)` 自动展开悬浮窗并携带上下文发起诊断。
 */
export function AdvisorDiagnoseButton({
  prompt,
  label,
  className,
  size = "sm",
}: AdvisorDiagnoseButtonProps) {
  const drawer = useAdvisorDrawer();
  const t = useAgentMessages("ai-advisor");
  if (!drawer || !drawer.enabled || !drawer.visible || !drawer.configured) {
    return null;
  }

  return (
    <Button
      type="button"
      variant="outline"
      size={size}
      className={cn("cursor-pointer gap-1.5", className)}
      onClick={() => drawer.openAndSubmit(prompt)}
    >
      <Sparkles className="size-3.5 shrink-0 text-brand-text" aria-hidden="true" />
      <span>{label ?? t.triggerExpand}</span>
    </Button>
  );
}
