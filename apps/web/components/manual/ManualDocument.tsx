"use client";

import type { Block } from "@/lib/manual-doc";

/** Renders the support manual as a light "paper" document (preview and print view). */
export default function ManualDocument({ blocks }: { blocks: Block[] }) {
  let h1 = 0;
  return (
    <article dir="rtl" className="manual-doc text-[14.5px] leading-8 text-slate-700">
      {blocks.map((b, i) => {
        switch (b.t) {
          case "title":
            return (
              <header key={i} className="manual-title border-b-4 border-indigo-500 pb-8">
                <h1 className="text-[32px] font-black leading-[1.6] text-slate-900">{b.text}</h1>
                <p className="mt-2 text-lg font-bold text-indigo-600">{b.sub}</p>
                <div className="mt-5 space-y-1 text-sm text-slate-500">
                  {b.meta.map((m) => (
                    <p key={m}>{m}</p>
                  ))}
                </div>
              </header>
            );
          case "toc":
            return (
              <nav key={i} className="manual-toc mt-8 rounded-2xl bg-slate-50 p-5">
                <p className="font-bold text-slate-900">فهرست</p>
                <ol className="mt-2 grid gap-x-8 sm:grid-cols-2">
                  {b.items.map((x, k) => (
                    <li key={x}>
                      <a href={`#manual-ch-${k + 1}`} className="text-indigo-700 hover:underline">
                        {x}
                      </a>
                    </li>
                  ))}
                </ol>
              </nav>
            );
          case "h1":
            h1++;
            return (
              <h2 key={i} id={`manual-ch-${h1}`} className="manual-h1 mt-14 scroll-mt-24 border-b-2 border-indigo-200 pb-2 text-[24px] font-black text-slate-900">
                {b.text}
              </h2>
            );
          case "h2":
            return (
              <h3 key={i} className="mt-9 text-[19px] font-extrabold text-indigo-900">
                {b.text}
              </h3>
            );
          case "h3":
            return (
              <h4 key={i} className="mt-6 text-[16px] font-bold text-slate-800">
                {b.text}
              </h4>
            );
          case "p":
            return (
              <p key={i} className="mt-3">
                {b.text}
              </p>
            );
          case "label":
            return (
              <p key={i} className="mt-4 font-bold text-slate-900">
                {b.text}
              </p>
            );
          case "ul":
            return (
              <ul key={i} className="mt-2 list-disc space-y-1 pr-6 marker:text-indigo-400">
                {b.items.map((x, k) => (
                  <li key={k}>{x}</li>
                ))}
              </ul>
            );
          case "ol":
            return (
              <ol key={i} className="mt-2 list-[persian] space-y-1 pr-6 marker:font-bold marker:text-indigo-500">
                {b.items.map((x, k) => (
                  <li key={k}>{x}</li>
                ))}
              </ol>
            );
          case "table": {
            const head = b.head.some(Boolean);
            return (
              <div key={i} className="mt-4 overflow-x-auto">
                <table className="w-full border-collapse text-[13.5px] leading-7">
                  {head && (
                    <thead>
                      <tr>
                        {b.head.map((h, k) => (
                          <th key={k} className="border border-slate-200 bg-slate-100 px-3 py-2 text-right font-bold text-slate-800">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                  )}
                  <tbody>
                    {b.rows.map((r, k) => (
                      <tr key={k} className="align-top">
                        {r.map((c, j) => (
                          <td key={j} className={`border border-slate-200 px-3 py-2 ${!head && j === 0 ? "w-48 bg-slate-50 font-semibold text-slate-800" : ""}`}>
                            {c}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          }
          case "qa":
            return (
              <div key={i} className="manual-qa mt-4 border-r-4 border-indigo-200 pr-4">
                <p className="font-bold text-slate-900">س: {b.q}</p>
                <p className="mt-1">ج: {b.a}</p>
              </div>
            );
          case "note":
            return (
              <div
                key={i}
                className={`mt-4 rounded-xl px-4 py-3 ${b.tone === "warn" ? "bg-amber-50 text-amber-950" : "bg-indigo-50 text-indigo-950"}`}
              >
                {b.title && <p className={`font-bold ${b.tone === "warn" ? "text-amber-800" : "text-indigo-800"}`}>{b.title}</p>}
                {b.items.length > 1 ? (
                  <ul className="mt-1 list-disc space-y-1 pr-5">
                    {b.items.map((x, k) => (
                      <li key={k}>{x}</li>
                    ))}
                  </ul>
                ) : (
                  <p>{b.items[0]}</p>
                )}
              </div>
            );
        }
      })}
    </article>
  );
}

/** Saves bytes or text as a file in the browser. */
export function saveFile(data: Uint8Array | string, name: string, type: string) {
  const blob = new Blob([data as BlobPart], { type });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
