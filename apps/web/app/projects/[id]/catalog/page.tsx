"use client";

import { useEffect, useState } from "react";
import { useParams } from "next/navigation";
import { Download } from "lucide-react";
import { api, errorText } from "@/lib/api";
import type { Project } from "@/lib/data";
import AuthGuard, { FullLoader } from "@/components/AuthGuard";
import CatalogPages, { PAGE_H, PAGE_W } from "@/components/catalog/CatalogPages";
import { catalogColor } from "@/lib/catalog";

/**
 * Print view of the catalog: the four pages at real A4 size.
 * "Download PDF" opens the browser's print dialog (Save as PDF), which keeps the Persian text sharp and selectable.
 */
export default function CatalogPrintPage() {
  const params = useParams<{ id: string }>();
  return <AuthGuard>{() => <PrintView id={params.id} />}</AuthGuard>;
}

function PrintView({ id }: { id: string }) {
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    api
      .getProduct(id)
      .then(setProject)
      .catch((e) => setError(errorText(e)));
  }, [id]);

  const catalog = project?.catalog;

  // Name the PDF after the product, and open the print dialog when asked to (?print=1).
  useEffect(() => {
    if (!catalog?.content) return;
    document.title = `${catalog.brand.name || "catalog"} - کاتالوگ محصول`;
    if (!new URLSearchParams(window.location.search).has("print")) return;
    let cancelled = false;
    const ready = async () => {
      await document.fonts.ready;
      await Promise.all(
        Array.from(document.images).map((img) => (img.complete ? Promise.resolve() : img.decode().catch(() => undefined))),
      );
      if (!cancelled) window.print();
    };
    const t = setTimeout(() => void ready(), 300);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [catalog]);

  if (error) return <p className="p-10 text-center text-white">{error}</p>;
  if (!project) return <FullLoader />;
  if (!catalog?.content) return <p className="p-10 text-center text-white">هنوز کاتالوگی برای این محصول ساخته نشده است.</p>;

  return (
    <div className="catalog-print min-h-screen bg-[#2a2d36] py-8">
      <style>{`
        @page { size: ${PAGE_W}px ${PAGE_H}px; margin: 0; }
        .catalog-print .catalog-page { margin: 0 auto 28px; box-shadow: 0 20px 60px -20px rgba(0,0,0,.6); }
        .catalog-print * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        @media print {
          html, body { background: #fff !important; }
          .catalog-print { background: #fff !important; padding: 0 !important; }
          .catalog-print .catalog-page { margin: 0 !important; box-shadow: none !important; break-after: page; page-break-after: always; }
          .catalog-print .catalog-page:last-child { break-after: auto; page-break-after: auto; }
          .no-print { display: none !important; }
        }
      `}</style>
      <div className="no-print sticky top-0 z-10 mx-auto mb-8 flex max-w-[794px] flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#0d1328]/95 px-5 py-3 text-sm text-slate-300 shadow-xl backdrop-blur">
        <span>
          در پنجره چاپ، مقصد را <b className="text-white">Save as PDF</b> بگذار و حاشیه‌ها را <b className="text-white">None</b>.
        </span>
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-l from-violet-500 to-fuchsia-500 px-4 py-2 font-bold text-white"
        >
          <Download className="size-4" />
          دانلود PDF
        </button>
      </div>
      <CatalogPages catalog={catalog} color={catalogColor(project, catalog)} />
    </div>
  );
}
