"use client";

import { useMemo, useState } from "react";
import { BookOpenText, Download, FileText, FileType2, LoaderCircle, RefreshCw, Sparkles } from "lucide-react";
import { AGENT_BY_STEP } from "@/lib/agents";
import { errorText } from "@/lib/api";
import { addActivity, confirmedFeatures, fa } from "@/lib/data";
import { toDocx } from "@/lib/docx";
import { runParallel } from "@/lib/evidence";
import { buildManual, manualTitle, toMarkdown } from "@/lib/manual-doc";
import { writeChapter } from "@/lib/manual-run";
import AgentAvatar from "../agents/AgentAvatar";
import ManualDocument, { saveFile } from "../manual/ManualDocument";
import { btn } from "../ui";
import { AgentWorking, StepFrame, type StepProps } from "./StepFrame";

const CONTENTS = [
  "معرفی محصول (PRD): مسئله، اهداف، مخاطبان، نقش‌ها و دامنه نسخه",
  "شروع به کار و راهنمای قدم‌به‌قدم هر ویژگی",
  "قوانین، محدودیت‌ها و مشکلات شناخته‌شده",
  "پرسش‌های متداول کاربران با پاسخ کامل",
  "جدول عیب‌یابی و قوانین ارجاع به تیم‌ها",
  "سفرهای کاربر، معیارهای پذیرش، پاسخ‌های آماده و واژه‌نامه",
];

export default function ManualStep({ project, update, status, running, busy, liveLine, onRun, onGoto }: StepProps) {
  const agent = AGENT_BY_STEP.manual;
  const manual = project.manual;
  const blocks = useMemo(() => buildManual(project), [project]);
  const [filling, setFilling] = useState("");
  const [error, setError] = useState("");

  const fileName = `راهنمای پشتیبانی ${manualTitle(project)}`.replace(/[\\/:*?"<>|]/g, "");

  async function fillMissing() {
    if (!manual) return;
    const features = confirmedFeatures(project).filter((f) => !manual.chapters[f.id]);
    if (!features.length) return;
    setError("");
    setFilling(`در حال نوشتن ${fa(features.length)} فصل…`);
    try {
      const results = await runParallel(features, 3, (f) => writeChapter(project, f), (n) =>
        setFilling(`در حال نوشتن فصل‌ها: ${fa(n)} از ${fa(features.length)}`),
      );
      const done = results.filter(Boolean).length;
      update((x) => {
        if (!x.manual) return x;
        const chapters = { ...x.manual.chapters };
        results.forEach((r, i) => r && (chapters[features[i].id] = r.chapter));
        const missing = confirmedFeatures(x).filter((f) => !chapters[f.id]).map((f) => f.id);
        return addActivity({ ...x, manual: { ...x.manual, chapters, missing } }, "trainer", `${fa(done)} فصل ناقص راهنما را کامل کردم.`, "done");
      });
      if (done < features.length) setError(`${fa(features.length - done)} فصل هنوز نوشته نشد؛ دوباره تلاش کن.`);
    } catch (e) {
      setError(errorText(e));
    } finally {
      setFilling("");
    }
  }

  if (running && !manual) {
    return (
      <StepFrame step="manual" status={status}>
        <AgentWorking step="manual" liveLine={liveLine} />
      </StepFrame>
    );
  }

  if (!manual) {
    return (
      <StepFrame step="manual" status={status}>
        <div className="flex items-start gap-4 rounded-2xl border border-lime-400/20 bg-lime-500/[0.05] p-5">
          <AgentAvatar persona={agent} size={52} status="ready" />
          <div className="text-sm leading-7 text-slate-300">
            <p className="font-bold text-white">سلام، من {agent.name} هستم.</p>
            همه چیزهایی که درباره این محصول می‌دانیم (تحلیل کد، ویژگی‌ها، سفرهای کاربر، معیارها و نتیجه بررسی) را به یک راهنمای آموزشی
            کامل برای تیم پشتیبانی تبدیل می‌کنم؛ طوری که پشتیبان بتواند به هر سؤال کاربر جواب بدهد.
          </div>
        </div>
        <ul className="mt-5 grid gap-2 sm:grid-cols-2">
          {CONTENTS.map((c) => (
            <li key={c} className="flex items-start gap-2 rounded-xl bg-white/[0.03] px-3 py-2.5 text-sm text-slate-300">
              <BookOpenText className="mt-1 size-4 shrink-0 text-lime-300" />
              {c}
            </li>
          ))}
        </ul>
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-5">
          <p className="text-xs text-slate-400">
            برای هر ویژگی یک فصل جدا با کد همان بخش نوشته می‌شود ({fa(confirmedFeatures(project).length)} فصل)؛ چند دقیقه طول می‌کشد.
          </p>
          <div className="flex flex-wrap gap-2">
            {onGoto && (
              <button onClick={() => onGoto("widget")} className={btn.ghost}>
                راهنما نمی‌خواهم؛ رد شو
              </button>
            )}
            <button onClick={onRun} disabled={busy} className={btn.primary}>
              <Sparkles className="size-4" />
              نوشتن راهنما با {agent.name}
            </button>
          </div>
        </div>
      </StepFrame>
    );
  }

  const chapters = Object.values(manual.chapters);
  const faq = manual.overview.faq.length + chapters.reduce((s, c) => s + c.faq.length, 0);
  const trouble = chapters.reduce((s, c) => s + c.troubleshooting.length, 0);
  const missing = confirmedFeatures(project).filter((f) => !manual.chapters[f.id]).length;

  return (
    <StepFrame
      step="manual"
      status={status}
      actions={
        <>
          <button onClick={onRun} disabled={busy || !!filling} className={btn.ghost}>
            <RefreshCw className="size-4" />
            نوشتن دوباره
          </button>
          <button onClick={() => saveFile(toMarkdown(blocks), `${fileName}.md`, "text/markdown;charset=utf-8")} className={btn.ghost}>
            <FileText className="size-4" />
            Markdown
          </button>
          <button onClick={() => window.open(`/projects/${project.id}/print?part=manual&print=1`, "_blank")} className={btn.ghost}>
            <FileType2 className="size-4" />
            PDF
          </button>
          <button
            onClick={() =>
              saveFile(toDocx(blocks, fileName), `${fileName}.docx`, "application/vnd.openxmlformats-officedocument.wordprocessingml.document")
            }
            className={btn.primary}
          >
            <Download className="size-4" />
            دانلود Word
          </button>
        </>
      }
    >
      {running && (
        <div className="mb-5 flex items-center gap-3 rounded-2xl border border-lime-400/25 bg-lime-500/[0.06] px-4 py-3 text-sm text-lime-100">
          <LoaderCircle className="size-4 animate-spin" />
          {liveLine || `${agent.name} مشغول کار است…`}
        </div>
      )}

      <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {[
          ["فصل ویژگی", chapters.length],
          ["پرسش و پاسخ", faq],
          ["مورد عیب‌یابی", trouble],
          ["پاسخ آماده", manual.overview.templates.length],
        ].map(([label, value]) => (
          <div key={label} className="rounded-2xl bg-white/[0.03] px-4 py-3">
            <p className="text-2xl font-black text-white">{fa(value as number)}</p>
            <p className="text-xs text-slate-400">{label}</p>
          </div>
        ))}
      </div>

      {missing > 0 && (
        <div className="mb-5 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/25 bg-amber-500/[0.07] px-4 py-3 text-sm text-amber-100">
          <span>{filling || `فصل ${fa(missing)} ویژگی نوشته نشد (معمولاً به‌خاطر قطعی موقت ارتباط).`}</span>
          <button onClick={() => void fillMissing()} disabled={!!filling || running} className={btn.ghost}>
            {filling ? <LoaderCircle className="size-4 animate-spin" /> : <RefreshCw className="size-4" />}
            تکمیل فصل‌های ناقص
          </button>
        </div>
      )}
      {error && <p className="mb-5 rounded-2xl border border-rose-400/25 bg-rose-500/[0.07] px-4 py-3 text-sm text-rose-100">{error}</p>}

      <p className="mb-3 text-xs text-slate-500">
        «(نیاز به تأیید)» یعنی آن مورد در اطلاعات محصول نبود؛ در فایل Word تکمیلش کن. برای تغییر متن، Word را دانلود و ویرایش کن.
      </p>
      <div className="rounded-3xl bg-white p-6 shadow-2xl sm:p-10">
        <ManualDocument blocks={blocks} />
      </div>
    </StepFrame>
  );
}
