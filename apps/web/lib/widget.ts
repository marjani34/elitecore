/**
 * Chat-widget preview (step 9): reads the embed snippet the admin pastes, lets them tweak its attributes,
 * and builds a self-contained mock website page that runs the snippet inside a sandboxed iframe.
 *
 * Security: the snippet is third-party code. It only ever runs in an iframe WITHOUT allow-same-origin,
 * so it gets an opaque origin and cannot read this app's storage (the admin's login token) or cookies.
 */

export interface ParsedSnippet {
  ok: boolean;
  error?: string;
  /** The first <script src=…> in the snippet. */
  src?: string;
  host?: string;
  /** Attributes of that script tag, in order (src excluded). */
  attrs: [string, string][];
  /** Anything else in the snippet besides that script tag (kept as-is in the preview). */
  extra: string;
}

export function parseSnippet(snippet: string): ParsedSnippet {
  const text = snippet.trim();
  if (!text) return { ok: false, error: "اسکریپت را وارد کن.", attrs: [], extra: "" };
  if (typeof DOMParser === "undefined") return { ok: false, error: "", attrs: [], extra: "" };
  const doc = new DOMParser().parseFromString(`<!doctype html><html><head></head><body>${text}</body></html>`, "text/html");
  const script = Array.from(doc.querySelectorAll("script")).find((s) => s.getAttribute("src"));
  if (!script) return { ok: false, error: "تگ <script> با آدرس src پیدا نشد. کد کامل ویجت را از پنل ربات کپی کن.", attrs: [], extra: "" };
  const src = script.getAttribute("src") ?? "";
  let host = "";
  try {
    const u = new URL(src, "https://example.com");
    if (u.protocol !== "https:" && u.protocol !== "http:") throw new Error();
    host = u.host;
  } catch {
    return { ok: false, error: "آدرس src اسکریپت معتبر نیست.", attrs: [], extra: "" };
  }
  if (!/^https?:\/\//i.test(src) && !src.startsWith("//")) {
    return { ok: false, error: "آدرس src باید کامل باشد (با https:// شروع شود).", attrs: [], extra: "" };
  }
  const attrs = Array.from(script.attributes)
    .filter((a) => a.name !== "src")
    .map((a): [string, string] => [a.name, a.value]);
  script.remove();
  return { ok: true, src, host, attrs, extra: doc.body.innerHTML.trim() };
}

const attrEsc = (s: string) => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;");

/** Rebuilds the embed snippet from (possibly edited) attributes, in the same shape the admin pasted. */
export function buildSnippet(p: ParsedSnippet): string {
  if (!p.src) return "";
  const parts = [`src="${attrEsc(p.src)}"`, ...p.attrs.map(([k, v]) => (v === "" ? k : `${k}="${attrEsc(v)}"`))];
  return `${p.extra ? `${p.extra}\n` : ""}<script ${parts.join(" ")}></script>`;
}

export const getAttr = (p: ParsedSnippet, name: string) => p.attrs.find(([k]) => k === name)?.[1];
export function setAttr(p: ParsedSnippet, name: string, value: string): ParsedSnippet {
  const has = p.attrs.some(([k]) => k === name);
  return { ...p, attrs: has ? p.attrs.map(([k, v]) => [k, k === name ? value : v]) : [...p.attrs, [name, value]] };
}

/* ---------- Preview page ---------- */

export interface MockSite {
  name: string;
  website: string;
  color: string;
  headline: string;
  summary: string;
  features: { title: string; description: string }[];
  logo?: string;
  dark: boolean;
}

/** Messages the preview page sends to the app (see SHIM). */
export type PreviewEvent =
  | { type: "script-loaded"; data: string }
  | { type: "resource-error"; data: string }
  | { type: "widget"; data: number }
  | { type: "error" | "console" | "network"; data: string };

/**
 * Runs first inside the preview page:
 * - gives the widget in-memory localStorage / sessionStorage / cookies (a sandboxed page has none, and many widgets need them)
 * - reports script load, errors, failed requests and when the widget appears on the page.
 */
const SHIM = `(function(){
  var post=function(type,data){try{parent.postMessage({__elitePreview:1,type:type,data:data},"*")}catch(e){}};
  var mem=function(){var m={};return{getItem:function(k){return Object.prototype.hasOwnProperty.call(m,k)?m[k]:null},setItem:function(k,v){m[k]=String(v)},removeItem:function(k){delete m[k]},clear:function(){m={}},key:function(i){return Object.keys(m)[i]||null},get length(){return Object.keys(m).length}}};
  ["localStorage","sessionStorage"].forEach(function(n){try{window[n].getItem("_")}catch(e){try{Object.defineProperty(window,n,{value:mem(),configurable:true})}catch(_){}}});
  try{document.cookie}catch(e){var jar={};try{Object.defineProperty(document,"cookie",{configurable:true,get:function(){return Object.keys(jar).map(function(k){return k+"="+jar[k]}).join("; ")},set:function(v){var kv=String(v).split(";")[0];var i=kv.indexOf("=");if(i>0)jar[kv.slice(0,i).trim()]=kv.slice(i+1)}})}catch(_){}}
  window.addEventListener("error",function(e){var t=e.target;if(t&&t!==window&&(t.src||t.href)){var u=String(t.src||t.href);if(!/fonts\.(googleapis|gstatic)\.com/.test(u))post("resource-error",u)}else{post("error",String(e.message||e.error||"error"))}},true);
  window.addEventListener("unhandledrejection",function(e){var r=e.reason;post("error",String((r&&r.message)||r))});
  var ce=console.error;console.error=function(){try{post("console",Array.prototype.map.call(arguments,function(a){return a&&a.message?a.message:String(a)}).join(" ").slice(0,400))}catch(_){}return ce.apply(console,arguments)};
  if(window.fetch){var of=window.fetch;window.fetch=function(){var a=arguments;return of.apply(this,a).catch(function(err){post("network",String((a[0]&&a[0].url)||a[0]));throw err})}}
  var X=window.XMLHttpRequest;if(X){var op=X.prototype.open;X.prototype.open=function(m,u){this.addEventListener("error",function(){post("network",String(u))});return op.apply(this,arguments)}}
  document.addEventListener("load",function(e){var t=e.target;if(t&&t.tagName==="SCRIPT"&&t.src)post("script-loaded",t.src)},true);
  var seen=0,tries=0;var scan=function(){tries++;var n=0;var kids=[].slice.call(document.body?document.body.children:[]).concat([].slice.call(document.documentElement.children));kids.forEach(function(c){if(c.tagName!=="SCRIPT"&&c.tagName!=="HEAD"&&c.tagName!=="BODY"&&c.tagName!=="STYLE"&&c.tagName!=="LINK"&&!c.hasAttribute("data-mock"))n++});if(n>seen){seen=n;post("widget",n)}if(tries<40)setTimeout(scan,500)};
  setTimeout(scan,300);
})();`;

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A small landing page for the product with the widget snippet at the end of <body>. */
export function previewDocument(snippet: string, site: MockSite): string {
  const c = /^#[0-9a-f]{6}$/i.test(site.color) ? site.color : "#6d4fc2";
  const bg = site.dark ? "#0d1020" : "#f7f8fb";
  const ink = site.dark ? "#f1f3f9" : "#161a2b";
  const muted = site.dark ? "#a3a9bd" : "#5b6072";
  const card = site.dark ? "#161a2e" : "#ffffff";
  const line = site.dark ? "rgba(255,255,255,.08)" : "#e7e9f0";
  const feats = site.features
    .slice(0, 6)
    .map(
      (f) =>
        `<div class="card"><span class="dot"></span><h3>${esc(f.title)}</h3><p>${esc(f.description.length > 140 ? `${f.description.slice(0, 140)}…` : f.description)}</p></div>`,
    )
    .join("");
  const logo = site.logo
    ? `<img src="${esc(site.logo)}" alt="" style="height:34px;width:34px;object-fit:contain;border-radius:9px;background:#fff">`
    : `<span class="mark">${esc(site.name.slice(0, 1))}</span>`;
  return `<!doctype html>
<html lang="fa" dir="rtl"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<script>${SHIM}</script>
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Vazirmatn:wght@400;600;800&display=swap">
<style>
*{box-sizing:border-box}body{margin:0;font-family:Vazirmatn,Tahoma,sans-serif;background:${bg};color:${ink};line-height:1.9}
.wrap{max-width:1040px;margin:0 auto;padding:0 24px}
nav{display:flex;align-items:center;justify-content:space-between;padding:18px 0}
.brand{display:flex;align-items:center;gap:10px;font-weight:800;font-size:18px}
.mark{display:grid;place-items:center;width:34px;height:34px;border-radius:10px;background:${c};color:#fff}
.links{display:flex;gap:22px;font-size:14px;color:${muted}}
.btn{display:inline-block;background:${c};color:#fff;border-radius:12px;padding:10px 20px;font-weight:700;font-size:14px;text-decoration:none}
.hero{padding:56px 0 40px;display:grid;grid-template-columns:1.1fr .9fr;gap:40px;align-items:center}
.hero h1{font-size:40px;line-height:1.5;margin:0 0 14px}.hero p{color:${muted};margin:0 0 24px;font-size:16px}
.art{height:280px;border-radius:28px;background:linear-gradient(135deg,${c}33,${c}10 60%,${c}55);position:relative;overflow:hidden}
.art:before{content:"";position:absolute;inset:40px 50px;border-radius:18px;background:${card};box-shadow:0 30px 60px -30px ${c}}
.art:after{content:"";position:absolute;top:70px;right:80px;left:80px;height:14px;border-radius:7px;background:${c}44;box-shadow:0 30px 0 ${c}22,0 60px 0 ${c}22,0 90px 0 ${c}33}
h2{font-size:26px;margin:40px 0 18px}
.grid{display:grid;grid-template-columns:repeat(3,1fr);gap:16px;padding-bottom:90px}
.card{background:${card};border:1px solid ${line};border-radius:18px;padding:20px}
.card h3{margin:10px 0 6px;font-size:16px}.card p{margin:0;color:${muted};font-size:13.5px}
.dot{display:block;width:34px;height:34px;border-radius:10px;background:${c}22;border:2px solid ${c}55}
footer{border-top:1px solid ${line};padding:22px 0 80px;color:${muted};font-size:13px}
@media(max-width:700px){.hero{grid-template-columns:1fr;padding-top:24px}.hero h1{font-size:28px}.art{height:180px}.grid{grid-template-columns:1fr}.links{display:none}}
</style></head>
<body>
<div data-mock="1">
<div class="wrap">
<nav><div class="brand">${logo}<span>${esc(site.name)}</span></div><div class="links"><span>امکانات</span><span>قیمت‌ها</span><span>درباره ما</span></div><a class="btn" href="#">شروع کنید</a></nav>
<section class="hero"><div><h1>${esc(site.headline)}</h1><p>${esc(site.summary)}</p><a class="btn" href="#">رایگان امتحان کنید</a></div><div class="art"></div></section>
${feats ? `<h2>امکانات ${esc(site.name)}</h2><div class="grid">${feats}</div>` : ""}
<footer>© ${esc(site.website || site.name)} · این صفحه فقط برای پیش‌نمایش ربات ساخته شده است.</footer>
</div>
</div>
${snippet}
</body></html>`;
}

/**
 * The preview page as a data: URL. A data: document always gets its own opaque origin, so the pasted script can
 * never read this app's storage (the admin session), even though the sandbox below allows "same origin".
 * (Never switch back to srcDoc with allow-same-origin: srcDoc pages inherit the app's origin.)
 */
export const previewUrl = (doc: string) => `data:text/html;charset=utf-8,${encodeURIComponent(doc)}`;

/**
 * Iframe sandbox. Sandbox flags are inherited by frames the widget opens inside the page, so the widget's own chat
 * frame (e.g. https://chatbot.example.com) needs allow-same-origin to keep its real origin and storage; without it
 * the chat window loads as an empty white panel. The preview page itself stays opaque because it is a data: URL.
 */
export const PREVIEW_SANDBOX =
  "allow-scripts allow-same-origin allow-forms allow-popups allow-popups-to-escape-sandbox allow-modals";
