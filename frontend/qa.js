"use strict";
// لوحة الجودة بنفس ستايل لوحة الأمن (security-theme.css وsecurity.css)، مربوطة بمسارات /qa.
// كل نص جاي من السيرفر يمر عبر safe() قبل العرض. الصلاحيات يقررها السيرفر: مراجع QA يقرر، والمشرف يعاين للقراءة بس.

// العربي والإنجليزي بنفس مفتاح الواجهات الأخرى، عشان الاختيار يمشي معك بين الصفحات.
function savedLang() { try { return localStorage.getItem("yaqidh-language") === "en" ? "en" : "ar"; } catch { return "ar"; } }
let lang = savedLang();
const L = (ar, en) => lang === "ar" ? ar : en;
function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  document.title = L("لوحة متابعة الجودة | يَقِــــظ", "QA dashboard | Yaqidh");
}
applyLang();

// نص البيانات التجريبية يجي [عربي, إنجليزي]، ونص السيرفر يجي كما هو.
const safe = v => String((Array.isArray(v) ? L(...v) : v) ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const short = c => safe((c || "").slice(0, 8));
const st = { role: "", demo: false, view: "overview", page: "home", drawer: false, recs: {}, reportKey: "", filter: "awaiting", list: [], heals: {}, key: "", rec: null, tab: "", form: "", error: "", note: "", timer: null };
const $ = id => document.getElementById(id);
const theme = () => document.documentElement.dataset.theme;
const logo = () => "/assets/yaqidh-" + theme() + "-transparent.png";
const keyOf = r => r.repository + "#" + r.pull_request;
const path = r => "/qa/reports/" + r.repository + "/" + r.pull_request;
const canDecide = () => st.role === "qa";

const KINDS = { app: ["bad", "خطأ في التطبيق", "App defect"], test: ["wait", "اختبار مكسور", "Broken test"], unclear: ["grey", "غير واضح", "Unclear"] };
const kindLabel = k => L(KINDS[k][1], KINDS[k][2]);
const DEV = { needs_fix: ["يحتاج إصلاح", "Needs a fix"], ready_for_qa_review: ["جاهز لمراجعة الجودة", "Ready for QA review"], fix_ready_for_developer: ["إصلاح جاهز للمطوّر", "Fix ready for the developer"],
  check_error: ["تعذّر الفحص", "Check could not run"], qa_not_connected: ["الجودة غير موصولة", "QA not connected"] };
const GROUPS = [["awaiting", "بانتظار قرارك", "Awaiting you"], ["open", "مفتوحة", "Open"], ["closed", "مغلقة", "Closed"]];

function savedTheme() { try { return localStorage.getItem("yaqidh-theme") || "dark"; } catch { return "dark"; } }
document.documentElement.dataset.theme = savedTheme() === "light" ? "light" : "dark";
const inTour = () => { try { return !!sessionStorage.getItem("yaqidhDemo"); } catch { return false; } };

async function api(url, body) {
  const res = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) {
    let msg = L("تعذّر تنفيذ الطلب (", "Request failed (") + res.status + ")";
    try { const j = await res.json(); if (typeof j.detail === "string") msg = j.detail; } catch { /* رد غير JSON */ }
    throw Object.assign(new Error(msg), { status: res.status });
  }
  return res.json();
}

// حالة الطلب لمراجع الجودة: بانتظار قرارك / مفتوحة (اختبار مكسور أو خطأ عند المطوّر) / مغلقة (انقرر عليها)
function group(r) {
  if (r.decision) return "closed";
  return r.qa.passed ? "awaiting" : "open";
}
function stage(r) {
  if (r.qa.approved_commit) return ["good", L("وافقت الجودة · دور الأمن", "QA approved · with security")];
  if (r.decision === "rejected") return ["bad", L("رفضت الجودة", "QA rejected")];
  if (r.qa.passed) return ["good", L("جاهز لقرارك", "Ready for you")];
  if (r.heals) return ["wait", L("إصلاح اختبار بانتظارك", "Test fix awaiting you")];
  return ["bad", L("بانتظار إصلاح المطوّر", "Waiting for the developer")];
}
// بعد إعادة فحص ناجحة تبقى مشاكل فحص المطوّر للسجل، بس ما تنحسب فشل.
// نفس شرط السيرفر لإعادة الفحص: إصلاح اختبار انعتمد على هذي النسخة.
const healedHere = rec => Object.values(st.heals).some(h => h.repository === rec.repository && h.pull_request === rec.pull_request && h.commit === rec.revision);
const kindCount = (r, k) => r.qa.passed ? 0 : r.kinds?.[k] || 0;

// أقسام القائمة الجانبية، بنفس شكل قائمة لوحة الأمن.
const PAGES = [
  ["home", ["النظرة العامة", "Overview"], "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z"],
  ["requests", ["الطلبات ونتائجها", "Requests and results"], "M6 8v8 M18 16V9a3 3 0 0 0-3-3h-4 M13 3l-3 3 3 3 M6 3a2.5 2.5 0 1 0 .01 0 M6 16a2.5 2.5 0 1 0 .01 0 M18 16a2.5 2.5 0 1 0 .01 0"],
  ["analysis", ["تحليلات الجودة", "QA insights"], "M4 20V10 M10 20V4 M16 20v-7 M3 20h18"],
  ["fixes", ["إصلاحات الاختبارات", "Test fixes"], "M12 3q0 9-9 9q9 0 9 9q0-9 9-9q-9 0-9-9"],
  ["problems", ["المشاكل وتصنيفها", "Problems and causes"], "M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z"],
  ["reports", ["تقارير الفحص", "Check reports"], "M12 3v10 M7 9l5 5 5-5 M5 20h14"],
  ["activity", ["سجل الأحداث", "Event log"], "M12 7v5l3 2 M12 3a9 9 0 1 0 .01 0"]
];
function sidebar() {
  const current = st.view === "detail" ? "requests" : st.page, open = st.drawer ? " open" : "";
  const items = PAGES.map(([id, name, d]) => `<button type="button" data-act="page" data-id="${id}"${id === current ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg><span>${L(...name)}</span></button>`).join("");
  return `<button type="button" class="sx-shade${open}" data-act="drawer" aria-label="${L("إغلاق القائمة", "Close menu")}" tabindex="-1"></button><nav class="sx-side${open}" id="sx-side" aria-label="${L("أقسام لوحة الجودة", "QA sections")}"><button type="button" class="sx-close" data-act="drawer" aria-label="${L("إغلاق القائمة", "Close menu")}">✕</button>${items}</nav>`;
}

function header() {
  const light = theme() === "light", mode = light ? L("الوضع الغامق", "Dark mode") : L("الوضع الفاتح", "Light mode");
  const back = `<button type="button" class="top-back top-back-end" data-act="back" aria-label="${L("رجوع", "Back")}" title="${L("رجوع", "Back")}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;
  return `<header class="top"><div class="top-navigation"><div class="top-start"><button type="button" class="sx-menu" data-act="drawer" aria-expanded="${st.drawer}" aria-controls="sx-side" aria-label="${L("القائمة", "Menu")}">☰</button><a class="top-logo" href="/" aria-label="${L("يَقِــــظ · الرئيسية", "Yaqidh · Home")}"><img class="brand" alt="${L("يَقِــــظ", "Yaqidh")}" src="${logo()}"></a></div><nav></nav></div>
    <div class="toolbar"><div class="top-control" role="group" aria-label="${L("اللغة والمظهر", "Language and theme")}"><button type="button" data-act="lang" aria-label="${L("English", "العربية")}" title="${L("English", "العربية")}">${L("EN", "ع")}</button><button type="button" data-act="theme" aria-pressed="false" aria-label="${mode}" title="${mode}">${light ? "☾︎" : "☀︎"}</button></div>${back}</div></header>`;
}

// مسار يقظ: نفس اللوحة تنقلك للمطوّر والأمن بدون ما تطلع منها.
// بجولة العرض شريط تبديل الأدوار يسوي نفس الشغل، فما نكرره.
function flow() {
  if (inTour()) return "";
  const arrow = `<span aria-hidden="true">${L("←", "→")}</span>`;
  return `<nav class="qa-flow" aria-label="${L("مسار يَقِــــظ", "Yaqidh flow")}"><a href="/?role=developer">${L("المطوّر", "Developer")}</a>${arrow}<b aria-current="page">${L("ضمان الجودة", "Quality")}</b>${arrow}<a href="/?role=security">${L("الأمن السيبراني", "Security")}</a></nav>`;
}

function greet() {
  const hi = canDecide() ? L("أهلًا بك", "Welcome") : L("أهلًا بك · معاينة المشرف للقراءة فقط", "Welcome · admin read-only preview");
  if (st.view === "overview" && st.page !== "home") return `<header class="greet"><h1 class="greet-title">${L(...PAGES.find(([id]) => id === st.page)[1])}</h1></header>`;
  return `<header class="greet"><p class="greet-hi">${hi}</p><h1 class="greet-title">${L("لوحة متابعة الجودة", "QA dashboard")}</h1>${flow()}</header>`;
}

function donut(parts, center) {
  const total = parts.reduce((n, p) => n + p.n, 0);
  let off = 0;
  const segs = parts.filter(p => p.n).map(p => { const len = p.n / total * 100, el = `<circle class="dv-seg ${p.tone}" cx="60" cy="60" r="42" pathLength="100" stroke-dasharray="${Math.max(0, len - 2)} ${100 - Math.max(0, len - 2)}" stroke-dashoffset="${-off}"><title>${safe(p.label)}: ${p.n}</title></circle>`; off += len; return el; }).join("");
  return `<svg viewBox="0 0 120 120" class="dv-donut" role="img" aria-label="${parts.map(p => p.label + " " + p.n).join(L("، ", ", "))}"><circle class="dv-track" cx="60" cy="60" r="42" pathLength="100"/>${segs}<text x="60" y="66">${center ?? total}</text></svg>`;
}
const legend = parts => `<ul class="dv-key">${parts.map(p => `<li><i class="${p.tone}"></i>${safe(p.label)} <b>${p.n}</b></li>`).join("")}</ul>`;

function reqCards(rows) {
  if (!rows.length) return `<p class="dv-hint muted">${L("لا توجد طلبات هنا.", "No requests here.")}</p>`;
  return `<div class="dv-reqs">${rows.map(r => {
    const [tone, text] = stage(r);
    const parts = Object.keys(KINDS).map(k => [k, kindCount(r, k)]).filter(([, n]) => n);
    const bar = parts.length ? parts.map(([k, n]) => `<i class="${KINDS[k][0]}" style="flex:${n}"></i>`).join("") : `<i class="good" style="flex:1"></i>`;
    const sum = parts.length ? parts.map(([k, n]) => `<span class="t-${KINDS[k][0]}">${L(n + " " + kindLabel(k), kindLabel(k) + ": " + n)}</span>`).join(" · ") : `<span class="t-good">${L("كل الفحوصات نجحت", "All checks passed")}</span>`;
    return `<button type="button" class="dv-req" data-act="open" data-id="${safe(keyOf(r))}"><span class="dv-req-top"><b>#${safe(r.pull_request)} · ${safe(r.branch || r.repository)}</b><span class="pill ${tone}">${text}</span></span><span class="dv-req-bar">${bar}</span><small>${sum} · commit ${short(r.revision)}</small></button>`;
  }).join("")}</div>`;
}

const changeHtml = h => Object.entries(h.selectors).map(([a, b]) => `<b dir="ltr">${safe(a)} → ${safe(b)}</b>`).join("<br>");

function approvedHeals() {
  const items = Object.values(st.heals);
  const body = items.map(h => `<article class="sx-fix"><div class="sx-fix-top"><b dir="ltr">${safe(h.old)} → ${safe(h.new)}</b><span class="pill good">${L("معتمد", "Approved")}</span></div>
    <small class="muted">${safe(h.by)} · ${safe(h.repository)} #${safe(h.pull_request)} · commit ${short(h.commit)}</small>${h.diff ? `<pre class="sx-diff">${diffHtml(h.diff)}</pre>` : ""}
    ${canDecide() ? `<div class="actions"><button type="button" data-act="revoke" data-id="${safe(h.old)}">${L("إلغاء الاعتماد", "Revoke")}</button></div>` : ""}</article>`).join("");
  return section(L("إصلاحات الاختبارات المعتمدة", "Approved test fixes"), items.length, true, `<div class="sx-body">${body || `<p class="muted">${L("لا توجد إصلاحات معتمدة. الفحوصات تستخدم المحدِّدات اللي في الكود.", "No approved fixes. The checks use the selectors in the code.")}</p>`}</div>`);
}

const kpi = (label, n, tone, icon) => `<div class="dv-kpi ${n ? tone : ""}" role="group" aria-label="${label}: ${n}"><i aria-hidden="true">${icon}</i><strong>${n}</strong><span>${label}</span></div>`;
const card = (title, body, cls = "") => `<section class="qa-card dv-card ${cls}"><h3 class="card-title">${title}</h3>${body}</section>`;
const heals = () => st.list.reduce((n, r) => n + (r.decision ? 0 : r.heals), 0);
const recOf = r => st.recs[keyOf(r)];
const openButton = r => `<button type="button" data-act="open" data-id="${safe(keyOf(r))}">${L("فتح الطلب", "Open request")}</button>`;

function homePage() {
  const rows = st.list, needsYou = rows.filter(r => !r.decision && (r.qa.passed || r.heals));
  const devWait = rows.filter(r => !r.decision && !r.qa.passed && !r.heals).length;
  return `${homeJourney()}<h3 class="sx-sec sx-sec-first">${L("حالة الطلبات الآن", "Requests right now")}</h3><div class="dv-kpis qa-kpis">${kpi(L("جاهزة لقرارك", "Ready for you"), rows.filter(r => group(r) === "awaiting").length, "good", "✓")}${kpi(L("إصلاحات اختبار بانتظارك", "Test fixes awaiting you"), heals(), "wait", "✦")}${kpi(L("بانتظار إصلاح المطوّر", "Waiting for the developer"), devWait, "bad", "!")}${kpi(L("وصلت فريق الأمن", "Sent to security"), rows.filter(r => r.qa.approved_commit).length, "good", "➜")}</div>
  <div class="dv-grid-wrap">${card(L("تحتاج منك إجراء", "Needs your action"), reqCards(needsYou), "dv-wide dv-main")}</div>`;
}

function requestsPage() {
  const count = g => st.list.filter(r => group(r) === g).length;
  const pick = `<label class="sx-pick"><span>${L("اختيار الطلب", "Choose a request")}</span><select class="request-pick" data-act="filter">${GROUPS.map(([g, ar, en]) => `<option value="${g}"${st.filter === g ? " selected" : ""}>${L(ar, en)} (${count(g)})</option>`).join("")}</select></label>`;
  return `<div class="dv-grid-wrap">${card(L("طلبات الدمج ونتيجة فحصها", "Pull requests and their checks"), pick + reqCards(st.list.filter(r => group(r) === st.filter)), "dv-wide dv-main")}</div>`;
}

function analysisPage() {
  const rows = st.list;
  const kinds = Object.keys(KINDS).map(k => ({ n: rows.reduce((n, r) => n + kindCount(r, k), 0), tone: KINDS[k][0], label: kindLabel(k) }));
  const decisions = [{ n: rows.filter(r => r.qa.approved_commit).length, tone: "good", label: L("وافقت", "Approved") }, { n: rows.filter(r => r.decision === "rejected").length, tone: "bad", label: L("رفضت", "Rejected") }, { n: rows.filter(r => !r.decision).length, tone: "grey", label: L("بدون قرار", "No decision") }];
  return `<div class="dv-grid-wrap"><section class="qa-card dv-card dv-pair dv-wide"><small class="muted">${L("كل الطلبات", "All requests")}</small><div class="dv-pair-grid">
      <div><h3 class="card-title">${L("سبب فشل الفحوصات", "Why checks failed")}</h3>${kinds.some(p => p.n) ? `<div class="dv-donut-row">${donut(kinds)}${legend(kinds)}</div>` : `<p class="muted">${L("لا توجد فحوصات فاشلة.", "No failing checks.")}</p>`}</div>
      <div><h3 class="card-title">${L("قرارات الجودة", "QA decisions")}</h3><div class="dv-donut-row">${donut(decisions)}${legend(decisions)}</div></div>
    </div>
    <div class="dv-pair-fate"><h3 class="card-title">${L("إصلاحات الاختبارات", "Test fixes")}</h3><div class="dv-pills"><div class="wait"><b>${heals()}</b><span>${L("بانتظار اعتمادك", "Awaiting approval")}</span></div><div class="good"><b>${Object.keys(st.heals).length}</b><span>${L("معتمدة", "Approved")}</span></div></div></div>
    </section></div>`;
}

// الاعتماد نفسه يصير داخل الطلب، جنب الـdiff ونتيجة الفحص.
function fixesPage() {
  const waiting = st.list.filter(r => !r.decision).flatMap(r => (recOf(r)?.heals || []).map(h => `<article class="sx-fix"><div class="sx-fix-top"><span>${changeHtml(h)}</span><span class="pill wait">${L("بانتظار اعتمادك", "Awaiting approval")}</span></div>
    <small class="muted">#${safe(r.pull_request)} · ${safe(r.branch || r.repository)} · commit ${short(r.revision)}</small><div class="actions">${openButton(r)}</div></article>`));
  return section(L("إصلاحات بانتظار اعتمادك", "Fixes awaiting your approval"), waiting.length, true, `<div class="sx-body">${waiting.join("") || `<p class="muted">${L("لا توجد إصلاحات بانتظارك.", "No fixes are waiting for you.")}</p>`}</div>`) + approvedHeals();
}

function problemsPage() {
  const rows = st.list.filter(r => !r.decision && !r.qa.passed && recOf(r)?.findings.length);
  return rows.map(r => section(`#${safe(r.pull_request)} · ${safe(r.branch || r.repository)}`, recOf(r).findings.length, true, `<div class="sx-body">${findingRows(recOf(r))}<div class="actions">${openButton(r)}</div></div>`)).join("")
    || `<p class="muted">${L("لا توجد مشاكل مفتوحة.", "No open problems.")}</p>`;
}

function reportsPage() {
  const rows = st.list;
  if (!rows.length) return `<p class="muted">${L("لا توجد طلبات بعد", "No requests yet")}</p>`;
  if (!rows.some(r => keyOf(r) === st.reportKey)) st.reportKey = keyOf(rows[0]);
  const row = rows.find(r => keyOf(r) === st.reportKey), rec = recOf(row);
  const pick = `<label class="sx-pick"><span>${L("اختيار الطلب", "Choose a request")}</span><select class="request-pick" data-act="reportpick">${rows.map(r => `<option value="${safe(keyOf(r))}"${r === row ? " selected" : ""}>#${safe(r.pull_request)} · ${safe(r.branch || r.repository)}</option>`).join("")}</select></label>`;
  if (!rec) return pick + `<p class="muted">${L("تعذّر تحميل تقرير هذا الطلب.", "This request's report could not be loaded.")}</p>`;
  const [tone, text] = stage(row);
  return pick + `<section class="qa-card dv-card"><div class="sx-fix-top"><h3 class="card-title">#${safe(row.pull_request)} · commit ${short(row.revision)}</h3><span class="pill ${tone}">${text}</span></div>
    <small class="muted">${L("فحص المطوّر", "Developer check")}: ${safe(DEV[rec.developer_status] || rec.developer_status)}</small>${detailList(rec)}
    <div class="actions qa-actions"><button type="button" data-act="report">${L("تنزيل التقرير", "Download report")} (JSON)</button>${openButton(row)}</div></section>`;
}

function activityPage() {
  const tag = r => `<bdi>#${safe(r.pull_request)}</bdi>`, by = v => v ? " · " + safe(v) : "", events = [];
  st.list.forEach(r => {
    const rec = recOf(r), d = rec?.decision, c = rec?.recheck;
    if (r.updated_at) events.push([r.updated_at, L("آخر تحديث من فحص المطوّر", "Latest developer check update"), tag(r)]);
    Object.values(st.heals).filter(h => h.at && h.repository === r.repository && h.pull_request === r.pull_request).forEach(h => events.push([h.at, L("اعتماد إصلاح اختبار", "Test fix approved"), tag(h) + by(h.by)]));
    if (d) events.push([d.at, d.decision === "approved" ? L("وافقت الجودة", "QA approved") : L("رفضت الجودة", "QA rejected"), tag(r) + by(d.by) + by(d.reason)]);
    if (c?.at) events.push([c.at, L("إعادة فحص بالإصلاحات المعتمدة", "Recheck with the approved fixes"), tag(r) + by(c.by)]);
  });
  const items = events.reverse().sort((a, b) => Date.parse(b[0]) - Date.parse(a[0])).map(([at, what, more]) => `<li><b>${what}</b> · ${more} · <bdi>${safe(at.slice(0, 16).replace("T", " "))}</bdi></li>`).join("");
  return card(L("آخر الأحداث", "Latest events"), `<ul class="sx-list muted">${items || `<li>${L("لا توجد أحداث بعد.", "No events yet.")}</li>`}</ul>`);
}

const overview = () => ({ requests: requestsPage, analysis: analysisPage, fixes: fixesPage, problems: problemsPage, reports: reportsPage, activity: activityPage })[st.page]?.() ?? homePage();

function rail() {
  const rows = st.list.filter(r => group(r) === st.tab);
  const pick = `<label class="sx-pick"><span>${L("اختيار الطلب", "Choose a request")}</span><select class="request-pick" data-act="pick">${rows.some(r => keyOf(r) === st.key) ? "" : `<option value="">${L("اختر من القائمة…", "Choose from the list…")}</option>`}${rows.map(r => `<option value="${safe(keyOf(r))}" ${keyOf(r) === st.key ? "selected" : ""}>#${safe(r.pull_request)} · ${safe(r.branch || r.repository)}</option>`).join("")}</select></label>`;
  return `<aside class="qa-rail"><div class="rail-tabs" role="tablist">${GROUPS.map(([g, ar, en]) => `<button type="button" role="tab" aria-selected="${g === st.tab}" class="${g === st.tab ? "on" : ""}" data-act="tab" data-id="${g}">${L(ar, en)}<b>${st.list.filter(r => group(r) === g).length}</b></button>`).join("")}</div>${pick}</aside>`;
}

// وين وصل الطلب: [رقم المرحلة، اللون، الملاحظة]. أحداث الأمن موجودة في بيانات الجولة بس، والسيرفر يعطي الجودة قرارها هي.
function stageOf(rec) {
  if (!rec) return [0, "wait", L("بانتظار رفع المطوّر", "Waiting for the developer's push")];
  const has = k => (rec.events || []).includes(k), app = rec.findings.some(f => f.kind === "app");
  if (rec.decision?.decision === "approved") {
    if (has("security_approved")) return [5, "good", L("اعتمد المراجعان الطلب", "Both reviewers approved")];
    if (has("security_rejected")) return [4, "bad", L("أرجعه مراجع الأمن السيبراني", "Returned by security")];
    if (has("security_failed")) return [3, "bad", L("يحتاج تعديل المطوّر", "Needs the developer's change")];
    if (has("security_passed")) return [4, "wait", L("بانتظار مراجع الأمن السيبراني", "Waiting for the security reviewer")];
    return [3, "wait", L("عند فريق الأمن", "With the security team")];
  }
  if (rec.decision) return [2, "bad", L("أرجعه مراجع الجودة", "Returned by the QA reviewer")];
  if (rec.recheck?.status === "running") return [1, "wait", L("إعادة الفحص شغالة", "Recheck running")];
  if (rec.qa.passed) return [2, "wait", canDecide() ? L("بانتظار قرارك", "Waiting for your decision") : L("بانتظار مراجع الجودة", "Waiting for the QA reviewer")];
  if (rec.heals.length) return [1, "wait", L("إصلاح اختبار بانتظار الجودة", "A test fix is waiting for QA")];
  return app ? [1, "bad", L("بانتظار إصلاح المطوّر", "Waiting for the developer's fix")] : [1, "wait", L("الفحص ما اكتمل", "The check is not complete")];
}

// نفس رسمة «أين وصل طلبك» عند المطوّر، وستايلها .journey في security.css.
function journey(rec, id) {
  const names = [L("فتح|الطلب", "Request|opened"), L("فحص|ضمان الجودة", "Quality|check"), L("موافقة|ضمان|الجودة", "Quality|approval"),
    L("الفحص|الأمني", "Security|check"), L("موافقة|الأمن|السيبراني", "Security|approval"), L("جاهز|للإطلاق", "Ready to|release")].map(n => n.split("|"));
  const [cur, tone, note] = stageOf(rec), ready = cur === 5, X = i => lang === "ar" ? 330 - i * 60 : 30 + i * 60, px = X(cur), pin = Math.min(Math.max(px, 36), 324);
  const line = (cls, a, b) => `<line class="${cls}" x1="${X(a)}" y1="62" x2="${X(b)}" y2="62"/>`;
  const stops = names.map((words, i) => {
    const done = ready || i < cur, here = !ready && i === cur, kind = done ? "done" : here ? "now " + tone : "todo";
    return `${here ? `<circle class="jm-halo ${tone}" cx="${X(i)}" cy="62" r="21"/>` : ""}<circle class="jm-st ${kind}" cx="${X(i)}" cy="62" r="${here ? 15 : 12}"/><text class="jm-mark ${kind}" x="${X(i)}" y="67">${done ? "✓" : here ? (tone === "bad" ? "✕" : "…") : i === 5 ? "⚑" : i + 1}</text>`
      + words.map((w, k) => `<text class="jm-name ${kind}" x="${X(i)}" y="${99 + k * 15}">${w}</text>`).join("");
  }).join("");
  const title = L("أين وصل الطلب", "Where the request is");
  const legend = [["done", "✓", L("نجحت", "Passed")], ["bad", "✕", L("فشلت", "Failed")], ["flag", "⚑", L("جاهز للإطلاق", "Ready to release")]].map(([cls, mark, text]) => `<li><i class="${cls}">${mark}</i>${text}</li>`).join("");
  return `<section class="journey"><h3>${title} · <bdi dir="ltr">#${safe(id)}</bdi></h3><svg viewBox="0 0 360 158" role="img" aria-label="${title}: ${names[cur].join(" ")}، ${note}">${line("jm-track", 0, 5)}${cur ? line("jm-ok", 0, ready ? 5 : cur - 1) : ""}${cur && !ready ? line("jm-next " + tone, cur - 1, cur) : ""}${stops}
    <rect class="jm-pin ${tone}" x="${pin - 34}" y="4" width="68" height="22" rx="11"/><path class="jm-pin ${tone}" d="M${px - 6} 25 L${px} 34 L${px + 6} 25 Z"/><text class="jm-pin-text" x="${pin}" y="19">${ready ? L("جاهز", "Ready") : L("أنت هنا", "You are here")}</text>
    <text class="jm-note ${tone}" x="${Math.min(Math.max(px, 80), 280)}" y="150">${note}</text></svg><ul>${legend}</ul></section>`;
}

// الرئيسية تتبع طلب الجولة حتى قبل رفعه، وخارجها أول طلب بانتظار القرار.
function homeJourney() {
  if (inTour()) return journey(st.recs[keyOf(QA_DEMO.story)], QA_DEMO.story.pull_request);
  const r = st.list.find(x => group(x) === "awaiting") || st.list[0], rec = r && st.recs[keyOf(r)];
  return rec ? journey(rec, rec.pull_request) : "";
}

function verdict() {
  const rec = st.rec, eyebrow = L("نتيجة فحص الجودة", "QA check result");
  if (!rec) return `<section class="qa-card qa-verdict qa-solo wait"><div class="verdict-top"><span class="eyebrow">${eyebrow}</span></div><small class="ring-cap">${st.list.length ? L("يُرجى اختيار طلب من القائمة", "Choose a request from the list") : L("لا توجد طلبات بعد", "No requests yet")}</small></section>`;
  const kinds = Object.keys(KINDS).map(k => ({ n: rec.findings.filter(f => (f.kind || "unclear") === k).length, tone: KINDS[k][0], label: kindLabel(k) }));
  const app = kinds[0].n, running = rec.recheck?.status === "running";
  const [tone, headline, why] =
    rec.decision?.decision === "approved" ? ["good", L("وافقت الجودة، والنسخة عند فريق الأمن", "QA approved, the build is with security"), ""]
    : rec.decision ? ["bad", L("رفضت الجودة هذي النسخة", "QA rejected this build"), safe(rec.decision.reason)]
    : running ? ["wait", L("إعادة الفحص شغالة…", "Recheck running…"), L("تاخذ تقريبًا دقيقة، والصفحة تتحدث بروحها", "It takes about a minute, the page updates by itself")]
    : rec.qa.passed ? ["good", L("كل الفحوصات نجحت، جاهز لقرارك", "All checks passed, ready for your decision"), ""]
    : rec.heals.length ? ["wait", L("اختبار مكسور، وفيه إصلاح مقترح بانتظارك", "Broken test, a proposed fix is waiting for you"), L("التطبيق شغال، اللي تغيّر اسم العنصر في الصفحة", "The app works, an element on the page was renamed")]
    : rec.recheck?.status === "failed" ? ["bad", L("إعادة الفحص لقت مشاكل باقية", "The recheck found remaining problems"), L("تفاصيلها تحت في قسم إعادة الفحص", "See the recheck section below")]
    : rec.recheck?.status === "error" ? ["bad", L("تعذّرت إعادة الفحص", "The recheck could not run"), L("تقدر تعيدها، أو ترفض مع السبب", "Run it again, or reject with a reason")]
    : healedHere(rec) && !rec.recheck ? ["wait", L("انعتمد إصلاح الاختبار، باقي إعادة الفحص", "Test fix approved, the recheck is next"), L("إعادة الفحص تشغّل الفحوصات بالإصلاح المعتمد على نفس النسخة", "The recheck runs the checks with the approved fix on the same build")]
    : app ? ["bad", L("يوجد " + app + " خطأ في التطبيق، بانتظار إصلاح المطوّر", app + (app === 1 ? " app defect" : " app defects") + ", waiting for the developer's fix"), ""]
    : ["wait", L("يحتاج مراجعة يدوية", "Needs a manual review"), ""];
  const chart = rec.findings.length && !rec.qa.passed ? donut(kinds) : donut([{ n: 1, tone: "good", label: L("نجح", "Passed") }], "✓");
  const msg = st.error ? `<p class="sx-err" role="alert">${safe(st.error)}</p>` : st.note ? `<p class="qa-note" role="status">${safe(st.note)}</p>` : "";
  return `<section class="qa-card qa-verdict qa-solo ${tone}"><div class="verdict-top"><span class="eyebrow">${eyebrow} · commit ${short(rec.revision)}</span></div>
    <div class="sx-why"><h2 class="sx-headline ${tone}">${headline}</h2>${why ? `<small class="muted">${why}</small>` : ""}<small class="muted">${L("فحص المطوّر", "Developer check")}: ${safe(DEV[rec.developer_status] || rec.developer_status)}</small>${msg}</div><div class="qa-ring-wrap">${chart}</div></section>`;
}

function healBlock(rec) {
  if (!rec.heals.length) return "";
  const body = rec.heals.map(h => {
    const by = h.chosen_by === "llm" ? L("اختاره النموذج من البدائل", "Chosen by the model from the candidates") : L("بديل واحد في الصفحة", "The only candidate on the page");
    return `<article class="sx-fix"><div class="sx-fix-top"><span>${changeHtml(h)}</span><span class="pill good">${L("ثبت بإثبات مزدوج", "Proven twice")}</span></div>
      <small class="muted">${L("ينجح الحين، ويفشل لو انكسر السلوك نفسه", "Passes now, and fails if the behaviour itself breaks")} · ${by}</small>
      <dl class="sx-kv"><dt>${L("الفحوصات", "Checks")}</dt><dd dir="ltr">${h.checks.map(safe).join(", ")}</dd><dt>${L("بعد الإصلاح", "After the fix")}</dt><dd>${safe(h.after)}</dd></dl>
      ${h.diff ? `<pre class="sx-diff">${diffHtml(h.diff)}</pre>` : ""}
      ${canDecide() ? `<div class="actions"><button type="button" class="primary" data-act="heal" data-id="${safe(h.fingerprint)}">${L("اعتماد الإصلاح", "Approve fix")}</button><button type="button" data-act="healno" data-id="${safe(h.fingerprint)}">${L("رفض", "Reject")}</button></div>` : ""}</article>`;
  }).join("");
  return section(L("إصلاح الاختبار المقترح", "Proposed test fix"), rec.heals.length, true, `<div class="sx-body">${body}</div>`);
}

function recheckBlock(rec) {
  const c = rec.recheck;
  if (!c) return "";
  const [tone, ar, en] = { running: ["wait", "شغالة…", "Running…"], passed: ["good", "نجحت", "Passed"], failed: ["bad", "لقت مشاكل باقية", "Problems remain"], error: ["bad", "تعذّرت", "Could not run"] }[c.status];
  const list = c.details.map(d => `<li>${safe(d)}</li>`).join("") + c.findings.map(f => `<li><b>${safe(f.description)}</b></li>`).join("");
  return `<section class="qa-card dv-card"><div class="sx-fix-top"><h3 class="card-title">${L("إعادة الفحص بالإصلاحات المعتمدة", "Recheck with the approved fixes")}</h3><span class="pill ${tone}">${L(ar, en)}</span></div>${list ? `<ul class="sx-list muted">${list}</ul>` : ""}</section>`;
}

function decisionBlock(rec) {
  let body;
  const cancel = `<button type="button" data-act="cancel">${L("إلغاء", "Cancel")}</button>`;
  if (rec.decision) {
    const ok = rec.decision.decision === "approved";
    body = `<p><span class="pill ${ok ? "good" : "bad"}">${ok ? L("تمت الموافقة", "Approved") : L("تم الرفض: ", "Rejected: ") + safe(rec.decision.reason)}</span></p><small class="muted">${safe(rec.decision.by)} · <bdi>${safe(rec.decision.at.slice(0, 16).replace("T", " "))}</bdi></small>`;
  } else if (!canDecide()) {
    body = `<p class="muted">${L("القرار لمراجع الجودة، والمشرف يعاين بس.", "The QA reviewer decides, the admin only previews.")}</p>`;
  } else if (st.form === "approve") {
    body = `<div class="sx-card"><p>${L("الموافقة على", "Approve")} <b>commit ${short(rec.revision)}</b> ${L("في", "in")} <b>#${safe(rec.pull_request)}</b>${L("؟", "?")}</p>
      <ul class="sx-list"><li>${L("القرار يُسجَّل باسمك وبهذا الـcommit، وأي commit جديد يلغيه.", "The decision is recorded under your name for this commit, and any new commit cancels it.")}</li><li>${L("بعد الموافقة تنتقل النسخة لفريق الأمن.", "After approval the build moves to the security team.")}</li></ul>
      <div class="actions"><button type="button" class="primary" data-act="approve">${L("تأكيد الموافقة", "Confirm approval")}</button>${cancel}</div></div>`;
  } else if (st.form === "reject") {
    body = `<div class="sx-card"><textarea id="note" class="sx-note" maxlength="500" placeholder="${L("سبب الرفض (إلزامي)", "Rejection reason (required)")}"></textarea><div class="actions"><button type="button" class="primary" data-act="reject">${L("تأكيد الرفض", "Confirm rejection")}</button>${cancel}</div></div>`;
  } else {
    const recheck = healedHere(rec) && !rec.qa.passed && !rec.heals.length && rec.recheck?.status !== "running";
    body = `<p class="muted">${rec.qa.passed ? L("هذا هو القرار النهائي لهذا الـcommit.", "This is the final decision for this commit.") : L("الموافقة تحتاج فحص ناجح على هذي النسخة.", "Approval needs a passing check on this build.")}</p>
      <div class="actions"><button type="button" data-act="rejectform">${L("رفض مع السبب", "Reject with a reason")}</button><button type="button" class="primary" data-act="approveform"${rec.qa.passed ? "" : " disabled"}>${L("الموافقة ونقلها للأمن", "Approve and send to security")}</button>${recheck ? `<button type="button" data-act="recheck">${L("إعادة الفحص بالإصلاحات المعتمدة", "Recheck with the approved fixes")}</button>` : ""}</div>`;
  }
  return `<section id="decision" class="qa-card dv-card sx-decide"><h3 class="card-title">${L("قرارك", "Your decision")}</h3><div class="sx-body">${body}</div></section>`;
}

function findingRows(rec) {
  return rec.findings.map(f => {
    const k = KINDS[f.kind] ? f.kind : "unclear", tone = KINDS[k][0];
    return `<details class="sx-find"><summary><span><b>${safe(f.description)}</b><br><small class="muted">${safe(f.file)}${f.line ? ":" + f.line : ""}</small></span><span class="pill ${tone === "grey" ? "wait" : tone}">${kindLabel(k)}</span></summary>
      <div class="sx-body"><dl class="sx-kv">${f.expected ? `<dt>${L("المتوقع", "Expected")}</dt><dd>${safe(f.expected)}</dd>` : ""}${f.actual ? `<dt>${L("الفعلي", "Actual")}</dt><dd>${safe(f.actual)}</dd>` : ""}<dt>${L("الفحص", "Check")}</dt><dd dir="ltr">${safe(f.name)}</dd><dt>${L("البصمة", "Fingerprint")}</dt><dd>${safe(f.fingerprint.slice(0, 16))}</dd></dl></div></details>`;
  }).join("");
}

function findingsBlock(rec) {
  const body = findingRows(rec);
  const solved = rec.qa.passed && rec.findings.length ? `<p class="muted">${L("هذي مشاكل فحص المطوّر، وانحلت بإعادة الفحص بالإصلاحات المعتمدة.", "These came from the developer check and were solved by the recheck with the approved fixes.")}</p>` : "";
  return section(L("المشاكل وتصنيفها", "Problems and their cause"), rec.findings.length, !rec.heals.length && !rec.qa.passed, `<div class="sx-body">${solved}${body || `<p class="muted">${L("لا توجد مشاكل.", "No problems.")}</p>`}</div>`);
}

const detailList = rec => `<ul class="sx-list muted">${rec.details.map(d => `<li>${safe(d)}</li>`).join("") || `<li>${L("لا توجد تفاصيل.", "No details.")}</li>`}</ul>`;

function detailsBlock(rec) {
  return section(L("تفاصيل الفحص", "Check details"), rec.details.length, false, `<div class="sx-body">${detailList(rec)}</div>`);
}

function section(title, count, open, body) {
  return `<details class="qa-card qa-reqs-card qa-exc"${open ? " open" : ""}><summary><h3 class="card-title">${title}</h3><span>${count}</span></summary>${body}</details>`;
}

function diffHtml(d) {
  return d.split("\n").map(l => `<span class="${l.startsWith("+") && !l.startsWith("+++") ? "add" : l.startsWith("-") && !l.startsWith("---") ? "del" : l.startsWith("@@") ? "hunk" : ""}">${safe(l)}</span>`).join("\n");
}

function draw() {
  const page = st.view === "overview" ? greet() + overview()
    : `<button type="button" class="sx-backlink" data-act="overview">${L("→ كل الطلبات", "← All requests")}</button>${greet()}${st.rec ? journey(st.rec, st.rec.pull_request) : ""}<div class="qa-app">${rail()}<div class="qa-main">${verdict()}</div></div>
      <div class="qa-below">${st.rec ? healBlock(st.rec) + recheckBlock(st.rec) + decisionBlock(st.rec) + findingsBlock(st.rec) + detailsBlock(st.rec) : ""}</div>`;
  $("app").innerHTML = header() + sidebar() + `<div class="shell no-side"><main><div class="qa-page">${page}</div></main></div>`;
  wire();
}

async function openRequest(k) {
  clearTimeout(st.timer);
  st.key = k; st.form = ""; st.rec = null; st.view = "detail";
  const r = st.list.find(x => keyOf(x) === k);
  if (r) {
    st.tab = group(r);
    st.rec = st.demo ? QA_DEMO.get(r) : await api(path(r));
    history.replaceState(null, "", "#" + encodeURIComponent(k));
    if (st.rec.recheck?.status === "running") st.timer = setTimeout(() => { st.note = ""; load(k); }, 4000);
  }
  draw();
}

async function load(keep) {
  try {
    const session = await fetch("/api/session", { cache: "no-store" }).then(r => r.json());
    if (!((session.role === "qa" && !session.preview) || session.role === "admin")) { location.replace("/?role=qa"); return; }
    st.role = session.role;
    st.demo = st.demo || inTour();
    if (!st.demo) {
      try { [st.list, st.heals] = await Promise.all([api("/qa/reports"), api("/qa/heals")]); }
      catch (e) { if (e.status !== 404) throw e; st.demo = true; }  // نسخة العرض العامة ما فيها مسارات /qa
    }
    if (st.demo) [st.list, st.heals] = await QA_DEMO.lists();
    const k = keep || decodeURIComponent(location.hash.slice(1));
    if (k && st.list.some(r => keyOf(r) === k)) { await openRequest(k); return; }
    st.view = "overview"; st.key = ""; st.rec = null; st.form = "";
    if (!st.list.some(r => group(r) === st.filter)) st.filter = GROUPS.map(([g]) => g).find(g => st.list.some(r => group(r) === g)) || "awaiting";
    history.replaceState(null, "", location.pathname + location.search);
    const recs = await Promise.all(st.list.map(async r => [keyOf(r), st.demo ? QA_DEMO.get(r) : await api(path(r)).catch(() => null)]));
    st.recs = Object.fromEntries(recs);
    draw();
  } catch (e) {
    $("app").innerHTML = header() + `<main><p class="sx-err" role="alert">${safe(e.message)}</p></main>`;
    wire();
  }
}

function wire() {
  const root = $("app");
  // كل إجراء يرسل النسخة المعروضة، والسيرفر يرفضه لو الطلب تغيّر. بالبيانات التجريبية يصير في المتصفح بس.
  const act = async (fn, done) => {
    st.error = ""; st.note = "";
    try { await fn(($("note")?.value || "").trim()); st.note = done; } catch (e) { st.error = e.message; }
    st.form = "";
    await load(st.key);
  };
  const post = (suffix, body) => (st.demo ? QA_DEMO.post : (rec, s, b) => api(path(rec) + s, b))(st.rec, suffix, { revision: st.rec.revision, ...body });
  const restart = () => { clearTimeout(st.timer); st.key = ""; st.error = ""; st.note = ""; history.replaceState(null, "", location.pathname + location.search); load(); };
  root.querySelectorAll("[data-act]").forEach(el => {
    const a = el.dataset.act, id = el.dataset.id;
    if (a === "filter") el.onchange = () => { st.filter = el.value; draw(); };
    else if (a === "reportpick") el.onchange = () => { st.reportKey = el.value; draw(); };
    else if (a === "pick") el.onchange = () => el.value && openRequest(el.value).catch(e => { st.error = e.message; draw(); });
    else el.onclick = () => ({
      lang: () => { lang = lang === "ar" ? "en" : "ar"; try { localStorage.setItem("yaqidh-language", lang); } catch { /* اختياري */ } applyLang(); draw(); },
      theme: () => { const t = theme() === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = t; try { localStorage.setItem("yaqidh-theme", t); } catch { /* اختياري */ } draw(); },
      back: () => { history.length > 1 ? history.back() : location.assign("/"); },
      tab: () => { st.tab = id; draw(); },
      open: () => { st.error = ""; st.note = ""; openRequest(id).catch(e => { st.error = e.message; draw(); }); },
      overview: () => { st.page = "requests"; restart(); },
      drawer: () => { st.drawer = !st.drawer; root.querySelectorAll(".sx-side,.sx-shade").forEach(n => n.classList.toggle("open", st.drawer)); root.querySelector(".sx-menu").setAttribute("aria-expanded", String(st.drawer)); },
      page: () => { st.page = id; st.drawer = false; window.scrollTo(0, 0); st.view === "detail" ? restart() : draw(); },
      report: () => {
        const rec = st.recs[st.reportKey], url = URL.createObjectURL(new Blob([JSON.stringify(rec, null, 2)], { type: "application/json" })), link = document.createElement("a");
        link.href = url; link.download = `qa-report-${rec.pull_request}-${rec.revision.slice(0, 8)}.json`; link.click(); URL.revokeObjectURL(url);
      },
      approveform: () => { st.form = "approve"; st.error = ""; draw(); },
      rejectform: () => { st.form = "reject"; st.error = ""; draw(); },
      cancel: () => { st.form = ""; draw(); },
      approve: () => act(() => post("/decision", { decision: "approved", reason: "" }), L("تم تسجيل الموافقة. النسخة عند فريق الأمن الحين.", "Approval recorded. The build is with the security team now.")),
      reject: () => act(async note => { if (!note) throw new Error(L("يجب كتابة سبب الرفض.", "Write a rejection reason.")); await post("/decision", { decision: "rejected", reason: note }); }, L("تم تسجيل الرفض.", "Rejection recorded.")),
      heal: () => act(() => post("/heals/decision", { fingerprint: id, decision: "approved" }), L("انعتمد الإصلاح.", "Fix approved.")),
      healno: () => act(() => post("/heals/decision", { fingerprint: id, decision: "rejected" }), L("تم رفض الإصلاح.", "Fix rejected.")),
      recheck: () => act(() => post("/recheck", {}), L("بدأت إعادة الفحص…", "Recheck started…")),
      revoke: () => act(() => api("/qa/heals/revoke", { selector: id }), L("انلغى اعتماد الإصلاح.", "Fix approval revoked.")),
    })[a]?.();
  });
}

window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
load();
