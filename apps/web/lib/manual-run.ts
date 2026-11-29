"use client";

import { api } from "./api";
import { activeCriteria, confirmedFeatures, type Feature, type Project } from "./data";
import { findModules, moduleCode } from "./evidence";
import { manualTitle } from "./manual-doc";

/** One feature chapter request, with that feature's own code as evidence (short request, fits serverless limits). */
export function writeChapter(p: Project, f: Feature) {
  const modules = p.source.modules ?? [];
  const picked = modules.length ? findModules(modules, f.modules ?? [], f.title) : [];
  return api.manualFeature({
    productName: manualTitle(p),
    analysis: p.analysis,
    feature: { title: f.title, description: f.description, priority: f.priority },
    journeys: p.journeys.filter((j) => j.checked && j.featureId === f.id).map((j) => ({ title: j.title, steps: j.steps })),
    criteria: activeCriteria(p)
      .filter((c) => c.featureId === f.id)
      .map((c) => ({ text: c.text, status: c.status, note: c.aiReason ?? "" })),
    sourceCode: picked.length ? moduleCode(picked) : undefined,
    context: picked.length ? undefined : (p.source.context ?? ""),
  });
}

export function overviewRequest(p: Project) {
  const criteria = activeCriteria(p);
  const titles = new Map(p.features.map((f) => [f.id, f.title]));
  const ids = new Set(confirmedFeatures(p).map((f) => f.id));
  return api.manualOverview({
    productName: manualTitle(p),
    analysis: p.analysis,
    context: p.source.context ?? "",
    features: confirmedFeatures(p).map((f) => {
      const items = criteria.filter((c) => c.featureId === f.id);
      return {
        title: f.title,
        description: f.description,
        priority: f.priority,
        passed: items.filter((c) => c.status === "passed").length,
        failed: items.filter((c) => c.status === "failed").length,
        total: items.length,
      };
    }),
    journeys: p.journeys.filter((j) => j.checked && ids.has(j.featureId)).map((j) => ({ feature: titles.get(j.featureId) ?? "", title: j.title })),
    report: p.report ? { summary: p.report.summary, risks: p.report.risks } : undefined,
  });
}
