"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { Download } from "lucide-react";
import { api, errorText } from "@/lib/api";
import { fa, type Project } from "@/lib/data";
import AuthGuard, { FullLoader } from "@/components/AuthGuard";
import { canPrint, isPrintPart, PACK_PARTS, PackCover, PART_TITLE, PRINT_PARTS, PrintSection, type PrintPart } from "@/components/print/PrintSections";
import "@/components/print/print.css";

/**
 * Print / PDF view for any step: /projects/<id>/print?part=features (or part=all for the full handover pack;
 * &manual=1 adds the support manual to the pack; &print=1 opens the print dialog right away).
 */
export default function PrintPage() {
  const params = useParams<{ id: string }>();
  return <AuthGuard>{() => <PrintView id={params.id} />}</AuthGuard>;
}

/** Escapes text for a CSS string (running header). */
const cssText = (s: string) => `"${s.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, " ")}"`;

function PrintView({ id }: { id: string }) {
  const router = useRouter();
  const search = useSearchParams();
  const [project, setProject] = useState<Project | null>(null);
  const [error, setError] = useState("");

  const raw = search.get("part") ?? "all";
  const part: PrintPart | "all" = raw === "all" || isPrintPart(raw) ? raw : "all";
  const withManual = search.get("manual") === "1";

  useEffect(() => {
    api
      .getProduct(id)
      .then(setProject)
      .catch((e) => setError(errorText(e)));
  }, [id]);

  const parts = useMemo<PrintPart[]>(() => {
    if (!project) return [];
    if (part !== "all") return canPrint(project, part) ? [part] : [];
    return [...PACK_PARTS, ...(withManual ? (["manual"] as PrintPart[]) : [])].filter((x) => canPrint(project, x));
  }, [project, part, withManual]);

  const docTitle = project ? `${part === "all" ? "بسته تحویل" : PART_TITLE[part]} - ${project.name}` : "";

  // Name the PDF after the document; open the print dialog when asked (?print=1), once fonts are ready.
  useEffect(() => {
    if (!project || !parts.length) return;
    document.title = docTitle;
    if (search.get("print") !== "1") return;
    let cancelled = false;
    const t = setTimeout(() => void document.fonts.ready.then(() => !cancelled && window.print()), 500);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [project, parts, docTitle, search]);

  const go = (next: string, manual = withManual) => router.replace(`/projects/${id}/print?part=${next}${next === "all" && manual ? "&manual=1" : ""}`);

  if (error) return <p className="p-10 text-center text-white">{error}</p>;
  if (!project) return <FullLoader />;

  const header = cssText(project.name);
  const footer = cssText(part === "all" ? "بسته تحویل محصول · Elite Core" : `${PART_TITLE[part]} · Elite Core`);

  return (
    <div className="pd-screen">
      {/* Running header and page numbers on every printed page (Chrome/Edge). */}
      <style>{`
        @page {
          size: A4;
          margin: 17mm 15mm 18mm;
          @top-right { content: ${header}; font-family: Vazirmatn, sans-serif; font-size: 8.5pt; color: #64748b; }
          @top-left { content: ${cssText(new Date().toLocaleDateString("fa-IR"))}; font-family: Vazirmatn, sans-serif; font-size: 8.5pt; color: #94a3b8; }
          @bottom-center { content: "صفحه " counter(page, persian) " از " counter(pages, persian); font-family: Vazirmatn, sans-serif; font-size: 8.5pt; color: #64748b; }
          @bottom-right { content: ${footer}; font-family: Vazirmatn, sans-serif; font-size: 8pt; color: #94a3b8; }
        }
        ${part === "all" ? "@page :first { @top-right { content: none; } @top-left { content: none; } @bottom-right { content: none; } @bottom-center { content: none; } }" : ""}
      `}</style>

      <div className="pd-toolbar">
        <label className="flex items-center gap-2">
          <span>چه چیزی چاپ شود؟</span>
          <select
            value={part}
            onChange={(e) => go(e.target.value)}
            className="rounded-lg border border-white/15 bg-white/10 px-2 py-1.5 text-white outline-none [&>option]:text-slate-900"
          >
            <option value="all">بسته کامل تحویل (مرحله ۱ تا ۶)</option>
            {PRINT_PARTS.map((x) => (
              <option key={x} value={x} disabled={!canPrint(project, x)}>
                {PART_TITLE[x]}
                {canPrint(project, x) ? "" : " (هنوز آماده نیست)"}
              </option>
            ))}
          </select>
        </label>
        {part === "all" && project.manual && (
          <label className="flex cursor-pointer items-center gap-2">
            <input type="checkbox" checked={withManual} onChange={(e) => go("all", e.target.checked)} className="accent-violet-400" />
            راهنمای پشتیبانی هم باشد
          </label>
        )}
        <span className="text-xs text-slate-400">
          در پنجره چاپ، مقصد را <b className="text-white">Save as PDF</b> بگذار{parts.length > 1 ? ` · ${fa(parts.length)} بخش` : ""}.
        </span>
        <button
          onClick={() => window.print()}
          disabled={!parts.length}
          className="inline-flex items-center gap-2 rounded-xl bg-gradient-to-l from-violet-500 to-fuchsia-500 px-4 py-2 font-bold text-white disabled:opacity-40"
        >
          <Download className="size-4" />
          چاپ / دانلود PDF
        </button>
      </div>

      <div className="pd-paper">
        <div className="pd-doc">
          {!parts.length ? (
            <p className="pd-muted" style={{ textAlign: "center", padding: "40mm 0" }}>
              این بخش هنوز آماده نیست؛ اول مرحله مربوط را در Elite Core انجام بده.
            </p>
          ) : (
            <>
              {part === "all" && <PackCover p={project} parts={parts} />}
              {parts.map((x) => (
                <PrintSection key={x} part={x} p={project} />
              ))}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
