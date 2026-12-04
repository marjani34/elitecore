"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { ArrowLeft, ArrowRight, Check, CircleAlert, FlaskConical, LoaderCircle } from "lucide-react";
import { AGENT_BY_KEY, AGENT_BY_STEP, agentStatus } from "@/lib/agents";
import { api, errorText, type ModuleSummary } from "@/lib/api";
import { findModules, moduleCode, runParallel } from "@/lib/evidence";
import { catalogOf, codeColorsOf } from "@/lib/catalog";
import { findBrandColors } from "@/lib/brand-colors";
import { overviewRequest, writeChapter } from "@/lib/manual-run";
import { compressImage } from "@/lib/image";
import {
  activeCriteria,
  addActivity,
  confirmedFeatures,
  currentStep,
  fa,
  newId,
  reopenFrom,
  STEP_ORDER,
  CORE_STEPS,
  isOptionalStep,
  stepDone,
  stepIndex,
  stepMeta,
  stepUnlocked,
  hasOutput,
  statusFromVerdict,
  catalogPrompt,
  CATALOG_SLOTS,
  type CatalogSlot,
  type ManualChapter,
  type AgentKey,
  type ApprovableStep,
  type Criterion,
  type Feature,
  type Journey,
  type Project,
  type Source,
  type StepKey,
} from "@/lib/data";
import { computeMetrics } from "@/lib/metrics";
import type { ProjectUpdater, SaveState } from "@/lib/store";
import AgentTeamStrip from "../agents/AgentTeamStrip";
import CompactTeamBar from "../agents/CompactTeamBar";
import ActivityFeed from "../agents/ActivityFeed";
import { LockedStep, PrintContext, StepFrame, type StepProps } from "../steps/StepFrame";
import { canPrint, isPrintPart } from "../print/PrintSections";
import SourceStep from "../steps/SourceStep";
import FeaturesStep from "../steps/FeaturesStep";
import JourneysStep from "../steps/JourneysStep";
import CriteriaStep from "../steps/CriteriaStep";
import ApprovalStep from "../steps/ApprovalStep";
import ReportStep from "../steps/ReportStep";
import CatalogStep from "../steps/CatalogStep";
import ManualStep from "../steps/ManualStep";
import WidgetStep from "../steps/WidgetStep";
import CallStep from "../steps/CallStep";
import { parseSnippet } from "@/lib/widget";

type TaskResult = { apply: (p: Project) => Project; summary: string; demo?: boolean };
/** Lets a long task report what it is doing (replaces the rotating "working" lines). */
type Progress = (text: string) => void;
/** Lets a long task show partial results while it is still working (e.g. catalog pictures one by one). */
type Patch = (fn: (p: Project) => Project) => void;

/** Large documents: raw markdown above this is not kept after analysis (its compacted modules are). */
const KEEP_MARKDOWN_CHARS = 60_000;

const featurePayload = (f: Feature) => ({
  id: f.id,
  title: f.title,
  description: f.description,
  priority: f.priority,
  modules: f.modules ?? [],
});

/** What each agent does when it runs. Every task gets a snapshot of the project and returns a patch. */
const TASKS: Record<AgentKey, (p: Project, progress: Progress, patch: Patch) => Promise<TaskResult>> = {
  designer: (p, progress, patch) => designerTask(p, progress, patch),
  trainer: (p, progress) => trainerTask(p, progress),
  integrator: async (p) => {
    const parsed = parseSnippet(p.widget?.snippet ?? "");
    if (!parsed.ok) throw new Error(parsed.error || "اسکریپت معتبر نیست.");
    return { summary: `اسکریپت ربات از ${parsed.host} را روی سایت آزمایشی اجرا کردم.`, apply: (x) => x };
  },
  voice: async (p) => {
    // Step 10 – after a call: summary and the questions Sahar could not answer.
    const call = [...(p.calls ?? [])].reverse().find((c) => !c.summary);
    if (!call) return { summary: "همه تماس‌ها خلاصه دارند.", apply: (x) => x };
    const r = await api.callSummary({
      productName: p.name,
      turns: call.turns.map((t) => ({ role: t.role, text: t.text, unknown: t.unknown })),
    });
    const n = r.unanswered.length;
    return {
      demo: r.demo,
      summary: `خلاصه تماس را نوشتم.${n ? ` ${fa(n)} سؤال بود که جوابش را نداشتم؛ فهرستشان را زیر تماس گذاشتم.` : " به همه سؤال‌ها جواب دادم."}`,
      apply: (x) => ({
        ...x,
        calls: (x.calls ?? []).map((c) => (c.id === call.id ? { ...c, summary: r.summary, unanswered: r.unanswered } : c)),
      }),
    };
  },
  scout: async (p, progress) => {
    progress("در حال خواندن منبع و تقسیم آن به بخش‌ها…");
    const prep = await api.prepare({ gitUrl: p.source.gitUrl, markdown: p.source.markdown, markdownName: p.source.markdownName });
    const doc = prep.doc;

    // Large document: summarise every part in its own short request, a few at a time.
    let summaries: ModuleSummary[] = [];
    let failedParts = 0;
    if (doc && !doc.small && !prep.demo) {
      const total = doc.chunks.length;
      progress(`در حال خلاصه‌نویسی بخش‌ها: ۰ از ${fa(total)}`);
      const results = await runParallel(doc.chunks, 4, (chunk) => api.summarize(chunk), (n) =>
        progress(`در حال خلاصه‌نویسی بخش‌ها: ${fa(n)} از ${fa(total)}`),
      );
      failedParts = results.filter((r) => !r).length;
      if (failedParts === total) throw new Error("هیچ بخشی از سند خلاصه نشد. دوباره تلاش کن.");
      summaries = results.flatMap((r) => r?.modules ?? []);
    }

    progress("در حال نوشتن تحلیل نهایی…");
    const r = await api.finalize({
      repo: prep.repo,
      repoContext: prep.repoContext,
      doc: !doc
        ? null
        : doc.small
          ? { name: doc.name, small: true, text: doc.text }
          : { name: doc.name, small: false, digest: doc.digest, summaries },
    });

    const big = doc && !doc.small ? doc : null;
    // Brand colours, read from the full original text (the compacted code no longer has CSS classes).
    const colors = findBrandColors([p.source.markdown, prep.styleText, prep.repoContext]).map((c) => c.hex);
    return {
      demo: r.demo,
      summary:
        `تحلیل تمام شد: «${r.analysis.productName}»${prep.repo?.fileCount ? ` با ${fa(prep.repo.fileCount)} فایل` : ""}، ${fa(r.analysis.techStack.length)} فناوری و ${fa(r.analysis.modules.length)} بخش اصلی.` +
        (big
          ? ` سند ${fa(Math.round(big.chars / 1024))} کیلوبایتی را کامل خواندم: ${fa(big.modules.length)} ماژول${summaries.length ? ` و برای ${fa(summaries.length)} ماژول خلاصه نوشتم` : ""}.`
          : "") +
        (failedParts ? ` (${fa(failedParts)} بخش خلاصه نشد؛ اگر لازم شد دوباره تحلیل کن.)` : "") +
        " خلاصه را ببین و تأیید کن.",
      apply: (x) => ({
        ...x,
        name: r.analysis.productName || x.name,
        analysis: r.analysis,
        source: {
          ...x.source,
          context: r.context,
          colors,
          repo: prep.repo,
          analyzedAt: Date.now(),
          modules: big ? big.modules : undefined,
          markdownChars: doc?.chars ?? x.source.markdownChars,
          // Keep large raw markdown out of every save; its compacted modules are kept above.
          markdown: x.source.markdown.length > KEEP_MARKDOWN_CHARS ? "" : x.source.markdown,
        },
      }),
    };
  },

  feature: async (p) => {
    const r = await api.features({ analysis: p.analysis, context: p.source.context ?? "" });
    const items: Feature[] = r.features.map((f) => ({
      id: newId(),
      title: f.title,
      description: f.description,
      priority: f.priority,
      modules: f.modules ?? [],
      checked: false,
      origin: "ai",
    }));
    return {
      demo: r.demo,
      summary: `${fa(items.length)} ویژگی در محصول پیدا کردم (${fa(items.filter((f) => f.priority === "required").length)} ضروری). هر کدام را که درست است تیک بزن.`,
      apply: (x) => {
        const old = new Set(x.features.filter((f) => f.origin === "ai").map((f) => f.id));
        return {
          ...x,
          features: [...items, ...x.features.filter((f) => f.origin === "admin")],
          journeys: x.journeys.filter((j) => !old.has(j.featureId)),
          criteria: x.criteria.filter((c) => !old.has(c.featureId)),
        };
      },
    };
  },

  journey: async (p) => {
    const features = confirmedFeatures(p);
    const r = await api.journeys({ analysis: p.analysis, context: p.source.context ?? "", features: features.map(featurePayload) });
    const ids = new Set(features.map((f) => f.id));
    const items: Journey[] = r.journeys
      .filter((j) => ids.has(j.featureId))
      .map((j) => ({ id: newId(), featureId: j.featureId, title: j.title, steps: j.steps, checked: true, origin: "ai" }));
    return {
      demo: r.demo,
      summary: `${fa(items.length)} سفر کاربر برای ${fa(features.length)} ویژگی طراحی کردم. بررسی کن و تأیید کن.`,
      apply: (x) => ({ ...x, journeys: [...items, ...x.journeys.filter((j) => j.origin === "admin")] }),
    };
  },

  criteria: async (p) => {
    const features = confirmedFeatures(p);
    const ids = new Set(features.map((f) => f.id));
    const journeys = p.journeys.filter((j) => j.checked && ids.has(j.featureId));
    const r = await api.criteria({
      analysis: p.analysis,
      context: p.source.context ?? "",
      features: features.map(featurePayload),
      journeys: journeys.map((j) => ({ featureId: j.featureId, title: j.title, steps: j.steps })),
    });
    const items: Criterion[] = r.criteria
      .filter((c) => ids.has(c.featureId))
      .map((c) => ({ id: newId(), featureId: c.featureId, text: c.text, priority: c.priority, origin: "ai", status: "pending" }));
    return {
      demo: r.demo,
      summary: `${fa(items.length)} معیار پذیرش نوشتم (${fa(items.filter((c) => c.priority === "required").length)} ضروری). می‌توانی اضافه یا حذف کنی.`,
      apply: (x) => ({ ...x, criteria: [...items, ...x.criteria.filter((c) => c.origin === "admin")] }),
    };
  },

  qa: async (p, progress) => {
    const features = confirmedFeatures(p);
    const byFeature = new Map(features.map((f) => [f.id, f]));
    const criteria = activeCriteria(p);
    const modules = p.source.modules ?? [];

    // One short request per feature, each with only that feature's code.
    const groups = features
      .map((f) => ({ feature: f, items: criteria.filter((c) => c.featureId === f.id) }))
      .filter((g) => g.items.length);
    progress(`در حال بررسی معیارهای ${fa(groups.length)} ویژگی…`);
    const results = await runParallel(
      groups,
      4,
      async ({ feature, items }) => {
        const picked = modules.length ? findModules(modules, feature.modules ?? [], feature.title) : [];
        return api.review({
          analysis: p.analysis,
          context: picked.length ? "" : (p.source.context ?? ""),
          markdown: picked.length ? undefined : p.source.markdown || undefined,
          feature: feature.title,
          sourceCode: picked.length ? moduleCode(picked) : undefined,
          criteria: items.map((c) => ({
            id: c.id,
            text: c.text,
            feature: byFeature.get(c.featureId)?.title ?? "",
            modules: byFeature.get(c.featureId)?.modules ?? [],
          })),
        });
      },
      (n) => progress(`در حال بررسی معیارها: ${fa(n)} از ${fa(groups.length)} ویژگی`),
    );
    const reviews = results.flatMap((r) => r?.reviews ?? []);
    const failed = results.filter((r) => !r).length;
    if (!reviews.length && failed) throw new Error("بررسی معیارها انجام نشد. دوباره تلاش کن.");

    const byId = new Map(reviews.map((v) => [v.id, v]));
    const pass = reviews.filter((v) => v.verdict === "likely-pass").length;
    const fail = reviews.filter((v) => v.verdict === "likely-fail").length;
    const unsure = reviews.length - pass - fail;
    return {
      demo: results.some((r) => r?.demo),
      summary:
        `${fa(reviews.length)} معیار را با کد مقایسه کردم: ${fa(pass)} را «پذیرفته» و ${fa(fail)} را «رد» علامت زدم` +
        (unsure ? ` و ${fa(unsure)} مورد را برای بررسی دستی خودت گذاشتم` : "") +
        (failed ? ` (بررسی ${fa(failed)} ویژگی انجام نشد؛ می‌توانی دوباره بررسی کنی.)` : "") +
        ". هر کدام را که قبول نداری تغییر بده؛ تصمیم نهایی با توست.",
      apply: (x) => ({
        ...x,
        criteria: x.criteria.map((c) => {
          const v = byId.get(c.id);
          if (!v) return c;
          // Pre-select Behrad's suggestion, but never overwrite a decision the admin made.
          const keepAdmin = c.status !== "pending" && c.decidedBy !== "ai";
          return {
            ...c,
            aiVerdict: v.verdict,
            aiReason: v.reason,
            ...(keepAdmin ? {} : { status: statusFromVerdict(v.verdict), decidedBy: "ai" as const }),
          };
        }),
      }),
    };
  },

  reporter: async (p) => {
    const m = computeMetrics(p);
    const r = await api.report({
      metrics: {
        productName: p.name,
        readiness: m.readiness,
        completion: m.completion,
        features: m.features,
        journeys: m.journeys,
        required: m.required,
        optional: m.optional,
      },
      features: m.perFeature.map((row) => ({ title: row.feature.title, priority: row.feature.priority, passed: row.passed, failed: row.failed, skipped: row.skipped, total: row.total })),
      criteria: activeCriteria(p)
        .filter((c) => c.status !== "passed")
        .map((c) => ({ text: c.text, priority: c.priority, status: c.status })),
    });
    return {
      demo: r.demo,
      summary: `گزارش نهایی آماده است: آمادگی تحویل ٪${fa(m.readiness)}.`,
      apply: (x) => ({ ...x, report: { summary: r.summary, recommendation: r.recommendation, risks: r.risks, generatedAt: Date.now() } }),
    };
  },
};

/** Step 7 – Negar: catalog text first (shown at once), then the four pictures one by one. */
async function designerTask(p: Project, progress: Progress, patch: Patch): Promise<TaskResult> {
  const current = catalogOf(p);
  const brand = current.brand;
  const m = computeMetrics(p);
  const ids = new Set(confirmedFeatures(p).map((f) => f.id));
  const titles = new Map(p.features.map((f) => [f.id, f.title]));

  progress("در حال نوشتن متن کاتالوگ…");
  const r = await api.catalog({
    analysis: p.analysis,
    // No colour chosen → the main colour of the product's own code (Negar only picks one when the code has none).
    brand: { name: brand.name, latinName: brand.latinName, website: brand.website, color: brand.color || codeColorsOf(p)[0] || "", notes: brand.notes },
    codeColors: codeColorsOf(p),
    features: m.perFeature.map((row) => ({
      title: row.feature.title,
      description: row.feature.description,
      priority: row.feature.priority,
      passed: row.passed,
      total: row.total,
    })),
    journeys: p.journeys
      .filter((j) => j.checked && ids.has(j.featureId))
      .map((j) => ({ feature: titles.get(j.featureId) ?? "", title: j.title, steps: j.steps })),
  });
  const content = r.catalog;
  patch((x) => {
    const c = catalogOf(x);
    return {
      ...x,
      // brand.color stays the admin's own choice (empty = follow the code's colour), so a guess is never frozen in.
      catalog: { ...c, content, images: {}, imageNote: undefined, generatedAt: Date.now() },
    };
  });

  if (r.demo) {
    return { demo: true, summary: "متن کاتالوگ آماده شد (حالت نمایشی، بدون تصویر). برای هر صفحه می‌توانی تصویر خودت را آپلود کنی.", apply: (x) => x };
  }

  let made = 0;
  let unavailable = false;
  progress(`در حال ساخت تصویرها: ۰ از ${fa(CATALOG_SLOTS.length)}`);
  const results = await runParallel(
    CATALOG_SLOTS,
    2,
    async (slot: CatalogSlot) => {
      if (unavailable) return false;
      const img = await api.catalogImage(catalogPrompt(content, slot));
      if (!img.image) {
        unavailable = true;
        return false;
      }
      const small = await compressImage(img.image, 1200, 0.76);
      patch((x) => (x.catalog ? { ...x, catalog: { ...x.catalog, images: { ...x.catalog.images, [slot]: small } } } : x));
      made++;
      return true;
    },
    (n) => progress(`در حال ساخت تصویرها: ${fa(n)} از ${fa(CATALOG_SLOTS.length)}`),
  );
  const failed = results.filter((v) => v === null).length;
  const note = unavailable
    ? "کلید فعلی به مدل ساخت تصویر دسترسی ندارد؛ برای هر صفحه می‌توانی تصویر خودت را آپلود کنی."
    : failed
      ? `${fa(failed)} تصویر ساخته نشد؛ روی «تصویر جدید» همان صفحه بزن.`
      : undefined;
  return {
    summary: `کاتالوگ چهارصفحه‌ای «${brand.name}» آماده شد${made ? ` با ${fa(made)} تصویر` : ""}. پیش‌نمایش را ببین؛ متن‌ها را می‌توانی ویرایش کنی و PDF بگیری.${note ? ` ${note}` : ""}`,
    apply: (x) => (x.catalog ? { ...x, catalog: { ...x.catalog, imageNote: note } } : x),
  };
}

/** Step 8 – Shida: general chapters, then one chapter per confirmed feature. */
async function trainerTask(p: Project, progress: Progress): Promise<TaskResult> {
  const features = confirmedFeatures(p);
  progress("در حال نوشتن معرفی محصول و پرسش‌های عمومی…");
  const ov = await overviewRequest(p);

  progress(`در حال نوشتن فصل ویژگی‌ها: ۰ از ${fa(features.length)}`);
  const results = await runParallel(features, 3, (f) => writeChapter(p, f), (n) =>
    progress(`در حال نوشتن فصل ویژگی‌ها: ${fa(n)} از ${fa(features.length)}`),
  );
  const chapters: Record<string, ManualChapter> = {};
  const missing: string[] = [];
  results.forEach((r, i) => (r ? (chapters[features[i].id] = r.chapter) : missing.push(features[i].id)));
  if (features.length && !Object.keys(chapters).length) throw new Error("هیچ فصلی نوشته نشد. دوباره تلاش کن.");

  const faqCount = ov.overview.faq.length + Object.values(chapters).reduce((s, c) => s + c.faq.length, 0);
  return {
    demo: ov.demo || results.some((r) => r?.demo),
    summary:
      `راهنمای پشتیبانی آماده شد: معرفی محصول، ${fa(Object.keys(chapters).length)} فصل ویژگی، ${fa(faqCount)} پرسش و پاسخ، عیب‌یابی و پاسخ‌های آماده.` +
      (missing.length ? ` فصل ${fa(missing.length)} ویژگی نوشته نشد؛ «تکمیل فصل‌های ناقص» را بزن.` : ""),
    apply: (x) => ({ ...x, manual: { overview: ov.overview, chapters, missing, generatedAt: Date.now() } }),
  };
}

const APPROVE_TEXT: Record<ApprovableStep, string> = {
  source: "تحلیل محصول را تأیید کردم.",
  features: "ویژگی‌ها را تأیید کردم.",
  journeys: "سفرهای کاربر را تأیید کردم.",
  criteria: "فهرست معیارهای پذیرش را نهایی کردم.",
  approval: "بررسی معیارهای پذیرش را تأیید کردم.",
};

export default function Workspace({
  project,
  update,
  saveState = "idle",
  onRetrySave,
}: {
  project: Project;
  update: ProjectUpdater;
  saveState?: SaveState;
  onRetrySave?: () => void;
}) {
  const [step, setStep] = useState<StepKey>(() => currentStep(project));
  const [running, setRunning] = useState<AgentKey | null>(null);
  const [liveLine, setLiveLine] = useState("");
  const timer = useRef<ReturnType<typeof setInterval> | null>(null);

  // Show the slim pinned team bar once the full team strip has scrolled out of view.
  const stripRef = useRef<HTMLDivElement>(null);
  const stepTopRef = useRef<HTMLDivElement>(null);
  const [pinned, setPinned] = useState(false);
  useEffect(() => {
    const el = stripRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([entry]) => setPinned(!entry.isIntersecting), { rootMargin: "-64px 0px 0px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, []);

  const selectFromBar = (s: StepKey) => {
    setStep(s);
    const top = stepTopRef.current?.getBoundingClientRect().top;
    if (top !== undefined) window.scrollTo({ top: window.scrollY + top - 96, behavior: "smooth" });
  };

  useEffect(() => () => {
    if (timer.current) clearInterval(timer.current);
  }, []);

  async function run(key: AgentKey, snapshot: Project) {
    if (running) return;
    const agent = AGENT_BY_KEY[key];
    setRunning(key);
    let i = 0;
    setLiveLine(agent.working[0]);
    timer.current = setInterval(() => {
      i = (i + 1) % agent.working.length;
      setLiveLine(agent.working[i]);
    }, 1800);
    update((x) => addActivity(x, key, agent.startLine, "info"));

    try {
      const progress: Progress = (text) => {
        if (timer.current) clearInterval(timer.current);
        timer.current = null;
        setLiveLine(text);
      };
      const r = await TASKS[key](snapshot, progress, (fn) => update(fn));
      update((x) => addActivity({ ...r.apply(x), demo: r.demo ?? x.demo }, key, r.summary, "done"));
    } catch (e) {
      update((x) => addActivity(x, key, `نتوانستم کار را تمام کنم: ${errorText(e)}`, "error"));
    } finally {
      if (timer.current) clearInterval(timer.current);
      timer.current = null;
      setRunning(null);
      setLiveLine("");
    }
  }

  const analyze = (src: Pick<Source, "gitUrl" | "markdown" | "markdownName">) => {
    const next: Project = { ...project, source: { ...project.source, ...src } };
    update(() => next);
    void run("scout", next);
  };

  const approve = (key: ApprovableStep) => {
    const next = addActivity({ ...project, approved: { ...project.approved, [key]: true } }, "admin", APPROVE_TEXT[key], "admin");
    update(() => next);
    const nextStep = STEP_ORDER[stepIndex(key) + 1];
    setStep(nextStep);
    if (!hasOutput(next, nextStep) || nextStep === "report") void run(AGENT_BY_STEP[nextStep].key, next);
  };

  const reopen = (key: ApprovableStep) => {
    update((p) => addActivity(reopenFrom(p, key), "admin", `مرحله «${stepMeta(key).title}» را برای ویرایش باز کردم.`, "admin"));
    setStep(key);
  };

  const agent = AGENT_BY_STEP[step];
  const props: StepProps = {
    project,
    update,
    status: agentStatus(project, agent, running),
    running: running === agent.key,
    busy: !!running,
    liveLine,
    onRun: () => void run(agent.key, project),
    onApprove: () => step !== "report" && !isOptionalStep(step) && approve(step as ApprovableStep),
    onReopen: () => step !== "report" && !isOptionalStep(step) && reopen(step as ApprovableStep),
    onGoto: (s: StepKey) => selectFromBar(s),
  };

  const doneCount = CORE_STEPS.filter((s) => stepDone(project, s)).length;

  return (
    <div className="mx-auto max-w-[1500px] px-4 py-6 sm:px-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <Link href="/projects" className="grid size-9 place-items-center rounded-lg bg-white/5 text-slate-300 hover:bg-white/10 hover:text-white" aria-label="بازگشت">
            <ArrowRight className="size-4" />
          </Link>
          <div>
            <h1 className="text-2xl font-black text-white">{project.name}</h1>
            <p dir="ltr" className="text-right text-xs text-slate-400">
              {project.source.repo?.fullName ?? project.source.gitUrl ?? ""}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-4">
          <SaveBadge state={saveState} onRetry={onRetrySave} />
          {project.demo && (
            <span className="flex items-center gap-1.5 rounded-full bg-amber-500/10 px-3 py-1 text-xs text-amber-200 ring-1 ring-amber-400/30" title="OPENAI_API_KEY روی سرور تنظیم نشده است">
              <FlaskConical className="size-3.5" />
              حالت نمایشی
            </span>
          )}
          <div className="w-44">
            <div className="flex justify-between text-xs">
              <span className="text-slate-400">مراحل اصلی</span>
              <span className="font-bold text-white">
                {fa(doneCount)}/{fa(CORE_STEPS.length)}
              </span>
            </div>
            <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-gradient-to-l from-violet-400 to-emerald-400 transition-all" style={{ width: `${(doneCount / CORE_STEPS.length) * 100}%` }} />
            </div>
          </div>
        </div>
      </div>

      <div ref={stripRef}>
        <AgentTeamStrip project={project} running={running} liveLine={liveLine} selected={step} onSelect={setStep} />
      </div>
      <CompactTeamBar
        project={project}
        running={running}
        liveLine={liveLine}
        selected={step}
        visible={pinned}
        onSelect={selectFromBar}
      />
      <div ref={stepTopRef} />

      <div className="mt-2 grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px]">
        <PrintContext.Provider value={{ projectId: project.id, canPrint: (s) => isPrintPart(s) && canPrint(project, s) }}>
        <div className="min-w-0">
          {!stepUnlocked(project, step) ? (
            <StepFrame step={step} status="locked">
              <LockedStep step={step} />
            </StepFrame>
          ) : step === "source" ? (
            <SourceStep {...props} onAnalyze={analyze} />
          ) : step === "features" ? (
            <FeaturesStep {...props} />
          ) : step === "journeys" ? (
            <JourneysStep {...props} />
          ) : step === "criteria" ? (
            <CriteriaStep {...props} />
          ) : step === "approval" ? (
            <ApprovalStep {...props} />
          ) : step === "report" ? (
            <ReportStep {...props} />
          ) : step === "catalog" ? (
            <CatalogStep {...props} />
          ) : step === "manual" ? (
            <ManualStep {...props} />
          ) : step === "widget" ? (
            <WidgetStep {...props} />
          ) : (
            <CallStep {...props} />
          )}
          <StepNav project={project} step={step} onGo={selectFromBar} />
        </div>
        </PrintContext.Provider>

        <div className="xl:sticky xl:top-20 xl:h-[calc(100vh-6rem)]">
          <div className="h-[460px] xl:h-full">
            <ActivityFeed activity={project.activity} running={running} liveLine={liveLine} />
          </div>
        </div>
      </div>
    </div>
  );
}

/** Back / next under every step. Optional steps (catalog, manual) can be skipped. */
function StepNav({ project, step, onGo }: { project: Project; step: StepKey; onGo: (s: StepKey) => void }) {
  const i = STEP_ORDER.indexOf(step);
  const prev = STEP_ORDER[i - 1];
  const next = STEP_ORDER[i + 1];
  const skipping = isOptionalStep(step) && !stepDone(project, step);
  const nextOpen = next ? stepUnlocked(project, next) : false;
  return (
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      {prev ? (
        <button onClick={() => onGo(prev)} className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-4 py-2.5 text-sm text-slate-300 hover:bg-white/[0.08] hover:text-white">
          <ArrowRight className="size-4" />
          مرحله قبل: {stepMeta(prev).title}
        </button>
      ) : (
        <span />
      )}
      {next ? (
        <button
          onClick={() => onGo(next)}
          disabled={!nextOpen}
          title={nextOpen ? undefined : "اول این مرحله را تمام کن"}
          className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-4 py-2.5 text-sm text-slate-300 hover:bg-white/[0.08] hover:text-white disabled:cursor-not-allowed disabled:opacity-40"
        >
          {skipping ? "رد شدن از این مرحله" : "مرحله بعد"}: {stepMeta(next).title}
          {isOptionalStep(next) && <span className="text-xs text-slate-500">(اختیاری)</span>}
          <ArrowLeft className="size-4" />
        </button>
      ) : (
        skipping && (
          <button onClick={() => onGo("report")} className="flex items-center gap-2 rounded-xl bg-white/[0.04] px-4 py-2.5 text-sm text-slate-300 hover:bg-white/[0.08] hover:text-white">
            رد شدن و بازگشت به گزارش نهایی
            <ArrowLeft className="size-4" />
          </button>
        )
      )}
    </div>
  );
}

function SaveBadge({ state, onRetry }: { state: SaveState; onRetry?: () => void }) {
  if (state === "idle") return null;
  if (state === "error") {
    return (
      <button onClick={onRetry} className="flex items-center gap-1.5 rounded-full bg-rose-500/10 px-3 py-1 text-xs text-rose-200 ring-1 ring-rose-400/30">
        <CircleAlert className="size-3.5" />
        ذخیره نشد · تلاش دوباره
      </button>
    );
  }
  return (
    <span className="flex items-center gap-1.5 text-xs text-slate-400">
      {state === "saving" ? <LoaderCircle className="size-3.5 animate-spin" /> : <Check className="size-3.5 text-emerald-400" />}
      {state === "saving" ? "در حال ذخیره…" : "ذخیره شد"}
    </span>
  );
}
