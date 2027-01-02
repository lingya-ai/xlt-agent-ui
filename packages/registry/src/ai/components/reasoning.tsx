"use client";

import { useControllableState } from "../hooks/use-controllable-state";
import { cn } from "../../ui/lib/utils";
import {
  Collapsible,
  CollapsibleContent,
  CollapsibleTrigger,
} from "../../ui/components/collapsible";
import { useAgentMessages } from "../../i18n/runtime";
import { BrainIcon, ChevronDownIcon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";
import { createContext, memo, useContext, useEffect, useState } from "react";
import { Streamdown } from "streamdown";
import { Shimmer } from "./shimmer";
import { DEFAULT_MESSAGE_REHYPE_PLUGINS } from "./message";
import {
  detectRichMarkdown,
  type RichMarkdownFeatures,
  useStreamdownPlugins,
} from "./streamdown-plugins";
import { useMermaidOptions } from "./mermaid-options";
import { linkSafetyConfig } from "./link-safety";

const INACTIVE_REASONING_FEATURES: RichMarkdownFeatures = {
  code: false,
  math: false,
  mermaid: false,
};

interface ReasoningContextValue {
  isStreaming: boolean;
  isOpen: boolean;
  setIsOpen: (open: boolean) => void;
  duration: number | undefined;
}

const ReasoningContext = createContext<ReasoningContextValue | null>(null);

export const useReasoning = () => {
  const context = useContext(ReasoningContext);
  if (!context) {
    throw new Error("Reasoning components must be used within Reasoning");
  }
  return context;
};

export type ReasoningProps = ComponentProps<typeof Collapsible> & {
  isStreaming?: boolean;
  open?: boolean;
  defaultOpen?: boolean;
  onOpenChange?: (open: boolean) => void;
  duration?: number;
};

const AUTO_CLOSE_DELAY = 1000;
const MS_IN_S = 1000;

export const Reasoning = memo(
  ({
    className,
    isStreaming = false,
    open,
    defaultOpen = true,
    onOpenChange,
    duration: durationProp,
    children,
    ...props
  }: ReasoningProps) => {
    const [isOpen, setIsOpen] = useControllableState({
      prop: open,
      defaultProp: defaultOpen,
      onChange: onOpenChange,
    });
    const [duration, setDuration] = useControllableState({
      prop: durationProp,
      defaultProp: undefined,
    });

    const [hasAutoClosed, setHasAutoClosed] = useState(false);
    const [startTime, setStartTime] = useState<number | null>(null);

    // Track duration when streaming starts and ends
    useEffect(() => {
      if (isStreaming) {
        if (startTime === null) {
          setStartTime(Date.now());
        }
      } else if (startTime !== null) {
        setDuration(Math.ceil((Date.now() - startTime) / MS_IN_S));
        setStartTime(null);
      }
    }, [isStreaming, startTime, setDuration]);

    // Auto-open when streaming starts, auto-close when streaming ends (once only)
    useEffect(() => {
      if (open !== undefined) return;
      if (defaultOpen && !isStreaming && isOpen && !hasAutoClosed) {
        // Add a small delay before closing to allow user to see the content
        const timer = setTimeout(() => {
          setIsOpen(false);
          setHasAutoClosed(true);
        }, AUTO_CLOSE_DELAY);

        return () => clearTimeout(timer);
      }
    }, [open, isStreaming, isOpen, defaultOpen, setIsOpen, hasAutoClosed]);

    const handleOpenChange = (newOpen: boolean) => {
      setIsOpen(newOpen);
    };

    return (
      <ReasoningContext.Provider
        value={{ isStreaming, isOpen, setIsOpen, duration }}
      >
        <Collapsible
          className={cn("not-prose mb-4", className)}
          onOpenChange={handleOpenChange}
          open={isOpen}
          {...props}
        >
          {children}
        </Collapsible>
      </ReasoningContext.Provider>
    );
  },
);

export type ReasoningTriggerProps = ComponentProps<
  typeof CollapsibleTrigger
> & {
  getThinkingMessage?: (isStreaming: boolean, duration?: number) => ReactNode;
};

export const ReasoningTrigger = memo(
  ({
    className,
    children,
    getThinkingMessage,
    ...props
  }: ReasoningTriggerProps) => {
    const { isStreaming, isOpen, duration } = useReasoning();
    const t = useAgentMessages("reasoning");

    const thinkingMessage = getThinkingMessage ? (
      getThinkingMessage(isStreaming, duration)
    ) : isStreaming || duration === 0 ? (
      <Shimmer duration={1}>{t.thinking.value}</Shimmer>
    ) : duration === undefined ? (
      <span className="min-w-0 truncate">{t.thoughtForFewSeconds}</span>
    ) : (
      <span className="min-w-0 truncate">{t.thoughtForSeconds({ duration })}</span>
    );

    return (
      <CollapsibleTrigger
        className={cn(
          "flex min-h-6 w-full min-w-0 items-center gap-2 rounded-sm py-0.5 text-left text-[14px] leading-5 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
          className,
        )}
        {...props}
      >
        {children ?? (
          <>
            <BrainIcon className="size-3.5 shrink-0" />
            {thinkingMessage}
            <ChevronDownIcon
              className={cn(
                "size-3.5 shrink-0 motion-safe:transition-transform",
                isOpen ? "rotate-180" : "rotate-0",
              )}
            />
          </>
        )}
      </CollapsibleTrigger>
    );
  },
);

export type ReasoningContentProps = ComponentProps<
  typeof CollapsibleContent
> & {
  children: string;
};

export const ReasoningContent = memo(
  ({ className, children, ...props }: ReasoningContentProps) => {
    const { isOpen, isStreaming } = useReasoning();
    // 折叠收起态跳过万字思考文本的全文正则扫描与 Streamdown 实例化，点开后再按需解析。
    const features = isOpen
      ? detectRichMarkdown(children)
      : INACTIVE_REASONING_FEATURES;
    const plugins = useStreamdownPlugins(features);
    const { theme: mermaidTheme, options: mermaidOptions } = useMermaidOptions();
    const remountKey = features.mermaid ? `md-${mermaidTheme}` : undefined;

    return (
      <CollapsibleContent
        className={cn(
          "mt-1 max-h-[200px] min-w-0 overflow-y-auto border-l-2 border-border py-0.5 pl-2.5 pr-1 text-xs leading-5 text-muted-foreground outline-none",
          "data-closed:fade-out-0 data-closed:slide-out-to-top-2 data-open:slide-in-from-top-2 data-closed:animate-out data-open:animate-in",
          className,
        )}
        {...props}
      >
        {isOpen ? (
          <Streamdown
            key={remountKey}
            mode={isStreaming ? "streaming" : "static"}
            className="sd-compact sd-process"
            plugins={plugins}
            mermaid={mermaidOptions}
            linkSafety={linkSafetyConfig}
            rehypePlugins={DEFAULT_MESSAGE_REHYPE_PLUGINS}
          >
            {children}
          </Streamdown>
        ) : null}
      </CollapsibleContent>
    );
  },
);

Reasoning.displayName = "Reasoning";
ReasoningTrigger.displayName = "ReasoningTrigger";
ReasoningContent.displayName = "ReasoningContent";
