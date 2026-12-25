"use client";

import { useCallback, useEffect, useRef, useState, type Dispatch, type SetStateAction } from "react";

interface UseControllableStateParams<T> {
  prop?: T | undefined;
  defaultProp: T;
  onChange?: (state: T) => void;
}

/**
 * 轻量受控/非受控状态 Hook，替代 `@radix-ui/react-use-controllable-state`。
 * 保持与 Radix 版本一致的参数与更新语义（支持函数式更新与稳定回调引用）。
 */
export function useControllableState<T>({
  prop,
  defaultProp,
  onChange,
}: UseControllableStateParams<T>): [T, Dispatch<SetStateAction<T>>] {
  const [uncontrolledProp, setUncontrolledProp] = useState<T>(defaultProp);
  const isControlled = prop !== undefined;
  const value = isControlled ? prop : uncontrolledProp;

  const onChangeRef = useRef(onChange);
  useEffect(() => {
    onChangeRef.current = onChange;
  }, [onChange]);

  const valueRef = useRef(value);
  useEffect(() => {
    valueRef.current = value;
  }, [value]);

  const setValue: Dispatch<SetStateAction<T>> = useCallback(
    (nextValue) => {
      const resolvedValue =
        typeof nextValue === "function"
          ? (nextValue as (prevState: T) => T)(valueRef.current)
          : nextValue;

      if (isControlled) {
        if (!Object.is(resolvedValue, prop)) {
          onChangeRef.current?.(resolvedValue);
        }
      } else {
        setUncontrolledProp((prev) => {
          const next =
            typeof nextValue === "function"
              ? (nextValue as (prevState: T) => T)(prev)
              : nextValue;
          if (!Object.is(next, prev)) {
            onChangeRef.current?.(next);
          }
          return next;
        });
      }
    },
    [isControlled, prop],
  );

  return [value, setValue];
}
