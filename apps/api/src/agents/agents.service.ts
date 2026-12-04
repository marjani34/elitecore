import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { LlmService } from '../llm/llm.service';
import { clip, list, priority, str, strList } from '../common/clean';
import { PROMPTS } from './agents.prompts';
import { mockCriteria, mockFeatures, mockJourneys, mockReport, mockReview, type FeatureIn } from './agents.mock';
import { cleanCatalog, hex, mockCatalog } from './catalog';
import { cleanFeature, cleanOverview, mockFeature, mockOverview } from './manual';
import { CALL_PROMPTS, cleanTranscript, mockAnswer, VOICES } from './call';
import { COMPACTION_NOTE, findModules, mapLimit, splitModules, stripAgentBoilerplate } from '../sources/markdown-digest';

/** How much module-summary context the journeys/criteria agents get, and source code per review batch. */
const STEP_CONTEXT = 60_000;
const REVIEW_CODE = 40_000;
const SMALL_MARKDOWN = 50_000;
/** Product knowledge Sahar gets on every call turn (kept as a stable prefix so the provider can cache it). */
const CALL_KNOWLEDGE = 70_000;

type Body = Record<string, unknown>;

const VERDICTS = ['likely-pass', 'likely-fail', 'unknown'] as const;
type Verdict = (typeof VERDICTS)[number];

function featuresIn(v: unknown): FeatureIn[] {
  const items = list(v, 60)
    .map((f) => ({
      id: str(f.id, 80),
      title: str(f.title, 200),
      description: str(f.description, 600),
      priority: priority(f.priority),
      modules: strList(f.modules, 5, 200),
    }))
    .filter((f) => f.id && f.title);
  if (!items.length) throw new BadRequestException('هیچ ویژگی تأییدشده‌ای ارسال نشده است.');
  return items;
}

/**
 * Agents for steps 2–6. They are stateless: the client sends the context each time,
 * so this runs fine on serverless (Vercel) until a database is added.
 */
@Injectable()
export class AgentsService {
  private readonly logger = new Logger('Call');

  constructor(private readonly llm: LlmService) {}

  /** Step 2 – Niloufar lists the features the product already has. */
  async features(b: Body) {
    const context = clip(b.context, 80_000);
    if (this.llm.isDemo) return { demo: true, features: mockFeatures(context) };
    const r = await this.llm.json<Body>(PROMPTS.features, { analysis: b.analysis, context });
    return {
      features: list(r.features, 30)
        .map((f) => ({
          title: str(f.title, 200),
          description: str(f.description, 600),
          priority: priority(f.priority),
          modules: strList(f.modules, 5, 200),
        }))
        .filter((f) => f.title),
    };
  }

  /** Step 3 – Arash writes user journeys for each approved feature. */
  async journeys(b: Body) {
    const features = featuresIn(b.features);
    if (this.llm.isDemo) return { demo: true, journeys: mockJourneys(features) };
    const ids = new Set(features.map((f) => f.id));
    const r = await this.llm.json<Body>(PROMPTS.journeys, { analysis: b.analysis, features, context: clip(b.context, STEP_CONTEXT) });
    return {
      journeys: list(r.journeys, 120)
        .map((j) => ({ featureId: str(j.featureId, 80), title: str(j.title, 200), steps: strList(j.steps, 10, 300) }))
        .filter((j) => ids.has(j.featureId) && j.title),
    };
  }

  /** Step 4 – Sara writes acceptance criteria. */
  async criteria(b: Body) {
    const features = featuresIn(b.features);
    if (this.llm.isDemo) return { demo: true, criteria: mockCriteria(features) };
    const ids = new Set(features.map((f) => f.id));
    const journeys = list(b.journeys, 200).map((j) => ({ featureId: str(j.featureId, 80), title: str(j.title, 200), steps: strList(j.steps, 10, 300) }));
    const r = await this.llm.json<Body>(PROMPTS.criteria, {
      analysis: b.analysis,
      features,
      journeys,
      context: clip(b.context, STEP_CONTEXT),
    });
    return {
      criteria: list(r.criteria, 200)
        .map((c) => ({ featureId: str(c.featureId, 80), text: str(c.text, 800), priority: priority(c.priority) }))
        .filter((c) => ids.has(c.featureId) && c.text),
    };
  }

  /**
   * Step 5 – Behrad pre-reviews each acceptance criterion against the code; the admin makes the final call.
   * For a large markdown snapshot he gets, per feature, the real code of the modules that implement it.
   */
  async review(b: Body) {
    const criteria = list(b.criteria, 200)
      .map((c) => ({
        id: str(c.id, 80),
        text: str(c.text, 800),
        feature: str(c.feature, 200),
        modules: strList(c.modules, 5, 200),
      }))
      .filter((c) => c.id && c.text);
    if (!criteria.length) throw new BadRequestException('هیچ معیاری برای بررسی ارسال نشده است.');
    if (this.llm.isDemo) return { demo: true, reviews: mockReview(criteria) };

    const ids = new Set(criteria.map((c) => c.id));
    const markdown = typeof b.markdown === 'string' ? b.markdown.slice(0, 3_000_000) : '';
    const context = clip(b.context, 70_000);

    // The client may send one feature group with that feature's code already selected (short request).
    const sourceCode = clip(b.sourceCode, REVIEW_CODE + 5_000);

    let raw: Body[];
    if (sourceCode) {
      const r = await this.llm.json<Body>(PROMPTS.review, {
        analysis: b.analysis,
        feature: str(b.feature, 200),
        note: COMPACTION_NOTE,
        sourceCode,
        criteria: criteria.map(({ id, text }) => ({ id, text })),
      });
      raw = list(r.reviews, 200);
    } else if (markdown.length > SMALL_MARKDOWN) {
      // Review feature by feature, each with the source code of its own modules.
      const mods = splitModules(stripAgentBoilerplate(markdown));
      const groups = new Map<string, typeof criteria>();
      for (const c of criteria) groups.set(c.feature, [...(groups.get(c.feature) ?? []), c]);
      const results = await mapLimit([...groups.entries()], 4, async ([feature, items]) => {
        const picked = findModules(mods, items.flatMap((c) => c.modules), feature);
        const code = picked
          .map((m) => `===== MODULE: ${m.path} =====\n${m.compact}`)
          .join('\n\n')
          .slice(0, REVIEW_CODE);
        const input = {
          analysis: b.analysis,
          feature,
          note: COMPACTION_NOTE,
          sourceCode: code || '(no matching module found in the document)',
          criteria: items.map(({ id, text }) => ({ id, text })),
        };
        return this.llm.json<Body>(PROMPTS.review, input).catch(() => ({ reviews: [] }) as Body);
      });
      raw = results.flatMap((r) => list(r.reviews, 200));
    } else {
      const r = await this.llm.json<Body>(PROMPTS.review, {
        analysis: b.analysis,
        sourceCode: markdown || context,
        context: markdown ? context : undefined,
        criteria: criteria.map(({ id, text, feature }) => ({ id, text, feature })),
      });
      raw = list(r.reviews, 200);
    }

    return {
      reviews: raw
        .map((x) => ({
          id: str(x.id, 80),
          verdict: (VERDICTS.includes(x.verdict as Verdict) ? x.verdict : 'unknown') as Verdict,
          reason: str(x.reason, 400),
        }))
        .filter((x) => ids.has(x.id)),
    };
  }

  /** Step 6 – Mahsa writes the delivery report summary from the final numbers. */
  async report(b: Body) {
    const metrics = (b.metrics && typeof b.metrics === 'object' ? b.metrics : {}) as Parameters<typeof mockReport>[0];
    if (this.llm.isDemo) return { demo: true, ...mockReport(metrics) };
    const r = await this.llm.json<Body>(PROMPTS.report, { metrics, features: b.features, criteria: b.criteria });
    return {
      summary: str(r.summary, 2000),
      recommendation: str(r.recommendation, 600),
      risks: strList(r.risks, 8, 300),
    };
  }

  /** Step 7 – Negar writes the product catalog (text + picture briefs). */
  async catalog(b: Body) {
    const analysis = (b.analysis && typeof b.analysis === 'object' ? b.analysis : {}) as Body;
    const brand = (b.brand && typeof b.brand === 'object' ? b.brand : {}) as Body;
    const features = list(b.features, 40).map((f) => ({
      title: str(f.title, 200),
      description: str(f.description, 600),
      priority: str(f.priority, 20),
      passed: Number(f.passed) || 0,
      total: Number(f.total) || 0,
    }));
    const fallback = mockCatalog({
      productName: str(brand.name, 80) || str(analysis.productName, 80),
      summary: str(analysis.summary, 600),
      color: hex(brand.color),
      features,
    });
    if (this.llm.isDemo) return { demo: true, catalog: fallback };
    const r = await this.llm.json<Body>(PROMPTS.catalog, {
      brand: {
        name: str(brand.name, 80),
        latinName: str(brand.latinName, 80),
        website: str(brand.website, 120),
        color: hex(brand.color),
        notes: str(brand.notes, 1000),
        codeColors: strList(b.codeColors, 5, 9).map(hex).filter(Boolean),
      },
      analysis: { productName: analysis.productName, summary: analysis.summary, modules: analysis.modules },
      features,
      journeys: list(b.journeys, 40).map((j) => ({ feature: str(j.feature, 200), title: str(j.title, 200), steps: strList(j.steps, 8, 200) })),
    });
    return { catalog: cleanCatalog(r, fallback) };
  }

  /** Step 7 – one catalog picture (one short request per picture). */
  async catalogImage(b: Body) {
    const prompt = str(b.prompt, 1200);
    if (!prompt) throw new BadRequestException('توضیح تصویر خالی است.');
    if (this.llm.isDemo) return { demo: true, image: null };
    const r = await this.llm.image(prompt);
    return { image: r?.dataUrl ?? null, model: r?.model, unavailable: !r };
  }

  /**
   * Step 10 – Sahar: one turn of the call. Takes the user's recorded audio (base64) or typed text,
   * transcribes it (Farsi) and answers from the product knowledge the client sends.
   */
  async callTurn(b: Body) {
    const knowledge = clip(b.knowledge, CALL_KNOWLEDGE);
    const history = list(b.history, 40)
      .map((t) => ({ role: t.role === 'agent' ? 'Sahar' : 'User', text: str(t.text, 1200) }))
      .filter((t) => t.text)
      .slice(-16);

    let question = str(b.text, 1000);
    const audio = typeof b.audio === 'string' ? b.audio : '';
    this.logger.log(`turn received: audio ${Math.round((audio.length * 3) / 4 / 1024)} KB, text ${question.length} chars`);
    if (!question && audio) {
      if (this.llm.isDemo) throw new BadRequestException('در حالت نمایشی صدا پشتیبانی نمی‌شود؛ سؤالت را تایپ کن.');
      if (audio.length > 6_000_000) throw new BadRequestException('صدای ضبط‌شده خیلی طولانی است.');
      const buf = Buffer.from(audio, 'base64');
      const heard = await this.llm.transcribe(buf, str(b.mime, 80), str(b.hint, 1200));
      question = cleanTranscript(heard);
      this.logger.log(`turn: ${Math.round(buf.length / 1024)} KB ${str(b.mime, 40)} → heard ${heard.length} chars${question ? '' : ' (nothing usable)'}`);
    }
    if (!question) return { question: '', answer: '', unknown: false, end: false };

    if (this.llm.isDemo) return { demo: true, question, ...mockAnswer(question, knowledge) };
    const r = await this.llm.json<Body>(CALL_PROMPTS.answer, `KNOWLEDGE:\n${knowledge}\n\nCONVERSATION SO FAR:\n${
      history.map((t) => `${t.role}: ${t.text}`).join('\n') || '(call just started)'
    }\n\nUSER NOW SAYS:\n${question}`);
    return {
      question,
      understood: str(r.understood, 1000) || question,
      answer: str(r.answer, 2000) || 'ببخشید، متوجه نشدم. می‌شه دوباره بگید؟',
      unknown: r.unknown === true,
      end: r.end === true,
    };
  }

  /** Step 10 – speech for one sentence (mp3). null when the provider has no speech API (the call then shows text only). */
  async callSpeech(b: Body): Promise<Buffer | null> {
    const text = str(b.text, 800);
    if (!text) throw new BadRequestException('متنی برای خواندن ارسال نشده است.');
    if (this.llm.isDemo) return null;
    const asked = str(b.voice, 20);
    const voice = VOICES.includes(asked) ? asked : (process.env.AI_TTS_VOICE?.trim() || 'coral');
    return this.llm.speech(text, voice);
  }

  /** Step 10 – after hanging up: a short summary and the questions Sahar could not answer. */
  async callSummary(b: Body) {
    const turns = list(b.turns, 200)
      .map((t) => ({ role: t.role === 'agent' ? 'agent' : 'user', text: str(t.text, 1200), unknown: t.unknown === true }))
      .filter((t) => t.text);
    const unknownQs = turns.flatMap((t, i) => (t.role === 'agent' && t.unknown && turns[i - 1]?.role === 'user' ? [turns[i - 1].text] : []));
    const asked = turns.filter((t) => t.role === 'user').length;
    if (!asked) return { summary: 'در این تماس سؤالی پرسیده نشد.', unanswered: [] };
    if (this.llm.isDemo) {
      return { demo: true, summary: `در این تماس ${asked} سؤال پرسیده شد (حالت نمایشی).`, unanswered: unknownQs.slice(0, 10) };
    }
    const r = await this.llm.json<Body>(CALL_PROMPTS.summary, { product: str(b.productName, 120), transcript: turns });
    return { summary: str(r.summary, 1500), unanswered: strList(r.unanswered, 10, 300) };
  }

  /** Step 8 – Shida: general chapters of the support manual (product overview, onboarding, FAQ, escalation…). */
  async manualOverview(b: Body) {
    const analysis = (b.analysis && typeof b.analysis === 'object' ? b.analysis : {}) as Body;
    const report = (b.report && typeof b.report === 'object' ? b.report : {}) as Body;
    const features = list(b.features, 60).map((f) => ({
      title: str(f.title, 200),
      description: str(f.description, 600),
      priority: str(f.priority, 20),
      passed: Number(f.passed) || 0,
      failed: Number(f.failed) || 0,
      total: Number(f.total) || 0,
    }));
    const fallback = mockOverview({ productName: str(b.productName, 120) || str(analysis.productName, 120), summary: str(analysis.summary, 1500), features });
    if (this.llm.isDemo) return { demo: true, overview: fallback };
    const r = await this.llm.json<Body>(PROMPTS.manualOverview, {
      productName: str(b.productName, 120),
      analysis,
      features,
      journeys: list(b.journeys, 80).map((j) => ({ feature: str(j.feature, 200), title: str(j.title, 200) })),
      report: { summary: str(report.summary, 2000), risks: strList(report.risks, 10, 400) },
      sourceContext: clip(b.context, STEP_CONTEXT),
    });
    return { overview: cleanOverview(r, fallback) };
  }

  /** Step 8 – Shida: one feature chapter (one short request per feature, with that feature's code). */
  async manualFeature(b: Body) {
    const feature = (b.feature && typeof b.feature === 'object' ? b.feature : {}) as Body;
    const title = str(feature.title, 200);
    if (!title) throw new BadRequestException('ویژگی مشخص نشده است.');
    const journeys = list(b.journeys, 20).map((j) => ({ title: str(j.title, 200), steps: strList(j.steps, 15, 300) }));
    const criteria = list(b.criteria, 60).map((c) => ({
      text: str(c.text, 600),
      status: str(c.status, 20),
      note: str(c.note, 600),
    }));
    const fallback = mockFeature({ title, description: str(feature.description, 1500), journeys, criteria });
    if (this.llm.isDemo) return { demo: true, chapter: fallback };
    const sourceCode = clip(b.sourceCode, REVIEW_CODE + 5_000);
    const r = await this.llm.json<Body>(PROMPTS.manualFeature, {
      product: { name: str(b.productName, 120), summary: str((b.analysis as Body | undefined)?.summary, 1500) },
      feature: { title, description: str(feature.description, 1500), priority: str(feature.priority, 20) },
      journeys,
      criteria,
      ...(sourceCode ? { note: COMPACTION_NOTE, sourceCode } : { sourceContext: clip(b.context, STEP_CONTEXT) }),
    });
    return { chapter: cleanFeature(r, fallback) };
  }
}
