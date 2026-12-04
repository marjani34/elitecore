/**
 * Finds a product's brand colours in its source code / Markdown export, main colour first.
 *
 * Signals, strongest first:
 *  - named theme colours: `primary`, `brand`, `accent`, `theme-color` / `theme_color`, CSS variables (`--primary`,
 *    `--color-brand`…), Tailwind config objects (`primary: { DEFAULT / 500 / 600 }`), Android `colorPrimary`
 *  - Tailwind colour classes in markup (`bg-blue-600`, `from-emerald-500`…)
 *  - any other hex / rgb() / Flutter `Color(0xFF…)` literal
 * Greys, near-black and near-white are ignored (they are not brand colours); near-identical colours are merged.
 */

export interface BrandColor {
  hex: string;
  score: number;
}

type RGB = [number, number, number];

const clamp = (n: number) => Math.min(255, Math.max(0, Math.round(n)));
const toHex = ([r, g, b]: RGB) => `#${[r, g, b].map((v) => clamp(v).toString(16).padStart(2, "0")).join("")}`;

function hexToRgb(h: string): RGB | null {
  let s = h.replace("#", "").toLowerCase();
  if (s.length === 3 || s.length === 4) s = s.slice(0, 3).split("").map((c) => c + c).join("");
  if (s.length === 8) s = s.slice(0, 6);
  if (!/^[0-9a-f]{6}$/.test(s)) return null;
  return [parseInt(s.slice(0, 2), 16), parseInt(s.slice(2, 4), 16), parseInt(s.slice(4, 6), 16)];
}

function hslToRgb(h: number, s: number, l: number): RGB {
  s /= 100;
  l /= 100;
  const k = (n: number) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)));
  return [f(0) * 255, f(8) * 255, f(4) * 255];
}

/** OKLCH (Tailwind v4 / modern CSS) → sRGB. */
function oklchToRgb(L: number, C: number, H: number): RGB {
  const hr = (H * Math.PI) / 180;
  const a = C * Math.cos(hr);
  const b = C * Math.sin(hr);
  const l_ = (L + 0.3963377774 * a + 0.2158037573 * b) ** 3;
  const m_ = (L - 0.1055613458 * a - 0.0638541728 * b) ** 3;
  const s_ = (L - 0.0894841775 * a - 1.291485548 * b) ** 3;
  const lin = [
    4.0767416621 * l_ - 3.3077115913 * m_ + 0.2309699292 * s_,
    -1.2684380046 * l_ + 2.6097574011 * m_ - 0.3413193965 * s_,
    -0.0041960863 * l_ - 0.7034186147 * m_ + 1.707614701 * s_,
  ];
  const gamma = (x: number) => (x <= 0.0031308 ? 12.92 * x : 1.055 * x ** (1 / 2.4) - 0.055) * 255;
  return lin.map(gamma) as RGB;
}

/** Parses one colour value as written in code: #hex, rgb(), hsl(), oklch(), shadcn "222 47% 11%", 0xFFRRGGBB. */
function parseColor(raw: string): RGB | null {
  const v = raw.trim().replace(/^["'`]|["'`;,]+$/g, "");
  let m: RegExpExecArray | null;
  if ((m = /^#([0-9a-f]{3,8})\b/i.exec(v))) return hexToRgb(m[1]);
  if ((m = /^0x(?:ff)?([0-9a-f]{6})\b/i.exec(v))) return hexToRgb(m[1]);
  if ((m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)/i.exec(v))) return [+m[1], +m[2], +m[3]];
  if ((m = /^hsla?\(\s*([\d.]+)(?:deg)?[\s,]+([\d.]+)%[\s,]+([\d.]+)%/i.exec(v))) return hslToRgb(+m[1], +m[2], +m[3]);
  if ((m = /^oklch\(\s*([\d.]+)(%?)\s+([\d.]+)\s+([\d.]+)/i.exec(v))) return oklchToRgb(m[2] ? +m[1] / 100 : +m[1], +m[3], +m[4]);
  if ((m = /^([\d.]+)\s+([\d.]+)%\s+([\d.]+)%/.exec(v))) return hslToRgb(+m[1], +m[2], +m[3]);
  return null;
}

/** Saturation and lightness (0–1), to drop greys, near-black and near-white. */
function satLight([r, g, b]: RGB): [number, number] {
  const max = Math.max(r, g, b) / 255;
  const min = Math.min(r, g, b) / 255;
  const l = (max + min) / 2;
  const s = max === min ? 0 : (max - min) / (1 - Math.abs(2 * l - 1));
  return [s, l];
}
const isBrandish = (c: RGB) => {
  const [s, l] = satLight(c);
  return s >= 0.25 && l >= 0.15 && l <= 0.85;
};
const distance = (a: RGB, b: RGB) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Tailwind's 600 shade per hue (strong enough for a brand colour, whatever shade the code used). */
const TAILWIND: Record<string, string> = {
  red: "#dc2626",
  orange: "#ea580c",
  amber: "#d97706",
  yellow: "#ca8a04",
  lime: "#65a30d",
  green: "#16a34a",
  emerald: "#059669",
  teal: "#0d9488",
  cyan: "#0891b2",
  sky: "#0284c7",
  blue: "#2563eb",
  indigo: "#4f46e5",
  violet: "#7c3aed",
  purple: "#9333ea",
  fuchsia: "#c026d3",
  pink: "#db2777",
  rose: "#e11d48",
};

const VALUE = String.raw`(#[0-9a-fA-F]{3,8}\b|0x[0-9a-fA-F]{6,8}\b|(?:rgba?|hsla?|oklch)\([^)]*\)|\d+(?:\.\d+)?\s+\d+(?:\.\d+)?%\s+\d+(?:\.\d+)?%)`;
const ROLE_STRONG = String.raw`(?:primary|brand|theme[-_]?colou?r|main[-_]?colou?r)`;
const ROLE_SOFT = String.raw`(?:accent|secondary)`;
/** `--color-primary: …`, `primary: '#…'`, `"theme_color": "#…"`, `name="colorPrimary">#…`, `brandColor = …` */
const named = (role: string) =>
  new RegExp(String.raw`[\w-]*${role}[\w-]*["']?\s*(?:[:=]|>|\bcontent=["'])\s*["'\`]?(?:(?:const\s+)?Color\()?${VALUE}`, "gi");
/** Tailwind config object: `primary: { DEFAULT: '#…', 500: '#…' }` */
const OBJECT = new RegExp(String.raw`${ROLE_STRONG}["']?\s*:\s*\{([^{}]{0,600})\}`, "gi");
const TW_CLASS = new RegExp(
  String.raw`\b(?:bg|text|from|via|to|border|ring|fill|stroke|accent|outline|decoration|shadow|caret)-(${Object.keys(TAILWIND).join("|")})-(\d{2,3})\b`,
  "g",
);
const ANY = /#[0-9a-fA-F]{6}\b|0x[fF]{2}[0-9a-fA-F]{6}\b|rgba?\(\s*\d+[\s,]+\d+[\s,]+\d+/g;

export function findBrandColors(texts: (string | undefined | null)[], max = 5): BrandColor[] {
  const scores = new Map<string, number>();
  const add = (c: RGB | null, w: number) => {
    if (!c || !isBrandish(c)) return;
    const hex = toHex(c);
    scores.set(hex, (scores.get(hex) ?? 0) + w);
  };

  for (const text of texts) {
    if (!text) continue;
    const t = text.length > 3_000_000 ? text.slice(0, 3_000_000) : text;
    for (const m of t.matchAll(named(ROLE_STRONG))) add(parseColor(m[1]), 12);
    for (const m of t.matchAll(named(ROLE_SOFT))) add(parseColor(m[1]), 5);
    for (const m of t.matchAll(OBJECT)) {
      const body = m[1];
      const pick = /(?:DEFAULT|600|500)["']?\s*:\s*["']?([^"',\s}]+(?:\([^)]*\))?)/.exec(body);
      add(pick ? parseColor(pick[1]) : null, 12);
    }
    let tw = 0;
    for (const m of t.matchAll(TW_CLASS)) {
      if (+m[2] < 400 || tw++ > 4000) continue; // light tints are backgrounds, not the brand colour
      add(hexToRgb(TAILWIND[m[1]]), 1);
    }
    let any = 0;
    for (const m of t.matchAll(ANY)) {
      if (any++ > 20_000) break;
      add(parseColor(m[0]), 1);
    }
  }

  // Merge near-identical colours into the strongest one.
  const sorted = [...scores.entries()].sort((a, b) => b[1] - a[1]);
  const merged: { hex: string; rgb: RGB; score: number }[] = [];
  for (const [hex, score] of sorted) {
    const rgb = hexToRgb(hex)!;
    const near = merged.find((x) => distance(x.rgb, rgb) < 42);
    if (near) near.score += score;
    else merged.push({ hex, rgb, score });
  }
  return merged
    .sort((a, b) => b.score - a.score)
    .filter((x, i) => i === 0 || x.score >= 2)
    .slice(0, max)
    .map(({ hex, score }) => ({ hex, score }));
}
