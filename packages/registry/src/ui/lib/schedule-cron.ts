export type ScheduleCronPreset =
  | "DAILY"
  | "WEEKDAYS"
  | "WEEKLY"
  | "MONTHLY"
  | "ADVANCED";

export interface ScheduleCronFields {
  preset: ScheduleCronPreset;
  time: string;
  weekday: string;
  monthDay: string;
  advancedCron: string;
}

export interface ScheduleCronSegments {
  second: string;
  minute: string;
  hour: string;
  dayOfMonth: string;
  month: string;
  dayOfWeek: string;
  year: string;
}

export const SCHEDULE_WEEKDAYS = [
  "MON",
  "TUE",
  "WED",
  "THU",
  "FRI",
  "SAT",
  "SUN",
] as const;

export const SCHEDULE_MONTH_DAYS = Array.from(
  { length: 28 },
  (_, index) => String(index + 1),
);

const DEFAULT_FIELDS: ScheduleCronFields = {
  preset: "DAILY",
  time: "09:00",
  weekday: "MON",
  monthDay: "1",
  advancedCron: "0 0 9 * * *",
};

const CRON_MACRO_PATTERN = /^@\S+$/;

function isUniqueCronList(value: string, allowedValues: readonly string[]) {
  const values = value.split(",");
  return (
    values.length > 0 &&
    values.every((item) => allowedValues.includes(item)) &&
    new Set(values).size === values.length
  );
}

function normalizeCronSelection(
  values: readonly string[],
  allowedValues: readonly string[],
) {
  const selectedValues = new Set(values);
  return allowedValues.filter((value) => selectedValues.has(value)).join(",");
}

/** 判断星期列表是否仅包含不重复的 MON–SUN 值。 */
export function isScheduleWeekdaySelection(value: string) {
  return isUniqueCronList(value, SCHEDULE_WEEKDAYS);
}

/** 按周一至周日的固定顺序生成星期 Cron 列表。 */
export function normalizeScheduleWeekdaySelection(values: readonly string[]) {
  return normalizeCronSelection(values, SCHEDULE_WEEKDAYS);
}

/** 将有效的星期 Cron 列表拆分为多选控件值。 */
export function parseScheduleWeekdaySelection(value?: string) {
  return value && isScheduleWeekdaySelection(value) ? value.split(",") : [];
}

/** 判断每月日期列表是否仅包含不重复的 1–28。 */
export function isScheduleMonthDaySelection(value: string) {
  return isUniqueCronList(value, SCHEDULE_MONTH_DAYS);
}

/** 按日期升序生成每月日期 Cron 列表。 */
export function normalizeScheduleMonthDaySelection(values: readonly string[]) {
  return normalizeCronSelection(values, SCHEDULE_MONTH_DAYS);
}

/** 将有效的每月日期 Cron 列表拆分为多选控件值。 */
export function parseScheduleMonthDaySelection(value?: string) {
  return value && isScheduleMonthDaySelection(value) ? value.split(",") : [];
}

/** 将六段或七段 Cron 表达式拆分为可视化编辑字段。 */
export function parseScheduleCronSegments(
  cronExpression: string,
): ScheduleCronSegments | null {
  const parts = cronExpression.trim().split(/\s+/);
  if (
    (parts.length !== 6 && parts.length !== 7) ||
    parts.some((part) => !part)
  ) {
    return null;
  }
  const [second, minute, hour, dayOfMonth, month, dayOfWeek, year = ""] = parts;
  if (
    second === undefined ||
    minute === undefined ||
    hour === undefined ||
    dayOfMonth === undefined ||
    month === undefined ||
    dayOfWeek === undefined
  ) {
    return null;
  }
  return { second, minute, hour, dayOfMonth, month, dayOfWeek, year };
}

/** 将可视化 Cron 字段按后端契约组装为六段或七段表达式。 */
export function buildScheduleCronSegments(segments: ScheduleCronSegments) {
  const required = [
    segments.second,
    segments.minute,
    segments.hour,
    segments.dayOfMonth,
    segments.month,
    segments.dayOfWeek,
  ].map((part) => part.trim());
  const year = segments.year.trim();
  return year ? [...required, year].join(" ") : required.join(" ");
}

/** 判断高级 Cron 是否具备预览所需的基本结构，完整语义仍由服务端校验。 */
export function isScheduleAdvancedCronComplete(cronExpression: string) {
  const value = cronExpression.trim();
  if (!value || value.length > 128) return false;
  if (CRON_MACRO_PATTERN.test(value)) return true;
  if (value !== cronExpression || /\s{2,}|\t|\r|\n/.test(cronExpression)) {
    return false;
  }
  return parseScheduleCronSegments(value) !== null;
}

/** 统一 Cron 字段之间的空白，避免原文粘贴产生不可见格式差异。 */
export function normalizeScheduleCronWhitespace(cronExpression: string) {
  return cronExpression.trim().replace(/\s+/g, " ");
}

/** 将常用执行频率转换为后端支持的六段 Cron 表达式。 */
export function buildScheduleCron(fields: ScheduleCronFields) {
  if (fields.preset === "ADVANCED") return fields.advancedCron.trim();
  const [hour = "9", minute = "0"] = fields.time.split(":");
  const prefix = `0 ${Number(minute)} ${Number(hour)}`;
  if (fields.preset === "WEEKDAYS") return `${prefix} * * MON-FRI`;
  if (fields.preset === "WEEKLY") return `${prefix} * * ${fields.weekday}`;
  if (fields.preset === "MONTHLY") return `${prefix} ${fields.monthDay} * *`;
  return `${prefix} * * *`;
}

/** 尽可能把已有 Cron 还原到可视化频率；无法识别时保留为高级表达式。 */
export function parseScheduleCron(
  cronExpression?: string,
): ScheduleCronFields {
  if (!cronExpression) return DEFAULT_FIELDS;
  const parts = cronExpression.trim().split(/\s+/);
  if (parts.length !== 6 || parts[0] !== "0")
    return {
      ...DEFAULT_FIELDS,
      preset: "ADVANCED",
      advancedCron: cronExpression,
    };
  const [, minute, hour, day, month, weekday] = parts;
  const numericTime =
    Number.isInteger(Number(hour)) && Number.isInteger(Number(minute));
  const time = numericTime
    ? `${String(Number(hour)).padStart(2, "0")}:${String(Number(minute)).padStart(2, "0")}`
    : DEFAULT_FIELDS.time;
  if (!numericTime || month !== "*")
    return {
      ...DEFAULT_FIELDS,
      preset: "ADVANCED",
      advancedCron: cronExpression,
    };
  if (day === "*" && weekday === "*")
    return {
      ...DEFAULT_FIELDS,
      preset: "DAILY",
      time,
      advancedCron: cronExpression,
    };
  if (day === "*" && weekday === "MON-FRI")
    return {
      ...DEFAULT_FIELDS,
      preset: "WEEKDAYS",
      time,
      advancedCron: cronExpression,
    };
  if (day === "*" && isScheduleWeekdaySelection(weekday ?? ""))
    return {
      ...DEFAULT_FIELDS,
      preset: "WEEKLY",
      time,
      weekday: normalizeScheduleWeekdaySelection(
        (weekday ?? "MON").split(","),
      ),
      advancedCron: cronExpression,
    };
  if (isScheduleMonthDaySelection(day ?? "") && weekday === "*")
    return {
      ...DEFAULT_FIELDS,
      preset: "MONTHLY",
      time,
      monthDay: normalizeScheduleMonthDaySelection((day ?? "1").split(",")),
      advancedCron: cronExpression,
    };
  return {
    ...DEFAULT_FIELDS,
    preset: "ADVANCED",
    advancedCron: cronExpression,
  };
}

/** 获取浏览器时区；不可用时采用政企部署常用的上海时区。 */
export function getDefaultScheduleTimeZone() {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || "Asia/Shanghai";
  } catch {
    return "Asia/Shanghai";
  }
}