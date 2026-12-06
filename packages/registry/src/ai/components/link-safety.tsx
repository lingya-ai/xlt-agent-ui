"use client";

import {useAgentMessages} from "../../i18n/runtime";
import {CopyIcon, ExternalLinkIcon, XIcon} from "lucide-react";
import type {LinkSafetyConfig, LinkSafetyModalProps} from "streamdown";
import {Button} from "../../ui/components/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../ui/components/dialog";
import {toast} from "../../ui/components/sonner";

/**
 * 外部链接确认弹窗。
 *
 * Streamdown 内置的 link safety 弹窗会就地渲染在 Markdown 段落内部，形成
 * `<p>` 内嵌 `<div>` / `<p>` 的非法结构，React 会报 DOM 嵌套错误并可能打断 hydration。
 * 这里保留同样的确认流程，但改用 Radix Dialog 把内容 portal 到 body。
 */
function LinkSafetyDialog({
  url,
  isOpen,
  onClose,
  onConfirm,
}: LinkSafetyModalProps) {
  const t = useAgentMessages("link-safety");

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      toast.success(t.copySuccess);
    } catch {
      // 剪贴板权限被拒绝时给出提示，用户仍可通过“打开链接”继续。
      toast.error(t.copyFailed);
    }
  };

  const handleConfirm = () => {
    onConfirm();
    onClose();
  };

  return (
    <Dialog
      open={isOpen}
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
    >
      <DialogContent showCloseButton={false}>
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ExternalLinkIcon className="size-5"/>
            {t.title}
          </DialogTitle>
          <DialogDescription>{t.description}</DialogDescription>
        </DialogHeader>

        <div className="max-h-32 overflow-y-auto rounded-md bg-muted p-3 font-mono text-sm break-all">
          {url}
        </div>

        <DialogFooter>
          <Button onClick={handleCopy} type="button" variant="outline">
            <CopyIcon className="size-4"/>
            {t.copyLink}
          </Button>
          <Button onClick={handleConfirm} type="button">
            <ExternalLinkIcon className="size-4"/>
            {t.openLink}
          </Button>
        </DialogFooter>

        <DialogClose asChild>
          <Button
            aria-label={t.close.value}
            className="absolute top-4 right-4"
            size="icon-sm"
            title={t.close.value}
            type="button"
            variant="ghost"
          >
            <XIcon className="size-4"/>
          </Button>
        </DialogClose>
      </DialogContent>
    </Dialog>
  );
}

/**
 * 所有 Markdown 渲染入口共用的 link safety 配置。
 *
 * `renderModal` 让 Streamdown 使用本包的确认弹窗，避免它把弹窗直接塞进段落节点。
 */
export const linkSafetyConfig: LinkSafetyConfig = {
  enabled: true,
  renderModal: (props) => <LinkSafetyDialog {...props}/>,
};
