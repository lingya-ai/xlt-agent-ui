import { useCallback, useEffect, useRef, useState } from "react";
import type { SpeechAudioProfile } from "./voice-transcribe-api";

/** 录音状态机。 */
export type VoiceInputState =
  | "idle"
  | "preparing"
  | "armed"
  | "recording"
  | "processing"
  | "error";

/** 一次录音的产物。 */
export type VoiceRecording = {
  blob: Blob;
  durationMillis: number;
  sampleRateHz: number;
};

/** 转写失败信息；`code` 用于组件映射文案。 */
export type VoiceInputError = {
  code:
    | "permission_denied"
    | "unsupported"
    | "too_short"
    | "upload_failed"
    | "transcription_failed";
  message: string;
};

export type UseVoiceInputOptions = {
  /** 后端下发的单次录音上限；达到即自动提交。 */
  maxDurationMillis: number;
  /** 上传录音文件并返回 fileId。 */
  upload: (file: File) => Promise<number>;
  /** 调用后端转写。 */
  transcribe: (input: {
    fileId: number;
    audio: SpeechAudioProfile;
  }) => Promise<string>;
  /** 自动到达上限并转写完成后的结果回调。 */
  onResult?: (text: string) => void;
};

const TARGET_SAMPLE_RATE = 16_000;
const MIN_DURATION_MILLIS = 300;
const PROCESSOR_BUFFER_SIZE = 4096;

/**
 * 输入框录音与转写编排。
 *
 * 资源（麦克风 + AudioContext）在 `prepare` 阶段获取，必须在用户手势内调用，否则 iOS 会保持
 * `suspended`；`start`/`stop` 只控制采集与提交，因此长按计时器脱离手势栈也不会丢音频。
 *
 * @param options 上限、上传与转写能力
 * @returns 状态、计时与操作方法
 */
export function useVoiceInput({
  maxDurationMillis,
  upload,
  transcribe,
  onResult,
}: UseVoiceInputOptions) {
  const [state, setState] = useState<VoiceInputState>("idle");
  const [elapsedMillis, setElapsedMillis] = useState(0);
  const [error, setError] = useState<VoiceInputError | null>(null);

  const streamRef = useRef<MediaStream | null>(null);
  const contextRef = useRef<AudioContext | null>(null);
  const processorRef = useRef<ScriptProcessorNode | null>(null);
  const sourceRef = useRef<MediaStreamAudioSourceNode | null>(null);
  const chunksRef = useRef<Float32Array[]>([]);
  const recordingRef = useRef(false);
  const startedAtRef = useRef(0);
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const autoStopRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const stopRef = useRef<(() => Promise<string | null>) | null>(null);
  const onResultRef = useRef(onResult);
  onResultRef.current = onResult;

  const clearTimers = useCallback(() => {
    if (timerRef.current !== null) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (autoStopRef.current !== null) {
      clearTimeout(autoStopRef.current);
      autoStopRef.current = null;
    }
  }, []);

  const release = useCallback(() => {
    clearTimers();
    recordingRef.current = false;
    chunksRef.current = [];
    processorRef.current?.disconnect();
    processorRef.current = null;
    sourceRef.current?.disconnect();
    sourceRef.current = null;
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
    const context = contextRef.current;
    contextRef.current = null;
    if (context) void context.close().catch(() => undefined);
    setElapsedMillis(0);
    setState("idle");
  }, [clearTimers]);

  useEffect(() => () => release(), [release]);

  /** 在手势内申请麦克风并解锁音频上下文。 */
  const prepare = useCallback(async (): Promise<boolean> => {
    setError(null);
    if (typeof navigator === "undefined" || !navigator.mediaDevices?.getUserMedia) {
      setError({ code: "unsupported", message: "当前浏览器不支持录音" });
      setState("error");
      return false;
    }
    if (contextRef.current && streamRef.current) {
      await contextRef.current.resume().catch(() => undefined);
      setState("armed");
      return true;
    }
    setState("preparing");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          channelCount: 1,
          echoCancellation: true,
          noiseSuppression: true,
        },
      });
      const context = new AudioContext();
      await context.resume();
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(
        PROCESSOR_BUFFER_SIZE,
        1,
        1,
      );
      const silentGain = context.createGain();
      silentGain.gain.value = 0;
      processor.onaudioprocess = (event) => {
        if (!recordingRef.current) return;
        chunksRef.current.push(
          new Float32Array(event.inputBuffer.getChannelData(0)),
        );
      };
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(context.destination);
      streamRef.current = stream;
      contextRef.current = context;
      sourceRef.current = source;
      processorRef.current = processor;
      setState("armed");
      return true;
    } catch (cause) {
      const denied =
        cause instanceof DOMException &&
        (cause.name === "NotAllowedError" || cause.name === "SecurityError");
      setError(
        denied
          ? { code: "permission_denied", message: "未授予麦克风权限" }
          : { code: "unsupported", message: "无法开始录音" },
      );
      setState("error");
      release();
      return false;
    }
  }, [release]);

  /** 开始采集；由长按阈值触发，不依赖手势栈。 */
  const start = useCallback(() => {
    if (!contextRef.current || !streamRef.current) return;
    chunksRef.current = [];
    startedAtRef.current = Date.now();
    recordingRef.current = true;
    setElapsedMillis(0);
    setState("recording");
    clearTimers();
    timerRef.current = setInterval(() => {
      setElapsedMillis(Date.now() - startedAtRef.current);
    }, 100);
    autoStopRef.current = setTimeout(() => {
      void stopRef.current?.();
    }, maxDurationMillis);
  }, [clearTimers, maxDurationMillis]);

  const finish = useCallback(async () => {
    const context = contextRef.current;
    if (!context) return null;
    const durationMillis = Date.now() - startedAtRef.current;
    const merged = mergeChunks(chunksRef.current);
    chunksRef.current = [];
    if (durationMillis < MIN_DURATION_MILLIS || merged.length === 0) {
      setError({ code: "too_short", message: "录音太短，请重试" });
      setState("armed");
      return null;
    }
    const samples = resample(merged, context.sampleRate, TARGET_SAMPLE_RATE);
    const blob = encodeWav(samples, TARGET_SAMPLE_RATE);
    const file = new File([blob], `voice-${Date.now()}.wav`, {
      type: "audio/wav",
    });
    setState("processing");
    try {
      const fileId = await upload(file);
      const text = await transcribe({
        fileId,
        audio: {
          format: "WAV_PCM16",
          channels: 1,
          sampleRateHz: TARGET_SAMPLE_RATE,
          durationMillis,
          sizeBytes: blob.size,
        },
      });
      setState("armed");
      setElapsedMillis(0);
      return text;
    } catch {
      setError({ code: "transcription_failed", message: "语音识别失败，请重试" });
      setState("armed");
      return null;
    }
  }, [transcribe, upload]);

  const stopInternal = useCallback(async (): Promise<string | null> => {
    clearTimers();
    if (!recordingRef.current) return null;
    recordingRef.current = false;
    return finish();
  }, [clearTimers, finish]);

  stopRef.current = stopInternal;

  /** 松手结束录音并提交。 */
  const stop = useCallback(async (): Promise<string | null> => {
    const text = await stopInternal();
    if (text) onResultRef.current?.(text);
    return text;
  }, [stopInternal]);

  /** 取消当前录音，丢弃采集数据。 */
  const cancel = useCallback(() => {
    clearTimers();
    recordingRef.current = false;
    chunksRef.current = [];
    setElapsedMillis(0);
    setError(null);
    setState(contextRef.current ? "armed" : "idle");
  }, [clearTimers]);

  return {
    state,
    elapsedMillis,
    error,
    isRecording: state === "recording",
    isProcessing: state === "processing",
    prepare,
    start,
    stop,
    cancel,
    release,
  };
}

/** 合并采集到的 PCM 片段。 */
function mergeChunks(chunks: Float32Array[]): Float32Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const merged = new Float32Array(total);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

/** 线性插值重采样；iOS 会忽略 AudioContext 的采样率请求，因此必须按实际值换算。 */
function resample(
  samples: Float32Array,
  fromRate: number,
  toRate: number,
): Float32Array {
  if (fromRate === toRate || samples.length === 0) return samples;
  const ratio = fromRate / toRate;
  const length = Math.max(1, Math.round(samples.length / ratio));
  const output = new Float32Array(length);
  for (let index = 0; index < length; index += 1) {
    const position = index * ratio;
    const base = Math.floor(position);
    const fraction = position - base;
    const current = samples[base] ?? 0;
    const next = samples[base + 1] ?? current;
    output[index] = current + (next - current) * fraction;
  }
  return output;
}

/** 编码为 16 位单声道 PCM WAV。 */
function encodeWav(samples: Float32Array, sampleRate: number): Blob {
  const buffer = new ArrayBuffer(44 + samples.length * 2);
  const view = new DataView(buffer);
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + samples.length * 2, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, samples.length * 2, true);
  let offset = 44;
  for (let index = 0; index < samples.length; index += 1) {
    const sample = Math.max(-1, Math.min(1, samples[index] ?? 0));
    view.setInt16(offset, sample < 0 ? sample * 0x8000 : sample * 0x7fff, true);
    offset += 2;
  }
  return new Blob([buffer], { type: "audio/wav" });
}

function writeAscii(view: DataView, offset: number, text: string) {
  for (let index = 0; index < text.length; index += 1) {
    view.setUint8(offset + index, text.charCodeAt(index));
  }
}
