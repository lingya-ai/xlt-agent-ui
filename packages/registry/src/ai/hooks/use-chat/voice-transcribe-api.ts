import type { AgentsClient } from "@lingya-ai/agents-sdk/browser";
import { z } from "zod";

/** 录音音频形态；与后端 `SpeechAudioProfileInput` 对齐。 */
export type SpeechAudioProfile = {
  format: "WAV_PCM16";
  channels: number;
  sampleRateHz: number;
  durationMillis: number;
  sizeBytes: number;
};

/** 转写请求；只传已上传文件的 ID，不传文件内容。 */
export type SpeechTranscriptionRequest = {
  fileId: number;
  asrConfigId: number | null;
  audio: SpeechAudioProfile;
  clientRequestId?: string;
  waitMillis?: number;
};

const speechTranscriptionOutputSchema = z.object({
  taskId: z.string(),
  state: z.enum(["RUNNING", "DONE", "FAILED"]),
  text: z.string().nullable().optional(),
  durationMillis: z.number().nullable().optional(),
  provider: z.string().nullable().optional(),
  failureCode: z.string().nullable().optional(),
  failureMessage: z.string().nullable().optional(),
});

export type SpeechTranscriptionOutput = z.infer<
  typeof speechTranscriptionOutputSchema
>;

/**
 * 调用聊天入口的录音转文字接口。
 *
 * 后端返回 `DONE` 时 `text` 必填；P0 不返回可轮询的进行中任务，`RUNNING` 视为异常。
 */
export async function transcribeSpeech(
  client: AgentsClient,
  input: SpeechTranscriptionRequest,
): Promise<SpeechTranscriptionOutput> {
  const output = speechTranscriptionOutputSchema.parse(
    await client.chat.transcribeSpeech(input),
  );
  if (output.state !== "DONE") {
    throw new Error(output.failureMessage ?? "语音识别失败，请重试");
  }
  return output;
}
