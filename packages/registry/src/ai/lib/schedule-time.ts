/**
 * 格式化日程中的 UTC 时刻。
 *
 * 宿主可通过 `formatScheduleTime` 注入租户时区格式化；未注入时按日程自身的
 * `zone` 用 `Intl` 兜底，非法时区退回浏览器时区。
 */
export function formatScheduleInstant(
  value: string | null | undefined,
  zone: string | undefined,
  formatter?: (iso: string) => string,
): string | undefined {
  if (!value) return undefined;
  if (formatter) return formatter(value);
  const options: Intl.DateTimeFormatOptions = {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  };
  try {
    return new Intl.DateTimeFormat(undefined, {
      ...options,
      timeZone: zone,
    }).format(new Date(value));
  } catch {
    return new Intl.DateTimeFormat(undefined, options).format(new Date(value));
  }
}

/** 一次性日程的本地时间展示：只替换分隔符，不做时区换算。 */
export function formatScheduleLocalTime(
  value: string | null | undefined,
): string | undefined {
  return value?.replace("T", " ");
}