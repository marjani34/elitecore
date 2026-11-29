"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { Download } from "lucide-react";
import { api, errorText } from "@/lib/api";
import type { Project } from "@/lib/data";
import { buildManual, manualTitle } from "@/lib/manual-doc";
import AuthGuard, { FullLoader } from "@/components/AuthGuard";
import ManualDocument from "@/components/manual/ManualDocument";

/** Print view of the support manual (A4, Save as PDF). */
export default function ManualPrintPage() {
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

  const blocks = useMemo(() => (project ? buildManual(project) : []), [project]);

  useEffect(() => {
    if (!project?.manual) return;
    document.title = `راهنمای پشتیبانی ${manualTitle(project)}`;
    if (!new URLSearchParams(window.location.search).has("print")) return;
    let cancelled = false;
    const t = setTimeout(() => {
      void document.fonts.ready.then(() => !cancelled && window.print());
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [project]);

  if (error) return <p className="p-10 text-center text-white">{error}</p>;
  if (!project) return <FullLoader />;
  if (!project.manual) return <p className="p-10 text-center text-white">هنوز راهنمای پشتیبانی برای این محصول نوشته نشده است.</p>;

  return (
    <div className="manual-print min-h-screen bg-[#2a2d36] py-8">
      <style>{`
        @page { size: A4; margin: 18mm 16mm; }
        .manual-print * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
        @media print {
          html, body { background: #fff !important; }
          .manual-print { background: #fff !important; padding: 0 !important; }
          .manual-print .manual-paper { box-shadow: none !important; padding: 0 !important; max-width: none !important; border-radius: 0 !important; }
          .manual-print .manual-h1 { break-before: page; margin-top: 0 !important; }
          .manual-print .manual-title { padding-top: 60mm; }
          .manual-print .manual-toc { break-after: page; }
          .manual-print h3, .manual-print h4, .manual-print .manual-qa p:first-child { break-after: avoid; }
          .manual-print tr, .manual-print .manual-qa { break-inside: avoid; }
          .no-print { display: none !important; }
        }
      `}</style>
      <div className="no-print sticky top-0 z-10 mx-auto mb-8 flex max-w-[820px] flex-wrap items-center justify-between gap-3 rounded-2xl bg-[#0d1328]/95 px-5 py-3 text-sm text-slate-300 shadow-xl backdrop-blur">
        <span>
          در پنجره چاپ، مقصد را <b className="text-white">Save as PDF</b> بگذار.
        </span>
        <button
          onClick={() => window.print()}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-l from-violet-500 to-fuchsia-500 px-4 py-2 font-bold text-white"
        >
          <Download className="size-4" />
          دانلود PDF
        </button>
      </div>
      <div className="manual-paper mx-auto max-w-[820px] rounded-3xl bg-white p-12 shadow-2xl">
        <ManualDocument blocks={blocks} />
      </div>
    </div>
  );
}
