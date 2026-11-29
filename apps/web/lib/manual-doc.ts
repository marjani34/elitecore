import {
  activeCriteria,
  confirmedFeatures,
  fa,
  type AcStatus,
  type ManualChapter,
  type Project,
} from "./data";

/**
 * The support manual as a list of simple blocks. One model, four outputs:
 * the in-app preview, the print/PDF view, the Word (.docx) file and Markdown.
 */
export type Block =
  | { t: "title"; text: string; sub: string; meta: string[] }
  | { t: "toc"; items: string[] }
  | { t: "h1" | "h2" | "h3"; text: string }
  | { t: "p"; text: string }
  | { t: "label"; text: string }
  | { t: "ul" | "ol"; items: string[] }
  | { t: "table"; head: string[]; rows: string[][] }
  | { t: "qa"; q: string; a: string }
  | { t: "note"; tone: "warn" | "info"; title: string; items: string[] };

const STATUS_FA: Record<AcStatus, string> = {
  passed: "پذیرفته",
  failed: "رد شده",
  skipped: "کنار گذاشته",
  pending: "بررسی نشده",
};

const n = (i: number) => fa(i);
const PRIORITY_LABEL = { required: "ضروری", optional: "اختیاری" } as const;
const paras = (text: string) =>
  text
    .split(/\n{2,}|\n/)
    .map((s) => s.trim())
    .filter(Boolean)
    .map((text): Block => ({ t: "p", text }));

export function manualTitle(p: Project): string {
  return p.catalog?.brand.name || p.analysis?.productName || p.name;
}

export function buildManual(p: Project): Block[] {
  const m = p.manual;
  if (!m) return [];
  const o = m.overview;
  const name = manualTitle(p);
  const features = confirmedFeatures(p);
  const criteria = activeCriteria(p);
  const out: Block[] = [];
  const push = (...b: Block[]) => out.push(...b);

  const chapters = [
    "معرفی محصول",
    "شروع به کار",
    "راهنمای ویژگی‌ها",
    "پرسش‌های متداول عمومی",
    "عیب‌یابی سریع",
    "ارجاع و تشدید",
    "لحن و پاسخ‌های آماده",
    "مشکلات شناخته‌شده و ریسک‌ها",
    "واژه‌نامه",
  ];
  const h1 = (i: number) => ({ t: "h1" as const, text: `${n(i + 1)}. ${chapters[i]}` });

  push({
    t: "title",
    text: `راهنمای جامع پشتیبانی ${name}`,
    sub: "سند آموزشی تیم پشتیبانی مشتری",
    meta: [
      `تاریخ: ${new Date(m.generatedAt).toLocaleDateString("fa-IR", { year: "numeric", month: "long", day: "numeric" })}`,
      `${n(features.length)} ویژگی · ${n(o.faq.length + Object.values(m.chapters).reduce((s, c) => s + c.faq.length, 0))} پرسش و پاسخ`,
      "عبارت «(نیاز به تأیید)» یعنی این مورد در اطلاعات محصول نبود و باید پیش از استفاده تکمیل شود.",
    ],
  });
  push({ t: "toc", items: chapters.map((c, i) => `${n(i + 1)}. ${c}`) });

  /* 1. Product overview (PRD) */
  push(h1(0));
  push({ t: "h2", text: "خلاصه محصول" }, ...paras(o.summary));
  push({ t: "h2", text: "مسئله‌ای که حل می‌کند" }, ...paras(o.problem));
  if (o.goals.length) push({ t: "h2", text: "اهداف محصول" }, { t: "ul", items: o.goals });
  if (o.audiences.length)
    push({ t: "h2", text: "مخاطبان" }, { t: "table", head: ["مخاطب", "نیاز و انتظار"], rows: o.audiences.map((a) => [a.name, a.needs]) });
  if (o.roles.length)
    push({ t: "h2", text: "نقش‌های کاربری" }, { t: "table", head: ["نقش", "چه کارهایی می‌تواند انجام دهد"], rows: o.roles.map((r) => [r.role, r.can]) });
  if (o.platforms.length) push({ t: "h2", text: "بسترها و دستگاه‌ها" }, { t: "ul", items: o.platforms });
  push({ t: "h2", text: "دامنه نسخه تحویلی" });
  if (o.inScope.length) push({ t: "h3", text: "در این نسخه" }, { t: "ul", items: o.inScope });
  if (o.outOfScope.length) push({ t: "h3", text: "خارج از این نسخه" }, { t: "ul", items: o.outOfScope });
  if (p.report) push({ t: "h2", text: "وضعیت تحویل" }, ...paras(p.report.summary));

  /* 2. Getting started */
  push(h1(1));
  o.gettingStarted.forEach((g) => push({ t: "label", text: g.title }, { t: "ol", items: g.steps }));

  /* 3. Features */
  push(h1(2));
  push({ t: "p", text: "در این بخش برای هر ویژگی توضیح، راهنمای قدم‌به‌قدم، قوانین، پرسش‌های متداول، عیب‌یابی و سفرهای کاربر آمده است." });
  push({
    t: "table",
    head: ["ویژگی", "اولویت", "معیارهای پذیرفته"],
    rows: features.map((f) => {
      const items = criteria.filter((c) => c.featureId === f.id);
      return [f.title, PRIORITY_LABEL[f.priority], `${n(items.filter((c) => c.status === "passed").length)} از ${n(items.length)}`];
    }),
  });

  const allTrouble: string[][] = [];
  const allIssues: string[] = [];
  features.forEach((f, i) => {
    const ch: ManualChapter | undefined = m.chapters[f.id];
    const journeys = p.journeys.filter((j) => j.checked && j.featureId === f.id);
    const items = criteria.filter((c) => c.featureId === f.id);
    push({ t: "h2", text: `${n(3)}.${n(i + 1)} ${f.title}` });
    if (!ch) {
      push(
        { t: "note", tone: "warn", title: "فصل این ویژگی هنوز نوشته نشده است", items: ["از بخش راهنمای پشتیبانی، «تکمیل فصل‌های ناقص» را بزنید."] },
        ...paras(f.description),
      );
    } else {
      push(...paras(ch.summary));
      push({
        t: "table",
        head: ["", ""],
        rows: [
          ["چه کسانی استفاده می‌کنند", ch.whoUses],
          ["مسیر دسترسی", ch.whereToFind],
          ["پیش‌نیازها", ch.prerequisites.join("، ") || "—"],
        ],
      });
      if (ch.howTo.length) {
        push({ t: "h3", text: "راهنمای انجام کار" });
        ch.howTo.forEach((h) => push({ t: "label", text: h.title }, { t: "ol", items: h.steps }));
      }
      if (ch.rules.length) push({ t: "h3", text: "قوانین و محدودیت‌ها" }, { t: "ul", items: ch.rules });
      if (ch.knownIssues.length) {
        push({ t: "note", tone: "warn", title: "مشکلات شناخته‌شده در این نسخه", items: ch.knownIssues });
        ch.knownIssues.forEach((k) => allIssues.push(`${f.title}: ${k}`));
      }
      if (ch.faq.length) {
        push({ t: "h3", text: "پرسش‌های متداول" });
        ch.faq.forEach((x) => push({ t: "qa", q: x.q, a: x.a }));
      }
      if (ch.troubleshooting.length) {
        push(
          { t: "h3", text: "عیب‌یابی" },
          { t: "table", head: ["مشکل گزارش‌شده", "علت احتمالی", "راه‌حل"], rows: ch.troubleshooting.map((x) => [x.problem, x.cause, x.solution]) },
        );
        ch.troubleshooting.forEach((x) => allTrouble.push([f.title, x.problem, x.solution]));
      }
      if (ch.escalateWhen.length) push({ t: "h3", text: "چه زمانی ارجاع دهیم" }, { t: "ul", items: ch.escalateWhen });
    }
    if (journeys.length) {
      push({ t: "h3", text: "سفرهای کاربر تأییدشده" });
      journeys.forEach((j) => push({ t: "label", text: j.title }, { t: "ol", items: j.steps }));
    }
    if (items.length)
      push(
        { t: "h3", text: "معیارهای پذیرش و وضعیت تحویل" },
        { t: "table", head: ["معیار", "وضعیت"], rows: items.map((c) => [c.text, STATUS_FA[c.status]]) },
      );
  });

  /* 4. General FAQ */
  push(h1(3));
  o.faq.forEach((x) => push({ t: "qa", q: x.q, a: x.a }));

  /* 5. Quick troubleshooting index */
  push(h1(4));
  if (allTrouble.length) push({ t: "table", head: ["ویژگی", "مشکل", "راه‌حل"], rows: allTrouble });
  else push({ t: "p", text: "موردی ثبت نشده است." });

  /* 6. Escalation */
  push(h1(5));
  push({
    t: "table",
    head: ["چه زمانی", "به چه کسی", "چه اطلاعاتی از کاربر بگیریم"],
    rows: o.escalation.map((e) => [e.when, e.to, e.collect]),
  });

  /* 7. Tone and templates */
  push(h1(6));
  if (o.tone.length) push({ t: "h2", text: "لحن و اصول پاسخ‌گویی" }, { t: "ul", items: o.tone });
  if (o.templates.length) {
    push({ t: "h2", text: "پاسخ‌های آماده" });
    o.templates.forEach((x) => push({ t: "label", text: x.title }, { t: "note", tone: "info", title: "", items: [x.text] }));
  }

  /* 8. Known issues and risks */
  push(h1(7));
  if (allIssues.length) push({ t: "h2", text: "مشکلات شناخته‌شده" }, { t: "ul", items: allIssues });
  if (p.report?.risks.length) push({ t: "h2", text: "ریسک‌ها و پیگیری‌های گزارش تحویل" }, { t: "ul", items: p.report.risks });
  if (!allIssues.length && !p.report?.risks.length) push({ t: "p", text: "موردی ثبت نشده است." });

  /* 9. Glossary */
  push(h1(8));
  push({ t: "table", head: ["اصطلاح", "معنی"], rows: o.glossary.map((g) => [g.term, g.meaning]) });

  return out;
}

/* ---------- Markdown ---------- */

const cell = (s: string) => s.replace(/\|/g, "\\|").replace(/\n/g, " ");

export function toMarkdown(blocks: Block[]): string {
  const lines: string[] = [];
  for (const b of blocks) {
    switch (b.t) {
      case "title":
        lines.push(`# ${b.text}`, "", `**${b.sub}**`, "", ...b.meta.map((m) => `> ${m}`), "");
        break;
      case "toc":
        lines.push("## فهرست", "", ...b.items.map((i) => `- ${i}`), "");
        break;
      case "h1":
        lines.push(`## ${b.text}`, "");
        break;
      case "h2":
        lines.push(`### ${b.text}`, "");
        break;
      case "h3":
        lines.push(`#### ${b.text}`, "");
        break;
      case "p":
        lines.push(b.text, "");
        break;
      case "label":
        lines.push(`**${b.text}**`, "");
        break;
      case "ul":
        lines.push(...b.items.map((i) => `- ${i}`), "");
        break;
      case "ol":
        lines.push(...b.items.map((i, k) => `${k + 1}. ${i}`), "");
        break;
      case "table": {
        const head = b.head.some(Boolean) ? b.head : b.head.map(() => " ");
        lines.push(`| ${head.map(cell).join(" | ")} |`, `| ${head.map(() => "---").join(" | ")} |`, ...b.rows.map((r) => `| ${r.map(cell).join(" | ")} |`), "");
        break;
      }
      case "qa":
        lines.push(`**س: ${b.q}**`, "", `ج: ${b.a}`, "");
        break;
      case "note":
        if (b.title) lines.push(`> **${b.title}**`);
        lines.push(...b.items.map((i) => (b.items.length > 1 ? `> - ${i}` : `> ${i}`)), "");
        break;
    }
  }
  return lines.join("\n");
}
