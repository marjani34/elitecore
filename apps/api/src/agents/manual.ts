import { list, str, strList } from '../common/clean';

/** Step 8 – support training manual (Shida). General chapters + one chapter per feature. */

export interface QA { q: string; a: string }
export interface HowTo { title: string; steps: string[] }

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

export interface ManualFeature {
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

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const TODO = '(نیاز به تأیید)';

const qa = (v: unknown, max: number): QA[] =>
  list(v, max)
    .map((x) => ({ q: str(x.q, 300), a: str(x.a, 1500) }))
    .filter((x) => x.q && x.a);
const howTo = (v: unknown, max: number): HowTo[] =>
  list(v, max)
    .map((x) => ({ title: str(x.title, 200), steps: strList(x.steps, 15, 400) }))
    .filter((x) => x.title && x.steps.length);
function pairs<K extends string>(v: unknown, max: number, keys: K[], len = 600): Record<K, string>[] {
  return list(v, max)
    .map((x) => Object.fromEntries(keys.map((k) => [k, str(x[k], len)])) as Record<K, string>)
    .filter((x) => str(x[keys[0]], len));
}

export function cleanOverview(raw: unknown, fb: ManualOverview): ManualOverview {
  const r = obj(raw);
  const pick = <T>(v: T[], f: T[]) => (v.length ? v : f);
  return {
    summary: str(r.summary, 4000) || fb.summary,
    problem: str(r.problem, 2000) || fb.problem,
    goals: pick(strList(r.goals, 10, 300), fb.goals),
    audiences: pick(pairs(r.audiences, 10, ['name', 'needs']), fb.audiences),
    roles: pick(pairs(r.roles, 10, ['role', 'can']), fb.roles),
    platforms: pick(strList(r.platforms, 10, 200), fb.platforms),
    inScope: pick(strList(r.inScope, 30, 300), fb.inScope),
    outOfScope: pick(strList(r.outOfScope, 20, 300), fb.outOfScope),
    gettingStarted: pick(howTo(r.gettingStarted, 8), fb.gettingStarted),
    faq: pick(qa(r.faq, 30), fb.faq),
    escalation: pick(pairs(r.escalation, 12, ['when', 'to', 'collect']), fb.escalation),
    tone: pick(strList(r.tone, 12, 300), fb.tone),
    templates: pick(pairs(r.templates, 12, ['title', 'text'], 1500), fb.templates),
    glossary: pick(pairs(r.glossary, 30, ['term', 'meaning']), fb.glossary),
  };
}

export function cleanFeature(raw: unknown, fb: ManualFeature): ManualFeature {
  const r = obj(raw);
  const pick = <T>(v: T[], f: T[]) => (v.length ? v : f);
  return {
    summary: str(r.summary, 2000) || fb.summary,
    whoUses: str(r.whoUses, 800) || fb.whoUses,
    whereToFind: str(r.whereToFind, 600) || fb.whereToFind,
    prerequisites: strList(r.prerequisites, 10, 300),
    howTo: pick(howTo(r.howTo, 10), fb.howTo),
    rules: pick(strList(r.rules, 20, 400), fb.rules),
    knownIssues: strList(r.knownIssues, 15, 600),
    faq: pick(qa(r.faq, 25), fb.faq),
    troubleshooting: pick(pairs(r.troubleshooting, 12, ['problem', 'cause', 'solution']), fb.troubleshooting),
    escalateWhen: pick(strList(r.escalateWhen, 8, 400), fb.escalateWhen),
  };
}

/* ---------- Demo / fallback content ---------- */

export function mockOverview(input: { productName: string; summary: string; features: { title: string; description: string }[] }): ManualOverview {
  const name = input.productName || 'محصول';
  const feats = input.features.length ? input.features : [{ title: 'امکانات اصلی', description: input.summary }];
  return {
    summary: input.summary || `${name} محصولی است که در این راهنما معرفی می‌شود.`,
    problem: `${name} به کاربران کمک می‌کند کارهای اصلی خود را ساده‌تر و سریع‌تر انجام دهند. ${TODO}`,
    goals: feats.slice(0, 4).map((f) => `پشتیبانی از «${f.title}»`),
    audiences: [{ name: 'کاربران نهایی', needs: `استفاده از امکانات ${name} ${TODO}` }],
    roles: [
      { role: 'کاربر', can: 'استفاده از امکانات اصلی محصول' },
      { role: 'مدیر', can: `مدیریت تنظیمات و کاربران ${TODO}` },
    ],
    platforms: [`وب ${TODO}`],
    inScope: feats.map((f) => f.title),
    outOfScope: [`موارد خارج از این نسخه ${TODO}`],
    gettingStarted: [
      { title: 'ورود به حساب', steps: ['صفحه ورود را باز کنید.', 'نام کاربری و رمز عبور را وارد کنید.', 'روی «ورود» بزنید.'] },
    ],
    faq: [
      { q: 'رمز عبورم را فراموش کرده‌ام، چه کنم؟', a: `از گزینه بازیابی رمز عبور در صفحه ورود استفاده کنید. ${TODO}` },
      { q: `${name} روی موبایل هم کار می‌کند؟`, a: `بله، از طریق مرورگر موبایل. ${TODO}` },
      { q: 'اطلاعات من امن است؟', a: `اطلاعات کاربران محرمانه نگه‌داری می‌شود. ${TODO}` },
    ],
    escalation: [
      { when: 'خطای فنی که با راه‌حل‌های این راهنما رفع نمی‌شود', to: 'تیم فنی', collect: 'نام کاربری، زمان دقیق، تصویر خطا، مرورگر و دستگاه' },
      { when: 'مشکل پرداخت یا مالی', to: `تیم مالی ${TODO}`, collect: 'شماره سفارش یا تراکنش و زمان پرداخت' },
    ],
    tone: ['محترمانه و صمیمی پاسخ دهید.', 'جواب را کوتاه و مرحله‌به‌مرحله بنویسید.', 'اگر جواب را نمی‌دانید، قول پیگیری بدهید و ارجاع دهید.'],
    templates: [
      { title: 'خوشامد', text: `سلام، وقت بخیر. پشتیبانی ${name} هستم؛ چطور می‌توانم کمکتان کنم؟` },
      { title: 'دریافت اطلاعات', text: 'برای بررسی دقیق‌تر، لطفاً نام کاربری، زمان بروز مشکل و در صورت امکان تصویری از صفحه را بفرستید.' },
      { title: 'ارجاع به تیم فنی', text: 'موضوع را برای تیم فنی ثبت کردم و نتیجه را به شما اطلاع می‌دهیم. از صبوری شما ممنونم.' },
    ],
    glossary: feats.slice(0, 8).map((f) => ({ term: f.title, meaning: f.description.slice(0, 160) })),
  };
}

export function mockFeature(input: {
  title: string;
  description: string;
  journeys: { title: string; steps: string[] }[];
  criteria: { text: string; status: string }[];
}): ManualFeature {
  const issues = input.criteria.filter((c) => c.status === 'failed' || c.status === 'skipped');
  return {
    summary: input.description || input.title,
    whoUses: `کاربرانی که به «${input.title}» نیاز دارند. ${TODO}`,
    whereToFind: TODO,
    prerequisites: ['ورود به حساب کاربری'],
    howTo: input.journeys.length
      ? input.journeys.map((j) => ({ title: j.title, steps: j.steps }))
      : [{ title: `استفاده از ${input.title}`, steps: [`بخش «${input.title}» را باز کنید.`, `مراحل را دنبال کنید. ${TODO}`] }],
    rules: input.criteria.filter((c) => c.status === 'passed').map((c) => c.text).slice(0, 10).concat(input.criteria.length ? [] : [TODO]),
    knownIssues: issues.map((c) => `در این نسخه تأیید نشده است: ${c.text}`),
    faq: [
      { q: `«${input.title}» چه کاری انجام می‌دهد؟`, a: input.description || TODO },
      { q: `چطور از «${input.title}» استفاده کنم؟`, a: 'مراحل بخش «راهنمای انجام کار» همین فصل را برای کاربر توضیح دهید.' },
    ],
    troubleshooting: [
      { problem: 'صفحه یا دکمه کار نمی‌کند', cause: 'اتصال اینترنت یا حافظه موقت مرورگر', solution: 'صفحه را تازه‌سازی کنید، دوباره وارد شوید و اگر ادامه داشت با جزئیات ارجاع دهید.' },
    ],
    escalateWhen: ['خطایی که پس از تازه‌سازی و ورود دوباره ادامه دارد.'],
  };
}
