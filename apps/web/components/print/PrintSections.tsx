"use client";

import { AGENT_BY_STEP } from "@/lib/agents";
import {
  activeCriteria,
  confirmedFeatures,
  fa,
  hasOutput,
  pct,
  stepIndex,
  stepMeta,
  type AcStatus,
  type AiVerdict,
  type Criterion,
  type Feature,
  type Priority,
  type Project,
  type StepKey,
} from "@/lib/data";
import { computeMetrics, type Tally } from "@/lib/metrics";
import { buildManual } from "@/lib/manual-doc";
import ManualDocument from "../manual/ManualDocument";

/* ---------- Which parts can be printed ---------- */

export type PrintPart = "source" | "features" | "journeys" | "criteria" | "approval" | "report" | "manual";
export const PRINT_PARTS: PrintPart[] = ["source", "features", "journeys", "criteria", "approval", "report", "manual"];
/** The full handover pack: the six core steps (the manual can be added). */
export const PACK_PARTS: PrintPart[] = ["source", "features", "journeys", "criteria", "approval", "report"];

export const isPrintPart = (s: string): s is PrintPart => (PRINT_PARTS as string[]).includes(s);
export const canPrint = (p: Project, part: PrintPart) => hasOutput(p, part as StepKey);

export const PART_TITLE: Record<PrintPart, string> = {
  source: "تحلیل محصول",
  features: "ویژگی‌های محصول",
  journeys: "سفرهای کاربر",
  criteria: "معیارهای پذیرش",
  approval: "نتیجه بررسی معیارها",
  report: "گزارش آمادگی تحویل",
  manual: "راهنمای پشتیبانی",
};

/* ---------- Labels ---------- */

const PRIORITY: Record<Priority, string> = { required: "ضروری", optional: "اختیاری" };
const STATUS: Record<AcStatus, string> = { passed: "✓ پذیرفته", failed: "✗ رد", skipped: "– صرف‌نظر", pending: "… در انتظار" };
const VERDICT: Record<AiVerdict, string> = { "likely-pass": "✓ احتمالاً پذیرفته", "likely-fail": "✗ احتمالاً رد", unknown: "؟ نامشخص" };
const VERDICT_CLS: Record<AiVerdict, AcStatus> = { "likely-pass": "passed", "likely-fail": "failed", unknown: "pending" };

const dateFa = (t = Date.now()) => new Date(t).toLocaleDateString("fa-IR", { year: "numeric", month: "long", day: "numeric" });

function Mark({ status }: { status: AcStatus }) {
  return <span className={`pd-mark ${status}`}>{STATUS[status]}</span>;
}
function Chip({ value }: { value: Priority }) {
  return <span className={`pd-chip ${value === "required" ? "req" : ""}`}>{PRIORITY[value]}</span>;
}
function Stats({ items }: { items: [string, string][] }) {
  return (
    <div className="pd-stats">
      {items.map(([label, value]) => (
        <div key={label} className="pd-stat">
          <b>{value}</b>
          <span>{label}</span>
        </div>
      ))}
    </div>
  );
}

/** Section header: step number + agent, title, product and date. */
function Head({ part, p, sub }: { part: PrintPart; p: Project; sub?: string }) {
  const agent = AGENT_BY_STEP[part as StepKey];
  return (
    <header className="pd-head">
      <p className="pd-eyebrow">
        مرحله {fa(stepIndex(part as StepKey) + 1)} · {stepMeta(part as StepKey).title} · تهیه‌شده توسط {agent.name}، {agent.role}
      </p>
      <h1 className="pd-title">{PART_TITLE[part]}</h1>
      <p className="pd-meta">
        محصول: <b>{p.name}</b> · تاریخ: {dateFa()}
        {sub ? ` · ${sub}` : ""}
      </p>
    </header>
  );
}

/** Features in order, each with its own items (journeys, criteria…). */
function byFeature<T extends { featureId: string }>(p: Project, items: T[]) {
  return confirmedFeatures(p)
    .map((f) => ({ feature: f, items: items.filter((x) => x.featureId === f.id) }))
    .filter((g) => g.items.length);
}

function FeatureTitle({ f, i }: { f: Feature; i: number }) {
  return (
    <h3 className="pd-h3">
      {fa(i + 1)}. {f.title} <Chip value={f.priority} />
    </h3>
  );
}

/* ---------- Step 1: analysis ---------- */

function SourceSection({ p }: { p: Project }) {
  const a = p.analysis;
  if (!a) return null;
  const s = p.source;
  const rows: [string, React.ReactNode][] = [];
  if (s.repo?.fullName || s.gitUrl) rows.push(["مخزن کد", <span className="pd-ltr">{s.repo?.fullName ?? s.gitUrl}</span>]);
  if (s.repo?.fileCount) rows.push(["تعداد فایل‌ها", fa(s.repo.fileCount)]);
  if (s.repo?.languages.length) rows.push(["زبان‌ها", <span className="pd-ltr">{s.repo.languages.join(", ")}</span>]);
  if (s.markdownName) rows.push(["سند", `${s.markdownName}${s.markdownChars ? ` (${fa(Math.round(s.markdownChars / 1024))} کیلوبایت)` : ""}`]);
  if (s.modules?.length) rows.push(["ماژول‌های سند", fa(s.modules.length)]);
  if (s.analyzedAt) rows.push(["تاریخ تحلیل", dateFa(s.analyzedAt)]);
  return (
    <>
      <Head part="source" p={p} />
      <h2 className="pd-h2">{a.productName}</h2>
      <p>{a.summary}</p>
      {rows.length > 0 && (
        <table className="pd-table">
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k}>
                <th style={{ width: "28%" }}>{k}</th>
                <td>{v}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {a.techStack.length > 0 && (
        <>
          <h2 className="pd-h2">فناوری‌ها</h2>
          <p className="pd-ltr" style={{ fontSize: "9.5pt", color: "#334155", textAlign: "right" }}>
            {a.techStack.join(" · ")}
          </p>
        </>
      )}
      {a.modules.length > 0 && (
        <>
          <h2 className="pd-h2">بخش‌های اصلی محصول</h2>
          <ol className="pd-ol pd-cols">
            {a.modules.map((m) => (
              <li key={m}>{m}</li>
            ))}
          </ol>
        </>
      )}
      {a.highlights.length > 0 && (
        <>
          <h2 className="pd-h2">نکته‌های مهم</h2>
          <ul className="pd-ul">
            {a.highlights.map((h) => (
              <li key={h}>{h}</li>
            ))}
          </ul>
        </>
      )}
    </>
  );
}

/* ---------- Step 2: features ---------- */

function FeaturesSection({ p }: { p: Project }) {
  const confirmed = confirmedFeatures(p);
  // Before approval nothing may be ticked yet: then show every proposed feature.
  const list = confirmed.length ? confirmed : p.features;
  const req = list.filter((f) => f.priority === "required").length;
  return (
    <>
      <Head part="features" p={p} sub={confirmed.length ? undefined : "پیش‌نویس (هنوز تأیید نشده)"} />
      <Stats
        items={[
          ["ویژگی", fa(list.length)],
          ["ضروری", fa(req)],
          ["اختیاری", fa(list.length - req)],
          ["پیشنهاد هوش مصنوعی / ادمین", `${fa(list.filter((f) => f.origin === "ai").length)} / ${fa(list.filter((f) => f.origin === "admin").length)}`],
        ]}
      />
      <table className="pd-table">
        <thead>
          <tr>
            <th className="pd-num">#</th>
            <th style={{ width: "26%" }}>ویژگی</th>
            <th>توضیح</th>
            <th className="pd-center">اولویت</th>
          </tr>
        </thead>
        <tbody>
          {list.map((f, i) => (
            <tr key={f.id}>
              <td className="pd-num">{fa(i + 1)}</td>
              <td>
                <b>{f.title}</b>
              </td>
              <td>
                {f.description}
                {!!f.modules?.length && <div className="pd-ltr">{f.modules.join("  ·  ")}</div>}
              </td>
              <td className="pd-center">
                <Chip value={f.priority} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

/* ---------- Step 3: journeys ---------- */

function JourneysSection({ p }: { p: Project }) {
  const groups = byFeature(
    p,
    p.journeys.filter((j) => j.checked),
  );
  const total = groups.reduce((n, g) => n + g.items.length, 0);
  return (
    <>
      <Head part="journeys" p={p} />
      <Stats
        items={[
          ["سفر کاربر", fa(total)],
          ["ویژگی", fa(groups.length)],
          ["قدم‌ها (مجموع)", fa(groups.reduce((n, g) => n + g.items.reduce((m, j) => m + j.steps.length, 0), 0))],
          ["میانگین قدم هر سفر", fa(total ? Math.round(groups.reduce((n, g) => n + g.items.reduce((m, j) => m + j.steps.length, 0), 0) / total) : 0)],
        ]}
      />
      {groups.map((g, gi) => (
        <div key={g.feature.id}>
          <FeatureTitle f={g.feature} i={gi} />
          {g.items.map((j) => (
            <div key={j.id} className="pd-journey">
              <p className="pd-box-title">{j.title}</p>
              <ol className="pd-ol">
                {j.steps.map((s, k) => (
                  <li key={k}>{s}</li>
                ))}
              </ol>
            </div>
          ))}
        </div>
      ))}
    </>
  );
}

/* ---------- Step 4: criteria ---------- */

function CriteriaSection({ p }: { p: Project }) {
  const all = activeCriteria(p);
  const groups = byFeature(p, all);
  const req = all.filter((c) => c.priority === "required").length;
  let n = 0;
  return (
    <>
      <Head part="criteria" p={p} />
      <Stats
        items={[
          ["معیار پذیرش", fa(all.length)],
          ["ضروری", fa(req)],
          ["اختیاری", fa(all.length - req)],
          ["ویژگی", fa(groups.length)],
        ]}
      />
      {groups.map((g, gi) => (
        <div key={g.feature.id}>
          <FeatureTitle f={g.feature} i={gi} />
          <table className="pd-table">
            <thead>
              <tr>
                <th className="pd-num">#</th>
                <th>معیار پذیرش</th>
                <th className="pd-center">اولویت</th>
              </tr>
            </thead>
            <tbody>
              {g.items.map((c) => (
                <tr key={c.id}>
                  <td className="pd-num">{fa(++n)}</td>
                  <td>{c.text}</td>
                  <td className="pd-center">
                    <Chip value={c.priority} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}

/* ---------- Step 5: QA review ---------- */

function TallyText({ t }: { t: Tally }) {
  return (
    <>
      <span className="pd-mark passed">✓ {fa(t.passed)}</span> · <span className="pd-mark failed">✗ {fa(t.failed)}</span> ·{" "}
      <span className="pd-mark skipped">– {fa(t.skipped)}</span>
      {t.pending > 0 && (
        <>
          {" "}
          · <span className="pd-mark pending">… {fa(t.pending)}</span>
        </>
      )}
    </>
  );
}

function ApprovalSection({ p }: { p: Project }) {
  const m = computeMetrics(p);
  const groups = byFeature(p, activeCriteria(p));
  let n = 0;
  return (
    <>
      <Head part="approval" p={p} />
      <Stats
        items={[
          ["پذیرفته", fa(m.all.passed)],
          ["رد", fa(m.all.failed)],
          ["صرف‌نظر", fa(m.all.skipped)],
          ["در انتظار", fa(m.all.pending)],
        ]}
      />
      <p className="pd-muted pd-small">
        ستون «نظر بازبین» پیشنهاد اولیه {AGENT_BY_STEP.approval.name} پس از مقایسه با کد است؛ «تصمیم نهایی» را ادمین گرفته است.
      </p>
      {groups.map((g, gi) => (
        <div key={g.feature.id}>
          <FeatureTitle f={g.feature} i={gi} />
          <table className="pd-table">
            <thead>
              <tr>
                <th className="pd-num">#</th>
                <th style={{ width: "40%" }}>معیار</th>
                <th>نظر بازبین</th>
                <th className="pd-center">تصمیم نهایی</th>
              </tr>
            </thead>
            <tbody>
              {g.items.map((c: Criterion) => (
                <tr key={c.id}>
                  <td className="pd-num">{fa(++n)}</td>
                  <td>
                    {c.text} {c.priority === "required" && <Chip value="required" />}
                  </td>
                  <td>
                    {c.aiVerdict ? (
                      <>
                        <span className={`pd-mark ${VERDICT_CLS[c.aiVerdict]}`}>{VERDICT[c.aiVerdict]}</span>
                        {c.aiReason && <div className="pd-small">{c.aiReason}</div>}
                      </>
                    ) : (
                      <span className="pd-muted">—</span>
                    )}
                  </td>
                  <td className="pd-center">
                    <Mark status={c.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ))}
    </>
  );
}

/* ---------- Step 6: report ---------- */

function ReportSection({ p }: { p: Project }) {
  const r = p.report;
  if (!r) return null;
  const m = computeMetrics(p);
  const blockers = activeCriteria(p).filter((c) => c.priority === "required" && (c.status === "failed" || c.status === "skipped" || c.status === "pending"));
  const titles = new Map(p.features.map((f) => [f.id, f.title]));
  const bar = (t: Tally) => (
    <div className="pd-bar">
      <div style={{ width: `${pct(t.passed, t.total)}%`, background: "#22c55e" }} />
      <div style={{ width: `${pct(t.failed, t.total)}%`, background: "#f43f5e" }} />
      <div style={{ width: `${pct(t.skipped, t.total)}%`, background: "#94a3b8" }} />
      <div style={{ width: `${pct(t.pending, t.total)}%`, background: "#f59e0b" }} />
    </div>
  );
  return (
    <>
      <Head part="report" p={p} sub={`نوشته‌شده در ${dateFa(r.generatedAt)}`} />
      <div className={`pd-box ${m.ready ? "ok" : "bad"}`}>
        <p className="pd-box-title" style={{ fontSize: "14pt" }}>
          {m.ready ? "✓ آماده تحویل به کارفرما" : "✗ هنوز آماده تحویل نیست"} — آمادگی تحویل ٪{fa(m.readiness)}
        </p>
        <p style={{ margin: 0 }}>
          {fa(m.required.passed)} از {fa(m.required.total)} معیار ضروری پذیرفته شد
          {blockers.length > 0 && ` · ${fa(blockers.length)} معیار ضروری مانع تحویل است`} · پیشرفت کل (بدون موارد اختیاری صرف‌نظرشده): ٪
          {fa(m.completion)}
        </p>
      </div>

      <Stats
        items={[
          ["ویژگی تأییدشده", `${fa(m.features.confirmed)} از ${fa(m.features.listed)}`],
          ["سفر کاربر", fa(m.journeys.confirmed)],
          ["معیار پذیرش", fa(m.all.total)],
          ["پذیرفته‌شده", `٪${fa(pct(m.all.passed, m.all.total))}`],
        ]}
      />

      <h2 className="pd-h2">جمع‌بندی</h2>
      <p>{r.summary}</p>
      {r.recommendation && (
        <div className="pd-box">
          <p className="pd-box-title">توصیه</p>
          <p style={{ margin: 0 }}>{r.recommendation}</p>
        </div>
      )}

      <h2 className="pd-h2">معیارها به تفکیک اولویت</h2>
      <table className="pd-table">
        <thead>
          <tr>
            <th>دسته</th>
            <th className="pd-center">پذیرفته</th>
            <th className="pd-center">رد</th>
            <th className="pd-center">صرف‌نظر</th>
            <th className="pd-center">در انتظار</th>
            <th style={{ width: "28%" }}>درصد پذیرفته</th>
          </tr>
        </thead>
        <tbody>
          {(
            [
              ["ضروری برای تحویل", m.required],
              ["اختیاری", m.optional],
            ] as [string, Tally][]
          ).map(([label, t]) => (
            <tr key={label}>
              <td>
                <b>{label}</b> <span className="pd-muted">({fa(t.total)})</span>
              </td>
              <td className="pd-center">{fa(t.passed)}</td>
              <td className="pd-center">{fa(t.failed)}</td>
              <td className="pd-center">{fa(t.skipped)}</td>
              <td className="pd-center">{fa(t.pending)}</td>
              <td>
                ٪{fa(pct(t.passed, t.total))}
                {bar(t)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <h2 className="pd-h2">نتیجه هر ویژگی</h2>
      <table className="pd-table">
        <thead>
          <tr>
            <th className="pd-num">#</th>
            <th>ویژگی</th>
            <th className="pd-center">اولویت</th>
            <th className="pd-center">سفر کاربر</th>
            <th className="pd-center">معیارها</th>
            <th className="pd-center">وضعیت</th>
          </tr>
        </thead>
        <tbody>
          {m.perFeature.map((row, i) => (
            <tr key={row.feature.id}>
              <td className="pd-num">{fa(i + 1)}</td>
              <td>
                <b>{row.feature.title}</b>
              </td>
              <td className="pd-center">
                <Chip value={row.feature.priority} />
              </td>
              <td className="pd-center">{fa(row.journeys)}</td>
              <td className="pd-center">
                <TallyText t={row} />
              </td>
              <td className="pd-center">
                <span className={`pd-mark ${row.done ? "passed" : "pending"}`}>{row.done ? "✓ کامل" : "ناقص"}</span>
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      {blockers.length > 0 && (
        <>
          <h2 className="pd-h2">موانع تحویل (معیارهای ضروری پذیرفته‌نشده)</h2>
          <table className="pd-table">
            <thead>
              <tr>
                <th className="pd-num">#</th>
                <th>معیار</th>
                <th style={{ width: "24%" }}>ویژگی</th>
                <th className="pd-center">وضعیت</th>
              </tr>
            </thead>
            <tbody>
              {blockers.map((c, i) => (
                <tr key={c.id}>
                  <td className="pd-num">{fa(i + 1)}</td>
                  <td>{c.text}</td>
                  <td>{titles.get(c.featureId)}</td>
                  <td className="pd-center">
                    <Mark status={c.status} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}

      {r.risks.length > 0 && (
        <>
          <h2 className="pd-h2">ریسک‌ها</h2>
          <div className="pd-box warn">
            <ul className="pd-ul" style={{ marginBottom: 0 }}>
              {r.risks.map((x) => (
                <li key={x}>{x}</li>
              ))}
            </ul>
          </div>
        </>
      )}
    </>
  );
}

/* ---------- Step 8: support manual ---------- */

function ManualSection({ p }: { p: Project }) {
  if (!p.manual) return null;
  return <ManualDocument blocks={buildManual(p)} />;
}

const SECTIONS: Record<PrintPart, (props: { p: Project }) => React.ReactNode> = {
  source: SourceSection,
  features: FeaturesSection,
  journeys: JourneysSection,
  criteria: CriteriaSection,
  approval: ApprovalSection,
  report: ReportSection,
  manual: ManualSection,
};

export function PrintSection({ part, p }: { part: PrintPart; p: Project }) {
  const Section = SECTIONS[part];
  return (
    <section className="pd-section">
      <Section p={p} />
    </section>
  );
}

/** Cover + contents page of the full handover pack. */
export function PackCover({ p, parts }: { p: Project; parts: PrintPart[] }) {
  const m = computeMetrics(p);
  return (
    <section className="pd-cover">
      <p className="pd-eyebrow">Elite Core · بسته تحویل محصول</p>
      <h1>{p.name}</h1>
      {p.analysis?.summary && <p style={{ fontSize: "11.5pt", color: "#334155", maxWidth: "150mm" }}>{p.analysis.summary}</p>}
      {p.report && (
        <div className={`pd-box ${m.ready ? "ok" : "bad"}`} style={{ maxWidth: "120mm" }}>
          <p className="pd-box-title">
            {m.ready ? "✓ آماده تحویل" : "✗ هنوز آماده تحویل نیست"} · آمادگی ٪{fa(m.readiness)}
          </p>
          <p style={{ margin: 0 }} className="pd-small">
            {fa(m.features.confirmed)} ویژگی · {fa(m.journeys.confirmed)} سفر کاربر · {fa(m.all.total)} معیار پذیرش
          </p>
        </div>
      )}
      <h2 className="pd-h2" style={{ marginTop: 28 }}>
        فهرست
      </h2>
      <ol className="pd-ol">
        {parts.map((x) => (
          <li key={x}>{PART_TITLE[x]}</li>
        ))}
      </ol>
      <p className="pd-meta" style={{ marginTop: 24 }}>
        تاریخ: {dateFa()}
      </p>
    </section>
  );
}
