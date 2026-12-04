import { BadGatewayException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

/**
 * Client for any OpenAI-compatible Chat Completions API
 * (OpenAI itself, or gateways such as dargahee.ai, OpenRouter, etc.).
 *
 * Settings (first one found wins):
 *   key:   AI_API_KEY   | OPENAI_API_KEY  | DARGAHEE_API_KEY
 *   url:   AI_BASE_URL  | OPENAI_BASE_URL   (default https://api.openai.com/v1)
 *   model: AI_MODEL     | OPENAI_MODEL      (default gpt-4o-mini)
 *
 * With no key, isDemo is true and the agents use their scripted fallbacks.
 */
@Injectable()
export class LlmService {
  private readonly logger = new Logger(LlmService.name);

  constructor(private readonly config: ConfigService) {}

  private first(...keys: string[]): string | undefined {
    for (const k of keys) {
      const v = this.config.get<string>(k)?.trim();
      if (v) return v;
    }
    return undefined;
  }

  private get apiKey() {
    return this.first('AI_API_KEY', 'OPENAI_API_KEY', 'DARGAHEE_API_KEY');
  }

  get model(): string {
    return this.first('AI_MODEL', 'OPENAI_MODEL') ?? 'gpt-4o-mini';
  }

  private get baseUrl(): string {
    return (this.first('AI_BASE_URL', 'OPENAI_BASE_URL') ?? 'https://api.openai.com/v1').replace(/\/$/, '');
  }

  get isDemo(): boolean {
    return !this.apiKey;
  }

  async json<T>(system: string, input: unknown): Promise<T> {
    const messages = [
      { role: 'system', content: system },
      { role: 'user', content: typeof input === 'string' ? input : JSON.stringify(input) },
    ];

    // Streaming keeps the connection busy while the model writes; long silent requests get dropped by some gateways.
    let res = await this.postWithRetry({ model: this.model, stream: true, response_format: { type: 'json_object' }, messages });
    // Some gateways/models reject JSON mode: retry once without it (the prompts already demand JSON).
    if (res.status === 400 || res.status === 422) {
      const text = await res.text();
      if (/response_format|json/i.test(text)) {
        this.logger.warn('JSON mode not supported by this model; retrying without response_format');
        res = await this.postWithRetry({ model: this.model, stream: true, messages });
      } else {
        return this.fail(res.status, text);
      }
    }
    if (!res.ok) return this.fail(res.status, await res.text());

    const content = await this.readContent(res);
    const parsed = extractJson(content);
    if (parsed === undefined) {
      this.logger.error(`AI returned non-JSON: ${content.slice(0, 300)}`);
      throw new BadGatewayException('پاسخ سرویس هوش مصنوعی قابل خواندن نبود.');
    }
    return parsed as T;
  }

  /** Reads either a streamed (text/event-stream) or a normal JSON completion. */
  private async readContent(res: Response): Promise<string> {
    const type = res.headers.get('content-type') ?? '';
    if (!type.includes('text/event-stream') || !res.body) {
      const data = (await res.json()) as { choices?: { message?: { content?: string } }[] };
      return data.choices?.[0]?.message?.content ?? '';
    }

    const reader = res.body.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    let content = '';
    const handle = (line: string) => {
      const l = line.trim();
      if (!l.startsWith('data:')) return;
      const data = l.slice(5).trim();
      if (!data || data === '[DONE]') return;
      try {
        const j = JSON.parse(data) as { choices?: { delta?: { content?: string }; message?: { content?: string } }[] };
        content += j.choices?.[0]?.delta?.content ?? j.choices?.[0]?.message?.content ?? '';
      } catch {
        // ignore keep-alive or malformed lines
      }
    };
    try {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split('\n');
        buffer = lines.pop() ?? '';
        lines.forEach(handle);
      }
      buffer += decoder.decode();
      buffer.split('\n').forEach(handle);
    } catch (err) {
      const reason = netReason(err);
      this.logger.error(`AI stream from ${new URL(this.baseUrl).host} broke after ${content.length} chars: ${reason}`);
      throw new BadGatewayException(`ارتباط با سرویس هوش مصنوعی وسط پاسخ قطع شد: ${reason}`);
    }
    return content;
  }

  /** One retry when the connection itself fails (not for HTTP errors). */
  private async postWithRetry(body: Record<string, unknown>): Promise<Response> {
    try {
      return await this.post(body);
    } catch (err) {
      this.logger.warn('AI connection failed; retrying once');
      await new Promise((r) => setTimeout(r, 1500));
      return this.post(body).catch(() => {
        throw err;
      });
    }
  }

  private async post(body: Record<string, unknown>): Promise<Response> {
    try {
      return await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(120_000),
      });
    } catch (err) {
      const reason = netReason(err);
      this.logger.error(`AI request to ${new URL(this.baseUrl).host} failed: ${reason}`);
      throw new BadGatewayException(`سرور به سرویس هوش مصنوعی (${new URL(this.baseUrl).host}) دسترسی ندارد: ${reason}`);
    }
  }

  /** Image models this key can use, read once from /models (OpenAI retires image models; the list keeps us current). */
  private discoveredImageModels?: Promise<string[]>;
  /** The image model that last worked: tried first next time, so retired models cost one failed request only once. */
  private workingImageModel?: string;

  private discoverImageModels(): Promise<string[]> {
    this.discoveredImageModels ??= (async () => {
      try {
        const res = await fetch(`${this.baseUrl}/models`, {
          headers: { Authorization: `Bearer ${this.apiKey}` },
          signal: AbortSignal.timeout(10_000),
        });
        if (!res.ok) return [];
        const data = (await res.json()) as { data?: { id?: string }[] };
        const version = (id: string) => Number(/^gpt-image-(\d+(?:\.\d+)?)/.exec(id)?.[1] ?? 0);
        return (data.data ?? [])
          .map((m) => String(m.id ?? ''))
          .filter((id) => /^gpt-image-/.test(id) && !/\d{4}-\d{2}-\d{2}$/.test(id)) // skip dated snapshots
          .sort((a, b) => version(b) - version(a));
      } catch {
        return [];
      }
    })();
    return this.discoveredImageModels;
  }

  /**
   * Image models to try, in order: AI_IMAGE_MODEL, the last one that worked, gpt-image-2, then whatever gpt-image
   * models the key offers (newest first), then older names for gateways/accounts that still have them.
   */
  private async imageModels(): Promise<string[]> {
    const listed = await this.discoverImageModels();
    return [
      ...new Set(
        [this.first('AI_IMAGE_MODEL'), this.workingImageModel, 'gpt-image-2', ...listed, 'gpt-image-1-mini', 'gpt-image-1', 'dall-e-3'].filter(
          (m): m is string => !!m,
        ),
      ),
    ];
  }

  /**
   * Generates one landscape picture and returns it as a data URL (JPEG for gpt-image models, PNG for dall-e-3).
   * Returns null when no image model is usable with this key, so the caller can fall back to an illustration.
   */
  async image(prompt: string): Promise<{ dataUrl: string; model: string } | null> {
    for (const model of await this.imageModels()) {
      const gpt = model.startsWith('gpt-image');
      const body = gpt
        ? { model, prompt, n: 1, size: '1536x1024', quality: this.first('AI_IMAGE_QUALITY') ?? 'medium', output_format: 'jpeg', output_compression: 80 }
        : { model, prompt, n: 1, size: '1024x1024', response_format: 'b64_json' };
      let res: Response;
      try {
        res = await fetch(`${this.baseUrl}/images/generations`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
          body: JSON.stringify(body),
          signal: AbortSignal.timeout(170_000),
        });
      } catch (err) {
        const reason = netReason(err);
        this.logger.error(`Image request (${model}) failed: ${reason}`);
        throw new BadGatewayException(`ساخت تصویر انجام نشد: ${reason}`);
      }
      if (res.ok) {
        const data = (await res.json()) as { data?: { b64_json?: string }[] };
        const b64 = data.data?.[0]?.b64_json;
        if (!b64) throw new BadGatewayException('سرویس تصویر پاسخ خالی داد.');
        this.workingImageModel = model;
        return { dataUrl: `data:image/${gpt ? 'jpeg' : 'png'};base64,${b64}`, model };
      }
      const text = await res.text();
      this.logger.warn(`Image model ${model} → ${res.status}: ${text.slice(0, 300)}`);
      // Out of credit / bad key: no point trying another model.
      if (res.status === 401 || res.status === 429 || res.status === 402) return this.fail(res.status, text);
      // Model not available to this account (needs verification, unknown model, gateway without images): try the next.
      if ([400, 403, 404, 405, 422].includes(res.status) && !/content_policy|safety/i.test(text)) continue;
      return this.fail(res.status, text);
    }
    return null;
  }

  /** Speech-to-text model: AI_STT_MODEL (default gpt-4o-transcribe — clearly better at Farsi than the mini model). */
  private get sttModels(): string[] {
    return [...new Set([this.first('AI_STT_MODEL') ?? 'gpt-4o-transcribe', 'gpt-4o-mini-transcribe', 'whisper-1'])];
  }

  /** Text-to-speech model: AI_TTS_MODEL (default gpt-4o-mini-tts, falls back to tts-1). */
  private get ttsModels(): string[] {
    return [...new Set([this.first('AI_TTS_MODEL') ?? 'gpt-4o-mini-tts', 'tts-1'])];
  }

  /**
   * Transcribes one recorded utterance (Farsi). `hint` lists product words so names are spelled right.
   * Throws a clear Farsi error when the provider has no speech API.
   */
  async transcribe(audio: Buffer, mime: string, hint: string): Promise<string> {
    const ext = /mp4|m4a|aac/.test(mime) ? 'm4a' : /ogg/.test(mime) ? 'ogg' : /wav/.test(mime) ? 'wav' : /mpeg|mp3/.test(mime) ? 'mp3' : 'webm';
    for (const model of this.sttModels) {
      const form = new FormData();
      form.append('file', new Blob([new Uint8Array(audio)], { type: mime || 'audio/webm' }), `speech.${ext}`);
      form.append('model', model);
      form.append('language', 'fa');
      form.append('response_format', 'json');
      if (hint) form.append('prompt', hint.slice(0, model === 'whisper-1' ? 400 : 1200));
      const res = await this.audioFetch('/audio/transcriptions', form, `Transcription (${model})`);
      if (res.ok) {
        const data = (await res.json()) as { text?: string };
        return (data.text ?? '').trim();
      }
      const text = await res.text();
      this.logger.warn(`STT model ${model} → ${res.status}: ${text.slice(0, 300)}`);
      // Unreadable / too-short recording: treat as "nothing heard" so the call just keeps listening.
      if (res.status === 400 && /too short|audio|file|duration/i.test(text)) return '';
      if ([400, 403, 404, 405, 422].includes(res.status)) continue;
      return this.fail(res.status, text);
    }
    throw new BadGatewayException('سرویس هوش مصنوعی فعلی تبدیل صدا به متن ندارد. می‌توانی سؤالت را تایپ کنی.');
  }

  /** Farsi speech for one short piece of text (mp3). Returns null when the provider has no speech API. */
  async speech(text: string, voice: string): Promise<Buffer | null> {
    for (const model of this.ttsModels) {
      const modern = !model.startsWith('tts-');
      const body = {
        model,
        input: text,
        voice: modern ? voice : 'nova',
        response_format: 'mp3',
        ...(modern
          ? {
              instructions:
                'Speak natural, fluent Persian (Farsi) with a native Tehrani accent. Warm, friendly and calm, like a helpful phone support agent. Lively, slightly brisk conversational pace (not slow), never robotic.',
            }
          : {}),
      };
      const res = await this.audioFetch('/audio/speech', JSON.stringify(body), `Speech (${model})`);
      if (res.ok) return Buffer.from(await res.arrayBuffer());
      const err = await res.text();
      this.logger.warn(`TTS model ${model} → ${res.status}: ${err.slice(0, 300)}`);
      if ([400, 403, 404, 405, 422].includes(res.status)) continue;
      return this.fail(res.status, err);
    }
    return null;
  }

  private async audioFetch(path: string, body: FormData | string, label: string): Promise<Response> {
    try {
      return await fetch(`${this.baseUrl}${path}`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${this.apiKey}`,
          ...(typeof body === 'string' ? { 'Content-Type': 'application/json' } : {}),
        },
        body,
        signal: AbortSignal.timeout(60_000),
      });
    } catch (err) {
      const reason = netReason(err);
      this.logger.error(`${label} request failed: ${reason}`);
      throw new BadGatewayException(`سرور به سرویس صدا دسترسی ندارد: ${reason}`);
    }
  }

  /** Connectivity check for /api/health: can this server reach the AI provider at all? (no key, no cost) */
  async ping(): Promise<{ host: string; reachable: boolean; status?: number; ms: number; error?: string }> {
    const host = new URL(this.baseUrl).host;
    const started = Date.now();
    try {
      const res = await fetch(`${this.baseUrl}/models`, { signal: AbortSignal.timeout(10_000) });
      return { host, reachable: true, status: res.status, ms: Date.now() - started };
    } catch (err) {
      return { host, reachable: false, ms: Date.now() - started, error: netReason(err) };
    }
  }

  private fail(status: number, text: string): never {
    this.logger.error(`AI ${status}: ${text.slice(0, 500)}`);
    if (status === 401 || status === 403) throw new BadGatewayException('کلید سرویس هوش مصنوعی نامعتبر است.');
    if (status === 402 || status === 429) throw new BadGatewayException('اعتبار یا سهمیه سرویس هوش مصنوعی تمام شده است.');
    throw new BadGatewayException(`سرویس هوش مصنوعی خطا داد (${status}).`);
  }
}

/** Turns Node's opaque "fetch failed" into the real network reason (DNS, refused, timeout, TLS…). */
function netReason(err: unknown): string {
  const e = err as { name?: string; message?: string; cause?: { code?: string; message?: string } };
  if (e?.name === 'TimeoutError' || e?.name === 'AbortError') return 'timeout';
  const code = e?.cause?.code;
  const msg = e?.cause?.message ?? e?.message ?? String(err);
  return code ? `${code} (${msg})` : msg;
}

/** Parses a JSON object even when the model wraps it in ```json fences or adds text around it. */
export function extractJson(content: string): unknown {
  const text = content.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(text);
  } catch {
    const start = text.indexOf('{');
    const end = text.lastIndexOf('}');
    if (start < 0 || end <= start) return undefined;
    try {
      return JSON.parse(text.slice(start, end + 1));
    } catch {
      return undefined;
    }
  }
}
