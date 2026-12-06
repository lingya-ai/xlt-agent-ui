"use client";

import { useEffect, useId, useState } from "react";

import { Button } from "../../ui/components/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "../../ui/components/dialog";
import { Input } from "../../ui/components/input";
import { Label } from "../../ui/components/label";

/** 重命名分组弹窗的本地化文案。 */
export interface ConversationGroupRenameDialogLabels {
  title: string;
  description: string;
  nameLabel: string;
  cancel: string;
  submit: string;
  submitting: string;
}

/**
 * 会话列表专用的重命名分组弹窗。
 *
 * 目标分组在关闭动画期间可能被父级置空，标题与长度上限仍保持分组语义，
 * 输入值保留到淡出结束。
 */
export function ConversationGroupRenameDialog({
  open,
  group,
  labels,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  group: { id: number; name: string } | null;
  labels: ConversationGroupRenameDialogLabels;
  onOpenChange: (open: boolean) => void;
  onSubmit: (name: string) => Promise<boolean>;
}) {
  const inputId = useId();
  const [name, setName] = useState(group?.name ?? "");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) setName(group?.name ?? "");
  }, [group, open]);

  const handleSubmit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const normalized = name.trim();
    if (!normalized || submitting) return;
    setSubmitting(true);
    try {
      if (await onSubmit(normalized)) onOpenChange(false);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => !submitting && onOpenChange(nextOpen)}
    >
      <DialogContent>
        <form
          className="flex flex-col gap-4"
          onSubmit={(event) => void handleSubmit(event)}
        >
          <DialogHeader>
            <DialogTitle>{labels.title}</DialogTitle>
            <DialogDescription>{labels.description}</DialogDescription>
          </DialogHeader>
          <div className="flex flex-col gap-2">
            <Label htmlFor={inputId}>{labels.nameLabel}</Label>
            <Input
              id={inputId}
              autoFocus
              maxLength={60}
              value={name}
              onChange={(event) => setName(event.target.value)}
              disabled={submitting}
            />
          </div>
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              disabled={submitting}
              onClick={() => onOpenChange(false)}
            >
              {labels.cancel}
            </Button>
            <Button type="submit" disabled={!name.trim() || submitting}>
              {submitting ? labels.submitting : labels.submit}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
