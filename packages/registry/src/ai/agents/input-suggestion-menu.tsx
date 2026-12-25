"use client";

import { useLayoutEffect, useRef } from "react";
import { CheckIcon } from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";
import { highlightText } from "../../search/lib/highlight";
import type { SearchHit } from "../../search/types/search";
import {
  Command,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
} from "../../ui/components/command";
import { cn } from "../../ui/lib/utils";
import type { AgentsChatInputSuggestionItem } from "./input-suggestion-types";
import {
  InputMenuSource,
  type useInputSuggestionMenu,
} from "./use-input-suggestion-menu";

interface InputSuggestionMenuProps {
  menu: ReturnType<typeof useInputSuggestionMenu>;
}

/** 说明行有命中信息时按命中词分段高亮，其余情况保持纯文本。 */
function renderDescription(item: AgentsChatInputSuggestionItem, hit?: SearchHit) {
  const text =
    item.searchDescription ??
    (typeof item.description === "string" ? item.description : undefined);
  if (!text) return item.description;
  if (!hit) return text;
  return highlightText(text, hit.match, {
    field: "description",
    queryTerms: hit.queryTerms,
  }).map((segment, index) =>
    segment.highlighted ? (
      <mark key={index} className="bg-muted text-foreground">
        {segment.text}
      </mark>
    ) : (
      segment.text
    ),
  );
}

/** 菜单只负责展示；草稿、键盘选择和动作执行统一由交互 Hook 管理。 */
export function InputSuggestionMenu({ menu }: InputSuggestionMenuProps) {
  const t = useAgentMessages("input-suggestion-menu");
  const listRef = useRef<HTMLDivElement>(null);

  const { setAccessibility } = menu;
  useLayoutEffect(() => {
    const selected = Array.from(
      listRef.current?.querySelectorAll<HTMLElement>(
        '[data-slot="command-item"]',
      ) ?? [],
    ).find((item) => item.getAttribute("data-value") === menu.activeItem?.id);
    selected?.scrollIntoView({ block: "nearest" });
    // Command 自动生成列表与选项 ID，外部 textarea 必须引用实际 DOM ID。
    const listId = listRef.current?.id;
    const activeItemId = selected?.id;
    setAccessibility((current) =>
      current.listId === listId && current.activeItemId === activeItemId
        ? current
        : { listId, activeItemId },
    );
  }, [menu.activeItem?.id, setAccessibility]);

  return (
    <Command
      label={
        menu.source === InputMenuSource.Button ? t.search.value : t.label.value
      }
      shouldFilter={false}
      value={menu.activeItem?.id ?? ""}
      onValueChange={menu.setActiveItem}
      onKeyDownCapture={(event) => {
        if (event.nativeEvent.isComposing || event.keyCode === 229) {
          event.stopPropagation();
          return;
        }
        menu.handleKeyDown(event);
        if (event.defaultPrevented) event.stopPropagation();
      }}
    >
      {menu.source === InputMenuSource.Button && (
        <CommandInput
          autoFocus
          aria-label={t.search.value}
          placeholder={t.search.value}
          value={menu.search}
          onValueChange={menu.setSearch}
        />
      )}
      <CommandList
        label={t.label.value}
        ref={listRef}
        className="max-h-[min(20rem,50vh)]"
      >
        {menu.visibleGroups.map((group) => (
          <CommandGroup heading={group.label} key={group.id}>
            {group.items.map((item) => {
              // 有说明时选项变为两行，图标、尾部状态和勾选标记需要与首行对齐。
              const hasDescription = Boolean(item.description);
              return (
                <CommandItem
                  className={cn(hasDescription && "items-start")}
                  disabled={item.disabled}
                  key={item.id}
                  value={item.id}
                  onMouseDown={(event) => event.preventDefault()}
                  onSelect={() => menu.select(item)}
                >
                  {item.icon && (
                    <span
                      className={cn(
                        "flex shrink-0 items-center",
                        hasDescription && "mt-0.5",
                      )}
                    >
                      {item.icon}
                    </span>
                  )}
                  <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                    <span className="min-w-0">{item.label}</span>
                    {hasDescription && (
                      <span className="line-clamp-2 text-xs leading-snug text-muted-foreground">
                        {renderDescription(item, menu.hitById.get(item.id))}
                      </span>
                    )}
                  </span>
                  {item.trailing && (
                    <span
                      className={cn(
                        "shrink-0 text-xs text-muted-foreground",
                        hasDescription && "mt-0.5",
                      )}
                    >
                      {item.trailing}
                    </span>
                  )}
                  {item.selected && (
                    <span
                      className={cn(
                        "flex shrink-0 items-center",
                        hasDescription && "mt-0.5",
                      )}
                    >
                      <CheckIcon aria-hidden="true" />
                      <span className="sr-only">{t.selected}</span>
                    </span>
                  )}
                </CommandItem>
              );
            })}
          </CommandGroup>
        ))}
        {menu.visibleGroups.length === 0 && (
          <CommandEmpty>
            {menu.hasCandidates ? t.noResults : t.empty}
          </CommandEmpty>
        )}
      </CommandList>
    </Command>
  );
}
