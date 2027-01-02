"use client";

import {
  type ComponentType,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { ScrollArea } from "../../ui/components/scroll-area";
import { cn } from "../../ui/lib/utils";
import type {
  PreviewerDefinition,
  PreviewerProps,
} from "../../file-preview/types";
import { PreviewError } from "../../file-preview/components/preview-error";
import { PreviewLoading } from "../../file-preview/components/preview-loading";
import { usePreviewControls } from "../../file-preview/contexts/preview-controls-context";
import {
  WebPreview,
  WebPreviewBody,
  WebPreviewConsole,
} from "../components/web-preview";
import { PlanDocumentRenderer } from "./plan-visual/plan-document-renderer";
import { hasPlanVisualFence } from "./plan-visual/plan-visual-schema";
import {
  createWorkspaceHtmlConsoleChannel,
  injectWorkspaceHtmlConsoleBridge,
  isWorkspaceHtmlConsoleMessage,
  MAX_WORKSPACE_HTML_CONSOLE_LOGS,
  type WorkspaceHtmlConsoleLog,
} from "./workspace-html-console";

const MAX_PLAN_VISUAL_MARKDOWN_BYTES = 512 * 1024;

type FallbackMarkdownPreviewComponent = ComponentType<PreviewerProps>;

let cachedFallbackMarkdownPreview: FallbackMarkdownPreviewComponent | null =
  null;
let fallbackMarkdownPreviewPromise: Promise<FallbackMarkdownPreviewComponent> | null =
  null;

function loadFallbackMarkdownPreview(): Promise<FallbackMarkdownPreviewComponent> {
  if (cachedFallbackMarkdownPreview) {
    return Promise.resolve(cachedFallbackMarkdownPreview);
  }
  if (!fallbackMarkdownPreviewPromise) {
    fallbackMarkdownPreviewPromise = import(
      "../../file-preview/components/markdown/markdown-preview"
    )
      .then((module) => {
        cachedFallbackMarkdownPreview = module.MarkdownPreview;
        return module.MarkdownPreview;
      })
      .catch((error: unknown) => {
        fallbackMarkdownPreviewPromise = null;
        throw error;
      });
  }
  return fallbackMarkdownPreviewPromise;
}

function DynamicFallbackMarkdownPreview(props: PreviewerProps) {
  const [Component, setComponent] =
    useState<FallbackMarkdownPreviewComponent | null>(
      () => cachedFallbackMarkdownPreview,
    );
  const [loadError, setLoadError] = useState<Error | null>(null);

  useEffect(() => {
    if (cachedFallbackMarkdownPreview) {
      setComponent(() => cachedFallbackMarkdownPreview);
      return;
    }
    let active = true;
    loadFallbackMarkdownPreview()
      .then((loaded) => {
        if (active) setComponent(() => loaded);
      })
      .catch((error: unknown) => {
        if (!active) return;
        setLoadError(
          error instanceof Error ? error : new Error(String(error)),
        );
      });
    return () => {
      active = false;
    };
  }, []);

  if (loadError) {
    return (
      <PreviewError
        error={loadError}
        variant="parse"
        className={props.className}
      />
    );
  }
  if (!Component) {
    return <PreviewLoading className={props.className} />;
  }
  return <Component {...props} />;
}

/**
 * 工作区 Markdown 文件增强预览器。
 *
 * - 当文件体积 <= 512 KiB 且包含顶层 `plan-*` 声明式视觉围栏时，使用 `PlanDocumentRenderer` 渲染，
 *   确保计划落盘为 `.md` 文件后在工作区仍保留一致的视觉卡片体验；
 * - 缩放使用 Chromium 102 安全的 `transform: scale()`（不用非标准 CSS `zoom`），
 *   放大态锚定 `top left` 并允许横向滚动避免左侧裁切；
 * - 其余普通或超大 `.md` 文件动态委托给 `@workspace/file-preview` 的 `MarkdownPreview`，保持代码分割。
 */
function WorkspaceMarkdownPreview(props: PreviewerProps) {
  const { source, className } = props;
  const { zoom } = usePreviewControls();

  const planVisualDoc = useMemo(() => {
    if (source.byteLength > MAX_PLAN_VISUAL_MARKDOWN_BYTES) {
      return null;
    }
    try {
      const text = new TextDecoder("utf-8", { fatal: false }).decode(
        new Uint8Array(source),
      );
      return hasPlanVisualFence(text) ? text : null;
    } catch {
      return null;
    }
  }, [source]);

  if (planVisualDoc === null) {
    return <DynamicFallbackMarkdownPreview {...props} />;
  }

  const isZoomed = Math.abs(zoom - 1) > 0.001;
  const isZoomedIn = zoom > 1.001;

  return (
    <div
      data-file-previewer="workspace-plan-markdown"
      className={cn("flex min-h-0 flex-1 flex-col overflow-hidden", className)}
    >
      <ScrollArea
        horizontalScrollbar={isZoomedIn}
        className="h-full min-h-0 w-full flex-1"
      >
        <div
          className={cn(
            "w-full max-w-4xl px-5 py-4",
            !isZoomedIn && "mx-auto",
          )}
          style={
            isZoomed
              ? {
                  transform: `scale(${zoom})`,
                  transformOrigin: isZoomedIn ? "top left" : "top center",
                }
              : undefined
          }
        >
          <PlanDocumentRenderer content={planVisualDoc} />
        </div>
      </ScrollArea>
    </div>
  );
}

function WorkspaceHtmlPreview({ source, fileName, className }: PreviewerProps) {
  const consoleChannel = useRef(createWorkspaceHtmlConsoleChannel()).current;
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const [consoleReady, setConsoleReady] = useState(false);
  const [logs, setLogs] = useState<WorkspaceHtmlConsoleLog[]>([]);
  const { content, error } = useMemo(() => {
    try {
      const html = new TextDecoder("utf-8", { fatal: false }).decode(
        new Uint8Array(source),
      );
      return {
        content: injectWorkspaceHtmlConsoleBridge(html, consoleChannel),
      };
    } catch (err: unknown) {
      return {
        error: err instanceof Error ? err : new Error(String(err)),
      };
    }
  }, [consoleChannel, source]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent<unknown>) => {
      const message = event.data;
      if (event.source !== iframeRef.current?.contentWindow) return;
      if (!isWorkspaceHtmlConsoleMessage(message, consoleChannel)) return;

      setLogs((current) => [
        ...current.slice(-(MAX_WORKSPACE_HTML_CONSOLE_LOGS - 1)),
        {
          level: message.level,
          message: message.message,
          timestamp: new Date(),
        },
      ]);
    };

    window.addEventListener("message", handleMessage);
    setConsoleReady(true);

    return () => {
      window.removeEventListener("message", handleMessage);
    };
  }, [consoleChannel]);

  useEffect(() => {
    setLogs([]);
  }, [source]);

  if (error)
    return <PreviewError error={error} variant="parse" className={className} />;

  return (
    <div className={cn("flex min-h-0 flex-col", className)}>
      <WebPreview className="min-h-0 flex-1 !h-auto rounded-none border-0">
        <WebPreviewBody
          ref={iframeRef}
          srcDoc={consoleReady ? content : undefined}
          // 使用 WebPreview 默认 sandbox，支持单文件 HTML 的脚本、表单、弹窗和演示能力。
          referrerPolicy="no-referrer"
          data-file-previewer="workspace-html"
          className="border-0"
          title={fileName ?? "HTML"}
        />
        <WebPreviewConsole logs={logs} />
      </WebPreview>
    </div>
  );
}

/**
 * AI 工作区专用预览器，由 FilePreview 的 previewers 入参注入。
 *
 * - 复用 WebPreview 支持单文件 HTML 的脚本、交互与控制台回传；
 * - 增强 Markdown 文件预览，对包含 `plan-*` 围栏的计划文档直接复用 `PlanDocumentRenderer`。
 */
export const workspaceFilePreviewers = [
  {
    kind: "html",
    extensions: ["html", "htm"],
    mimeTypes: ["text/html", "application/xhtml+xml"],
    Component: WorkspaceHtmlPreview,
  },
  {
    kind: "markdown",
    extensions: ["md", "markdown", "mdx"],
    mimeTypes: ["text/markdown", "text/x-markdown"],
    Component: WorkspaceMarkdownPreview,
  },
] satisfies readonly PreviewerDefinition[];
