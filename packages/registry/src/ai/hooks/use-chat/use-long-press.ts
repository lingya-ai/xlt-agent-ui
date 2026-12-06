import { useCallback, useRef } from "react";
import type { MouseEvent as ReactMouseEvent, PointerEvent as ReactPointerEvent } from "react";

/**
 * 长按手势的判定结果。
 */
export type UseLongPressOptions = {
  /** 长按达到阈值后触发，用于开始录音。 */
  onStart: () => void;
  /** 长按生效后松手触发，用于结束录音并提交。 */
  onEnd: () => void;
  /** 长按生效后手势被系统取消（来电、手势导航、pointercancel）。 */
  onCancel?: () => void;
  /** 触发长按的阈值毫秒数，默认 300ms。 */
  thresholdMillis?: number;
};

/**
 * 长按指针手势。
 *
 * 只处理"按住超过阈值才算长按"这一件事：短按不触发任何回调，手势取消走 `onCancel` 而不是 `onEnd`，
 * 避免把来电、系统返回手势误判为"松手提交"。
 *
 * @param options 回调与阈值
 * @returns 可直接展开到按钮上的 pointer 事件处理
 */
export function useLongPress({
  onStart,
  onEnd,
  onCancel,
  thresholdMillis = 300,
}: UseLongPressOptions) {
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const activeRef = useRef(false);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  const handlePointerDown = useCallback(
    (event: ReactPointerEvent<HTMLElement>) => {
      if (event.pointerType === "mouse" && event.button !== 0) return;
      event.currentTarget.setPointerCapture?.(event.pointerId);
      clearTimer();
      activeRef.current = false;
      timerRef.current = setTimeout(() => {
        activeRef.current = true;
        onStart();
      }, thresholdMillis);
    },
    [clearTimer, onStart, thresholdMillis],
  );

  const handlePointerUp = useCallback(() => {
    clearTimer();
    if (!activeRef.current) return;
    activeRef.current = false;
    onEnd();
  }, [clearTimer, onEnd]);

  const handlePointerCancel = useCallback(() => {
    clearTimer();
    if (!activeRef.current) return;
    activeRef.current = false;
    onCancel?.();
  }, [clearTimer, onCancel]);

  const handleContextMenu = useCallback((event: ReactMouseEvent<HTMLElement>) => {
    event.preventDefault();
  }, []);

  return {
    onPointerDown: handlePointerDown,
    onPointerUp: handlePointerUp,
    onPointerCancel: handlePointerCancel,
    onPointerLeave: handlePointerCancel,
    onContextMenu: handleContextMenu,
  };
}
