"use client";

import {
  ClipboardListIcon,
  MessageSquareIcon,
  SparklesIcon,
  TargetIcon,
} from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../../ui/components/popover";
import { cn } from "../../ui/lib/utils";

import {
  getConversationReferenceLabel,
  type ConversationReference,
} from "../hooks/use-chat/conversation-reference";
import { UserMessageTurnMode } from "../hooks/use-chat/schema";
import {
  getSelectedSkillLabel,
  type SelectedSkillReference,
} from "../hooks/use-chat/selected-skill";

/** 胶囊类别顺序：模式 → 技能 → 引用会话。 */
export enum ContextRailItemKind {
  MODE = "MODE",
  SKILL = "SKILL",
  REFERENCE = "REFERENCE",
}

export interface ContextRailItem {
  key: string;
  kind: ContextRailItemKind;
  label: string;
  turnMode?: UserMessageTurnMode;
  planFirst?: boolean;
}

/** 平铺展示上限；超出时展示 3 项 + "+N"（类别保底）。 */
export const MAX_FLAT_CONTEXT_RAIL_ITEMS = 4;
const COLLAPSED_VISIBLE_SLOTS = 3;

/** 将单轮意图要素规范化为有序胶囊列表（模式 → 技能按选择顺序 → 引用会话）。 */
export function buildContextRailItems({
  turnMode,
  skills = [],
  references = [],
  planModeLabel,
  goalModeLabel,
}: {
  turnMode?: UserMessageTurnMode | null;
  skills?: readonly SelectedSkillReference[];
  references?: readonly ConversationReference[];
  planModeLabel: string;
  goalModeLabel: string;
}): ContextRailItem[] {
  const items: ContextRailItem[] = [];
  if (turnMode === UserMessageTurnMode.PLAN) {
    items.push({
      key: "mode:PLAN",
      kind: ContextRailItemKind.MODE,
      label: planModeLabel,
      turnMode: UserMessageTurnMode.PLAN,
    });
  } else if (turnMode === UserMessageTurnMode.GOAL) {
    items.push({
      key: "mode:GOAL",
      kind: ContextRailItemKind.MODE,
      label: goalModeLabel,
      turnMode: UserMessageTurnMode.GOAL,
    });
  }
  for (const skill of skills) {
    items.push({
      key: `skill:${skill.id}`,
      kind: ContextRailItemKind.SKILL,
      label: getSelectedSkillLabel(skill),
      planFirst: Boolean(skill.planFirst),
    });
  }
  for (const reference of references) {
    items.push({
      key: `ref:${reference.id}`,
      kind: ContextRailItemKind.REFERENCE,
      label: getConversationReferenceLabel(reference),
    });
  }
  return items;
}

/**
 * 类别保底折叠算法：
 * - 总数 ≤ 4 全部平铺；
 * - 总数 > 4 展示 3 项 + "+N"：先按「模式 → 技能 → 引用」为每个存在的类别各保底 1 项，
 *   再按原始顺序填满剩余位；最终可见列表仍保持原始排序。
 */
export function partitionContextRailItems(items: readonly ContextRailItem[]): {
  visible: ContextRailItem[];
  hidden: ContextRailItem[];
} {
  if (items.length <= MAX_FLAT_CONTEXT_RAIL_ITEMS) {
    return { visible: [...items], hidden: [] };
  }

  const chosenIndices = new Set<number>();
  const categoryOrder: ContextRailItemKind[] = [
    ContextRailItemKind.MODE,
    ContextRailItemKind.SKILL,
    ContextRailItemKind.REFERENCE,
  ];
  for (const kind of categoryOrder) {
    if (chosenIndices.size >= COLLAPSED_VISIBLE_SLOTS) break;
    const idx = items.findIndex((item) => item.kind === kind);
    if (idx >= 0) chosenIndices.add(idx);
  }
  for (let i = 0; i < items.length && chosenIndices.size < COLLAPSED_VISIBLE_SLOTS; i += 1) {
    chosenIndices.add(i);
  }

  const visible: ContextRailItem[] = [];
  const hidden: ContextRailItem[] = [];
  items.forEach((item, index) => {
    if (chosenIndices.has(index)) visible.push(item);
    else hidden.push(item);
  });
  return { visible, hidden };
}

/** 胶囊原子展示组件（输入框芯片与气泡胶囊共用同形图标与标题结构）。 */
export function ContextRailCapsule({
  item,
  planFirstHint,
  className,
}: {
  item: ContextRailItem;
  planFirstHint: string;
  className?: string;
}) {
  const titleText = item.planFirst
    ? `${item.label} — ${planFirstHint}`
    : item.label;

  return (
    <span
      className={cn(
        "inline-flex h-6 max-w-48 items-center gap-1 rounded-md border border-border bg-muted px-2 text-xs font-medium text-foreground",
        className,
      )}
      title={titleText}
    >
      {item.kind === ContextRailItemKind.MODE &&
        item.turnMode === UserMessageTurnMode.PLAN && (
          <ClipboardListIcon
            aria-hidden="true"
            className="size-3 shrink-0 text-info"
          />
        )}
      {item.kind === ContextRailItemKind.MODE &&
        item.turnMode === UserMessageTurnMode.GOAL && (
          <TargetIcon
            aria-hidden="true"
            className="size-3 shrink-0 text-brand-text"
          />
        )}
      {item.kind === ContextRailItemKind.SKILL && (
        <SparklesIcon
          aria-hidden="true"
          className="size-3 shrink-0 text-brand-text"
        />
      )}
      {item.kind === ContextRailItemKind.REFERENCE && (
        <MessageSquareIcon
          aria-hidden="true"
          className="size-3 shrink-0 text-muted-foreground"
        />
      )}
      <span className="truncate">{item.label}</span>
      {item.kind === ContextRailItemKind.SKILL && item.planFirst && (
        <ClipboardListIcon
          aria-hidden="true"
          className="size-3 shrink-0 text-info"
        />
      )}
    </span>
  );
}

export interface UserMessageContextRailProps {
  turnMode?: UserMessageTurnMode | null;
  skills?: readonly SelectedSkillReference[];
  references?: readonly ConversationReference[];
  ariaLabel?: string;
  className?: string;
}

/**
 * 用户气泡 Zone 2：单轮意图胶囊轨。
 *
 * 统一承载模式（计划/目标）、本轮技能（含先规划标记）与引用会话，
 * 总数 ≤ 4 平铺，超出 4 项采用类别保底折叠为 3 + "+N" 浮层。
 */
export function UserMessageContextRail({
  turnMode,
  skills = [],
  references = [],
  ariaLabel,
  className,
}: UserMessageContextRailProps) {
  const t = useAgentMessages("user-message-context-rail");
  const planModeLabel = t.planModeLabel?.value ?? "计划模式";
  const goalModeLabel = t.goalModeLabel?.value ?? "目标模式";
  const planFirstHint = t.planFirstHint?.value ?? "先规划后执行";
  const railLabel = ariaLabel ?? t.railLabel?.value ?? "本条消息上下文";

  const items = buildContextRailItems({
    turnMode,
    skills,
    references,
    planModeLabel,
    goalModeLabel,
  });

  if (items.length === 0) return null;

  const { visible, hidden } = partitionContextRailItems(items);
  const hiddenModeCount = hidden.filter(
    (item) => item.kind === ContextRailItemKind.MODE,
  ).length;
  const hiddenSkillCount = hidden.filter(
    (item) => item.kind === ContextRailItemKind.SKILL,
  ).length;
  const hiddenRefCount = hidden.filter(
    (item) => item.kind === ContextRailItemKind.REFERENCE,
  ).length;

  const hiddenParts: string[] = [];
  if (hiddenModeCount > 0) {
    hiddenParts.push(
      t.moreModeCount?.({ count: hiddenModeCount })?.value ??
        `${hiddenModeCount}`,
    );
  }
  if (hiddenSkillCount > 0) {
    hiddenParts.push(
      t.moreSkillCount?.({ count: hiddenSkillCount })?.value ??
        `${hiddenSkillCount}`,
    );
  }
  if (hiddenRefCount > 0) {
    hiddenParts.push(
      t.moreReferenceCount?.({ count: hiddenRefCount })?.value ??
        `${hiddenRefCount}`,
    );
  }
  const hiddenSummary = `${t.morePrefix?.value ?? ""} ${hiddenParts.join(t.listSeparator?.value ?? "、")}`.trim();

  const modeItems = items.filter((item) => item.kind === ContextRailItemKind.MODE);
  const skillItems = items.filter((item) => item.kind === ContextRailItemKind.SKILL);
  const refItems = items.filter((item) => item.kind === ContextRailItemKind.REFERENCE);

  return (
    <div
      aria-label={railLabel}
      className={cn(
        "flex w-fit max-w-full flex-wrap items-center justify-end gap-1",
        className,
      )}
      role="group"
    >
      {visible.map((item) => (
        <ContextRailCapsule
          key={item.key}
          item={item}
          planFirstHint={planFirstHint}
        />
      ))}
      {hidden.length > 0 && (
        <Popover>
          <PopoverTrigger
            render={
              <button
                type="button"
                aria-label={hiddenSummary}
                title={hiddenSummary}
                className="inline-flex h-6 cursor-pointer items-center rounded-md border border-border bg-muted px-2 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              />
            }
          >
            +{hidden.length}
          </PopoverTrigger>
          <PopoverContent
            align="end"
            className="w-72 max-w-[calc(100vw-2rem)] space-y-2.5 p-3"
          >
            {modeItems.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-muted-foreground">
                  {t.modeGroupLabel}
                </p>
                <div className="flex flex-wrap gap-1">
                  {modeItems.map((item) => (
                    <ContextRailCapsule
                      key={item.key}
                      item={item}
                      planFirstHint={t.planFirstHint.value}
                    />
                  ))}
                </div>
              </div>
            )}
            {skillItems.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-muted-foreground">
                  {t.skillsGroupLabel}
                </p>
                <div className="flex flex-wrap gap-1">
                  {skillItems.map((item) => (
                    <ContextRailCapsule
                      key={item.key}
                      item={item}
                      planFirstHint={t.planFirstHint.value}
                    />
                  ))}
                </div>
              </div>
            )}
            {refItems.length > 0 && (
              <div className="space-y-1">
                <p className="text-[11px] font-medium text-muted-foreground">
                  {t.referencesGroupLabel}
                </p>
                <div className="flex flex-wrap gap-1">
                  {refItems.map((item) => (
                    <ContextRailCapsule
                      key={item.key}
                      item={item}
                      planFirstHint={t.planFirstHint.value}
                    />
                  ))}
                </div>
              </div>
            )}
          </PopoverContent>
        </Popover>
      )}
    </div>
  );
}
