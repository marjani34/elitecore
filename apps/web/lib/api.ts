"use client";

import type { AiVerdict, Analysis, CatalogContent, ManualChapter, ManualOverview, DocModule, Priority, Project, RepoInfo, Session } from "./data";

// In production the API is served from the same domain under /api (see vercel.json services).
export const API_URL = (
  process.env.NEXT_PUBLIC_API_URL ?? (process.env.NODE_ENV === "production" ? "/api" : "http://localhost:3001/api")
).replace(/\/$/, "");
export const SESSION_KEY = "elite:session";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

function token(): string | null {
  try {
    const raw = window.localStorage.getItem(SESSION_KEY);
    return raw ? ((JSON.parse(raw) as Session | null)?.token ?? null) : null;
  } catch {
    return null;
  }
}

async function request<T>(path: string, body?: unknown, method?: "GET" | "POST" | "PUT" | "DELETE"): Promise<T> {
  const t = token();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: method ?? (body === undefined ? "GET" : "POST"),
      headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
      body: body === undefined ? undefined : JSON.stringify(body),
    });
  } catch {
    throw new ApiError("اتصال به سرور برقرار نشد. مطمئن شو بک‌اند در حال اجراست.", 0);
  }

  const data = (await res.json().catch(() => ({}))) as { message?: string | string[] };
  if (!res.ok) {
    if (res.status === 401 && path !== "/auth/login") {
      window.localStorage.removeItem(SESSION_KEY);
      window.location.href = "/login";
    }
    const m = data.message;
    throw new ApiError(Array.isArray(m) ? m.join("، ") : (m ?? `خطای سرور (${res.status})`), res.status);
  }
  return data as T;
}

/** POST that returns audio bytes (null on 204 = the provider has no speech API). */
async function requestAudio(path: string, body: unknown, signal?: AbortSignal): Promise<ArrayBuffer | null> {
  const t = token();
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...(t ? { Authorization: `Bearer ${t}` } : {}) },
      body: JSON.stringify(body),
      signal,
    });
  } catch (e) {
    if ((e as Error)?.name === "AbortError") throw e;
    throw new ApiError("اتصال به سرور برقرار نشد.", 0);
  }
  if (res.status === 204) return null;
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { message?: string | string[] };
    const m = data.message;
    throw new ApiError(Array.isArray(m) ? m.join("، ") : (m ?? `خطای سرور (${res.status})`), res.status);
  }
  return res.arrayBuffer();
}

export const errorText = (e: unknown) => (e instanceof Error ? e.message : "خطای ناشناخته");

export interface AiFeature {
  title: string;
  description: string;
  priority: Priority;
  modules?: string[];
}
export interface AiJourney {
  featureId: string;
  title: string;
  steps: string[];
}
export interface AiCriterion {
  featureId: string;
  text: string;
  priority: Priority;
}
export interface AiReview {
  id: string;
  verdict: AiVerdict;
  reason: string;
}
type Demo = { demo?: boolean };
export interface ModuleSummary {
  path: string;
  kind: string;
  audience: string;
  purpose: string;
  capabilities: string[];
  apis: string[];
  issues: string[];
}
export type PreparedDoc =
  | { name: string; chars: number; small: true; text: string }
  | { name: string; chars: number; small: false; digest: string; chunks: string[]; modules: DocModule[] };
export type FeaturePayload = { id: string; title: string; description: string; priority: Priority; modules: string[] };

export const api = {
  login: (email: string, password: string) => request<Session>("/auth/login", { email, password }),

  /* Products (stored in Postgres / Supabase) */
  listProducts: () => request<Project[]>("/products"),
  getProduct: (id: string) => request<Project>(`/products/${id}`),
  saveProduct: (p: Project) => request<{ id: string; updatedAt: string }>(`/products/${p.id}`, { data: p }, "PUT"),
  deleteProduct: (id: string) => request<{ id: string }>(`/products/${id}`, undefined, "DELETE"),

  health: () => request<{ status: string; aiMode: "demo" | "live" }>("/health"),

  analyze: (b: { gitUrl: string; markdown: string; markdownName: string }) =>
    request<
      { repo?: RepoInfo; analysis: Analysis; context: string; document?: { name: string; chars: number; modules: number; summarized: number } } & Demo
    >("/sources/analyze", b),

  /* Step 1 in short requests: prepare → summarize (per part) → finalize */
  prepare: (b: { gitUrl: string; markdown: string; markdownName: string }) =>
    request<{ repo?: RepoInfo; repoContext: string; styleText?: string; doc: PreparedDoc | null } & Demo>("/sources/prepare", b),
  summarize: (chunk: string) => request<{ modules: ModuleSummary[] }>("/sources/summarize", { chunk }),
  finalize: (b: {
    repo?: RepoInfo;
    repoContext: string;
    doc: { name: string; small: true; text: string } | { name: string; small: false; digest: string; summaries: ModuleSummary[] } | null;
  }) => request<{ analysis: Analysis; context: string } & Demo>("/sources/finalize", b),

  features: (b: { analysis?: Analysis; context: string }) =>
    request<{ features: AiFeature[] } & Demo>("/agents/features", b),

  journeys: (b: { analysis?: Analysis; context: string; features: FeaturePayload[] }) =>
    request<{ journeys: AiJourney[] } & Demo>("/agents/journeys", b),

  criteria: (b: {
    analysis?: Analysis;
    context: string;
    features: FeaturePayload[];
    journeys: { featureId: string; title: string; steps: string[] }[];
  }) => request<{ criteria: AiCriterion[] } & Demo>("/agents/criteria", b),

  review: (b: {
    analysis?: Analysis;
    context: string;
    markdown?: string;
    feature?: string;
    sourceCode?: string;
    criteria: { id: string; text: string; feature: string; modules: string[] }[];
  }) =>
    request<{ reviews: AiReview[] } & Demo>("/agents/review", b),

  report: (b: { metrics: unknown; features: unknown; criteria: unknown }) =>
    request<{ summary: string; recommendation: string; risks: string[] } & Demo>("/agents/report", b),

  /* Step 7: catalog text, then one request per picture */
  catalog: (b: {
    analysis?: Analysis;
    brand: { name: string; latinName: string; website: string; color: string; notes: string };
    /** Brand colours found in the product's code, main first. */
    codeColors?: string[];
    features: { title: string; description: string; priority: Priority; passed: number; total: number }[];
    journeys: { feature: string; title: string; steps: string[] }[];
  }) => request<{ catalog: CatalogContent } & Demo>("/agents/catalog", b),
  catalogImage: (prompt: string) =>
    request<{ image: string | null; model?: string; unavailable?: boolean } & Demo>("/agents/catalog-image", { prompt }),

  /* Step 8: support manual — general chapters, then one request per feature */
  manualOverview: (b: {
    productName: string;
    analysis?: Analysis;
    context: string;
    features: { title: string; description: string; priority: Priority; passed: number; failed: number; total: number }[];
    journeys: { feature: string; title: string }[];
    report?: { summary: string; risks: string[] };
  }) => request<{ overview: ManualOverview } & Demo>("/agents/manual-overview", b),
  manualFeature: (b: {
    productName: string;
    analysis?: Analysis;
    feature: { title: string; description: string; priority: Priority };
    journeys: { title: string; steps: string[] }[];
    criteria: { text: string; status: string; note: string }[];
    sourceCode?: string;
    context?: string;
  }) => request<{ chapter: ManualChapter } & Demo>("/agents/manual-feature", b),

  /* Step 10: simulated call — one short request per turn, one per spoken sentence */
  callTurn: (b: {
    knowledge: string;
    history: { role: "user" | "agent"; text: string }[];
    hint: string;
    text?: string;
    audio?: string;
    mime?: string;
  }) => request<{ question: string; understood?: string; answer: string; unknown: boolean; end: boolean } & Demo>("/agents/call-turn", b),
  callSpeech: (text: string, signal?: AbortSignal) => requestAudio("/agents/call-speech", { text }, signal),
  callSummary: (b: { productName: string; turns: { role: "user" | "agent"; text: string; unknown?: boolean }[] }) =>
    request<{ summary: string; unanswered: string[] } & Demo>("/agents/call-summary", b),
};
