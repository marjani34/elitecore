import { list, str, strList } from '../common/clean';

/** Icons the catalog renderer knows (mapped to lucide icons on the client). */
export const CATALOG_ICONS = [
  'chat', 'book', 'check', 'chart', 'users', 'home', 'school', 'wallet', 'shield', 'sparkles',
  'bell', 'calendar', 'search', 'phone', 'settings', 'heart', 'target', 'layers', 'clipboard', 'trending',
] as const;
type Icon = (typeof CATALOG_ICONS)[number];

export interface CatalogCard { icon: Icon; title: string; text: string }
export interface CatalogPage {
  label: string;
  headline: string;
  intro: string;
  highlight: { title: string; text: string } | null;
  steps: string[] | null;
  cards: CatalogCard[];
  image: string;
}
export interface CatalogContent {
  themeColor: string;
  cover: { eyebrow: string; headline: string; intro: string; cards: CatalogCard[]; image: string };
  pages: CatalogPage[];
  closing: { label: string; headline: string; intro: string; cards: CatalogCard[]; cta: { title: string }; image: string };
}

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {});
const icon = (v: unknown, i: number): Icon =>
  (CATALOG_ICONS as readonly string[]).includes(v as string) ? (v as Icon) : (['sparkles', 'book', 'check'] as Icon[])[i % 3];
export const hex = (v: unknown): string => (typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v.trim()) ? v.trim().toLowerCase() : '');

function cards(v: unknown, min: number, max: number, fallback: CatalogCard[]): CatalogCard[] {
  const out = list(v, max)
    .map((c, i) => ({ icon: icon(c.icon, i), title: str(c.title, 40), text: str(c.text, 90) }))
    .filter((c) => c.title);
  return out.length >= min ? out : fallback.slice(0, Math.max(min, Math.min(max, fallback.length)));
}

/** Makes AI output safe and complete; anything missing comes from the fallback catalog. */
export function cleanCatalog(raw: unknown, fb: CatalogContent): CatalogContent {
  const r = obj(raw);
  const cover = obj(r.cover);
  const closing = obj(r.closing);
  const pages = list(r.pages, 2);
  return {
    themeColor: hex(r.themeColor) || fb.themeColor,
    cover: {
      eyebrow: str(cover.eyebrow, 60) || fb.cover.eyebrow,
      headline: str(cover.headline, 80) || fb.cover.headline,
      intro: str(cover.intro, 260) || fb.cover.intro,
      cards: cards(cover.cards, 3, 3, fb.cover.cards),
      image: str(cover.image, 900) || fb.cover.image,
    },
    pages: [0, 1].map((i) => {
      const p = pages[i] ?? {};
      const f = fb.pages[i];
      const hl = obj(p.highlight);
      const steps = strList(p.steps, 3, 30);
      return {
        label: str(p.label, 40) || f.label,
        headline: str(p.headline, 80) || f.headline,
        intro: str(p.intro, 280) || f.intro,
        highlight: str(hl.title, 90) && str(hl.text, 360) ? { title: str(hl.title, 90), text: str(hl.text, 360) } : null,
        steps: steps.length === 3 ? steps : null,
        cards: cards(p.cards, 2, 3, f.cards),
        image: str(p.image, 900) || f.image,
      };
    }),
    closing: {
      label: str(closing.label, 40) || fb.closing.label,
      headline: str(closing.headline, 80) || fb.closing.headline,
      intro: str(closing.intro, 280) || fb.closing.intro,
      cards: cards(closing.cards, 2, 3, fb.closing.cards),
      cta: { title: str(obj(closing.cta).title, 50) || fb.closing.cta.title },
      image: str(closing.image, 900) || fb.closing.image,
    },
  };
}

interface FeatureLite { title: string; description: string }

/** Demo / fallback catalog built from the analysis and features. */
export function mockCatalog(input: { productName: string; summary: string; color: string; features: FeatureLite[] }): CatalogContent {
  const name = input.productName || 'محصول';
  const f = input.features.length ? input.features : [{ title: 'امکانات اصلی', description: input.summary }];
  const at = (i: number) => f[i % f.length];
  const short = (s: string, n = 9) => s.split(/\s+/).slice(0, n).join(' ');
  const card = (i: number, ic: Icon): CatalogCard => ({ icon: ic, title: short(at(i).title, 3), text: short(at(i).description) });
  const color = input.color || '#6d4fc2';
  const scene = (s: string) =>
    `Photorealistic premium product catalog photo, ${s}, a modern device showing a clean abstract interface made of soft rounded cards in ${color}, no text, no letters, no logos, soft natural light, shallow depth of field, ${color} accents in decor.`;
  return {
    themeColor: color,
    cover: {
      eyebrow: 'معرفی محصول',
      headline: short(input.summary, 6) || `آشنایی با ${name}`,
      intro: short(input.summary, 26),
      cards: [card(0, 'sparkles'), card(1, 'book'), card(2, 'check')],
      image: scene('hero still life of a tablet on a tidy desk with books and a plant'),
    },
    pages: [
      {
        label: short(at(0).title, 3),
        headline: `از ${short(at(0).title, 3)} تا نتیجه`,
        intro: short(at(0).description, 28),
        highlight: null,
        steps: [short(at(0).title, 2), short(at(1).title, 2), short(at(2).title, 2)],
        cards: [card(0, 'layers'), card(1, 'target')],
        image: scene('a person using the product on a laptop in a bright modern room'),
      },
      {
        label: short(at(3).title, 3),
        headline: short(at(3).title, 6),
        intro: short(at(3).description, 28),
        highlight: null,
        steps: null,
        cards: [card(3, 'chart'), card(4, 'shield')],
        image: scene('a smartphone on a stand next to a notebook and a coffee cup'),
      },
    ],
    closing: {
      label: 'مخاطبان',
      headline: `${name} برای همه`,
      intro: short(input.summary, 28),
      cards: [card(5, 'users'), card(6, 'home'), card(7, 'school')],
      cta: { title: `آشنایی با ${name}` },
      image: scene('two people looking at a tablet together at home, friendly and natural'),
    },
  };
}
