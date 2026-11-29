"use client";

import type { Brand, Catalog, CatalogContent, Project } from "./data";

/** Company details (footer of every page) are the same for every product, so they are remembered in this browser. */
const COMPANY_KEY = "elite:company";
type Company = Pick<Brand, "companyName" | "companyWebsite" | "companyPhone" | "companyAddress" | "companyLogo">;

export function loadCompany(): Partial<Company> {
  try {
    return JSON.parse(window.localStorage.getItem(COMPANY_KEY) ?? "{}") as Partial<Company>;
  } catch {
    return {};
  }
}

export function saveCompany(b: Brand) {
  try {
    const c: Company = {
      companyName: b.companyName,
      companyWebsite: b.companyWebsite,
      companyPhone: b.companyPhone,
      companyAddress: b.companyAddress,
      companyLogo: b.companyLogo,
    };
    window.localStorage.setItem(COMPANY_KEY, JSON.stringify(c));
  } catch {
    // storage full or blocked: the brand is still saved with the product
  }
}

export const COLOR_PRESETS = [
  { name: "بنفش", hex: "#6d4fc2" },
  { name: "سبز", hex: "#2f7d55" },
  { name: "آبی", hex: "#2563c9" },
  { name: "فیروزه‌ای", hex: "#0f8a8a" },
  { name: "نارنجی", hex: "#d9622b" },
  { name: "سرخابی", hex: "#c0306b" },
  { name: "سرمه‌ای", hex: "#2b3a67" },
];

export function defaultBrand(p: Project): Brand {
  const c = loadCompany();
  return {
    name: p.analysis?.productName || p.name,
    latinName: "",
    website: "",
    color: "",
    notes: "",
    companyName: c.companyName ?? "",
    companyWebsite: c.companyWebsite ?? "",
    companyPhone: c.companyPhone ?? "",
    companyAddress: c.companyAddress ?? "",
    companyLogo: c.companyLogo,
  };
}

export const catalogOf = (p: Project): Catalog => p.catalog ?? { brand: defaultBrand(p), images: {} };

/** Immutable set of one text field inside the catalog content (used by inline editing). */
export function setContentText(c: CatalogContent, path: (string | number)[], value: string): CatalogContent {
  const copy = structuredClone(c) as unknown as Record<string | number, unknown>;
  let node = copy;
  for (const key of path.slice(0, -1)) {
    const next = node[key];
    if (!next || typeof next !== "object") return c;
    node = next as Record<string | number, unknown>;
  }
  const last = path[path.length - 1];
  if (typeof node[last] !== "string") return c;
  node[last] = value;
  return copy as unknown as CatalogContent;
}
