"use client";

import { useCallback, useMemo } from "react";
import { useAgentMessages } from "../../i18n/runtime";
import { History, Loader2, RefreshCw } from "lucide-react";
import { Badge } from "../../ui/components/badge";
import { Button } from "../../ui/components/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "../../ui/components/empty";
import { ScrollArea } from "../../ui/components/scroll-area";
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from "../../ui/components/sheet";
import { formatFileSize } from "../../file-preview/utils/format-size";
import { useAiChatContext } from "./context";
import {
  useWorkspaceFileVersions,
  WorkspaceFileChangeTypeEnum,
  type WorkspaceFileVersion,
} from "../hooks/use-chat/use-workspace-file-versions";

interface WorkspaceFileHistorySheetProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  conversationId?: string;
  relativePath?: string;
  fileName?: string;
  /**
   * 打开某个历史版本。
   *
   * 由调用方在工作区中打开对应版本文件（通常是新标签），并负责关闭面板。
   * 删除版本没有 fileId，不会触发该回调。
   */
  onOpenVersion: (version: WorkspaceFileVersion) => void;
}

/**
 * 工作区文件历史版本面板。
 *
 * 列表按提交时间倒序展示已提交版本；点击版本后由工作区打开对应版本文件，
 * 面板本身不承载文件预览，避免与工作区预览重复。
 * 删除版本没有 fileId，只展示“已删除”，不可点击。
 */
export function WorkspaceFileHistorySheet({
  open,
  onOpenChange,
  conversationId,
  relativePath,
  fileName,
  onOpenVersion,
}: WorkspaceFileHistorySheetProps) {
  const t = useAgentMessages("workspace-file-history-sheet");
  const { httpClient } = useAiChatContext();
  const request = useWorkspaceFileVersions({
    httpClient,
    conversationId,
    relativePath,
    includeDeleted: true,
  });

  const formatCommittedTime = useMemo(
    () =>
      new Intl.DateTimeFormat(undefined, {
        dateStyle: "medium",
        timeStyle: "short",
      }),
    [],
  );

  const formatTime = useCallback(
    (version: WorkspaceFileVersion) =>
      version.committedTime
        ? formatCommittedTime.format(new Date(version.committedTime))
        : "",
    [formatCommittedTime],
  );

  const changeLabel = useCallback(
    (version: WorkspaceFileVersion) => {
      switch (version.changeType) {
        case WorkspaceFileChangeTypeEnum.CREATE:
          return t.create;
        case WorkspaceFileChangeTypeEnum.UPDATE:
          return t.update;
        case WorkspaceFileChangeTypeEnum.DELETE:
          return t.delete;
        case WorkspaceFileChangeTypeEnum.REACTIVATE:
          return t.reactivate;
        default:
          return version.changeType;
      }
    },
    [t],
  );

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent
        showClose
        className="flex w-full max-w-none flex-col gap-0 p-0 sm:max-w-[560px]"
      >
        <SheetHeader className="border-b px-4 py-3 text-left">
          <SheetTitle className="flex items-center gap-2 text-sm">
            <History aria-hidden="true" className="size-4" />
            {t.title}
          </SheetTitle>
          <SheetDescription className="truncate text-xs">
            {fileName ?? relativePath ?? t.description}
          </SheetDescription>
        </SheetHeader>

        <ScrollArea className="min-h-0 flex-1">
          {request.loading && request.records.length === 0 ? (
            <div className="flex items-center justify-center gap-2 py-12 text-xs text-muted-foreground">
              <Loader2 aria-hidden="true" className="size-3.5 animate-spin" />
              {t.description}
            </div>
          ) : request.error && request.records.length === 0 ? (
            <Empty className="border-0 py-12">
              <EmptyHeader>
                <EmptyTitle>{t.loadError}</EmptyTitle>
                <EmptyDescription>{request.error.message}</EmptyDescription>
              </EmptyHeader>
              <Button
                variant="outline"
                size="sm"
                className="cursor-pointer"
                onClick={() => request.reload()}
              >
                <RefreshCw aria-hidden="true" data-icon="inline-start" />
                {t.retry}
              </Button>
            </Empty>
          ) : request.records.length === 0 ? (
            <Empty className="border-0 py-12">
              <EmptyHeader>
                <EmptyTitle>{t.empty}</EmptyTitle>
                <EmptyDescription>{t.emptyDescription}</EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="flex flex-col">
              {request.records.map((version) => (
                <li key={`${version.workspaceVersionId}:${version.changeType}`}>
                  <button
                    type="button"
                    className="flex w-full cursor-pointer flex-col gap-1 border-b px-4 py-3 text-left transition-colors hover:bg-muted/50 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                    disabled={!version.fileId}
                    onClick={() => onOpenVersion(version)}
                  >
                    <span className="flex min-w-0 items-center gap-2">
                      <span className="min-w-0 flex-1 truncate text-sm">
                        {version.fileName ?? relativePath}
                      </span>
                      <Badge variant="secondary">{changeLabel(version)}</Badge>
                    </span>
                    <span className="flex min-w-0 items-center gap-2 text-xs text-muted-foreground">
                      <span>{formatTime(version)}</span>
                      {version.size !== null && (
                        <span>{formatFileSize(version.size)}</span>
                      )}
                    </span>
                    {version.versionNumber !== null && (
                      <span
                        className="text-xs text-muted-foreground/80"
                        title={t
                          .versionLabel({ version: version.versionNumber })
                          .value}
                      >
                        {t.versionLabel({ version: version.versionNumber })}
                      </span>
                    )}
                    <span className="truncate text-xs text-muted-foreground/80">
                      {t.sourceMessage}: {version.sourceMessageId}
                    </span>
                  </button>
                </li>
              ))}
              {request.hasMore && (
                <li className="p-3">
                  <Button
                    variant="outline"
                    size="sm"
                    className="w-full cursor-pointer"
                    disabled={request.loading}
                    onClick={() => request.setPageIndex(request.current + 1)}
                  >
                    {request.loading ? (
                      <Loader2
                        aria-hidden="true"
                        className="size-3.5 animate-spin"
                        data-icon="inline-start"
                      />
                    ) : null}
                    {t.loadMore}
                  </Button>
                </li>
              )}
            </ul>
          )}
        </ScrollArea>
      </SheetContent>
    </Sheet>
  );
}
