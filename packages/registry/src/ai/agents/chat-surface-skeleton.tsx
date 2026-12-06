import { cn } from "../../ui/lib/utils";
import { MessageListSkeleton } from "./message-list-skeleton";

/**
 * 聊天 surface 的统一加载占位。
 *
 * 用于会话恢复、懒加载 `Suspense` fallback、宿主页初始化等「消息列表还没出来」的场景。
 * 容器与真实消息区一致：居中 `max-w-3xl`、同样的左右内边距；整块在可用高度内垂直居中，
 * 避免贴底展示时消息从上方突然长出来的突兀感，也避免宿主应用各自拼一套骨架导致跳动。
 */
export function ChatSurfaceSkeleton({ className }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={cn(
        "flex h-full min-h-0 w-full flex-col justify-center px-3 py-6 sm:px-8",
        className,
      )}
    >
      <div className="mx-auto w-full max-w-3xl">
        <MessageListSkeleton />
      </div>
    </div>
  );
}
