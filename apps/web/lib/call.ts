"use client";

import { activeCriteria, confirmedFeatures, fa, type Project } from "./data";
import { computeMetrics } from "./metrics";

/* ---------- What Elnaz knows ---------- */

const KNOWLEDGE_LIMIT = 68_000;
const STATUS_FA: Record<string, string> = { passed: "کار می‌کند (تأیید شده)", failed: "کار نمی‌کند (رد شده)", skipped: "در این نسخه بررسی/تحویل نشده", pending: "هنوز بررسی نشده" };

/**
 * Everything the team learned about the product, as plain text for the call agent:
 * analysis → features with journeys and criteria status → final report → support manual → source notes.
 */
export function buildKnowledge(p: Project): string {
  const out: string[] = [];
  const a = p.analysis;
  out.push(`# PRODUCT: ${p.name}`);
  if (a) {
    out.push(`Summary: ${a.summary}`);
    if (a.modules.length) out.push(`Main parts: ${a.modules.join("، ")}`);
    if (a.techStack.length) out.push(`Technologies: ${a.techStack.join(", ")}`);
    if (a.highlights.length) out.push(`Notes:\n${a.highlights.map((h) => `- ${h}`).join("\n")}`);
  }

  const features = confirmedFeatures(p);
  const criteria = activeCriteria(p);
  const featureIds = new Set(features.map((f) => f.id));
  const titles = new Map(features.map((f) => [f.id, f.title]));
  const journeys = p.journeys.filter((j) => j.checked && featureIds.has(j.featureId));

  // Contents first, so the model knows every section exists before searching it.
  out.push(
    `\n# فهرست دانش (CONTENTS): ${features.length} ویژگی (features) · ${journeys.length} سفر کاربر (user journeys) · ${criteria.length} معیار پذیرش (acceptance criteria)` +
      `${p.report ? " · گزارش نهایی" : ""}${p.manual ? " · راهنمای پشتیبانی (support manual: نحوه انجام کارها، پرسش‌های متداول، عیب‌یابی)" : ""}`,
  );

  if (features.length) {
    out.push(`\n# ویژگی‌ها (FEATURES) — ${features.length} مورد`);
    features.forEach((f, i) => {
      const items = criteria.filter((c) => c.featureId === f.id);
      const passed = items.filter((c) => c.status === "passed").length;
      out.push(
        `- ویژگی ${i + 1}: ${f.title} (${f.priority === "required" ? "ضروری" : "اختیاری"}): ${f.description}` +
          (items.length ? ` — وضعیت تحویل: ${passed} از ${items.length} معیار تأیید شده.` : ""),
      );
    });
  }

  if (journeys.length) {
    out.push(`\n# سفرهای کاربر (USER JOURNEYS, «یوزر جرنی») — ${journeys.length} مورد، به ترتیب`);
    journeys.forEach((j, i) => {
      out.push(`- سفر کاربر ${i + 1}: «${j.title}» (ویژگی: ${titles.get(j.featureId) ?? ""}). قدم‌ها: ${j.steps.map((s, k) => `${k + 1}) ${s}`).join(" ")}`);
    });
  }

  if (criteria.length) {
    out.push(`\n# معیارهای پذیرش و نتیجه بررسی (ACCEPTANCE CRITERIA)`);
    for (const c of criteria) {
      out.push(
        `- معیار [${STATUS_FA[c.status] ?? c.status}] برای «${titles.get(c.featureId) ?? ""}»: ${c.text}${c.status === "failed" && c.aiReason ? ` (یادداشت QA: ${c.aiReason})` : ""}`,
      );
    }
  }

  if (p.report) {
    const m = computeMetrics(p);
    out.push(`\n# گزارش نهایی تحویل (FINAL DELIVERY REPORT)`);
    out.push(`- Delivery readiness: ${m.readiness}%`);
    out.push(`- ${p.report.summary}`);
    if (p.report.recommendation) out.push(`- Recommendation: ${p.report.recommendation}`);
    p.report.risks.forEach((r) => out.push(`- Risk: ${r}`));
  }

  const man = p.manual;
  if (man) {
    const o = man.overview;
    out.push(`\n# راهنمای پشتیبانی (SUPPORT MANUAL, written for the support team)`);
    out.push(o.summary, `Problem it solves: ${o.problem}`);
    o.audiences.forEach((x) => out.push(`- Audience ${x.name}: ${x.needs}`));
    o.roles.forEach((x) => out.push(`- Role ${x.role}: ${x.can}`));
    if (o.platforms.length) out.push(`- Platforms: ${o.platforms.join("، ")}`);
    o.inScope.forEach((x) => out.push(`- In this version: ${x}`));
    o.outOfScope.forEach((x) => out.push(`- NOT in this version: ${x}`));
    o.gettingStarted.forEach((h) => out.push(`- How to ${h.title}: ${h.steps.join(" ← ")}`));
    o.faq.forEach((q) => out.push(`- Q: ${q.q} A: ${q.a}`));
    o.escalation.forEach((e) => out.push(`- Escalate when ${e.when} → ${e.to} (collect: ${e.collect})`));
    o.glossary.forEach((g) => out.push(`- Term ${g.term}: ${g.meaning}`));
    for (const f of features) {
      const ch = man.chapters[f.id];
      if (!ch) continue;
      out.push(`\n## فصل راهنما: ${f.title}`);
      out.push(`- ${ch.summary}`, `- Who uses it: ${ch.whoUses}`, `- Where to find it: ${ch.whereToFind}`);
      ch.prerequisites.forEach((x) => out.push(`- Prerequisite: ${x}`));
      ch.howTo.forEach((h) => out.push(`- How to ${h.title}: ${h.steps.join(" ← ")}`));
      ch.rules.forEach((x) => out.push(`- Rule: ${x}`));
      ch.knownIssues.forEach((x) => out.push(`- Known issue: ${x}`));
      ch.faq.forEach((q) => out.push(`- Q: ${q.q} A: ${q.a}`));
      ch.troubleshooting.forEach((t) => out.push(`- Problem «${t.problem}»: cause ${t.cause}; solution ${t.solution}`));
    }
  }

  let text = out.filter(Boolean).join("\n");
  const room = KNOWLEDGE_LIMIT - text.length - 200;
  const ctx = p.source.context ?? "";
  if (room > 4_000 && ctx) text += `\n\n# SOURCE NOTES (from the code/documentation analysis)\n${ctx.slice(0, Math.min(room, 20_000))}`;
  return text.slice(0, KNOWLEDGE_LIMIT);
}

/**
 * Context for speech recognition: what the call is about and the words people are likely to say,
 * so «ثبت‌نام» is not heard as «تنوع» and product names are spelled right.
 */
export function speechHint(p: Project): string {
  const common =
    "ثبت‌نام، ورود، نام کاربری، رمز عبور، حساب کاربری، پروفایل، سفر کاربر (یوزر جرنی)، ویژگی، معیار پذیرش، پرداخت، اشتراک، تنظیمات، داشبورد، پشتیبانی";
  const product = [...confirmedFeatures(p).map((f) => f.title), ...p.journeys.filter((j) => j.checked).map((j) => j.title), ...(p.analysis?.modules ?? [])];
  const unique = [...new Set(product)].join("، ");
  return `تماس تلفنی فارسی با الناز، پشتیبان محصول «${p.name}». کاربر درباره ثبت‌نام، استفاده و ویژگی‌های محصول سؤال می‌پرسد. واژه‌های رایج: ${common}. واژه‌های محصول: ${unique}`.slice(0, 1200);
}

export const greeting = (p: Project) => `سلام، الناز هستم از پشتیبانی ${p.name}. در خدمتم؛ هر سؤالی درباره محصول دارید بپرسید.`;

/** Splits an answer into short sentences so the first one can be spoken while the rest are still being made. */
export function sentences(text: string): string[] {
  const parts = text
    .replace(/\s+/g, " ")
    .split(/(?<=[.!?؟…])\s+/)
    .flatMap((s) => (s.length > 220 ? s.split(/(?<=،)\s+/) : [s]))
    .map((s) => s.trim())
    .filter(Boolean);
  const out: string[] = [];
  for (const s of parts) {
    const last = out[out.length - 1];
    // Keep the first piece short (fast start); merge tiny pieces after it.
    if (last && out.length > 1 && (last.length < 40 || s.length < 25) && last.length + s.length < 260) out[out.length - 1] = `${last} ${s}`;
    else out.push(s);
  }
  return out;
}

export const clock = (ms: number) => {
  const s = Math.max(0, Math.floor(ms / 1000));
  return `${fa(Math.floor(s / 60))}:${fa(s % 60).padStart(2, "۰")}`;
};

export function blobToBase64(b: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result).split(",")[1] ?? "");
    r.onerror = () => reject(r.error);
    r.readAsDataURL(b);
  });
}

/* ---------- Audio: microphone with voice detection, playback, ringtone ---------- */

export type MicMode = "off" | "listen" | "barge";

/** How fast Elnaz speaks: 1 = as generated. A little faster feels more like a real phone agent. */
const SPEECH_RATE = 1.12;
const TICK = 50;
/** Speech threshold never goes below this (quiet room) or above MAX_THRESHOLD (so normal speech is always heard). */
const MIN_LEVEL = 0.006;
const MAX_THRESHOLD = 0.03;
const START_MS = 200; // this much speech starts an utterance
const BARGE_MS = 450; // louder speech for this long interrupts Elnaz
const END_SILENCE_MS = 950; // this much silence after speech ends the utterance
const MAX_UTTERANCE_MS = 40_000;
const IDLE_RESTART_MS = 20_000; // drop long silent recordings so uploads stay small

/**
 * One call's audio. The page drives it: `setMode("listen")` waits for the user to talk and calls `onUtterance`
 * with the recording when they stop; `setMode("barge")` (while Elnaz speaks) calls `onBargeIn` if the user talks over her.
 */
export class CallAudio {
  ctx: AudioContext;
  private stream: MediaStream | null = null;
  private analyser: AnalyserNode | null = null;
  private recorder: MediaRecorder | null = null;
  private chunks: Blob[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  private source: { stop: () => void } | null = null;
  private stopPlay: (() => void) | null = null;
  private mode: MicMode = "off";
  /** Background-noise level, learned only while listening (never from Elnaz's own voice). */
  private floor = 0.003;
  private peak = 0;
  private lastLog = 0;
  private loudMs = 0;
  private quietMs = 0;
  private speaking = false;
  private recStarted = 0;
  muted = false;
  mime = "";
  closed = false;
  /** Name of the microphone the browser gave us (for diagnostics). */
  micLabel = "";
  /** Loudest level since listening started; stays ~0 when the mic sends silence. */
  maxHeard = 0;

  onLevel: (level: number) => void = () => {};
  onSpeechStart: () => void = () => {};
  onUtterance: (blob: Blob, mime: string) => void = () => {};
  onBargeIn: () => void = () => {};

  constructor() {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    this.ctx = new AC();
    void this.ctx.resume();
  }

  static micSupported() {
    return typeof navigator !== "undefined" && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== "undefined";
  }

  /** Asks for the microphone. Throws a Farsi message if it is blocked or missing. */
  async openMic() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({
        audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 },
      });
      if (this.closed) {
        // The call ended (or React re-mounted) while the permission prompt was open.
        this.stream.getTracks().forEach((t) => t.stop());
        this.stream = null;
        throw new Error("closed");
      }
    } catch (e) {
      if ((e as Error)?.message === "closed") throw e;
      const name = (e as Error)?.name;
      throw new Error(
        name === "NotAllowedError" || name === "SecurityError"
          ? "اجازه دسترسی به میکروفون داده نشد. از نوار آدرس مرورگر اجازه میکروفون را بده و دوباره تماس بگیر."
          : name === "NotFoundError"
            ? "میکروفونی پیدا نشد. یک میکروفون یا هدست وصل کن."
            : "میکروفون در دسترس نیست.",
      );
    }
    await this.ctx.resume().catch(() => {});
    const src = this.ctx.createMediaStreamSource(this.stream);
    this.analyser = this.ctx.createAnalyser();
    this.analyser.fftSize = 1024;
    src.connect(this.analyser);
    // Keep the graph pulled by the output (silent), so the level meter always gets data.
    const sink = this.ctx.createGain();
    sink.gain.value = 0;
    this.analyser.connect(sink);
    sink.connect(this.ctx.destination);
    const track = this.stream.getAudioTracks()[0];
    this.micLabel = track?.label ?? "";
    console.log(`[call] microphone: "${this.micLabel}" state=${track?.readyState} muted=${track?.muted} audioContext=${this.ctx.state}`);
    this.mime = ["audio/webm;codecs=opus", "audio/webm", "audio/mp4", "audio/ogg;codecs=opus"].find((m) => MediaRecorder.isTypeSupported?.(m)) ?? "";
    this.timer = setInterval(() => this.tick(), TICK);
  }

  get hasMic() {
    return !!this.stream;
  }

  setMode(mode: MicMode) {
    this.mode = mode;
    this.loudMs = 0;
    this.quietMs = 0;
    this.speaking = false;
    if (mode === "listen") this.maxHeard = 0;
    if (mode === "off") this.stopRecorder(false);
    else this.startRecorder();
  }

  /** The user pressed "talk": start an utterance now (stops Elnaz if she is speaking). */
  forceListen() {
    this.stopPlayback();
    this.setMode("listen");
  }

  private startRecorder() {
    if (!this.stream) return;
    this.stopRecorder(false);
    // Each recording keeps its own pieces (a stopped recorder can still deliver its last piece later).
    const chunks: Blob[] = [];
    this.chunks = chunks;
    const rec = new MediaRecorder(this.stream, { ...(this.mime ? { mimeType: this.mime } : {}), audioBitsPerSecond: 48_000 });
    rec.ondataavailable = (e) => {
      if (e.data.size) chunks.push(e.data);
    };
    (rec as MediaRecorder & { chunks?: Blob[] }).chunks = chunks;
    rec.start();
    this.recorder = rec;
    this.recStarted = Date.now();
  }

  /** Stops recording; when `deliver`, hands the recording to onUtterance. */
  private stopRecorder(deliver: boolean) {
    const rec = this.recorder;
    this.recorder = null;
    if (!rec || rec.state === "inactive") return;
    rec.onstop = deliver
      ? () => {
          const type = rec.mimeType || this.mime || "audio/webm";
          const blob = new Blob((rec as MediaRecorder & { chunks?: Blob[] }).chunks ?? [], { type });
          console.log(`[call] recorded ${Math.round(blob.size / 1024)} KB (${type}) → sending to Elnaz`);
          this.onUtterance(blob, type);
        }
      : null;
    rec.stop();
  }

  private level(): number {
    if (!this.analyser) return 0;
    const buf = new Float32Array(this.analyser.fftSize);
    this.analyser.getFloatTimeDomainData(buf);
    let sum = 0;
    for (const v of buf) sum += v * v;
    return Math.sqrt(sum / buf.length);
  }

  private tick() {
    const lvl = this.muted ? 0 : this.level();
    this.onLevel(Math.min(1, lvl * 12));
    if (this.mode === "off") return;

    const barge = this.mode === "barge";
    const listenThreshold = Math.min(MAX_THRESHOLD, Math.max(MIN_LEVEL, this.floor * 2.5));
    // Talking over Elnaz must be clearly louder than her echo in the mic.
    const threshold = barge ? Math.max(0.03, listenThreshold * 2.5) : listenThreshold;
    if (!barge && !this.speaking && lvl < threshold) this.floor = Math.min(0.012, this.floor * 0.97 + lvl * 0.03);

    // Debug aid: once a second, the loudest level heard vs. the threshold (browser console).
    this.peak = Math.max(this.peak, lvl);
    if (this.mode === "listen") this.maxHeard = Math.max(this.maxHeard, lvl);
    if (Date.now() - this.lastLog > 1000) {
      console.log(`[call] mode=${this.mode} peak=${this.peak.toFixed(4)} threshold=${threshold.toFixed(4)} floor=${this.floor.toFixed(4)} speaking=${this.speaking}`);
      this.peak = 0;
      this.lastLog = Date.now();
    }

    if (!this.speaking) {
      this.loudMs = lvl > threshold ? this.loudMs + TICK : Math.max(0, this.loudMs - TICK / 2);
      if (barge && this.loudMs >= BARGE_MS) {
        // Talked over Elnaz: stop her and record from here.
        this.stopPlayback();
        this.onBargeIn();
        this.setMode("listen");
        this.speaking = true;
        this.onSpeechStart();
        return;
      }
      if (!barge && this.loudMs >= START_MS) {
        console.log(`[call] speech started (level ${lvl.toFixed(4)} > ${threshold.toFixed(4)})`);
        this.speaking = true;
        this.quietMs = 0;
        this.onSpeechStart();
      } else if (!barge && Date.now() - this.recStarted > IDLE_RESTART_MS) {
        this.startRecorder();
      }
      return;
    }

    this.quietMs = lvl < threshold * 0.7 ? this.quietMs + TICK : 0;
    if (this.quietMs >= END_SILENCE_MS || Date.now() - this.recStarted > MAX_UTTERANCE_MS) {
      this.mode = "off";
      this.speaking = false;
      this.stopRecorder(true);
    }
  }

  /**
   * Plays one mp3 at SPEECH_RATE (an audio element keeps the voice's pitch when sped up; WebAudio would make it squeaky).
   * Resolves when it ends or is stopped.
   */
  async play(data: ArrayBuffer): Promise<void> {
    const url = URL.createObjectURL(new Blob([data], { type: "audio/mpeg" }));
    const el = new Audio(url);
    el.preservesPitch = true;
    el.defaultPlaybackRate = SPEECH_RATE;
    el.playbackRate = SPEECH_RATE;
    return new Promise((resolve) => {
      const player = { stop: () => el.pause() };
      const done = () => {
        if (this.source === player) {
          this.source = null;
          this.stopPlay = null;
        }
        URL.revokeObjectURL(url);
        resolve();
      };
      el.onended = done;
      el.onerror = done;
      this.source = player;
      this.stopPlay = done;
      el.play().catch(done);
    });
  }

  get playing() {
    return !!this.source;
  }

  stopPlayback() {
    const src = this.source;
    const done = this.stopPlay;
    this.source = null;
    this.stopPlay = null;
    try {
      src?.stop();
    } catch {
      /* already stopped */
    }
    done?.();
  }

  /** Phone ringback tone (two short rings). */
  ring(times = 1): Promise<void> {
    const t0 = this.ctx.currentTime + 0.05;
    const gain = this.ctx.createGain();
    gain.gain.value = 0;
    gain.connect(this.ctx.destination);
    for (let i = 0; i < times; i++) {
      const s = t0 + i * 2.2;
      gain.gain.setValueAtTime(0, s);
      gain.gain.linearRampToValueAtTime(0.08, s + 0.03);
      gain.gain.setValueAtTime(0.08, s + 1.2);
      gain.gain.linearRampToValueAtTime(0, s + 1.25);
    }
    const end = t0 + times * 2.2 - 0.9;
    for (const f of [425, 450]) {
      const o = this.ctx.createOscillator();
      o.frequency.value = f;
      o.connect(gain);
      o.start(t0);
      o.stop(end);
    }
    return new Promise((r) => setTimeout(r, (end - this.ctx.currentTime) * 1000 + 100));
  }

  /** Short two-tone beep when the call ends. */
  hangupTone() {
    const t = this.ctx.currentTime + 0.02;
    const g = this.ctx.createGain();
    g.connect(this.ctx.destination);
    g.gain.setValueAtTime(0.06, t);
    g.gain.setValueAtTime(0, t + 0.35);
    const o = this.ctx.createOscillator();
    o.frequency.setValueAtTime(620, t);
    o.frequency.setValueAtTime(480, t + 0.18);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.36);
  }

  close() {
    this.closed = true;
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.mode = "off";
    this.stopRecorder(false);
    this.stopPlayback();
    this.stream?.getTracks().forEach((t) => t.stop());
    this.stream = null;
    setTimeout(() => void this.ctx.close().catch(() => {}), 600);
  }
}
