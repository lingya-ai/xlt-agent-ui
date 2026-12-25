"use client";

import {
  useEffect,
  useId,
  useRef,
  useState,
  type ComponentProps,
  type Ref,
  type ReactNode,
} from "react";
import { CircleHelp } from "lucide-react";
import { useAgentMessages } from "../../i18n/runtime";

import { Button } from "./button";
import { Input } from "./input";
import { Separator } from "./separator";
import {
  Tooltip,
  TooltipContent,
  TooltipTrigger,
} from "./tooltip";
import {
  ToggleGroup,
  ToggleGroupItem,
} from "./toggle-group";
import { cn } from "../lib/utils";

import {
  buildScheduleCronSegments,
  normalizeScheduleCronWhitespace,
  parseScheduleCronSegments,
  type ScheduleCronSegments,
} from "../lib/schedule-cron";

type CronEditorMode = "SEGMENTED" | "RAW";
type CronSegmentKey = keyof ScheduleCronSegments;

interface CronExpressionEditorProps
  extends Omit<ComponentProps<"div">, "onBlur" | "onChange" | "ref"> {
  value: string;
  onValueChange: (value: string) => void;
  onBlur?: () => void;
  name?: string;
  disabled?: boolean;
  ref?: Ref<HTMLInputElement>;
}

const DEFAULT_SEGMENTS: ScheduleCronSegments = {
  second: "0",
  minute: "0",
  hour: "9",
  dayOfMonth: "*",
  month: "*",
  dayOfWeek: "*",
  year: "",
};

/** 为高级 Cron 提供带字段语义的分段编辑与原文兼容入口。 */
export function CronExpressionEditor({
  value,
  onValueChange,
  onBlur,
  name,
  disabled = false,
  className,
  id,
  ref,
  "aria-describedby": ariaDescribedBy,
  "aria-invalid": ariaInvalid,
  ...props
}: CronExpressionEditorProps) {
  const content = useAgentMessages("cron-expression-editor");
  const generatedId = useId();
  const baseId = id ?? generatedId;
  const initialSegments = parseScheduleCronSegments(value);
  const [mode, setMode] = useState<CronEditorMode>(
    initialSegments ? "SEGMENTED" : "RAW",
  );
  const [segments, setSegments] = useState<ScheduleCronSegments>(
    initialSegments ?? DEFAULT_SEGMENTS,
  );
  const [rawValue, setRawValue] = useState(value);
  const lastEmittedValueRef = useRef<string | null>(null);
  const invalid = ariaInvalid === true || ariaInvalid === "true";
  const parsedRawValue = parseScheduleCronSegments(rawValue);

  useEffect(() => {
    if (value === lastEmittedValueRef.current) {
      lastEmittedValueRef.current = null;
      return;
    }
    const nextSegments = parseScheduleCronSegments(value);
    setRawValue(value);
    if (nextSegments) {
      setSegments(nextSegments);
      setMode("SEGMENTED");
    } else {
      setMode("RAW");
    }
  }, [value]);

  const emitValue = (nextValue: string) => {
    lastEmittedValueRef.current = nextValue;
    onValueChange(nextValue);
  };

  const handleModeChange = (nextMode: string) => {
    if (nextMode !== "SEGMENTED" && nextMode !== "RAW") return;
    if (nextMode === "RAW") {
      setRawValue(value);
      setMode("RAW");
      return;
    }
    const nextSegments = parseScheduleCronSegments(rawValue);
    if (!nextSegments) return;
    setSegments(nextSegments);
    setMode("SEGMENTED");
  };

  const handleSegmentChange = (key: CronSegmentKey, nextValue: string) => {
    const nextSegments = {
      ...segments,
      [key]: nextValue.replace(/\s/g, ""),
    };
    setSegments(nextSegments);
    emitValue(buildScheduleCronSegments(nextSegments));
  };

  const handleRawChange = (nextValue: string) => {
    setRawValue(nextValue);
    emitValue(nextValue);
  };

  const handleRawBlur = () => {
    const normalizedValue = normalizeScheduleCronWhitespace(rawValue);
    if (normalizedValue !== rawValue) {
      setRawValue(normalizedValue);
      emitValue(normalizedValue);
    }
    onBlur?.();
  };

  const timeFields = [
    {
      key: "second" as const,
      label: content.second,
      hint: content.secondHint,
      placeholder: "0",
    },
    {
      key: "minute" as const,
      label: content.minute,
      hint: content.minuteHint,
      placeholder: "45",
    },
    {
      key: "hour" as const,
      label: content.hour,
      hint: content.hourHint,
      placeholder: "12",
    },
  ];
  const calendarFields = [
    {
      key: "dayOfMonth" as const,
      label: content.dayOfMonth,
      hint: content.dayOfMonthHint,
      placeholder: "*",
    },
    {
      key: "month" as const,
      label: content.month,
      hint: content.monthHint,
      placeholder: "*",
    },
    {
      key: "dayOfWeek" as const,
      label: content.dayOfWeek,
      hint: content.dayOfWeekHint,
      placeholder: "?",
    },
    {
      key: "year" as const,
      label: content.year,
      hint: content.yearHint,
      placeholder: "2026",
    },
  ];
  const fieldHelpItems = [
    { label: content.second, description: content.secondOptions },
    { label: content.minute, description: content.minuteOptions },
    { label: content.hour, description: content.hourOptions },
    { label: content.dayOfMonth, description: content.dayOfMonthOptions },
    { label: content.month, description: content.monthOptions },
    { label: content.dayOfWeek, description: content.dayOfWeekOptions },
    { label: content.year, description: content.yearOptions },
  ];
  const symbolHelpItems = [
    { symbol: "*", description: content.anySymbol },
    { symbol: "?", description: content.unspecifiedSymbol },
    { symbol: ",", description: content.listSymbol },
    { symbol: "-", description: content.rangeSymbol },
    { symbol: "/", description: content.stepSymbol },
    { symbol: "L", description: content.lastSymbol },
    { symbol: "W", description: content.weekdaySymbol },
    { symbol: "#", description: content.ordinalSymbol },
  ];

  const renderSegmentFields = (
    fields: Array<{
      key: CronSegmentKey;
      label: ReactNode;
      hint: ReactNode;
      placeholder: string;
    }>,
  ) => (
    <div className="flex flex-wrap gap-3">
      {fields.map((field, index) => {
        const fieldId =
          index === 0 && field.key === "second"
            ? baseId
            : `${baseId}-${field.key}`;
        const required = field.key !== "year";
        return (
          <div
            key={field.key}
            className="flex min-w-36 flex-1 flex-col gap-1.5"
          >
            <label
              htmlFor={fieldId}
              className="flex flex-col items-start gap-0.5 text-sm font-medium"
            >
              <span>{field.label}</span>
              <span className="text-xs font-normal text-muted-foreground">
                {field.hint}
              </span>
              <span className="text-xs font-normal text-muted-foreground">
                {content.multipleValuesHint}
              </span>
            </label>
            <Input
              id={fieldId}
              ref={field.key === "second" ? ref : undefined}
              name={name ? `${name}-${field.key}` : undefined}
              value={segments[field.key]}
              required={required}
              disabled={disabled}
              maxLength={128}
              autoComplete="off"
              spellCheck={false}
              aria-describedby={ariaDescribedBy}
              aria-invalid={invalid || (required && !segments[field.key])}
              className="h-11 font-mono tabular-nums lg:h-9"
              placeholder={field.placeholder}
              onChange={(event) =>
                handleSegmentChange(field.key, event.target.value)
              }
              onBlur={onBlur}
            />
          </div>
        );
      })}
    </div>
  );

  return (
    <div
      role="group"
      aria-describedby={ariaDescribedBy}
      aria-invalid={invalid}
      className={cn(
        "overflow-hidden rounded-lg border bg-background",
        className,
      )}
      {...props}
    >
      <div className="flex flex-wrap items-start justify-between gap-3 bg-muted p-3">
        <ToggleGroup
          value={[mode]}
          variant="outline"
          size="sm"
          className="w-full bg-background lg:w-auto"
          onValueChange={(values) => {
            const next = values[0];
            if (typeof next === "string") handleModeChange(next);
          }}
        >
          <ToggleGroupItem
            value="SEGMENTED"
            disabled={mode === "RAW" && !parsedRawValue}
            className="min-h-11 flex-1 lg:min-h-8 lg:flex-none"
          >
            {content.segmentedMode}
          </ToggleGroupItem>
          <ToggleGroupItem
            value="RAW"
            className="min-h-11 flex-1 lg:min-h-8 lg:flex-none"
          >
            {content.rawMode}
          </ToggleGroupItem>
        </ToggleGroup>
        <div className="flex min-w-0 flex-1 items-center justify-end gap-2">
          {mode === "SEGMENTED" && (
            <p className="max-w-[62ch] text-xs leading-5 text-muted-foreground">
              {content.segmentedHelp}
            </p>
          )}
          <Tooltip>
            <TooltipTrigger
              render={
                <Button
                  type="button"
                  variant="ghost"
                  size="icon-sm"
                  aria-label={content.syntaxHelpLabel.value}
                />
              }
            >
              <CircleHelp data-icon="inline-start" />
            </TooltipTrigger>
            <TooltipContent
              side="bottom"
              align="end"
              sideOffset={6}
              className="max-h-[min(24rem,calc(100vh-2rem))] w-[calc(100vw-2rem)] max-w-lg overflow-y-auto whitespace-normal p-4 text-left"
            >
              <div className="flex flex-col gap-4">
                <p className="text-sm font-semibold">{content.syntaxHelpTitle}</p>

                <section className="flex flex-col gap-2">
                  <h3 className="font-semibold">{content.fieldOptionsTitle}</h3>
                  <dl className="flex flex-col gap-1.5">
                    {fieldHelpItems.map((item) => (
                      <div
                        key={item.label.value}
                        className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-2 leading-5"
                      >
                        <dt className="font-medium">{item.label}</dt>
                        <dd>{item.description}</dd>
                      </div>
                    ))}
                  </dl>
                </section>

                <Separator />

                <section className="flex flex-col gap-2">
                  <h3 className="font-semibold">{content.symbolsTitle}</h3>
                  <dl className="flex flex-col gap-1.5">
                    {symbolHelpItems.map((item) => (
                      <div
                        key={item.symbol}
                        className="grid grid-cols-[2rem_minmax(0,1fr)] gap-2 leading-5"
                      >
                        <dt className="font-mono text-sm font-semibold">
                          {item.symbol}
                        </dt>
                        <dd>{item.description}</dd>
                      </div>
                    ))}
                  </dl>
                </section>

                <p className="leading-5">{content.syntaxHelpNote}</p>
              </div>
            </TooltipContent>
          </Tooltip>
        </div>
      </div>

      {mode === "SEGMENTED" ? (
        <div className="flex flex-col gap-4 p-4">
          <fieldset className="flex min-w-0 flex-col gap-3">
            <legend className="text-sm font-semibold">
              {content.timeFields}
            </legend>
            {renderSegmentFields(timeFields)}
          </fieldset>
          <Separator />
          <fieldset className="flex min-w-0 flex-col gap-3">
            <legend className="text-sm font-semibold">
              {content.calendarFields}
            </legend>
            {renderSegmentFields(calendarFields)}
          </fieldset>
          <div className="flex min-w-0 flex-wrap items-baseline gap-x-3 gap-y-1 rounded-md bg-muted px-3 py-2">
            <span className="shrink-0 text-xs font-medium text-muted-foreground">
              {content.currentExpression}
            </span>
            <code className="min-w-0 break-all text-sm text-foreground">
              {buildScheduleCronSegments(segments)}
            </code>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-3 p-4">
          <Input
            id={baseId}
            ref={ref}
            name={name}
            value={rawValue}
            required
            disabled={disabled}
            maxLength={128}
            autoComplete="off"
            spellCheck={false}
            aria-describedby={ariaDescribedBy}
            aria-invalid={invalid}
            className="h-11 font-mono tabular-nums lg:h-9"
            placeholder={content.rawPlaceholder.value}
            onChange={(event) => handleRawChange(event.target.value)}
            onBlur={handleRawBlur}
          />
          <p className="text-sm leading-6 text-muted-foreground">
            {content.rawHelp}
          </p>
          {!parsedRawValue && rawValue.trim() && (
            <p className="text-sm leading-6 text-muted-foreground">
              {content.segmentUnavailable}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
