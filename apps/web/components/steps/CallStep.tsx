"use client";

import { useEffect, useRef, useState } from "react";
import {
  AlertTriangle,
  ChevronDown,
  Headphones,
  HelpCircle,
  LoaderCircle,
  Mic,
  MicOff,
  Phone,
  PhoneOff,
  RotateCw,
  Sparkles,
  Trash2,
  Hand,
} from "lucide-react";
import { AGENT_BY_STEP, ADMIN } from "@/lib/agents";
import { api, errorText } from "@/lib/api";
import { blobToBase64, buildKnowledge, CallAudio, clock, greeting, sentences, speechHint } from "@/lib/call";
import { addActivity, activeCriteria, confirmedFeatures, fa, newId, timeFa, type CallRecord, type CallTurn, type Project } from "@/lib/data";
import AgentAvatar from "../agents/AgentAvatar";
import { btn } from "../ui";
import { StepFrame, type StepProps } from "./StepFrame";

type Phase = "connecting" | "listening" | "hearing" | "thinking" | "speaking";

const PHASE_TEXT: Record<Phase, string> = {
  connecting: "در حال برقراری تماس…",
  listening: "گوش می‌دهم… صحبت کنید",
  hearing: "دارم می‌شنوم…",
  thinking: "الناز دارد فکر می‌کند…",
  speaking: "الناز در حال صحبت است",
};

/** Keep only the newest calls with the product. */
const MAX_CALLS = 20;

export default function CallStep(props: StepProps) {
  const { project, update, status, running, busy, onRun, onGoto } = props;
  const agent = AGENT_BY_STEP.call;
  const calls = project.calls ?? [];
  const [inCall, setInCall] = useState(false);

  // After hanging up, Elnaz writes the summary of the newest call (once per call).
  const tried = useRef(new Set<string>());
  const last = calls[calls.length - 1];
  useEffect(() => {
    if (!last || last.summary || inCall || busy || tried.current.has(last.id)) return;
    tried.current.add(last.id);
    onRun();
  }, [last, inCall, busy, onRun]);

  const saveCall = (c: CallRecord) =>
    update((x) => {
      const q = c.turns.filter((t) => t.role === "user").length;
      const next = { ...x, calls: [...(x.calls ?? []), c].slice(-MAX_CALLS) };
      return addActivity(next, "admin", `با ${agent.name} تماس گرفتم (${clock(c.endedAt - c.startedAt)}، ${fa(q)} سؤال).`, "admin");
    });

  return (
    <StepFrame step="call" status={inCall ? "working" : status}>
      {inCall ? (
        <LiveCall project={project} onEnd={(c) => (c && saveCall(c), setInCall(false))} />
      ) : (
        <Lobby
          project={project}
          busy={busy}
          summarizing={running}
          onStart={() => setInCall(true)}
          onRetrySummary={onRun}
          onDelete={(id) => update((x) => ({ ...x, calls: (x.calls ?? []).filter((c) => c.id !== id) }))}
          onGoto={onGoto}
        />
      )}
    </StepFrame>
  );
}

/* ---------------- Before the call / past calls ---------------- */

function Lobby({
  project,
  busy,
  summarizing,
  onStart,
  onRetrySummary,
  onDelete,
  onGoto,
}: {
  project: Project;
  busy: boolean;
  summarizing: boolean;
  onStart: () => void;
  onRetrySummary: () => void;
  onDelete: (id: string) => void;
  onGoto?: StepProps["onGoto"];
}) {
  const agent = AGENT_BY_STEP.call;
  const calls = [...(project.calls ?? [])].reverse();
  const features = confirmedFeatures(project).length;
  const criteria = activeCriteria(project).length;
  const micOk = CallAudio.micSupported();

  const knows = [
    { label: "تحلیل محصول", ok: !!project.analysis },
    { label: `${fa(features)} ویژگی`, ok: features > 0 },
    { label: `${fa(project.journeys.filter((j) => j.checked).length)} سفر کاربر`, ok: project.journeys.length > 0 },
    { label: `${fa(criteria)} معیار و نتیجه بررسی`, ok: criteria > 0 },
    { label: "گزارش نهایی", ok: !!project.report },
    { label: "راهنمای پشتیبانی شیدا", ok: !!project.manual },
  ];

  return (
    <div>
      <div className="flex items-start gap-4 rounded-2xl border border-rose-400/20 bg-rose-500/[0.05] p-5">
        <AgentAvatar persona={agent} size={52} status="ready" />
        <div className="text-sm leading-7 text-slate-300">
          <p className="font-bold text-white">سلام، من {agent.name} هستم.</p>
          پشت خط تلفن «{project.name}» نشسته‌ام. به من زنگ بزن و به فارسی، با صدای خودت، هر سؤالی درباره محصول داری بپرس؛ من هم با صدا جواب
          می‌دهم. فقط از روی چیزهایی که تیم درباره محصول فهمیده جواب می‌دهم و اگر چیزی را ندانم، صادقانه می‌گویم.
        </div>
      </div>

      <div className="mt-5">
        <p className="mb-2 text-xs font-semibold text-slate-400">چیزهایی که الناز می‌داند</p>
        <div className="flex flex-wrap gap-2">
          {knows.map((k) => (
            <span
              key={k.label}
              className={`rounded-full px-3 py-1 text-xs ring-1 ${k.ok ? "bg-emerald-500/10 text-emerald-200 ring-emerald-400/25" : "bg-white/[0.03] text-slate-500 ring-white/10 line-through"}`}
            >
              {k.label}
            </span>
          ))}
        </div>
        {!project.manual && onGoto && (
          <p className="mt-3 flex flex-wrap items-center gap-2 text-xs text-amber-200/90">
            <Sparkles className="size-3.5" />
            اگر راهنمای پشتیبانی را بسازی، الناز جواب‌های دقیق‌تری (مسیر صفحه‌ها، قوانین، عیب‌یابی) می‌دهد.
            <button onClick={() => onGoto("manual")} className="underline underline-offset-4 hover:text-amber-100">
              رفتن به راهنمای پشتیبانی
            </button>
          </p>
        )}
      </div>

      <div className="mt-6 grid gap-3 text-xs text-slate-400 sm:grid-cols-3">
        <Tip icon={Headphones} text="هدفون بزن تا صدای الناز دوباره وارد میکروفون نشود." />
        <Tip icon={Mic} text="حرفت که تمام شد کمی مکث کن؛ الناز خودش متوجه می‌شود." />
        <Tip icon={Hand} text="وسط حرف الناز می‌توانی حرف بزنی؛ ساکت می‌شود و گوش می‌دهد." />
      </div>

      <div className="mt-8 flex flex-col items-center gap-3">
        <button
          onClick={onStart}
          disabled={busy}
          className="group relative grid size-24 place-items-center rounded-full bg-gradient-to-br from-emerald-400 to-teal-600 text-white shadow-xl shadow-emerald-500/30 transition hover:scale-105 disabled:cursor-not-allowed disabled:opacity-40"
          aria-label={`تماس با ${agent.name}`}
        >
          <span className="absolute inset-0 rounded-full bg-emerald-400/40 animate-ping [animation-duration:2.2s]" />
          <Phone className="relative size-10" />
        </button>
        <p className="text-base font-extrabold text-white">تماس با {agent.name}</p>
        {!micOk && (
          <p className="flex items-center gap-2 text-xs text-amber-200">
            <AlertTriangle className="size-3.5" />
            این مرورگر به میکروفون دسترسی نمی‌دهد؛ برای تماس، صفحه را در Chrome یا Edge باز کن.
          </p>
        )}
      </div>

      {calls.length > 0 && (
        <div className="mt-10">
          <h3 className="mb-3 text-sm font-bold text-white">تماس‌های قبلی ({fa(calls.length)})</h3>
          <div className="space-y-3">
            {calls.map((c, i) => (
              <CallCard
                key={c.id}
                call={c}
                summarizing={i === 0 && summarizing}
                canRetry={i === 0 && !busy}
                onRetry={onRetrySummary}
                onDelete={() => onDelete(c.id)}
              />
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function Tip({ icon: Icon, text }: { icon: typeof Mic; text: string }) {
  return (
    <div className="flex items-start gap-2 rounded-xl bg-white/[0.03] p-3 leading-6">
      <Icon className="mt-1 size-4 shrink-0 text-rose-300" />
      {text}
    </div>
  );
}

function CallCard({
  call,
  summarizing,
  canRetry,
  onRetry,
  onDelete,
}: {
  call: CallRecord;
  summarizing: boolean;
  canRetry: boolean;
  onRetry: () => void;
  onDelete: () => void;
}) {
  const [open, setOpen] = useState(false);
  const questions = call.turns.filter((t) => t.role === "user").length;
  const unanswered = call.unanswered ?? [];
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.02] p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="flex items-center gap-2 text-sm font-semibold text-white">
          <Phone className="size-4 text-rose-300" />
          {new Date(call.startedAt).toLocaleDateString("fa-IR")} · {timeFa(call.startedAt)}
          <span className="text-xs font-normal text-slate-400">
            · {clock(call.endedAt - call.startedAt)} · {fa(questions)} سؤال
          </span>
        </p>
        <div className="flex items-center gap-1">
          <button onClick={() => setOpen(!open)} className="flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs text-slate-300 hover:bg-white/5">
            متن گفت‌وگو
            <ChevronDown className={`size-3.5 transition ${open ? "rotate-180" : ""}`} />
          </button>
          <button onClick={onDelete} className="rounded-lg p-1.5 text-slate-500 hover:bg-rose-500/10 hover:text-rose-300" aria-label="حذف تماس">
            <Trash2 className="size-4" />
          </button>
        </div>
      </div>

      {call.summary ? (
        <p className="mt-3 text-sm leading-7 text-slate-300">{call.summary}</p>
      ) : summarizing ? (
        <p className="mt-3 flex items-center gap-2 text-sm text-slate-400">
          <LoaderCircle className="size-4 animate-spin" />
          الناز دارد خلاصه تماس را می‌نویسد…
        </p>
      ) : (
        <p className="mt-3 flex items-center gap-2 text-sm text-slate-500">
          خلاصه این تماس نوشته نشد.
          {canRetry && (
            <button onClick={onRetry} className="flex items-center gap-1 text-rose-300 hover:text-rose-200">
              <RotateCw className="size-3.5" />
              نوشتن خلاصه
            </button>
          )}
        </p>
      )}

      {unanswered.length > 0 && (
        <div className="mt-3 rounded-xl border border-amber-400/20 bg-amber-500/[0.06] p-3">
          <p className="flex items-center gap-2 text-xs font-bold text-amber-200">
            <HelpCircle className="size-4" />
            سؤال‌هایی که الناز جوابشان را نداشت ({fa(unanswered.length)}) — این‌ها جاهای خالی مستندات یا محصول‌اند
          </p>
          <ul className="mt-2 space-y-1 text-sm text-amber-50/90">
            {unanswered.map((q, i) => (
              <li key={i}>• {q}</li>
            ))}
          </ul>
        </div>
      )}

      {open && (
        <div className="mt-3 max-h-80 space-y-2 overflow-y-auto rounded-xl bg-black/20 p-3">
          {call.turns.map((t, i) => (
            <Bubble key={i} turn={t} />
          ))}
        </div>
      )}
    </div>
  );
}

function Bubble({ turn }: { turn: CallTurn }) {
  const agent = AGENT_BY_STEP.call;
  const me = turn.role === "user";
  return (
    <div className={`flex items-end gap-2 ${me ? "" : "flex-row-reverse"}`}>
      <AgentAvatar persona={me ? ADMIN : agent} size={26} human={me} />
      <div
        className={`max-w-[80%] rounded-2xl px-3.5 py-2 text-sm leading-7 ${
          me ? "rounded-br-md bg-white/[0.07] text-slate-100" : "rounded-bl-md bg-rose-500/15 text-rose-50 ring-1 ring-rose-400/20"
        }`}
      >
        {turn.text}
        {turn.unknown && <span className="mr-2 rounded-full bg-amber-500/20 px-2 py-0.5 text-[10px] text-amber-200">بی‌پاسخ</span>}
        {turn.typed && <span className="mr-2 text-[10px] text-slate-500">(تایپ‌شده)</span>}
      </div>
    </div>
  );
}

/* ---------------- The live call ---------------- */

function LiveCall({ project, onEnd }: { project: Project; onEnd: (call: CallRecord | null) => void }) {
  const agent = AGENT_BY_STEP.call;
  const [phase, setPhase] = useState<Phase>("connecting");
  const [level, setLevel] = useState(0);
  const [now, setNow] = useState(Date.now());
  const [connectedAt, setConnectedAt] = useState<number | null>(null);
  const [muted, setMuted] = useState(false);
  const [barge, setBarge] = useState(true);
  const [voiceIn, setVoiceIn] = useState(true);
  const [notice, setNotice] = useState("");

  const audio = useRef<CallAudio | null>(null);
  const turnsRef = useRef<CallTurn[]>([]);
  const speakId = useRef(0);
  const ended = useRef(false);
  const started = useRef(Date.now());
  const bargeRef = useRef(true);
  const voiceInRef = useRef(true);
  const voiceOut = useRef(true);
  const ctx = useRef({ knowledge: "", hint: "" });
  const onEndRef = useRef(onEnd);
  onEndRef.current = onEnd;

  const addTurn = (t: CallTurn) => {
    turnsRef.current = [...turnsRef.current, t];
  };

  const record = (): CallRecord | null =>
    turnsRef.current.some((t) => t.role === "user")
      ? { id: newId(), startedAt: started.current, endedAt: Date.now(), turns: turnsRef.current }
      : null;

  /* --- listening / speaking --- */

  const listen = () => {
    if (ended.current) return;
    setPhase("listening");
    if (voiceInRef.current) audio.current?.setMode("listen");
  };

  /** Speaks an answer sentence by sentence (the next one is fetched while the current one plays). */
  const speak = async (text: string) => {
    const id = ++speakId.current;
    setPhase("speaking");
    const a = audio.current;
    if (!a) return;
    a.setMode(voiceInRef.current && bargeRef.current ? "barge" : "off");
    if (voiceOut.current) {
      const parts = sentences(text);
      const ctrl = new AbortController();
      const clips = parts.map((s) => api.callSpeech(s, ctrl.signal).catch(() => null));
      for (const clip of clips) {
        const buf = await clip;
        if (id !== speakId.current || ended.current) return ctrl.abort();
        if (!buf) {
          voiceOut.current = false;
          setNotice("سرویس هوش مصنوعی فعلی صدا نمی‌سازد؛ جواب‌های الناز فقط به صورت متن نمایش داده می‌شوند.");
          break;
        }
        await a.play(buf).catch(() => undefined);
        if (id !== speakId.current || ended.current) return ctrl.abort();
      }
    } else {
      await new Promise((r) => setTimeout(r, 400));
      if (id !== speakId.current || ended.current) return;
    }
    listen();
  };

  /** One turn: the recorded question → Elnaz's answer → speech. */
  const ask = async (input: { audio: Blob; mime: string }) => {
    if (ended.current) return;
    speakId.current++;
    audio.current?.stopPlayback();
    audio.current?.setMode("off");
    setPhase("thinking");
    try {
      const r = await api.callTurn({
        knowledge: ctx.current.knowledge,
        hint: ctx.current.hint,
        history: turnsRef.current.map((t) => ({ role: t.role, text: t.text })),
        audio: await blobToBase64(input.audio),
        mime: input.mime,
      });
      if (ended.current) return;
      if (!r.question) {
        // Sound was recorded but no words were recognised.
        setNotice("صدایی ضبط شد ولی کلمه‌ای تشخیص داده نشد. کمی بلندتر و نزدیک‌تر به میکروفون صحبت کن.");
        return listen();
      }
      setNotice("");
      const understood = r.understood?.trim() || r.question;
      addTurn({ role: "user", text: understood, at: Date.now(), heard: understood !== r.question ? r.question : undefined });
      addTurn({ role: "agent", text: r.answer, at: Date.now(), unknown: r.unknown || undefined });
      await speak(r.answer);
      if (r.end && !ended.current) hangUp();
    } catch (e) {
      if (ended.current) return;
      const msg = errorText(e);
      if (/تبدیل صدا|حالت نمایشی/.test(msg)) {
        voiceInRef.current = false;
        setVoiceIn(false);
        audio.current?.setMode("off");
      }
      setNotice(msg);
      listen();
    }
  };

  const hangUp = () => {
    if (ended.current) return;
    ended.current = true;
    speakId.current++;
    audio.current?.hangupTone();
    audio.current?.close();
    onEndRef.current(record());
  };

  /* --- start the call once (ring while the greeting is being made) --- */
  useEffect(() => {
    // (React dev mode mounts twice: start from a clean state each time.)
    ended.current = false;
    turnsRef.current = [];
    started.current = Date.now();
    const a = new CallAudio();
    audio.current = a;
    ctx.current = { knowledge: buildKnowledge(project), hint: speechHint(project) };
    a.onLevel = (l) => setLevel(l);
    a.onSpeechStart = () => setPhase("hearing");
    a.onBargeIn = () => {
      speakId.current++;
      setPhase("hearing");
    };
    a.onUtterance = (blob, mime) => void ask({ audio: blob, mime });

    let cancelled = false;
    (async () => {
      const hello = greeting(project);
      const helloAudio = api.callSpeech(hello).catch(() => null);
      if (CallAudio.micSupported()) {
        await a.openMic().catch((e: Error) => {
          if (cancelled || e.message === "closed") return;
          voiceInRef.current = false;
          setVoiceIn(false);
          setNotice(e.message);
        });
      } else {
        voiceInRef.current = false;
        setVoiceIn(false);
      }
      if (cancelled) return;
      await a.ring(1);
      const buf = await helloAudio;
      if (cancelled || ended.current) return;
      setConnectedAt(Date.now());
      addTurn({ role: "agent", text: hello, at: Date.now() });
      if (!buf) {
        voiceOut.current = false;
        listen();
        return;
      }
      const id = ++speakId.current;
      setPhase("speaking");
      a.setMode(voiceInRef.current && bargeRef.current ? "barge" : "off");
      await a.play(buf).catch(() => undefined);
      if (id === speakId.current) listen();
    })();

    const tick = setInterval(() => setNow(Date.now()), 500);
    return () => {
      cancelled = true;
      clearInterval(tick);
      if (ended.current) return;
      ended.current = true;
      speakId.current++;
      a.close();
      // Leaving the step mid-call still keeps what was said.
      const c = record();
      if (c) onEndRef.current(c);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // If the mic sends only silence while we listen, say which microphone it is.
  useEffect(() => {
    if (phase !== "listening" || !voiceIn || muted) return;
    const t = setTimeout(() => {
      const a = audio.current;
      if (a?.hasMic && a.maxHeard < 0.002) {
        setNotice(
          `از میکروفون «${a.micLabel || "پیش‌فرض"}» هیچ صدایی به تماس نمی‌رسد. اگر میکروفون دیگری داری، از آیکون کنار نوار آدرس مرورگر همان را انتخاب کن، یا در تنظیمات صدای Windows (Input) میکروفون درست را پیش‌فرض کن و دوباره تماس بگیر.`,
        );
      }
    }, 7000);
    return () => clearTimeout(t);
  }, [phase, voiceIn, muted]);

  const toggleMute = () => {
    const m = !muted;
    setMuted(m);
    if (audio.current) audio.current.muted = m;
  };

  const toggleBarge = () => {
    bargeRef.current = !barge;
    setBarge(!barge);
    if (phase === "speaking" && voiceInRef.current) audio.current?.setMode(!barge ? "barge" : "off");
  };

  const talking = phase === "speaking";
  const hearing = phase === "hearing" || (phase === "listening" && level > 0.15);
  const ringScale = 1 + Math.min(0.35, level * 0.6);

  return (
    <div className="mx-auto max-w-md overflow-hidden rounded-[2.5rem] border border-rose-400/20 bg-gradient-to-b from-[#2a0d1f] via-[#140c24] to-[#0b1020] shadow-2xl shadow-rose-900/20">
      <div className="flex flex-col items-center px-6 py-10 text-center">
        <span className="flex items-center gap-1.5 text-xs text-rose-200">
          <span className="size-2 rounded-full bg-rose-400 animate-pulse" />
          {connectedAt ? "تماس فعال" : "در حال شماره‌گیری"}
        </span>

        <div className="relative mt-6 grid size-52 place-items-center">
          {talking && (
            <>
              <span className="absolute inset-6 rounded-full bg-rose-400/25 animate-ping [animation-duration:1.6s]" />
              <span className="absolute inset-1 rounded-full border-2 border-rose-300/30 animate-pulse" />
            </>
          )}
          {phase === "connecting" && <span className="absolute inset-8 rounded-full border-2 border-dashed border-rose-300/40 animate-spin-slow" />}
          <span
            className="absolute inset-7 rounded-full transition-transform duration-100"
            style={{
              transform: `scale(${hearing ? ringScale : 1})`,
              boxShadow: hearing ? "0 0 0 3px rgba(52,211,153,0.55), 0 0 40px rgba(52,211,153,0.35)" : "none",
            }}
          />
          <AgentAvatar persona={agent} size={128} status={phase === "thinking" ? "working" : undefined} />
        </div>

        <p className="mt-4 text-2xl font-black text-white">{agent.name}</p>
        <p className="text-xs text-slate-400">
          {agent.role} · {project.name}
        </p>
        <p dir="ltr" className="mt-3 font-mono text-lg text-rose-100">
          {connectedAt ? clock(now - connectedAt) : "--:--"}
        </p>
        <p className="mt-2 flex min-h-6 items-center gap-2 text-sm text-slate-200" key={phase}>
          {phase === "thinking" && <LoaderCircle className="size-4 animate-spin text-rose-300" />}
          {!voiceIn ? "میکروفون در دسترس نیست" : muted && phase === "listening" ? "میکروفون بی‌صداست" : PHASE_TEXT[phase]}
        </p>

        {/* Mic level: shows that your voice is reaching the call */}
        {voiceIn && (
          <div className="mt-4 flex h-8 items-end gap-1" aria-hidden>
            {Array.from({ length: 11 }, (_, i) => {
              const h = Math.max(0.1, Math.min(1, level * (1.8 - Math.abs(i - 5) * 0.25)));
              return (
                <span
                  key={i}
                  className="w-1.5 rounded-full bg-emerald-400/80 transition-all duration-100"
                  style={{ height: `${h * 100}%`, opacity: muted ? 0.2 : 1 }}
                />
              );
            })}
          </div>
        )}

        {notice && (
          <p className="mt-4 flex items-start gap-2 rounded-xl bg-amber-500/10 px-3 py-2 text-right text-xs leading-6 text-amber-100 ring-1 ring-amber-400/25">
            <AlertTriangle className="mt-1 size-3.5 shrink-0" />
            <span className="flex-1">{notice}</span>
            <button onClick={() => setNotice("")} className="text-amber-300 hover:text-amber-100" aria-label="بستن">
              ×
            </button>
          </p>
        )}

        <div className="mt-8 flex items-center gap-5">
          <RoundButton onClick={toggleMute} disabled={!voiceIn} active={muted} label={muted ? "روشن کردن میکروفون" : "بی‌صدا کردن میکروفون"}>
            {muted ? <MicOff className="size-5" /> : <Mic className="size-5" />}
          </RoundButton>
          <button
            onClick={hangUp}
            className="grid size-16 place-items-center rounded-full bg-rose-600 text-white shadow-lg shadow-rose-600/40 transition hover:bg-rose-500"
            aria-label="قطع تماس"
            title="قطع تماس"
          >
            <PhoneOff className="size-7" />
          </button>
          <RoundButton onClick={() => audio.current?.forceListen()} disabled={!voiceIn || !talking} label="حرف الناز را قطع کن و صحبت کن">
            <Hand className="size-5" />
          </RoundButton>
        </div>

        {voiceIn && (
          <label className="mt-5 flex cursor-pointer items-center gap-2 text-xs text-slate-400">
            <input type="checkbox" checked={barge} onChange={toggleBarge} className="accent-rose-400" />
            با حرف زدن من، الناز ساکت شود
          </label>
        )}
      </div>
    </div>
  );
}

function RoundButton({
  onClick,
  disabled,
  active,
  label,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  active?: boolean;
  label: string;
  children: React.ReactNode;
}) {
  return (
    <button
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className={`grid size-12 place-items-center rounded-full transition disabled:cursor-not-allowed disabled:opacity-30 ${
        active ? "bg-white text-[#0b1020]" : "bg-white/10 text-white hover:bg-white/20"
      }`}
    >
      {children}
    </button>
  );
}
