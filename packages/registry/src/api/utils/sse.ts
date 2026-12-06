// SSE 增量分帧与传输诊断。
//
// 网络 chunk 与 SSE 事件边界没有对应关系，因此这里保留跨 chunk 状态，
// 同时支持规范允许的 LF、CRLF 和 CR，避免连接结束时才一次性释放事件。

import type {SSEDiagnosticThresholds, SSEHeartbeatKind, SSEMessage} from "../types";

/** SSE 流读取诊断事件。仅描述传输行为，不包含消息正文。 */
export type SSEStreamDiagnosticEvent = {
  type: 'chunk' | 'event' | 'heartbeat' | 'first-chunk' | 'first-event' | 'buffer-growth' | 'anomaly' | 'close' | 'error';
  timestamp: number;
  elapsedMs: number;
  chunkBytes?: number;
  chunkCount?: number;
  totalBytes?: number;
  eventCount?: number;
  eventName?: string;
  heartbeatKind?: SSEHeartbeatKind;
  frameCount?: number;
  bufferedChars?: number;
  firstChunkElapsedMs?: number;
  firstEventElapsedMs?: number;
  firstFrameElapsedMs?: number;
  quietMs?: number;
  burstEventCount?: number;
  anomalyName?:
    | 'sse_no_first_chunk'
    | 'sse_chunks_without_frames'
    | 'sse_chunks_without_events'
    | 'sse_event_gap'
    | 'sse_burst_after_stall'
    | 'sse_parse_buffer_growth';
  aborted?: boolean;
  errorName?: string;
  errorMessage?: string;
};

type SSEParserCallbacks = {
  onHeartbeat?: (kind: SSEHeartbeatKind) => void;
};

const DEFAULT_DIAGNOSTIC_THRESHOLDS: Required<SSEDiagnosticThresholds> = {
  firstChunkTimeoutMs: 15_000,
  firstFrameTimeoutMs: 15_000,
  transportGapTimeoutMs: 60_000,
  burstQuietPeriodMs: 30_000,
  burstWindowMs: 1_000,
  burstEventCount: 20,
};
const PARSER_BUFFER_WARNING_CHARS = 64 * 1_024;
const PARSER_BUFFER_LIMIT_CHARS = 4 * 1_024 * 1_024;

/** SSE 单条未完成事件过大时抛出的保护性错误。 */
class SSEParserBufferLimitError extends Error {
  constructor(readonly bufferedChars: number) {
    super(`SSE 未完成事件超过 ${PARSER_BUFFER_LIMIT_CHARS} 字符限制`);
    this.name = 'SSEParserBufferLimitError';
  }
}

/**
 * 增量 SSE 解析器。
 *
 * 依据 SSE 规范同时识别 CRLF、LF 和 CR 作为行结束符；事件仅在空行时分发，避免把被拆分的网络分片误当成完整事件。
 */
class IncrementalSSEParser {
  private lineBuffer = '';
  private skipLeadingLf = false;
  private dataLines: string[] = [];
  private eventName: string | undefined;
  private eventId: string | undefined;
  private retry: number | undefined;
  private lastEventId = '';

  constructor(private readonly callbacks?: SSEParserCallbacks) {}

  feed(chunk: string): SSEMessage[] {
    const messages: SSEMessage[] = [];

    for (let index = 0; index < chunk.length; index += 1) {
      const character = chunk[index];
      if (character === undefined) continue;

      if (this.skipLeadingLf) {
        this.skipLeadingLf = false;
        if (character === '\n') continue;
      }

      if (character === '\r') {
        this.processLine(this.lineBuffer, messages);
        this.lineBuffer = '';
        this.skipLeadingLf = true;
        continue;
      }

      if (character === '\n') {
        this.processLine(this.lineBuffer, messages);
        this.lineBuffer = '';
        continue;
      }

      this.lineBuffer += character;
    }

    return messages;
  }

  getBufferedChars(): number {
    const dataChars = this.dataLines.reduce((total, line, index) => total + line.length + (index > 0 ? 1 : 0), 0);
    return this.lineBuffer.length + dataChars;
  }

  finish(): void {
    // EOF 不是 SSE 的空行分隔符。最后未完成事件按规范丢弃，避免把半条消息当作完整结果消费。
    this.lineBuffer = '';
    this.dataLines = [];
    this.eventName = undefined;
    this.eventId = undefined;
    this.retry = undefined;
  }

  private processLine(line: string, messages: SSEMessage[]): void {
    if (line === '') {
      this.dispatch(messages);
      return;
    }

    if (line.startsWith(':')) {
      const comment = line.slice(1).trim();
      const kind: SSEHeartbeatKind = comment === 'ready' ? 'ready' : comment === 'ping' ? 'ping' : 'other';
      this.callbacks?.onHeartbeat?.(kind);
      return;
    }

    const colonIndex = line.indexOf(':');
    const field = colonIndex === -1 ? line : line.slice(0, colonIndex);
    let value = colonIndex === -1 ? '' : line.slice(colonIndex + 1);
    if (value.startsWith(' ')) value = value.slice(1);

    switch (field) {
      case 'data':
        this.dataLines.push(value);
        break;
      case 'event':
        this.eventName = value;
        break;
      case 'id':
        if (!value.includes('\u0000')) {
          this.lastEventId = value;
          this.eventId = value;
        }
        break;
      case 'retry':
        if (/^\d+$/.test(value)) this.retry = Number(value);
        break;
      default:
        break;
    }
  }

  private dispatch(messages: SSEMessage[]): void {
    if (this.dataLines.length === 0) {
      this.eventName = undefined;
      this.eventId = undefined;
      this.retry = undefined;
      return;
    }

    const message: SSEMessage = {
      data: this.dataLines.join('\n'),
    };
    if (this.eventName) message.event = this.eventName;
    const id = this.eventId ?? this.lastEventId;
    if (id) message.id = id;
    if (this.retry !== undefined) message.retry = this.retry;
    messages.push(message);

    this.dataLines = [];
    this.eventName = undefined;
    this.eventId = undefined;
    this.retry = undefined;
  }
}

/**
 * 解析 SSE 消息字段行。
 * @param line SSE 数据行
 * @returns 解析后的消息字段或 null
 */
export function parseSSELine(line: string): Partial<SSEMessage> | null {
  if (!line || line.startsWith(':')) return null;

  const colonIndex = line.indexOf(':');
  const field = colonIndex === -1 ? line : line.slice(0, colonIndex);
  let value = colonIndex === -1 ? '' : line.slice(colonIndex + 1);
  if (value.startsWith(' ')) value = value.slice(1);

  switch (field) {
    case 'event':
      return {event: value};
    case 'data':
      return {data: value};
    case 'id':
      return value.includes('\u0000') ? null : {id: value};
    case 'retry':
      return /^\d+$/.test(value) ? {retry: Number(value)} : null;
    default:
      return null;
  }
}

/**
 * 解析完整 SSE 文本块。
 *
 * 该工具函数保持历史行为：若最后一条消息没有空行，也会作为完整块返回；实时读取请使用 readSSEStream。
 */
export function parseSSEChunk(chunk: string): SSEMessage[] {
  const parser = new IncrementalSSEParser();
  const messages = parser.feed(chunk);
  const pending = parser.feed('\n\n');
  return [...messages, ...pending];
}

/** 解析 JSON 格式的 SSE 数据。 */
export function parseSSEData<T = unknown>(data: string): T {
  try {
    return JSON.parse(data) as T;
  } catch (error) {
    throw new Error(`SSE 数据 JSON 解析失败: ${error instanceof Error ? error.message : '未知错误'}`);
  }
}

function emitDiagnostic(
  onDiagnostic: ((event: SSEStreamDiagnosticEvent) => void) | undefined,
  event: Omit<SSEStreamDiagnosticEvent, 'timestamp' | 'elapsedMs'>,
  startedAt: number
): void {
  if (!onDiagnostic) return;

  try {
    const timestamp = Date.now();
    onDiagnostic({...event, timestamp, elapsedMs: timestamp - startedAt});
  } catch {
    // 诊断回调不能影响主 SSE 消费链路。
  }
}

/**
 * 持续读取 SSE 字节流，只向调用方分发以空行结束的完整事件。
 *
 * 诊断仅包含计数、耗时和缓冲区大小，不包含 `data` 正文；如果提供 `onError`，
 * 读取异常会交给它收口，否则继续向上抛出，保持历史调用语义。
 */
export async function readSSEStream(
  reader: ReadableStreamDefaultReader<Uint8Array>,
  onMessage: (message: SSEMessage) => void | Promise<void>,
  onError?: (error: Error) => void | Promise<void>,
  signal?: AbortSignal,
  onDiagnostic?: (event: SSEStreamDiagnosticEvent) => void,
  diagnosticThresholds?: SSEDiagnosticThresholds
): Promise<void> {
  const decoder = new TextDecoder();
  const thresholds = {...DEFAULT_DIAGNOSTIC_THRESHOLDS, ...diagnosticThresholds};
  const startedAt = Date.now();
  let totalBytes = 0;
  let chunkCount = 0;
  let eventCount = 0;
  let frameCount = 0;
  let firstChunkElapsedMs: number | undefined;
  let firstEventElapsedMs: number | undefined;
  let firstFrameElapsedMs: number | undefined;
  let lastEventAt: number | undefined;
  let burstWindowStartedAt: number | undefined;
  let burstQuietMs: number | undefined;
  let burstEventCount = 0;
  let burstReported = false;
  let bufferWarningReported = false;
  let eventGapReported = false;
  let noFirstChunkTimer: ReturnType<typeof setTimeout> | undefined;
  let noFirstEventTimer: ReturnType<typeof setTimeout> | undefined;
  let eventGapTimer: ReturnType<typeof setTimeout> | undefined;
  let terminalDiagnosticEmitted = false;

  const summary = () => ({
    totalBytes,
    chunkCount,
    eventCount,
    frameCount,
    firstChunkElapsedMs,
    firstEventElapsedMs,
    firstFrameElapsedMs,
  });

  const emitAnomaly = (
    anomalyName: NonNullable<SSEStreamDiagnosticEvent['anomalyName']>,
    detail: Pick<SSEStreamDiagnosticEvent, 'bufferedChars' | 'quietMs' | 'burstEventCount'> = {}
  ): void => {
    emitDiagnostic(onDiagnostic, {type: 'anomaly', anomalyName, ...summary(), ...detail}, startedAt);
  };

  const clearTimer = (timer: ReturnType<typeof setTimeout> | undefined): void => {
    if (timer !== undefined) clearTimeout(timer);
  };

  const clearDiagnosticTimers = (): void => {
    clearTimer(noFirstChunkTimer);
    clearTimer(noFirstEventTimer);
    clearTimer(eventGapTimer);
  };

  const scheduleEventGap = (): void => {
    clearTimer(eventGapTimer);
    if (eventGapReported || frameCount === 0) return;
    eventGapTimer = setTimeout(() => {
      eventGapReported = true;
      emitAnomaly('sse_event_gap', {quietMs: thresholds.transportGapTimeoutMs});
    }, thresholds.transportGapTimeoutMs);
  };

  const parser = new IncrementalSSEParser({
    onHeartbeat: (heartbeatKind) => {
      const heartbeatReceivedAt = Date.now();
      frameCount += 1;
      if (firstFrameElapsedMs === undefined) {
        firstFrameElapsedMs = heartbeatReceivedAt - startedAt;
        clearTimer(noFirstEventTimer);
      }
      lastEventAt = heartbeatReceivedAt;
      emitDiagnostic(onDiagnostic, {type: 'heartbeat', heartbeatKind, ...summary()}, startedAt);
      scheduleEventGap();
    },
  });

  if (!signal?.aborted) {
    noFirstChunkTimer = setTimeout(() => {
      emitAnomaly('sse_no_first_chunk');
    }, thresholds.firstChunkTimeoutMs);
  }

  try {
    while (!signal?.aborted) {
      const {done, value} = await reader.read();
      if (done) break;
      if (!value) continue;

      const chunkReceivedAt = Date.now();
      totalBytes += value.byteLength;
      chunkCount += 1;
      if (firstChunkElapsedMs === undefined) {
        firstChunkElapsedMs = chunkReceivedAt - startedAt;
        clearTimer(noFirstChunkTimer);
        emitDiagnostic(onDiagnostic, {type: 'first-chunk', ...summary()}, startedAt);
        noFirstEventTimer = setTimeout(() => {
          if (frameCount === 0) emitAnomaly('sse_chunks_without_frames', {bufferedChars: parser.getBufferedChars()});
        }, thresholds.firstFrameTimeoutMs);
      }

      const messages = parser.feed(decoder.decode(value, {stream: true}));
      const bufferedChars = parser.getBufferedChars();
      if (bufferedChars > PARSER_BUFFER_LIMIT_CHARS) {
        throw new SSEParserBufferLimitError(bufferedChars);
      }
      if (bufferedChars >= PARSER_BUFFER_WARNING_CHARS && !bufferWarningReported) {
        bufferWarningReported = true;
        emitDiagnostic(onDiagnostic, {type: 'buffer-growth', bufferedChars, ...summary()}, startedAt);
        emitAnomaly('sse_parse_buffer_growth', {bufferedChars});
      } else if (bufferedChars < PARSER_BUFFER_WARNING_CHARS) {
        bufferWarningReported = false;
      }

      emitDiagnostic(
        onDiagnostic,
        {type: 'chunk', chunkBytes: value.byteLength, bufferedChars, ...summary()},
        startedAt
      );

      for (const message of messages) {
        const eventReceivedAt = Date.now();
        eventCount += 1;
        frameCount += 1;
        if (firstFrameElapsedMs === undefined) {
          firstFrameElapsedMs = eventReceivedAt - startedAt;
          clearTimer(noFirstEventTimer);
        }
        if (firstEventElapsedMs === undefined) {
          firstEventElapsedMs = eventReceivedAt - startedAt;
          clearTimer(noFirstEventTimer);
          emitDiagnostic(onDiagnostic, {type: 'first-event', eventName: message.event, ...summary()}, startedAt);
        }

        const quietMs = eventReceivedAt - (lastEventAt ?? startedAt);
        if (quietMs >= thresholds.burstQuietPeriodMs) {
          burstWindowStartedAt = eventReceivedAt;
          burstQuietMs = quietMs;
          burstEventCount = 1;
          burstReported = false;
        } else if (burstWindowStartedAt !== undefined && eventReceivedAt - burstWindowStartedAt <= thresholds.burstWindowMs) {
          burstEventCount += 1;
        } else if (burstWindowStartedAt !== undefined) {
          burstWindowStartedAt = undefined;
          burstQuietMs = undefined;
          burstEventCount = 0;
          burstReported = false;
        }

        if (!burstReported && burstEventCount >= thresholds.burstEventCount && burstQuietMs !== undefined) {
          burstReported = true;
          emitAnomaly('sse_burst_after_stall', {quietMs: burstQuietMs, burstEventCount});
        }

        lastEventAt = eventReceivedAt;
        scheduleEventGap();
        emitDiagnostic(onDiagnostic, {type: 'event', eventName: message.event, ...summary()}, startedAt);
        await onMessage(message);
      }
    }

    parser.feed(decoder.decode());
    parser.finish();
    terminalDiagnosticEmitted = true;
    emitDiagnostic(onDiagnostic, {type: 'close', aborted: signal?.aborted ?? false, ...summary()}, startedAt);
  } catch (error) {
    const normalizedError = error instanceof Error ? error : new Error('读取 SSE 流失败');
    terminalDiagnosticEmitted = true;
    if (signal?.aborted) {
      emitDiagnostic(onDiagnostic, {type: 'close', aborted: true, ...summary()}, startedAt);
      return;
    }

    emitDiagnostic(
      onDiagnostic,
      {
        type: 'error',
        bufferedChars: parser.getBufferedChars(),
        errorName: normalizedError.name,
        errorMessage: normalizedError.message,
        ...summary(),
      },
      startedAt
    );
    if (onError) {
      await onError(normalizedError);
      return;
    }
    throw normalizedError;
  } finally {
    clearDiagnosticTimers();
    if (!terminalDiagnosticEmitted) {
      emitDiagnostic(onDiagnostic, {type: 'close', aborted: signal?.aborted ?? false, ...summary()}, startedAt);
    }
    reader.releaseLock();
  }
}
