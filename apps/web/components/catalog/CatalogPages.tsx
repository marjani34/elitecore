"use client";

import { createContext, Fragment, useContext } from "react";
import {
  Bell,
  BookOpen,
  BarChart3,
  CalendarDays,
  CircleCheck,
  ClipboardList,
  Heart,
  House,
  ImageIcon,
  Layers,
  MessageCircle,
  School,
  Search,
  Settings,
  ShieldCheck,
  Smartphone,
  Sparkles,
  Target,
  TrendingUp,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { Brand, Catalog, CatalogCard, CatalogIcon, CatalogPage, CatalogSlot } from "@/lib/data";
import { qrPath } from "@/lib/qr";

/** A4 at 96 dpi. The print page uses the same size, so preview and PDF match exactly. */
export const PAGE_W = 794;
export const PAGE_H = 1123;

const ICONS: Record<CatalogIcon, LucideIcon> = {
  chat: MessageCircle,
  book: BookOpen,
  check: CircleCheck,
  chart: BarChart3,
  users: Users,
  home: House,
  school: School,
  wallet: Wallet,
  shield: ShieldCheck,
  sparkles: Sparkles,
  bell: Bell,
  calendar: CalendarDays,
  search: Search,
  phone: Smartphone,
  settings: Settings,
  heart: Heart,
  target: Target,
  layers: Layers,
  clipboard: ClipboardList,
  trending: TrendingUp,
};

/* ---------- Colour theme from one brand colour ---------- */

function parse(hex: string): [number, number, number] {
  const h = /^#?([0-9a-f]{6})$/i.exec(hex.trim())?.[1] ?? "6d4fc2";
  return [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
}
function mix(a: string, b: string, t: number): string {
  const x = parse(a);
  const y = parse(b);
  return `#${x.map((v, i) => Math.round(v + (y[i] - v) * t).toString(16).padStart(2, "0")).join("")}`;
}

export interface Theme {
  primary: string;
  dark: string;
  deep: string;
  accent: string;
  tint: string;
  soft: string;
  paper: string;
  ink: string;
  muted: string;
  line: string;
}

export function themeOf(color: string): Theme {
  const primary = mix(color, color, 0);
  return {
    primary,
    dark: mix(primary, "#0c0a18", 0.72),
    deep: mix(primary, "#0c0a18", 0.6),
    accent: mix(primary, "#ffffff", 0.62),
    tint: mix(primary, "#ffffff", 0.86),
    soft: mix(primary, "#ffffff", 0.94),
    paper: mix(primary, "#ffffff", 0.975),
    ink: mix(primary, "#0c0a18", 0.8),
    muted: "#5b6070",
    line: mix(primary, "#ffffff", 0.82),
  };
}

export const latinOf = (b: Brand) =>
  (b.latinName || b.website.replace(/^https?:\/\//, "").replace(/^www\./, "").split(/[./]/)[0] || "PRODUCT").toUpperCase();

/* ---------- Inline text editing ---------- */

export type TextPath = (string | number)[];
interface EditCtx {
  editing: boolean;
  onText?: (path: TextPath, value: string) => void;
}
const Edit = createContext<EditCtx>({ editing: false });

function T({ path, value, style }: { path: TextPath; value: string; style?: React.CSSProperties }) {
  const { editing, onText } = useContext(Edit);
  if (!editing || !onText) return <span style={style}>{value}</span>;
  return (
    <span
      style={{ ...style, outline: "1.5px dashed rgba(251,146,60,.8)", outlineOffset: 3, borderRadius: 4, cursor: "text" }}
      contentEditable
      suppressContentEditableWarning
      onBlur={(e) => {
        const v = (e.currentTarget.textContent ?? "").trim();
        if (v !== value) onText(path, v);
      }}
    >
      {value}
    </span>
  );
}

/* ---------- Pages ---------- */

export interface CatalogPagesProps {
  catalog: Catalog;
  editing?: boolean;
  onText?: (path: TextPath, value: string) => void;
  /** Extra controls drawn over each picture in the preview (hidden when printing). */
  imageTools?: (slot: CatalogSlot) => React.ReactNode;
  /** Slots whose picture is being generated right now. */
  busySlots?: CatalogSlot[];
  /** Wraps each page (the preview scales each one down). */
  wrap?: (page: React.ReactNode, index: number) => React.ReactNode;
  /** Colour to use (see catalogColor: the admin's choice, else the code's main colour, else Negar's pick). */
  color?: string;
}

export default function CatalogPages({ catalog, editing = false, onText, imageTools, busySlots = [], wrap = (x) => x, color }: CatalogPagesProps) {
  const c = catalog.content;
  if (!c) return null;
  const brand = catalog.brand;
  const t = themeOf(color || brand.color || c.themeColor);
  const pic = (slot: CatalogSlot) => (
    <Picture slot={slot} src={catalog.images[slot]} t={t} tools={imageTools?.(slot)} busy={busySlots.includes(slot)} />
  );

  return (
    <Edit.Provider value={{ editing, onText }}>
      {[
        <Cover key="cover" brand={brand} t={t} c={c.cover} picture={pic("cover")} />,
        ...c.pages.slice(0, 2).map((p, i) => (
          <Inner key={`p${i}`} n={i + 2} brand={brand} t={t} p={p} base={["pages", i]} picture={pic(i === 0 ? "page1" : "page2")} />
        )),
        <Closing key="closing" brand={brand} t={t} c={c.closing} picture={pic("closing")} />,
      ].map((page, i) => (
        <Fragment key={i}>{wrap(page, i)}</Fragment>
      ))}
    </Edit.Provider>
  );
}

function Sheet({ dark, t, brand, label, labelPath, n, children }: {
  dark?: boolean;
  t: Theme;
  brand: Brand;
  label: string;
  labelPath: TextPath;
  n: number;
  children: React.ReactNode;
}) {
  const line = dark ? "rgba(255,255,255,.14)" : t.line;
  return (
    <div
      className="catalog-page"
      dir="rtl"
      style={{
        width: PAGE_W,
        height: PAGE_H,
        background: dark ? t.dark : t.paper,
        color: dark ? "#fff" : t.ink,
        position: "relative",
        overflow: "hidden",
        display: "flex",
        flexDirection: "column",
        padding: "0 52px",
        fontFamily: "Vazirmatn, sans-serif",
        boxSizing: "border-box",
      }}
    >
      <header style={{ height: 82, display: "flex", alignItems: "center", justifyContent: "space-between", borderBottom: `1px solid ${line}`, flexShrink: 0 }}>
        <T path={labelPath} value={label} style={{ fontSize: 14, fontWeight: 800, color: dark ? "#fff" : t.primary }} />
        <span dir="ltr" style={{ fontSize: 11, fontWeight: 800, letterSpacing: ".09em", color: dark ? t.accent : t.primary }}>
          {latinOf(brand)} <span style={{ opacity: 0.55, margin: "0 4px" }}>/</span> PRODUCT CATALOG
        </span>
      </header>
      <main style={{ flex: 1, display: "flex", flexDirection: "column", paddingTop: 34, minHeight: 0 }}>{children}</main>
      <footer style={{ height: 96, flexShrink: 0, borderTop: `1px solid ${line}`, display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          {brand.companyLogo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={brand.companyLogo} alt="" style={{ height: 38, maxWidth: 90, objectFit: "contain" }} />
          )}
          <div style={{ fontSize: 11.5, lineHeight: 1.9, color: dark ? "rgba(255,255,255,.72)" : t.muted }}>
            <div dir="ltr" style={{ textAlign: "right" }}>
              {[brand.companyWebsite, brand.companyPhone].filter(Boolean).join("  |  ") || brand.companyName}
            </div>
            {brand.companyAddress && <div>{brand.companyAddress}</div>}
          </div>
        </div>
        <span dir="ltr" style={{ fontSize: 12, fontWeight: 700, color: dark ? "rgba(255,255,255,.6)" : t.muted }}>
          {String(n).padStart(2, "0")}
        </span>
      </footer>
    </div>
  );
}

function Headline({ path, value, size = 38, color }: { path: TextPath; value: string; size?: number; color: string }) {
  return (
    <h2 style={{ margin: 0, fontSize: size, lineHeight: 1.45, fontWeight: 900, color }}>
      <T path={path} value={value} />
    </h2>
  );
}

function Intro({ path, value, color }: { path: TextPath; value: string; color: string }) {
  return (
    <p style={{ margin: "10px 0 0", fontSize: 15, lineHeight: 2, color, maxWidth: 600 }}>
      <T path={path} value={value} />
    </p>
  );
}

function Picture({ slot, src, t, tools, busy }: { slot: CatalogSlot; src?: string; t: Theme; tools?: React.ReactNode; busy: boolean }) {
  return (
    <div
      style={{
        position: "relative",
        flex: 1,
        minHeight: 250,
        maxHeight: 560,
        marginTop: 24,
        borderRadius: 24,
        overflow: "hidden",
        background: `linear-gradient(135deg, ${t.tint}, ${t.soft} 55%, ${t.accent})`,
      }}
    >
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={src} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", objectFit: "cover" }} />
      ) : (
        <div style={{ position: "absolute", inset: 0, display: "grid", placeItems: "center" }}>
          <div style={{ position: "absolute", width: 260, height: 260, borderRadius: "50%", background: t.accent, opacity: 0.35, top: -60, left: -40 }} />
          <div style={{ position: "absolute", width: 180, height: 180, borderRadius: "50%", background: t.primary, opacity: 0.12, bottom: -50, right: 40 }} />
          <div style={{ display: "grid", placeItems: "center", width: 92, height: 92, borderRadius: 26, background: "#fff", boxShadow: `0 20px 50px -20px ${t.primary}` }}>
            {busy ? <span className="catalog-spin" style={{ width: 34, height: 34, borderRadius: "50%", border: `4px solid ${t.tint}`, borderTopColor: t.primary }} /> : <ImageIcon size={40} color={t.primary} />}
          </div>
        </div>
      )}
      {busy && src && <div style={{ position: "absolute", inset: 0, background: "rgba(255,255,255,.45)" }} />}
      {tools && (
        <div className="no-print" data-slot={slot} style={{ position: "absolute", top: 14, left: 14, display: "flex", gap: 8 }}>
          {tools}
        </div>
      )}
    </div>
  );
}

function Card({ card, t, dark, path }: { card: CatalogCard; t: Theme; dark?: boolean; path: TextPath }) {
  const Icon = ICONS[card.icon] ?? Sparkles;
  return (
    <div
      style={{
        flex: 1,
        minWidth: 0,
        borderRadius: 18,
        padding: "18px 18px 20px",
        background: dark ? "rgba(255,255,255,.07)" : "#fff",
        border: `1px solid ${dark ? "rgba(255,255,255,.08)" : t.line}`,
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <span style={{ display: "grid", placeItems: "center", width: 34, height: 34, borderRadius: 10, flexShrink: 0, background: dark ? "rgba(255,255,255,.1)" : t.tint }}>
          <Icon size={18} color={dark ? t.accent : t.primary} />
        </span>
        <T path={[...path, "title"]} value={card.title} style={{ fontSize: 15.5, fontWeight: 800, color: dark ? "#fff" : t.ink }} />
      </div>
      <p style={{ margin: "10px 0 0", fontSize: 12.5, lineHeight: 1.9, color: dark ? "rgba(255,255,255,.72)" : t.muted }}>
        <T path={[...path, "text"]} value={card.text} />
      </p>
    </div>
  );
}

function Cards({ cards, t, dark, base }: { cards: CatalogCard[]; t: Theme; dark?: boolean; base: TextPath }) {
  return (
    <div style={{ display: "flex", gap: 14, marginTop: 22, flexShrink: 0 }}>
      {cards.map((card, i) => (
        <Card key={i} card={card} t={t} dark={dark} path={[...base, "cards", i]} />
      ))}
    </div>
  );
}

function Cover({ brand, t, c, picture }: { brand: Brand; t: Theme; c: NonNullable<Catalog["content"]>["cover"]; picture: React.ReactNode }) {
  return (
    <Sheet dark t={t} brand={brand} label={c.eyebrow} labelPath={["cover", "eyebrow"]} n={1}>
      {brand.logo ? (
        <div style={{ width: 96, height: 96, borderRadius: 18, background: "#fff", display: "grid", placeItems: "center", padding: 10, boxSizing: "border-box", marginBottom: 18 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={brand.logo} alt="" style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain" }} />
        </div>
      ) : (
        <h1 style={{ margin: 0, fontSize: 62, lineHeight: 1.3, fontWeight: 900, color: "#fff" }}>{brand.name}</h1>
      )}
      <Headline path={["cover", "headline"]} value={c.headline} size={36} color={brand.logo ? "#fff" : t.accent} />
      <Intro path={["cover", "intro"]} value={c.intro} color="rgba(255,255,255,.78)" />
      {picture}
      <Cards cards={c.cards} t={t} dark base={["cover"]} />
      <div style={{ height: 30, flexShrink: 0 }} />
    </Sheet>
  );
}

function Inner({ n, brand, t, p, base, picture }: { n: number; brand: Brand; t: Theme; p: CatalogPage; base: TextPath; picture: React.ReactNode }) {
  return (
    <Sheet t={t} brand={brand} label={p.label} labelPath={[...base, "label"]} n={n}>
      <Headline path={[...base, "headline"]} value={p.headline} color={t.ink} />
      <Intro path={[...base, "intro"]} value={p.intro} color={t.muted} />
      {picture}
      {p.steps && (
        <div style={{ display: "flex", gap: 12, marginTop: 22, flexShrink: 0 }}>
          {p.steps.map((s, i) => (
            <div key={i} style={{ flex: 1, borderRadius: 12, background: t.tint, padding: "11px 16px", fontSize: 13.5, fontWeight: 800, color: t.ink }}>
              <T path={[...base, "steps", i]} value={s} />
            </div>
          ))}
        </div>
      )}
      {p.highlight && (
        <div style={{ marginTop: 22, flexShrink: 0 }}>
          <div style={{ borderRadius: 14, background: t.tint, padding: "14px 18px", fontSize: 16, fontWeight: 800, color: t.ink }}>
            <T path={[...base, "highlight", "title"]} value={p.highlight.title} />
          </div>
          <p style={{ margin: "10px 0 0", borderRadius: 14, background: "#fff", border: `1px solid ${t.line}`, padding: "14px 18px", fontSize: 13.5, lineHeight: 2, color: t.muted }}>
            <T path={[...base, "highlight", "text"]} value={p.highlight.text} />
          </p>
        </div>
      )}
      {!p.highlight && <Cards cards={p.cards} t={t} base={base} />}
      <div style={{ height: 30, flexShrink: 0 }} />
    </Sheet>
  );
}

function Closing({ brand, t, c, picture }: { brand: Brand; t: Theme; c: NonNullable<Catalog["content"]>["closing"]; picture: React.ReactNode }) {
  const site = brand.website.replace(/^https?:\/\//, "").replace(/\/$/, "");
  const qr = site ? qrPath(brand.website.startsWith("http") ? brand.website : `https://${site}`) : null;
  return (
    <Sheet t={t} brand={brand} label={c.label} labelPath={["closing", "label"]} n={4}>
      <Headline path={["closing", "headline"]} value={c.headline} color={t.ink} />
      <Intro path={["closing", "intro"]} value={c.intro} color={t.muted} />
      {picture}
      <Cards cards={c.cards} t={t} base={["closing"]} />
      <div style={{ marginTop: 22, flexShrink: 0, borderRadius: 20, background: t.dark, padding: "18px 22px", display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
          {qr && (
            <svg viewBox={`0 0 ${qr.size} ${qr.size}`} width={84} height={84} style={{ background: "#fff", borderRadius: 12, padding: 2 }} shapeRendering="crispEdges">
              <path d={qr.d} fill={t.dark} />
            </svg>
          )}
          <T path={["closing", "cta", "title"]} value={c.cta.title} style={{ fontSize: 21, fontWeight: 900, color: "#fff" }} />
        </div>
        {site && (
          <span dir="ltr" style={{ fontSize: 17, fontWeight: 800, color: t.accent }}>
            {site}
          </span>
        )}
      </div>
      <div style={{ height: 30, flexShrink: 0 }} />
    </Sheet>
  );
}

/** A page scaled down for the preview grid. */
export function Scaled({ width, children }: { width: number; children: React.ReactNode }) {
  const s = width / PAGE_W;
  return (
    <div style={{ width, height: PAGE_H * s, position: "relative", overflow: "hidden", borderRadius: 10, boxShadow: "0 25px 60px -30px rgba(0,0,0,.8)" }}>
      <div dir="ltr" style={{ position: "absolute", top: 0, left: 0, width: PAGE_W, transform: `scale(${s})`, transformOrigin: "top left" }}>
        {children}
      </div>
    </div>
  );
}
