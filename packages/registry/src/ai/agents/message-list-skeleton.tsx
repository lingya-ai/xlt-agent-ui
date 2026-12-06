import { cn } from "../../ui/lib/utils";

/**
 * 消息列表首屏骨架。
 *
 * 与真实消息布局近似（右侧用户气泡 + 左侧助手正文），用于两处：
 * 1. 会话初始化阶段（`useChat` 的 `isInit`）替代整块居中 Loader；
 * 2. 虚拟列表挂载后、首屏测量稳定前的占位，避免用户看到「先落在半成品位置再被顶开」。
 */
export function MessageListSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn("flex w-full flex-col gap-6", className)}
    >
      <div className="ml-auto flex w-2/5 flex-col gap-2 rounded-xl bg-muted/40 p-3">
        <span className="block h-3 w-full rounded bg-muted/60" />
        <span className="block h-3 w-3/4 rounded bg-muted/60" />
      </div>
      <div className="flex w-4/5 flex-col gap-2">
        <span className="block h-3 w-full rounded bg-muted/40" />
        <span className="block h-3 w-11/12 rounded bg-muted/40" />
        <span className="block h-3 w-2/3 rounded bg-muted/40" />
      </div>
      <div className="ml-auto flex w-1/3 flex-col gap-2 rounded-xl bg-muted/40 p-3">
        <span className="block h-3 w-full rounded bg-muted/60" />
      </div>
      <div className="flex w-3/5 flex-col gap-2">
        <span className="block h-3 w-full rounded bg-muted/40" />
        <span className="block h-3 w-1/2 rounded bg-muted/40" />
      </div>
    </div>
  );
}
