/* ---------- Core types ---------- */

export type StepKey = "source" | "features" | "journeys" | "criteria" | "approval" | "report" | "catalog" | "manual" | "widget" | "call";
export type ApprovableStep = Exclude<StepKey, "report" | "catalog" | "manual" | "widget" | "call">;
export type AgentKey = "scout" | "feature" | "journey" | "criteria" | "qa" | "reporter" | "designer" | "trainer" | "integrator" | "voice";
export type Priority = "required" | "optional";
export type Origin = "ai" | "admin";
export type AcStatus = "pending" | "passed" | "failed" | "skipped";
export type AiVerdict = "likely-pass" | "likely-fail" | "unknown";

export interface RepoInfo {
  provider: "github" | "other";
  url: string;
  fullName?: string;
  description?: string;
  defaultBranch?: string;
  stars?: number;
  languages: string[];
  fileCount: number;
  keyFiles: string[];
}

export interface Analysis {
  productName: string;
  summary: string;
  techStack: string[];
  modules: string[];
  highlights: string[];
}

export interface Feature {
  id: string;
  title: string;
  description: string;
  priority: Priority;
  checked: boolean;
  origin: Origin;
  /** Module / file paths in the source that implement this feature (evidence for the next agents). */
  modules?: string[];
}

export interface Journey {
  id: string;
  featureId: string;
  title: string;
  steps: string[];
  checked: boolean;
  origin: Origin;
}

export interface Criterion {
  id: string;
  featureId: string;
  text: string;
  priority: Priority;
  origin: Origin;
  status: AcStatus;
  aiVerdict?: AiVerdict;
  aiReason?: string;
  /** Who set the current status: Behrad's suggestion (pre-selected) or the admin. */
  decidedBy?: "ai" | "admin";
}

export interface Report {
  summary: string;
  recommendation: string;
  risks: string[];
  generatedAt: number;
}

/* ---------- Catalog (step 7) ---------- */

export type CatalogIcon =
  | "chat" | "book" | "check" | "chart" | "users" | "home" | "school" | "wallet" | "shield" | "sparkles"
  | "bell" | "calendar" | "search" | "phone" | "settings" | "heart" | "target" | "layers" | "clipboard" | "trending";

export interface CatalogCard {
  icon: CatalogIcon;
  title: string;
  text: string;
}

export interface CatalogPage {
  label: string;
  headline: string;
  intro: string;
  highlight: { title: string; text: string } | null;
  steps: string[] | null;
  cards: CatalogCard[];
  /** Picture brief (English) for the image model. */
  image: string;
}

export interface CatalogContent {
  themeColor: string;
  cover: { eyebrow: string; headline: string; intro: string; cards: CatalogCard[]; image: string };
  pages: CatalogPage[];
  closing: { label: string; headline: string; intro: string; cards: CatalogCard[]; cta: { title: string }; image: string };
}

export type CatalogSlot = "cover" | "page1" | "page2" | "closing";
export const CATALOG_SLOTS: CatalogSlot[] = ["cover", "page1", "page2", "closing"];

export interface Brand {
  /** Product name as printed on the cover (Persian). */
  name: string;
  /** Latin name for the top bar, e.g. CHEESTEE. */
  latinName: string;
  /** Product website (also the QR code). */
  website: string;
  color: string;
  logo?: string;
  companyName: string;
  companyWebsite: string;
  companyPhone: string;
  companyAddress: string;
  companyLogo?: string;
  notes: string;
}

export interface Catalog {
  brand: Brand;
  content?: CatalogContent;
  /** Pictures as compressed data URLs. */
  images: Partial<Record<CatalogSlot, string>>;
  imageNote?: string;
  generatedAt?: number;
}

export function catalogPrompt(c: CatalogContent, slot: CatalogSlot): string {
  return slot === "cover" ? c.cover.image : slot === "closing" ? c.closing.image : c.pages[slot === "page1" ? 0 : 1]?.image ?? "";
}

/* ---------- Support manual (step 8) ---------- */

export interface QA {
  q: string;
  a: string;
}
export interface HowTo {
  title: string;
  steps: string[];
}

export interface ManualOverview {
  summary: string;
  problem: string;
  goals: string[];
  audiences: { name: string; needs: string }[];
  roles: { role: string; can: string }[];
  platforms: string[];
  inScope: string[];
  outOfScope: string[];
  gettingStarted: HowTo[];
  faq: QA[];
  escalation: { when: string; to: string; collect: string }[];
  tone: string[];
  templates: { title: string; text: string }[];
  glossary: { term: string; meaning: string }[];
}

export interface ManualChapter {
  summary: string;
  whoUses: string;
  whereToFind: string;
  prerequisites: string[];
  howTo: HowTo[];
  rules: string[];
  knownIssues: string[];
  faq: QA[];
  troubleshooting: { problem: string; cause: string; solution: string }[];
  escalateWhen: string[];
}

export interface Manual {
  overview: ManualOverview;
  /** One chapter per confirmed feature, keyed by feature id. */
  chapters: Record<string, ManualChapter>;
  /** Features whose chapter could not be written (can be retried). */
  missing: string[];
  generatedAt: number;
}

/* ---------- Simulated call (step 10) ---------- */

export interface CallTurn {
  role: "user" | "agent";
  text: string;
  at: number;
  /** Agent turns: Sahar had no information for this question. */
  unknown?: boolean;
  /** User turns: typed instead of spoken. */
  typed?: boolean;
  /** User turns: the raw speech-recognition text, when Sahar understood it differently (text = what she understood). */
  heard?: string;
}

export interface CallRecord {
  id: string;
  startedAt: number;
  endedAt: number;
  turns: CallTurn[];
  summary?: string;
  unanswered?: string[];
  /** Summary could not be written (Sahar retries when the step is opened again). */
  summaryFailed?: boolean;
}

export interface Activity {
  id: string;
  actor: AgentKey | "admin";
  text: string;
  at: number;
  kind: "info" | "done" | "error" | "admin";
}

/** One module of a large markdown document, compacted (kept so Behrad can review against the code). */
export interface DocModule {
  path: string;
  title: string;
  files: string[];
  endpoints: string[];
  labels: string[];
  components: string[];
  compact: string;
}

export interface Source {
  gitUrl: string;
  /** Raw markdown; large documents are dropped after analysis (their modules are kept instead). */
  markdown: string;
  markdownName: string;
  markdownChars?: number;
  modules?: DocModule[];
  context?: string;
  /** Brand colours found in the code during analysis (main first), see lib/brand-colors.ts. */
  colors?: string[];
  repo?: RepoInfo;
  analyzedAt?: number;
}

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  source: Source;
  analysis?: Analysis;
  features: Feature[];
  journeys: Journey[];
  criteria: Criterion[];
  approved: Record<ApprovableStep, boolean>;
  report?: Report;
  catalog?: Catalog;
  manual?: Manual;
  /** Step 9: the chat-widget embed snippet being previewed. */
  widget?: { snippet: string; updatedAt: number };
  /** Step 10: simulated voice calls with Sahar (newest last). */
  calls?: CallRecord[];
  activity: Activity[];
  demo?: boolean;
}

export interface Session {
  token: string;
  user: { email: string; name: string; role: "admin" };
}

/* ---------- Helpers ---------- */

export const fa = (n: number) => n.toLocaleString("fa-IR");
export const pct = (part: number, total: number) => (total ? Math.round((part / total) * 100) : 0);

export const newId = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export const timeFa = (t: number) =>
  new Date(t).toLocaleTimeString("fa-IR", { hour: "2-digit", minute: "2-digit" });

/* ---------- Steps ---------- */

export const STEPS: { key: StepKey; title: string; short: string }[] = [
  { key: "source", title: "منبع محصول", short: "افزودن سورس‌کد و مستندات و تحلیل محصول" },
  { key: "features", title: "ویژگی‌ها", short: "فهرست ویژگی‌های موجود محصول و تأیید آن‌ها" },
  { key: "journeys", title: "سفرهای کاربر", short: "سفرهای کاربر برای هر ویژگی تأییدشده" },
  { key: "criteria", title: "معیارهای پذیرش", short: "تعریف معیارهای پذیرش هر ویژگی" },
  { key: "approval", title: "تأیید معیارها", short: "بررسی و تأیید یک‌به‌یک معیارهای پذیرش" },
  { key: "report", title: "گزارش نهایی", short: "گزارش کامل آمادگی محصول برای تحویل" },
  { key: "catalog", title: "کاتالوگ محصول", short: "ساخت کاتالوگ چهارصفحه‌ای محصول برای مشتری؛ پیش‌نمایش و دانلود PDF" },
  { key: "manual", title: "راهنمای پشتیبانی", short: "سند جامع آموزش تیم پشتیبانی: معرفی محصول، ویژگی‌ها، سفرها، پرسش‌های متداول و عیب‌یابی" },
  { key: "widget", title: "پیش‌نمایش ربات گفت‌وگو", short: "اسکریپت ویجت ربات را وارد کن و ببین روی سایت محصول چطور کار می‌کند" },
  { key: "call", title: "تماس آزمایشی", short: "به سحر زنگ بزن و به فارسی، با صدا، هر سؤالی درباره محصول داری بپرس" },
];
export const STEP_ORDER = STEPS.map((s) => s.key);
export const stepIndex = (k: StepKey) => STEP_ORDER.indexOf(k);
export const stepMeta = (k: StepKey) => STEPS[stepIndex(k)];

export function createProject(): Project {
  return {
    id: newId(),
    name: "محصول جدید",
    createdAt: Date.now(),
    source: { gitUrl: "", markdown: "", markdownName: "" },
    features: [],
    journeys: [],
    criteria: [],
    approved: { source: false, features: false, journeys: false, criteria: false, approval: false },
    activity: [],
  };
}

export const confirmedFeatures = (p: Project) => p.features.filter((f) => f.checked);

/** Criteria that belong to confirmed features (the only ones that count). */
export function activeCriteria(p: Project) {
  const ids = new Set(confirmedFeatures(p).map((f) => f.id));
  return p.criteria.filter((c) => ids.has(c.featureId));
}

export function stepDone(p: Project, k: StepKey): boolean {
  return k === "report" ? !!p.report : k === "catalog" ? !!p.catalog?.content : k === "manual" ? !!p.manual : k === "widget" ? !!p.widget?.snippet : k === "call" ? !!p.calls?.length : p.approved[k];
}

/** Steps after the final report are optional: each opens once the report exists, and either can be skipped. */
export const OPTIONAL_STEPS: StepKey[] = ["catalog", "manual", "widget", "call"];
export const isOptionalStep = (k: StepKey) => OPTIONAL_STEPS.includes(k);
export const CORE_STEPS: StepKey[] = STEP_ORDER.filter((s) => !isOptionalStep(s));

export function stepUnlocked(p: Project, k: StepKey): boolean {
  if (isOptionalStep(k)) return stepDone(p, "report");
  return STEP_ORDER.slice(0, stepIndex(k)).every((s) => stepDone(p, s));
}

export function hasOutput(p: Project, k: StepKey): boolean {
  switch (k) {
    case "source":
      return !!p.analysis;
    case "features":
      return p.features.length > 0;
    case "journeys":
      return p.journeys.length > 0;
    case "criteria":
      return p.criteria.length > 0;
    case "approval":
      return activeCriteria(p).some((c) => !!c.aiVerdict || c.status !== "pending");
    case "report":
      return !!p.report;
    case "catalog":
      return !!p.catalog?.content;
    case "manual":
      return !!p.manual;
    case "widget":
      return !!p.widget?.snippet;
    case "call":
      return !!p.calls?.length;
  }
}

export function currentStep(p: Project): StepKey {
  return CORE_STEPS.find((s) => !stepDone(p, s)) ?? "report";
}

/** Re-open a step for editing: it and every later step lose their approval. */
export function reopenFrom(p: Project, k: ApprovableStep): Project {
  const idx = stepIndex(k);
  const approved = { ...p.approved };
  (Object.keys(approved) as ApprovableStep[]).forEach((s) => {
    if (stepIndex(s) >= idx) approved[s] = false;
  });
  return { ...p, approved, report: undefined };
}

export function addActivity(p: Project, actor: Activity["actor"], text: string, kind: Activity["kind"]): Project {
  return { ...p, activity: [...p.activity, { id: newId(), actor, text, kind, at: Date.now() }].slice(-200) };
}

/** Status Behrad's verdict pre-selects; "unknown" leaves it for the admin. */
export const statusFromVerdict = (v?: AiVerdict): AcStatus =>
  v === "likely-pass" ? "passed" : v === "likely-fail" ? "failed" : "pending";
