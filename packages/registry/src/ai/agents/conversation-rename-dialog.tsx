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

/** 重命名会话弹窗的本地化文案。 */
export interface ConversationRenameDialogLabels {
  title: string;
  description: string;
  nameLabel: string;
  cancel: string;
  submit: string;
  submitting: string;
}

/**
 * 会话列表专用的重命名会话弹窗。
 *
 * 会话标题上限（255）在这里固定声明，与分组弹窗彼此独立，关闭动画期间
 * 不会回落到分组语义的标题或长度上限。
 */
export function ConversationRenameDialog({
  open,
  initialTitle,
  labels,
  onOpenChange,
  onSubmit,
}: {
  open: boolean;
  initialTitle: string;
  labels: ConversationRenameDialogLabels;
  onOpenChange: (open: boolean) => void;
  onSubmit: (name: string) => Promise<boolean>;
}) {
  const inputId = useId();
  const [name, setName] = useState(initialTitle);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (open) setName(initialTitle);
  }, [initialTitle, open]);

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
              maxLength={255}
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
