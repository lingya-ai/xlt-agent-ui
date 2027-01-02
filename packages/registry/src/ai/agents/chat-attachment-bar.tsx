"use client";

import { useCallback, useEffect, useRef } from "react";
import { Loader2Icon, PaintbrushIcon } from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import { Button } from "../../ui/components/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "../../ui/components/popover";
import { toast } from "../../ui/components/sonner";
import { cn } from "../../ui/lib/utils";

import {
  Attachment,
  AttachmentHoverCard,
  AttachmentHoverCardContent,
  AttachmentHoverCardTrigger,
  AttachmentInfo,
  AttachmentPreview,
  AttachmentRemove,
  Attachments,
  getMediaCategory,
} from "../components/attachments";
import {
  PromptInputHeader,
  usePromptInputAttachments,
} from "../components/prompt-input";
import type { FileUIPart } from "../components/types";

/** 单个附件的上传结果 */
export type UploadResult = {
  status: "uploading" | "success" | "error" | "removed";
  fileId?: number;
  /** 上传成功时一并记录的名称、类型与字节大小，用于草稿恢复与乐观占位展示。 */
  filename?: string;
  mediaType?: string;
  fileSize?: number;
};

/**
 * 附件上传追踪器（不可见组件）
 *
 * 监听 PromptInput 中新添加的附件，立即触发文件上传，
 * 通过回调通知父组件上传进度和结果。
 */
export function AttachmentUploadTracker({
  uploadFileAttachment,
  onStateChange,
}: {
  uploadFileAttachment: (file: File) => Promise<number>;
  onStateChange: (id: string, result: UploadResult) => void;
}) {
  const t = useAgentMessages("agents-chat-input");
  const attachments = usePromptInputAttachments();
  const seenRef = useRef(new Set<string>());
  // 上传期间附件可能被移除：异步结果只在附件仍然存在时回写
  const currentIdsRef = useRef<Set<string>>(new Set());
  currentIdsRef.current = new Set(attachments.files.map((file) => file.id));

  useEffect(() => {
    if (!uploadFileAttachment) {
      throw new Error(
        "uploadFileAttachment is required when attachments are enabled, please inject it via AiChatContextProvider",
      );
    }

    const currentIds = new Set(attachments.files.map((f) => f.id));

    // 检测新添加的文件，触发上传
    for (const file of attachments.files) {
      if (seenRef.current.has(file.id)) continue;
      seenRef.current.add(file.id);

      // 草稿恢复的附件已经在服务端，直接沿用文件 ID，不再重复上传
      if (file.fileId != null) {
        onStateChange(file.id, {
          status: "success",
          fileId: file.fileId,
          filename: file.filename,
          mediaType: file.mediaType,
        });
        continue;
      }

      onStateChange(file.id, { status: "uploading" });

      // 从 blob URL 恢复 File 对象并上传
      fetch(file.url)
        .then((r) => r.blob())
        .then(
          (blob) =>
            new File([blob], file.filename ?? "file", { type: file.mediaType }),
        )
        .then((fileObj) =>
          uploadFileAttachment(fileObj).then((fileId) => ({
            fileId,
            fileSize: fileObj.size,
          })),
        )
        .then(({ fileId, fileSize }) => {
          if (!currentIdsRef.current.has(file.id)) return;
          onStateChange(file.id, {
            status: "success",
            fileId,
            filename: file.filename,
            mediaType: file.mediaType,
            fileSize,
          });
        })
        .catch((error) => {
          // 附件已被移除时不再提示失败，避免为已放弃的文件弹错误
          if (!currentIdsRef.current.has(file.id)) return;
          console.error("文件上传失败:", error);
          toast.error(t.fileUploadError);
          onStateChange(file.id, { status: "error" });
        });
    }

    // 清理已移除的附件的上传状态
    for (const id of seenRef.current) {
      if (!currentIds.has(id)) {
        seenRef.current.delete(id);
        onStateChange(id, { status: "removed" });
      }
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [attachments.files]);

  return null;
}

const VISIBLE_ATTACHMENT_COUNT = 3;

/** 在输入框头部展示已添加的附件列表，支持单个移除、超量折叠与图片/视频悬停预览 */
export function PromptInputAttachmentsDisplay({
  uploadResults,
  canRegionEditImage = false,
  onEditAttachmentImage,
}: {
  uploadResults: Map<string, UploadResult>;
  canRegionEditImage?: boolean;
  onEditAttachmentImage?: (fileId: number, fileName: string) => void;
}) {
  const t = useAgentMessages("agents-chat-input");
  // 组件始终挂载，即使当前没有附件也提前加载附件字典，避免用户选择文件后才触发动态字典请求。
  const attachmentT = useAgentMessages("attachments");
  const attachments = usePromptInputAttachments();

  const handleRemove = useCallback(
    (id: string) => {
      attachments.remove(id);
    },
    [attachments],
  );

  if (attachments.files.length === 0) {
    return null;
  }

  const visibleAttachments = attachments.files.slice(
    0,
    VISIBLE_ATTACHMENT_COUNT,
  );
  const hiddenAttachmentCount =
    attachments.files.length - visibleAttachments.length;

  return (
    <PromptInputHeader className="items-start gap-2 pb-0">
      <Attachments variant="inline">
        {visibleAttachments.map((attachment) => {
          const result = uploadResults.get(attachment.id);
          return (
            <AttachmentItem
              attachment={attachment}
              className="max-w-48 shrink-0"
              key={attachment.id}
              onRemove={handleRemove}
              removeLabel={attachmentT.remove.value}
              uploadStatus={result?.status}
              uploadedFileId={result?.fileId}
              canRegionEditImage={canRegionEditImage}
              editRegionLabel={t.imageEditRegion.value}
              onEditImage={onEditAttachmentImage}
            />
          );
        })}
        {hiddenAttachmentCount > 0 && (
          <Popover>
            <PopoverTrigger render={<Button aria-label={
                  t.viewAllAttachments({ count: attachments.files.length })
                    .value
                } className="shrink-0" size="sm" type="button" variant="outline" />}>
                {t.moreAttachments({ count: hiddenAttachmentCount })}
              </PopoverTrigger>
            <PopoverContent
              align="start"
              className="w-96 max-w-[calc(100vw-2rem)] p-2"
              collisionPadding={8}
              side="top"
            >
              <p className="px-1 pb-2 text-sm font-medium">
                {t.allAttachments({ count: attachments.files.length })}
              </p>
              <Attachments
                className="max-h-72 overflow-y-auto pr-1"
                variant="list"
              >
                {attachments.files.map((attachment) => {
                  const result = uploadResults.get(attachment.id);
                  return (
                    <AttachmentItem
                      attachment={attachment}
                      key={attachment.id}
                      onRemove={handleRemove}
                      removeLabel={attachmentT.remove.value}
                      uploadStatus={result?.status}
                      uploadedFileId={result?.fileId}
                      canRegionEditImage={canRegionEditImage}
                      editRegionLabel={t.imageEditRegion.value}
                      onEditImage={onEditAttachmentImage}
                    />
                  );
                })}
              </Attachments>
            </PopoverContent>
          </Popover>
        )}
      </Attachments>
    </PromptInputHeader>
  );
}

/** 单个附件项：预览 + 上传状态 + 删除按钮，图片/视频支持 HoverCard 悬停预览 */
function AttachmentItem({
  attachment,
  className,
  onRemove,
  removeLabel,
  uploadStatus,
  uploadedFileId,
  canRegionEditImage = false,
  editRegionLabel,
  onEditImage,
}: {
  attachment: FileUIPart & { id: string };
  className?: string;
  onRemove: (id: string) => void;
  removeLabel: string;
  uploadStatus?: "uploading" | "success" | "error" | "removed";
  uploadedFileId?: number;
  canRegionEditImage?: boolean;
  editRegionLabel?: string;
  onEditImage?: (fileId: number, fileName: string) => void;
}) {
  const handleRemove = useCallback(() => {
    onRemove(attachment.id);
  }, [onRemove, attachment.id]);

  const isUploading = uploadStatus === "uploading";
  const isError = uploadStatus === "error";
  const mediaCategory = getMediaCategory(attachment);
  const canOpenImageEditor = Boolean(
    canRegionEditImage &&
      mediaCategory === "image" &&
      uploadStatus === "success" &&
      uploadedFileId &&
      onEditImage,
  );
  // 草稿恢复的附件只有服务端引用，没有本地预览地址，不再提供悬停预览
  const isPreviewable =
    (mediaCategory === "image" || mediaCategory === "video") &&
    !isError &&
    Boolean(attachment.url);

  const content = (
    <Attachment
      data={attachment}
      onRemove={handleRemove}
      className={cn(
        className,
        isError && "border-destructive/50 bg-muted",
        isUploading && "opacity-70",
      )}
    >
      <AttachmentPreview className={cn(isError && "opacity-50")} />
      <AttachmentInfo />
      {canOpenImageEditor && uploadedFileId && (
        <button
          type="button"
          className="flex size-5 shrink-0 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
          title={editRegionLabel}
          aria-label={editRegionLabel}
          onClick={(event) => {
            event.stopPropagation();
            onEditImage?.(
              uploadedFileId,
              attachment.filename ?? `image-${uploadedFileId}.png`,
            );
          }}
        >
          <PaintbrushIcon className="size-3" />
        </button>
      )}
      {isUploading && (
        <Loader2Icon className="size-3 animate-spin shrink-0 text-muted-foreground" />
      )}
      {!isUploading && (
        <AttachmentRemove
          className={cn(isError && "opacity-100 text-destructive")}
          label={removeLabel}
        />
      )}
    </Attachment>
  );

  if (!isPreviewable) return content;

  return (
    <AttachmentHoverCard>
      <AttachmentHoverCardTrigger>{content}</AttachmentHoverCardTrigger>
      <AttachmentHoverCardContent>
        {mediaCategory === "image" && (
          <img
            src={attachment.url}
            alt={attachment.filename}
            className="max-w-[300px] max-h-[300px] rounded object-contain"
          />
        )}
        {mediaCategory === "video" && (
          <video
            src={attachment.url}
            className="max-w-[300px] max-h-[300px] rounded"
            controls
            muted
          />
        )}
      </AttachmentHoverCardContent>
    </AttachmentHoverCard>
  );
}
