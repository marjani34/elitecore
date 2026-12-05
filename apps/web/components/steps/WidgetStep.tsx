"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  Check,
  CircleCheck,
  CircleX,
  Clock,
  Code2,
  Copy,
  LoaderCircle,
  Lock,
  Maximize2,
  Minimize2,
  Monitor,
  Moon,
  Play,
  RotateCw,
  ShieldCheck,
  Smartphone,
  Sun,
  Trash2,
} from "lucide-react";
import { AGENT_BY_STEP } from "@/lib/agents";
import { addActivity, confirmedFeatures, fa, type Project } from "@/lib/data";
import {
  buildSnippet,
  getAttr,
  parseSnippet,
  previewDocument,
  PREVIEW_SANDBOX,
  previewUrl,
  setAttr,
  type MockSite,
  type ParsedSnippet,
  type PreviewEvent,
} from "@/lib/widget";
import AgentAvatar from "../agents/AgentAvatar";
import { btn } from "../ui";
import { StepFrame, type StepProps } from "./StepFrame";
import { codeColorsOf } from "@/lib/catalog";

const EXAMPLE = `<script src="https://example.com/widget" defer position="right" bot="…" theme="#f6339a" message="سلام! چطور می‌توانم کمکتان کنم؟"></script>`;

/** How long to wait for the widget before suggesting it may not have loaded. */
const WIDGET_TIMEOUT = 12_000;

const KNOWN: Record<string, string> = {
  position: "موقعیت",
  theme: "رنگ",
  message: "پیام خوشامد",
  bot: "شناسه ربات",
};

export default function WidgetStep({ project, update, status, onGoto }: StepProps) {
  const agent = AGENT_BY_STEP.widget;
  const saved = project.widget?.snippet ?? "";
  const [draft, setDraft] = useState(saved);
  const [editingCode, setEditingCode] = useState(!saved);
  const parsedDraft = useMemo(() => parseSnippet(draft), [draft]);

  const save = (snippet: string, note?: string) =>
    update((x) => {
      const next = { ...x, widget: { snippet, updatedAt: Date.now() } };
      return note ? addActivity(next, "integrator", note, "done") : next;
    });

  const start = () => {
    if (!parsedDraft.ok) return;
    const snippet = draft.trim();
    save(snippet, `اسکریپت ربات از ${parsedDraft.host} را روی سایت آزمایشی محصول اجرا کردم.`);
    setEditingCode(false);
  };

  /* ---------- No snippet yet ---------- */
  if (!saved || editingCode) {
    return (
      <StepFrame step="widget" status={status}>
        <div className="flex items-start gap-4 rounded-2xl border border-fuchsia-400/20 bg-fuchsia-500/[0.05] p-5">
          <AgentAvatar persona={agent} size={52} status="ready" />
          <div className="text-sm leading-7 text-slate-300">
            <p className="font-bold text-white">سلام، من {agent.name} هستم.</p>
            کد ویجت ربات گفت‌وگو را اینجا بچسبان. دیگر لازم نیست آن را در یک فایل HTML بگذاری؛ من یک نسخه آزمایشی از سایت محصول
            می‌سازم و ربات را روی آن اجرا می‌کنم تا روی دسکتاپ و موبایل ببینی چطور کار می‌کند.
          </div>
        </div>

        <label className="mt-6 block">
          <span className="mb-2 flex items-center gap-2 text-sm font-semibold text-slate-200">
            <Code2 className="size-4 text-fuchsia-300" />
            کد ویجت
          </span>
          <textarea
            dir="ltr"
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={EXAMPLE}
            spellCheck={false}
            className="min-h-36 w-full rounded-2xl border border-white/10 bg-[#060a18] p-4 font-mono text-[13px] leading-6 text-fuchsia-100 outline-none placeholder:text-slate-600 focus:border-fuchsia-400/50"
          />
        </label>
        {draft.trim() && !parsedDraft.ok && parsedDraft.error && (
          <p className="mt-2 flex items-center gap-2 text-sm text-rose-300">
            <CircleX className="size-4" />
            {parsedDraft.error}
          </p>
        )}
        {parsedDraft.ok && (
          <p className="mt-2 flex items-center gap-2 text-sm text-emerald-300">
            <CircleCheck className="size-4" />
            اسکریپت از <span dir="ltr">{parsedDraft.host}</span> شناسایی شد · {fa(parsedDraft.attrs.length)} تنظیم
          </p>
        )}

        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-5">
          <p className="flex items-center gap-2 text-xs text-slate-400">
            <ShieldCheck className="size-4 text-emerald-300" />
            اسکریپت در یک محیط ایزوله اجرا می‌شود و به اطلاعات حساب تو دسترسی ندارد.
          </p>
          <div className="flex flex-wrap gap-2">
            {saved && (
              <button onClick={() => (setDraft(saved), setEditingCode(false))} className={btn.ghost}>
                انصراف
              </button>
            )}
            {!saved && onGoto && (
              <button onClick={() => onGoto("report")} className={btn.ghost}>
                ربات ندارم؛ رد شو
              </button>
            )}
            <button onClick={start} disabled={!parsedDraft.ok} className={btn.primary}>
              <Play className="size-4" />
              اجرای پیش‌نمایش
            </button>
          </div>
        </div>
      </StepFrame>
    );
  }

  return <Preview project={project} snippet={saved} onSave={(s) => save(s)} onEditCode={() => (setDraft(saved), setEditingCode(true))} onRemove={() => update((x) => ({ ...x, widget: undefined }))} />;
}

/* ---------- Preview ---------- */

type Check = "pending" | "ok" | "fail";

function Preview({
  project,
  snippet,
  onSave,
  onEditCode,
  onRemove,
}: {
  project: Project;
  snippet: string;
  onSave: (snippet: string) => void;
  onEditCode: () => void;
  onRemove: () => void;
}) {
  const [device, setDevice] = useState<"desktop" | "mobile">("desktop");
  const [dark, setDark] = useState(false);
  const [tall, setTall] = useState(false);
  const [run, setRun] = useState(0);

  // Settings edits are applied to the preview after a short pause, so typing doesn't reload the widget on every key.
  const [parsed, setParsedRaw] = useState<ParsedSnippet>(() => parseSnippet(snippet));
  const [touched, setTouched] = useState(false);
  const setParsed = (fn: (p: ParsedSnippet) => ParsedSnippet) => {
    setTouched(true);
    setParsedRaw(fn);
  };
  const [live, setLive] = useState(snippet);
  const liveParsed = useMemo(() => parseSnippet(live), [live]);
  useEffect(() => {
    if (!touched) return;
    const next = buildSnippet(parsed);
    if (!next || next === live) return;
    const t = setTimeout(() => {
      setLive(next);
      onSave(next);
    }, 700);
    return () => clearTimeout(t);
  }, [parsed]); // eslint-disable-line react-hooks/exhaustive-deps

  const site = useMemo<MockSite>(() => {
    const brand = project.catalog?.brand;
    const name = brand?.name || project.analysis?.productName || project.name;
    const summary = project.analysis?.summary ?? "";
    return {
      name,
      website: brand?.website ?? "",
      color: brand?.color || codeColorsOf(project)[0] || project.catalog?.content?.themeColor || getAttr(liveParsed, "theme") || "#6d4fc2",
      headline: project.catalog?.content?.cover.headline || summary.split(/[.!؟?]/)[0] || name,
      summary: summary.length > 230 ? `${summary.slice(0, 230)}…` : summary,
      features: confirmedFeatures(project).map((f) => ({ title: f.title, description: f.description })),
      logo: brand?.logo,
      dark,
    };
  }, [project, dark, liveParsed]);

  const doc = useMemo(() => previewDocument(live, site), [live, site]);
  const src = useMemo(() => previewUrl(doc), [doc]);
  const key = `${run}-${device}-${doc.length}-${dark}`;

  /* Diagnostics from the sandboxed page */
  const frame = useRef<HTMLIFrameElement>(null);
  const [script, setScript] = useState<Check>("pending");
  const [widget, setWidget] = useState<Check>("pending");
  const [issues, setIssues] = useState<string[]>([]);
  const host = liveParsed.host ?? "";

  useEffect(() => {
    setScript("pending");
    setWidget("pending");
    setIssues([]);
    const onMessage = (e: MessageEvent) => {
      if (e.source !== frame.current?.contentWindow || !e.data || e.data.__elitePreview !== 1) return;
      const ev = e.data as PreviewEvent;
      if (ev.type === "script-loaded" && host && ev.data.includes(host)) setScript("ok");
      else if (ev.type === "resource-error") {
        if (host && ev.data.includes(host)) setScript("fail");
        setIssues((l) => [...l, `فایل بارگذاری نشد: ${ev.data}`].slice(-30));
      } else if (ev.type === "widget") setWidget("ok");
      else if (ev.type === "network") setIssues((l) => [...l, `درخواست شبکه ناموفق: ${ev.data}`].slice(-30));
      else if (ev.type === "error" || ev.type === "console") setIssues((l) => [...l, ev.data].slice(-30));
    };
    window.addEventListener("message", onMessage);
    const t = setTimeout(() => setWidget((w) => (w === "pending" ? "fail" : w)), WIDGET_TIMEOUT);
    return () => {
      window.removeEventListener("message", onMessage);
      clearTimeout(t);
    };
  }, [key, host]);

  const position = getAttr(parsed, "position");
  const theme = getAttr(parsed, "theme");
  const others = parsed.attrs.filter(([k]) => !["position", "theme", "message", "defer", "async"].includes(k));
  const faqs = useMemo(() => {
    const m = project.manual;
    if (!m) return [];
    return [...m.overview.faq, ...Object.values(m.chapters).flatMap((c) => c.faq)].slice(0, 10);
  }, [project.manual]);

  const url = (site.website || `${site.name.replace(/\s+/g, "-")}.ir`).replace(/^https?:\/\//, "");

  return (
    <StepFrame
      step="widget"
      status="done"
      actions={
        <>
          <button onClick={onEditCode} className={btn.ghost}>
            <Code2 className="size-4" />
            ویرایش کد
          </button>
          <CopyButton text={live} label="کپی کد نهایی" primary />
        </>
      }
    >
      <div className={`grid gap-6 ${tall ? "" : "2xl:grid-cols-[minmax(0,1fr)_330px]"}`}>
        {/* Stage */}
        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-1 rounded-xl bg-white/[0.04] p-1">
              <Seg active={device === "desktop"} onClick={() => setDevice("desktop")} icon={<Monitor className="size-4" />} label="دسکتاپ" />
              <Seg active={device === "mobile"} onClick={() => setDevice("mobile")} icon={<Smartphone className="size-4" />} label="موبایل" />
            </div>
            <div className="flex gap-1">
              <IconBtn onClick={() => setDark((d) => !d)} title={dark ? "سایت روشن" : "سایت تیره"}>
                {dark ? <Sun className="size-4" /> : <Moon className="size-4" />}
              </IconBtn>
              <IconBtn onClick={() => setRun((r) => r + 1)} title="اجرای دوباره">
                <RotateCw className="size-4" />
              </IconBtn>
              <IconBtn onClick={() => setTall((v) => !v)} title={tall ? "کوچک‌تر" : "بزرگ‌تر"}>
                {tall ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
              </IconBtn>
            </div>
          </div>

          <div className="rounded-[28px] bg-[radial-gradient(circle_at_30%_20%,rgba(232,121,249,.14),transparent_55%),radial-gradient(circle_at_80%_90%,rgba(56,189,248,.12),transparent_50%)] p-4 ring-1 ring-white/10 sm:p-6">
            {device === "desktop" ? (
              <div className="overflow-hidden rounded-2xl bg-[#1b1f2e] shadow-2xl shadow-black/50 ring-1 ring-white/10">
                <div dir="ltr" className="flex items-center gap-3 border-b border-white/5 px-4 py-2.5">
                  <span className="flex gap-1.5">
                    <span className="size-3 rounded-full bg-[#ff5f57]" />
                    <span className="size-3 rounded-full bg-[#febc2e]" />
                    <span className="size-3 rounded-full bg-[#28c840]" />
                  </span>
                  <span className="mx-auto flex max-w-md flex-1 items-center justify-center gap-1.5 truncate rounded-lg bg-white/[0.06] px-3 py-1 text-xs text-slate-400">
                    <Lock className="size-3" />
                    {url}
                  </span>
                  <span className="w-12" />
                </div>
                <iframe
                  key={key}
                  ref={frame}
                  title="پیش‌نمایش ربات"
                  sandbox={PREVIEW_SANDBOX}
                  src={src}
                  className="block w-full bg-white"
                  style={{ height: tall ? "calc(100vh - 220px)" : 620 }}
                />
              </div>
            ) : (
              <div className="mx-auto w-[406px] max-w-full rounded-[52px] bg-[#0b0d14] p-3 shadow-2xl shadow-black/60 ring-1 ring-white/15">
                <div className="relative overflow-hidden rounded-[40px] bg-white">
                  <span className="absolute top-2 left-1/2 z-10 h-6 w-28 -translate-x-1/2 rounded-full bg-[#0b0d14]" />
                  <iframe
                    key={key}
                    ref={frame}
                    title="پیش‌نمایش ربات"
                    sandbox={PREVIEW_SANDBOX}
                    src={src}
                    className="block w-full"
                    style={{ height: tall ? "calc(100vh - 220px)" : 760 }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Status */}
          <div className="mt-4 grid gap-3 sm:grid-cols-3">
            <Status state={script} ok="اسکریپت دریافت شد" pending="در حال دریافت اسکریپت…" fail="اسکریپت دریافت نشد" />
            <Status state={widget} ok="ویجت روی صفحه ظاهر شد" pending="منتظر ظاهر شدن ویجت…" fail="ویجت هنوز ظاهر نشده" />
            <Status
              state={issues.length ? "fail" : script === "ok" ? "ok" : "pending"}
              ok="خطایی گزارش نشد"
              pending="بررسی خطاها…"
              fail={`${fa(issues.length)} هشدار از ویجت`}
              warn
            />
          </div>
          {widget === "ok" && (
            <p className="mt-3 flex items-start gap-2 rounded-2xl bg-sky-400/[0.06] px-4 py-3 text-xs leading-6 text-sky-100/85 ring-1 ring-sky-300/15">
              <Clock className="mt-1 size-3.5 shrink-0 text-sky-300" />
              <span>
                پنجره گفت‌وگو از سرور خود ربات بارگذاری می‌شود و در بعضی سرویس‌ها تا <b className="text-white">۳۰ تا ۴۰ ثانیه</b> طول می‌کشد. اگر بعد از
                زدن آیکون، صفحه سفید یا خاکستری ماند کمی صبر کن؛ اگر باز هم باز نشد، دکمه «اجرای دوباره» را بزن یا آدرس ربات را مستقیم در مرورگر باز کن تا
                ببینی سرویس ربات در دسترس است یا نه.
              </span>
            </p>
          )}
          {(widget === "fail" || script === "fail") && (
            <div className="mt-3 rounded-2xl border border-amber-400/25 bg-amber-500/[0.07] p-4 text-sm leading-7 text-amber-100">
              <p className="font-bold">چند دلیل رایج:</p>
              <ul className="mt-1 list-disc pr-5 text-amber-100/90">
                <li>شناسه ربات (bot) یا آدرس اسکریپت درست نیست؛ کد را دوباره از پنل ربات کپی کن.</li>
                <li>ربات فقط روی دامنه‌های ثبت‌شده در پنلش کار می‌کند؛ این پیش‌نمایش روی یک صفحه ایزوله اجرا می‌شود.</li>
                <li>اینترنت یا فیلترشکن دسترسی به <span dir="ltr">{host}</span> را بسته است.</li>
              </ul>
            </div>
          )}
          {issues.length > 0 && (
            <details className="mt-3 rounded-2xl bg-white/[0.03] p-4 text-sm">
              <summary className="cursor-pointer text-slate-300">جزئیات هشدارها</summary>
              <ul dir="ltr" className="mt-3 space-y-1 text-left font-mono text-xs text-slate-400">
                {issues.map((x, i) => (
                  <li key={i} className="break-all">
                    {x}
                  </li>
                ))}
              </ul>
            </details>
          )}
        </div>

        {/* Settings */}
        <aside className="space-y-5">
          <section className="rounded-2xl border border-white/10 bg-white/[0.02] p-5">
            <p className="text-sm font-bold text-white">تنظیمات ویجت</p>
            <p className="mt-1 text-xs text-slate-400">تغییرها همین‌جا روی پیش‌نمایش اعمال می‌شود و «کپی کد نهایی» نسخه جدید را می‌دهد.</p>

            {position !== undefined && (
              <Field label={KNOWN.position}>
                <div className="flex gap-1 rounded-xl bg-white/[0.04] p-1">
                  <Seg active={position === "right"} onClick={() => setParsed((p) => setAttr(p, "position", "right"))} label="راست" />
                  <Seg active={position === "left"} onClick={() => setParsed((p) => setAttr(p, "position", "left"))} label="چپ" />
                </div>
              </Field>
            )}
            {theme !== undefined && (
              <Field label={KNOWN.theme}>
                <div className="flex items-center gap-3">
                  <input
                    type="color"
                    value={/^#[0-9a-f]{6}$/i.test(theme) ? theme : "#6d4fc2"}
                    onChange={(e) => setParsed((p) => setAttr(p, "theme", e.target.value))}
                    className="size-10 cursor-pointer rounded-xl border-0 bg-transparent"
                  />
                  <input
                    dir="ltr"
                    value={theme}
                    onChange={(e) => setParsed((p) => setAttr(p, "theme", e.target.value))}
                    className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 font-mono text-sm text-white outline-none focus:border-fuchsia-400/50"
                  />
                </div>
              </Field>
            )}
            {getAttr(parsed, "message") !== undefined && (
              <Field label={KNOWN.message}>
                <textarea
                  value={getAttr(parsed, "message")}
                  onChange={(e) => setParsed((p) => setAttr(p, "message", e.target.value))}
                  className="min-h-24 w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 text-sm leading-7 text-white outline-none focus:border-fuchsia-400/50"
                />
              </Field>
            )}
            {others.map(([k, v]) => (
              <Field key={k} label={KNOWN[k] ?? k}>
                <input
                  dir="ltr"
                  value={v}
                  onChange={(e) => setParsed((p) => setAttr(p, k, e.target.value))}
                  className="w-full rounded-xl border border-white/10 bg-white/[0.04] px-3 py-2 font-mono text-sm text-white outline-none focus:border-fuchsia-400/50"
                />
              </Field>
            ))}
            <p dir="ltr" className="mt-4 truncate text-left font-mono text-[11px] text-slate-500" title={parsed.src}>
              {parsed.src}
            </p>
          </section>

          {faqs.length > 0 && (
            <section className="rounded-2xl border border-lime-400/15 bg-lime-500/[0.03] p-5">
              <p className="text-sm font-bold text-white">سؤال‌های آزمایشی از راهنمای پشتیبانی</p>
              <p className="mt-1 text-xs leading-6 text-slate-400">این سؤال‌ها را از ربات بپرس و جوابش را با راهنمای شیدا مقایسه کن.</p>
              <ul className="mt-3 space-y-2">
                {faqs.map((f) => (
                  <li key={f.q} className="flex items-start gap-2 rounded-xl bg-white/[0.03] px-3 py-2 text-[13px] leading-6 text-slate-200">
                    <span className="min-w-0 flex-1">{f.q}</span>
                    <CopyButton text={f.q} small />
                  </li>
                ))}
              </ul>
            </section>
          )}

          <section className="rounded-2xl bg-white/[0.02] p-4 text-xs leading-6 text-slate-400">
            <p className="flex items-center gap-2 font-semibold text-emerald-300">
              <ShieldCheck className="size-4" />
              اجرای امن
            </p>
            اسکریپت در یک صفحه ایزوله اجرا می‌شود؛ به حساب و اطلاعات Elite Core دسترسی ندارد. سایت پشت ربات فقط نمونه‌ای از سایت محصول است.
            <button onClick={onRemove} className="mt-3 flex items-center gap-1.5 text-slate-500 hover:text-rose-300">
              <Trash2 className="size-3.5" />
              حذف اسکریپت
            </button>
          </section>
        </aside>
      </div>
    </StepFrame>
  );
}

/* ---------- Small pieces ---------- */

function Seg({ active, onClick, icon, label }: { active: boolean; onClick: () => void; icon?: React.ReactNode; label: string }) {
  return (
    <button
      onClick={onClick}
      className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm transition ${
        active ? "bg-fuchsia-500/20 text-white ring-1 ring-fuchsia-400/40" : "text-slate-400 hover:text-white"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function IconBtn({ onClick, title, children }: { onClick: () => void; title: string; children: React.ReactNode }) {
  return (
    <button onClick={onClick} title={title} aria-label={title} className="grid size-9 place-items-center rounded-xl bg-white/[0.04] text-slate-300 hover:bg-white/[0.08] hover:text-white">
      {children}
    </button>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <span className="mb-1.5 block text-xs font-semibold text-slate-300">{label}</span>
      {children}
    </div>
  );
}

function Status({ state, ok, pending, fail, warn }: { state: Check; ok: string; pending: string; fail: string; warn?: boolean }) {
  const tone =
    state === "ok"
      ? "border-emerald-400/25 bg-emerald-500/[0.07] text-emerald-200"
      : state === "fail"
        ? warn
          ? "border-amber-400/25 bg-amber-500/[0.07] text-amber-200"
          : "border-rose-400/25 bg-rose-500/[0.07] text-rose-200"
        : "border-white/10 bg-white/[0.03] text-slate-300";
  return (
    <div className={`flex items-center gap-2 rounded-2xl border px-4 py-3 text-sm ${tone}`}>
      {state === "ok" ? (
        <CircleCheck className="size-4 shrink-0" />
      ) : state === "fail" ? (
        warn ? <AlertTriangle className="size-4 shrink-0" /> : <CircleX className="size-4 shrink-0" />
      ) : (
        <LoaderCircle className="size-4 shrink-0 animate-spin" />
      )}
      {state === "ok" ? ok : state === "fail" ? fail : pending}
    </div>
  );
}

function CopyButton({ text, label, primary, small }: { text: string; label?: string; primary?: boolean; small?: boolean }) {
  const [done, setDone] = useState(false);
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
      setDone(true);
      setTimeout(() => setDone(false), 1500);
    } catch {
      // clipboard blocked: nothing to do
    }
  };
  if (small) {
    return (
      <button onClick={() => void copy()} title="کپی" aria-label="کپی" className="mt-0.5 shrink-0 text-slate-500 hover:text-white">
        {done ? <Check className="size-4 text-emerald-300" /> : <Copy className="size-4" />}
      </button>
    );
  }
  return (
    <button onClick={() => void copy()} className={primary ? btn.primary : btn.ghost}>
      {done ? <Check className="size-4" /> : <Copy className="size-4" />}
      {done ? "کپی شد" : label}
    </button>
  );
}
