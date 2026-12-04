"use client";

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Download, ImagePlus, LoaderCircle, Palette, PenLine, RefreshCw, Sparkles, Trash2, Upload, Wand2, X } from "lucide-react";
import { AGENT_BY_STEP } from "@/lib/agents";
import { api, errorText } from "@/lib/api";
import { catalogColor, catalogOf, codeColorsOf, COLOR_PRESETS, saveCompany, setContentText } from "@/lib/catalog";
import { addActivity, catalogPrompt, CATALOG_SLOTS, fa, type Brand, type CatalogSlot, type Project } from "@/lib/data";
import { compressImage, pickImage } from "@/lib/image";
import CatalogPages, { Scaled, type TextPath } from "../catalog/CatalogPages";
import AgentAvatar from "../agents/AgentAvatar";
import { btn, inputCls } from "../ui";
import { AgentWorking, StepFrame, type StepProps } from "./StepFrame";

const SLOT_LABEL: Record<CatalogSlot, string> = { cover: "جلد", page1: "صفحه ۲", page2: "صفحه ۳", closing: "صفحه ۴" };

export default function CatalogStep({ project, update, status, running, busy, liveLine, onRun, onGoto }: StepProps) {
  const agent = AGENT_BY_STEP.catalog;
  const catalog = catalogOf(project);
  const content = catalog.content;
  const [editing, setEditing] = useState(false);
  const [showBrand, setShowBrand] = useState(false);
  const [slotBusy, setSlotBusy] = useState<CatalogSlot[]>([]);
  const [error, setError] = useState("");

  const setCatalog = (fn: (c: ReturnType<typeof catalogOf>) => ReturnType<typeof catalogOf>) =>
    update((x) => ({ ...x, catalog: fn(catalogOf(x)) }));

  const setBrand = (patch: Partial<Brand>) =>
    setCatalog((c) => {
      const brand = { ...c.brand, ...patch };
      saveCompany(brand);
      return { ...c, brand };
    });

  const onText = (path: TextPath, value: string) =>
    setCatalog((c) => (c.content ? { ...c, content: setContentText(c.content, path, value) } : c));

  async function regenerate(slot: CatalogSlot) {
    if (!content) return;
    setError("");
    setSlotBusy((s) => [...s, slot]);
    try {
      const r = await api.catalogImage(catalogPrompt(content, slot));
      if (!r.image) {
        setError(r.demo ? "در حالت نمایشی تصویر ساخته نمی‌شود؛ تصویر خودت را آپلود کن." : "کلید فعلی به مدل ساخت تصویر دسترسی ندارد؛ تصویر خودت را آپلود کن.");
        return;
      }
      const small = await compressImage(r.image, 1200, 0.76);
      setCatalog((c) => ({ ...c, images: { ...c.images, [slot]: small } }));
      update((x) => addActivity(x, "designer", `تصویر ${SLOT_LABEL[slot]} را دوباره ساختم.`, "done"));
    } catch (e) {
      setError(errorText(e));
    } finally {
      setSlotBusy((s) => s.filter((x) => x !== slot));
    }
  }

  async function upload(slot: CatalogSlot) {
    const file = await pickImage();
    if (!file) return;
    try {
      const small = await compressImage(file, 1200, 0.78);
      setCatalog((c) => ({ ...c, images: { ...c.images, [slot]: small } }));
    } catch (e) {
      setError(errorText(e));
    }
  }

  const removeImage = (slot: CatalogSlot) =>
    setCatalog((c) => {
      const images = { ...c.images };
      delete images[slot];
      return { ...c, images };
    });

  const download = () => window.open(`/projects/${project.id}/catalog?print=1`, "_blank");

  /* ---------- Not written yet: brand form ---------- */
  if (!content) {
    if (running) {
      return (
        <StepFrame step="catalog" status={status}>
          <AgentWorking step="catalog" liveLine={liveLine} />
        </StepFrame>
      );
    }
    return (
      <StepFrame step="catalog" status={status}>
        <div className="flex items-start gap-4 rounded-2xl border border-orange-400/20 bg-orange-500/[0.06] p-5">
          <AgentAvatar persona={agent} size={52} status="ready" />
          <div className="text-sm leading-7 text-slate-300">
            <p className="font-bold text-white">سلام، من {agent.name} هستم.</p>
            از ویژگی‌های تأییدشده و سفرهای کاربر، یک کاتالوگ چهارصفحه‌ای A4 برای مشتری می‌سازم: جلد، دو صفحه معرفی قابلیت‌ها و صفحه
            مخاطبان با کد QR. برای هر صفحه هم تصویر می‌سازم. اول مشخصات برند را کامل کن.
          </div>
        </div>
        <BrandForm brand={catalog.brand} codeColors={codeColorsOf(project)} onChange={setBrand} />
        <div className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t border-white/5 pt-5">
          <p className="text-xs text-slate-400">ساخت متن حدود ۳۰ ثانیه و هر تصویر حدود ۳۰ ثانیه طول می‌کشد.</p>
          <div className="flex flex-wrap gap-2">
            {onGoto && (
              <button onClick={() => onGoto("manual")} className={btn.ghost}>
                کاتالوگ نمی‌خواهم؛ رد شو
              </button>
            )}
            <button onClick={onRun} disabled={busy || !catalog.brand.name.trim()} className={btn.primary}>
              <Sparkles className="size-4" />
              ساخت کاتالوگ با {agent.name}
            </button>
          </div>
        </div>
      </StepFrame>
    );
  }

  /* ---------- Preview ---------- */
  const generating = running ? CATALOG_SLOTS.filter((s) => !catalog.images[s]) : [];
  const busySlots = [...generating, ...slotBusy];
  const missing = CATALOG_SLOTS.filter((s) => !catalog.images[s]).length;

  return (
    <StepFrame
      step="catalog"
      status={status}
      actions={
        <>
          <button onClick={() => setShowBrand((v) => !v)} className={btn.ghost}>
            <Palette className="size-4" />
            برند
          </button>
          <button onClick={() => setEditing((v) => !v)} className={editing ? btn.success : btn.ghost}>
            <PenLine className="size-4" />
            {editing ? "پایان ویرایش" : "ویرایش متن"}
          </button>
          <button onClick={onRun} disabled={busy} className={btn.ghost}>
            <RefreshCw className="size-4" />
            ساخت دوباره
          </button>
          <button onClick={download} disabled={running} className={btn.primary}>
            <Download className="size-4" />
            دانلود PDF
          </button>
        </>
      }
    >
      {running && (
        <div className="mb-5 flex items-center gap-3 rounded-2xl border border-orange-400/25 bg-orange-500/[0.07] px-4 py-3 text-sm text-orange-100">
          <LoaderCircle className="size-4 animate-spin" />
          {liveLine || `${agent.name} مشغول کار است…`}
        </div>
      )}
      {!running && catalog.imageNote && (
        <p className="mb-5 rounded-2xl border border-amber-400/25 bg-amber-500/[0.07] px-4 py-3 text-sm leading-7 text-amber-100">{catalog.imageNote}</p>
      )}
      {error && (
        <p className="mb-5 flex items-center justify-between gap-3 rounded-2xl border border-rose-400/25 bg-rose-500/[0.07] px-4 py-3 text-sm text-rose-100">
          {error}
          <button onClick={() => setError("")} aria-label="بستن">
            <X className="size-4" />
          </button>
        </p>
      )}
      {editing && (
        <p className="mb-5 rounded-2xl bg-white/[0.04] px-4 py-3 text-sm text-slate-300">
          روی هر متنِ خط‌چین‌دار در صفحه‌ها کلیک کن و تایپ کن؛ با کلیک بیرون از متن ذخیره می‌شود.
        </p>
      )}
      {showBrand && (
        <div className="mb-6 rounded-2xl border border-white/10 bg-white/[0.02] p-5">
          <p className="text-sm font-bold text-white">مشخصات برند</p>
          <p className="mt-1 text-xs text-slate-400">تغییر رنگ، نام، لوگو و اطلاعات تماس فوراً در کاتالوگ اعمال می‌شود؛ نیازی به ساخت دوباره نیست.</p>
          <BrandForm brand={catalog.brand} codeColors={codeColorsOf(project)} onChange={setBrand} compact />
        </div>
      )}

      <Preview>
        {(width) => (
          <CatalogPages
            catalog={catalog}
            color={catalogColor(project, catalog)}
            editing={editing}
            onText={onText}
            busySlots={busySlots}
            wrap={(page, i) => {
              const slot = CATALOG_SLOTS[i];
              const isBusy = busySlots.includes(slot);
              return (
                <div className="flex flex-col items-center gap-3">
                  <Scaled width={width}>{page}</Scaled>
                  <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
                    <span className="text-slate-500">تصویر {SLOT_LABEL[slot]}:</span>
                    <button onClick={() => void regenerate(slot)} disabled={isBusy || running} className="inline-flex items-center gap-1 rounded-lg bg-white/[0.05] px-2.5 py-1.5 text-slate-200 hover:bg-white/10 disabled:opacity-40">
                      {isBusy ? <LoaderCircle className="size-3.5 animate-spin" /> : <Wand2 className="size-3.5" />}
                      تصویر جدید
                    </button>
                    <button onClick={() => void upload(slot)} disabled={isBusy} className="inline-flex items-center gap-1 rounded-lg bg-white/[0.05] px-2.5 py-1.5 text-slate-200 hover:bg-white/10 disabled:opacity-40">
                      <Upload className="size-3.5" />
                      آپلود
                    </button>
                    {catalog.images[slot] && (
                      <button onClick={() => removeImage(slot)} disabled={isBusy} className="inline-flex items-center gap-1 rounded-lg px-2 py-1.5 text-slate-500 hover:bg-white/5 hover:text-rose-300 disabled:opacity-40" aria-label="حذف تصویر">
                        <Trash2 className="size-3.5" />
                      </button>
                    )}
                  </div>
                </div>
              );
            }}
          />
        )}
      </Preview>

      {!running && missing > 0 && (
        <p className="mt-6 text-center text-xs text-slate-500">
          {fa(missing)} صفحه هنوز تصویر ندارد؛ در PDF به‌جای آن یک طرح رنگی ساده چاپ می‌شود.
        </p>
      )}

      {onGoto && !running && (
        <button
          onClick={() => onGoto("manual")}
          className="mt-8 flex w-full items-center gap-4 rounded-2xl border border-lime-400/25 bg-gradient-to-l from-lime-500/[0.1] to-transparent p-5 text-right transition hover:border-lime-400/50"
        >
          <AgentAvatar persona={AGENT_BY_STEP.manual} size={48} status={project.manual ? "done" : "ready"} />
          <div className="min-w-0 flex-1">
            <p className="font-bold text-white">مرحله بعد (اختیاری): راهنمای پشتیبانی</p>
            <p className="mt-1 text-sm text-slate-400">
              {AGENT_BY_STEP.manual.name} سند آموزشی کامل تیم پشتیبانی را می‌نویسد: معرفی محصول، ویژگی‌ها، سفرها، پرسش‌های متداول و عیب‌یابی.
            </p>
          </div>
          <ArrowLeft className="size-5 shrink-0 text-lime-300" />
        </button>
      )}
    </StepFrame>
  );
}

/** Two pages per row on wide screens, one on narrow ones. */
function Preview({ children }: { children: (pageWidth: number) => React.ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);
  const [w, setW] = useState(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setW(e.contentRect.width));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const cols = w > 640 ? 2 : 1;
  const pageWidth = Math.max(200, Math.floor((w - (cols - 1) * 24) / cols));
  return (
    <div ref={ref} className="grid gap-x-6 gap-y-8" style={{ gridTemplateColumns: `repeat(${cols}, minmax(0, 1fr))` }}>
      {w > 0 && children(pageWidth)}
    </div>
  );
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block text-xs font-semibold text-slate-300">{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] text-slate-500">{hint}</span>}
    </label>
  );
}

function LogoPicker({ label, value, onChange }: { label: string; value?: string; onChange: (v: string | undefined) => void }) {
  const choose = async () => {
    const file = await pickImage();
    if (file) onChange(await compressImage(file, 400, 0.9, true));
  };
  return (
    <div>
      <span className="mb-1.5 block text-xs font-semibold text-slate-300">{label}</span>
      <div className="flex items-center gap-3">
        <button type="button" onClick={() => void choose()} className="grid size-14 place-items-center overflow-hidden rounded-xl border border-dashed border-white/20 bg-white/[0.04] hover:bg-white/[0.08]">
          {value ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={value} alt="" className="size-full bg-white object-contain p-1" />
          ) : (
            <ImagePlus className="size-5 text-slate-400" />
          )}
        </button>
        {value && (
          <button type="button" onClick={() => onChange(undefined)} className="text-xs text-slate-400 hover:text-rose-300">
            حذف
          </button>
        )}
      </div>
    </div>
  );
}

function BrandForm({
  brand,
  codeColors,
  onChange,
  compact,
}: {
  brand: Brand;
  codeColors: string[];
  onChange: (patch: Partial<Brand>) => void;
  compact?: boolean;
}) {
  const swatch = (hex: string, title: string) => (
    <button
      key={hex}
      type="button"
      title={title}
      onClick={() => onChange({ color: hex })}
      className="size-8 rounded-full ring-offset-2 ring-offset-[#0d1328] transition"
      style={{ background: hex, boxShadow: brand.color === hex ? `0 0 0 2px #0d1328, 0 0 0 4px ${hex}` : undefined }}
    />
  );
  const presets = COLOR_PRESETS.filter((c) => !codeColors.includes(c.hex));
  return (
    <div className="mt-5 space-y-6">
      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="نام محصول (روی جلد)">
          <input className={inputCls} value={brand.name} onChange={(e) => onChange({ name: e.target.value })} placeholder="مثلاً چیستی" />
        </Field>
        <Field label="نام لاتین (نوار بالای صفحه‌ها)" hint="اگر خالی بماند از نام وب‌سایت ساخته می‌شود.">
          <input dir="ltr" className={inputCls} value={brand.latinName} onChange={(e) => onChange({ latinName: e.target.value })} placeholder="CHEESTEE" />
        </Field>
        <Field label="وب‌سایت محصول" hint="کد QR صفحه آخر به این آدرس می‌رود.">
          <input dir="ltr" className={inputCls} value={brand.website} onChange={(e) => onChange({ website: e.target.value })} placeholder="cheestee.com" />
        </Field>
        <div>
          <span className="mb-1.5 block text-xs font-semibold text-slate-300">رنگ برند</span>
          {codeColors.length > 0 && (
            <div className="mb-2.5 flex flex-wrap items-center gap-2 rounded-xl bg-white/[0.04] p-2 ring-1 ring-white/10">
              <span className="text-[11px] font-semibold text-slate-400">رنگ‌های کد محصول</span>
              <button
                type="button"
                onClick={() => onChange({ color: "" })}
                title="همیشه رنگ اصلی کد محصول"
                className={`rounded-full px-2.5 py-1 text-[11px] font-semibold transition ${
                  brand.color ? "bg-white/[0.06] text-slate-300 hover:bg-white/10" : "bg-emerald-400/15 text-emerald-200 ring-1 ring-emerald-300/40"
                }`}
              >
                خودکار
              </button>
              {codeColors.map((hex, i) => swatch(hex, i === 0 ? `رنگ اصلی کد (${hex})` : hex))}
            </div>
          )}
          <div className="flex flex-wrap items-center gap-2">
            {presets.map((c) => swatch(c.hex, c.name))}
            <input
              type="color"
              value={brand.color || codeColors[0] || "#2563c9"}
              onChange={(e) => onChange({ color: e.target.value })}
              className="size-8 cursor-pointer rounded-full border-0 bg-transparent"
              title="رنگ دلخواه"
            />
            {!brand.color && (
              <span className="text-[11px] text-slate-500">{codeColors.length ? "خالی = رنگ اصلی کد محصول" : "خالی = انتخاب با نگار"}</span>
            )}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap gap-8">
        <LogoPicker label="لوگوی محصول (اختیاری، روی جلد)" value={brand.logo} onChange={(logo) => onChange({ logo })} />
        <LogoPicker label="لوگوی شرکت (پایین صفحه‌ها)" value={brand.companyLogo} onChange={(companyLogo) => onChange({ companyLogo })} />
      </div>
      {!compact && (
        <Field label="توضیح برای نگار (اختیاری)" hint="مخاطب اصلی، لحن، نکته‌ای که باید حتماً گفته شود…">
          <textarea className={`${inputCls} min-h-20`} value={brand.notes} onChange={(e) => onChange({ notes: e.target.value })} placeholder="مثلاً: مخاطب اصلی دانش‌آموزان و والدین هستند؛ لحن صمیمی." />
        </Field>
      )}
      <div>
        <p className="text-xs font-semibold text-slate-300">اطلاعات شرکت (پایین همه صفحه‌ها؛ برای محصولات بعدی هم به خاطر سپرده می‌شود)</p>
        <div className="mt-3 grid gap-4 sm:grid-cols-3">
          <input className={inputCls} value={brand.companyName} onChange={(e) => onChange({ companyName: e.target.value })} placeholder="نام شرکت" />
          <input dir="ltr" className={inputCls} value={brand.companyWebsite} onChange={(e) => onChange({ companyWebsite: e.target.value })} placeholder="rastano.com" />
          <input dir="ltr" className={inputCls} value={brand.companyPhone} onChange={(e) => onChange({ companyPhone: e.target.value })} placeholder="021-91098544" />
        </div>
        <input className={`${inputCls} mt-3`} value={brand.companyAddress} onChange={(e) => onChange({ companyAddress: e.target.value })} placeholder="آدرس شرکت" />
      </div>
    </div>
  );
}
