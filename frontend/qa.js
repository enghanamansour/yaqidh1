"use strict";
// لوحة الجودة بنفس ستايل لوحة الأمن (security-theme.css وsecurity.css)، مربوطة بمسارات /qa.
// كل نص جاي من السيرفر يمر عبر safe() قبل العرض. الصلاحيات يقررها السيرفر: مراجع QA يقرر، والمشرف يعاين للقراءة بس.

const safe = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const short = c => safe((c || "").slice(0, 8));
const st = { role: "", view: "overview", filter: "awaiting", list: [], heals: {}, key: "", rec: null, tab: "", form: "", error: "", note: "", timer: null };
const $ = id => document.getElementById(id);
const theme = () => document.documentElement.dataset.theme;
const logo = () => "/assets/yaqidh-" + theme() + "-transparent.png";
const keyOf = r => r.repository + "#" + r.pull_request;
const path = r => "/qa/reports/" + r.repository + "/" + r.pull_request;
const canDecide = () => st.role === "qa";

const KINDS = { app: ["bad", "خطأ في التطبيق"], test: ["wait", "اختبار مكسور"], unclear: ["grey", "غير واضح"] };
const DEV = { needs_fix: "يحتاج إصلاح", ready_for_qa_review: "جاهز لمراجعة الجودة", fix_ready_for_developer: "إصلاح جاهز للمطوّر", check_error: "تعذّر الفحص", qa_not_connected: "الجودة غير موصولة" };
const GROUPS = [["awaiting", "بانتظار قرارك"], ["open", "مفتوحة"], ["closed", "مغلقة"]];

function savedTheme() { try { return localStorage.getItem("yaqidh-theme") || "dark"; } catch { return "dark"; } }
document.documentElement.dataset.theme = savedTheme() === "light" ? "light" : "dark";

async function api(url, body) {
  const res = await fetch(url, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) {
    let msg = "تعذّر تنفيذ الطلب (" + res.status + ")";
    try { const j = await res.json(); if (typeof j.detail === "string") msg = j.detail; } catch { /* رد غير JSON */ }
    throw new Error(msg);
  }
  return res.json();
}

// حالة الطلب لمراجع الجودة: بانتظار قرارك / مفتوحة (اختبار مكسور أو خطأ عند المطوّر) / مغلقة (انقرر عليها)
function group(r) {
  if (r.decision) return "closed";
  return r.qa.passed ? "awaiting" : "open";
}
function stage(r) {
  if (r.qa.approved_commit) return ["good", "وافقت الجودة · دور الأمن"];
  if (r.decision === "rejected") return ["bad", "رفضت الجودة"];
  if (r.qa.passed) return ["good", "جاهز لقرارك"];
  if (r.heals) return ["wait", "إصلاح اختبار بانتظارك"];
  return ["bad", "بانتظار إصلاح المطوّر"];
}
// بعد إعادة فحص ناجحة تبقى مشاكل فحص المطوّر للسجل، بس ما تنحسب فشل.
// نفس شرط السيرفر لإعادة الفحص: إصلاح اختبار انعتمد على هذي النسخة.
const healedHere = rec => Object.values(st.heals).some(h => h.repository === rec.repository && h.pull_request === rec.pull_request && h.commit === rec.revision);
const kindCount = (r, k) => r.qa.passed ? 0 : r.kinds?.[k] || 0;

function header() {
  const light = theme() === "light";
  const [who, what] = canDecide() ? ["مراجع الجودة", "فريق ضمان الجودة"] : ["المشرف", "معاينة للقراءة فقط"];
  const back = `<button type="button" class="top-back top-back-end" data-act="back" aria-label="رجوع" title="رجوع"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;
  return `<header class="top"><div class="top-navigation"><div class="top-start"><a class="top-logo" href="/" aria-label="يَقِــــظ · الرئيسية"><img class="brand" alt="يَقِــــظ" src="${logo()}"></a></div><nav></nav></div>
    <div class="toolbar"><div class="top-control" role="group" aria-label="المظهر"><button type="button" data-act="theme" aria-pressed="false" aria-label="${light ? "الوضع الغامق" : "الوضع الفاتح"}" title="${light ? "الوضع الغامق" : "الوضع الفاتح"}">${light ? "☾︎" : "☀︎"}</button></div>
    <div class="hdr-account"><button type="button" class="acct" data-act="menu" aria-expanded="false"><span class="avatar" aria-hidden="true">${who[0]}</span><span class="acct-text"><b>${who}</b><small>${what}</small></span><span class="chev" aria-hidden="true">⋯</span></button><div class="acct-menu" hidden><button type="button" data-act="out">تسجيل الخروج</button></div></div>${back}</div></header>`;
}

// مسار يقظ: نفس اللوحة تنقلك للمطوّر والأمن بدون ما تطلع منها.
function flow() {
  return `<nav class="qa-flow" aria-label="مسار يَقِــــظ"><a href="/?role=developer">المطوّر</a><span aria-hidden="true">←</span><b aria-current="page">الجودة</b><span aria-hidden="true">←</span><a href="/?role=security">الأمن</a></nav>`;
}

function greet() {
  return `<header class="greet"><p class="greet-hi">أهلًا بك</p><h1 class="greet-title">لوحة متابعة الجودة</h1>${flow()}</header>`;
}

function donut(parts, center) {
  const total = parts.reduce((n, p) => n + p.n, 0);
  let off = 0;
  const segs = parts.filter(p => p.n).map(p => { const len = p.n / total * 100, el = `<circle class="dv-seg ${p.tone}" cx="60" cy="60" r="42" pathLength="100" stroke-dasharray="${Math.max(0, len - 2)} ${100 - Math.max(0, len - 2)}" stroke-dashoffset="${-off}"><title>${safe(p.label)}: ${p.n}</title></circle>`; off += len; return el; }).join("");
  return `<svg viewBox="0 0 120 120" class="dv-donut" role="img" aria-label="${parts.map(p => p.label + " " + p.n).join("، ")}"><circle class="dv-track" cx="60" cy="60" r="42" pathLength="100"/>${segs}<text x="60" y="66">${center ?? total}</text></svg>`;
}
const legend = parts => `<ul class="dv-key">${parts.map(p => `<li><i class="${p.tone}"></i>${safe(p.label)} <b>${p.n}</b></li>`).join("")}</ul>`;

function reqCards(rows) {
  if (!rows.length) return `<p class="dv-hint muted">لا توجد طلبات هنا.</p>`;
  return `<div class="dv-reqs">${rows.map(r => {
    const [tone, text] = stage(r);
    const parts = Object.keys(KINDS).map(k => [k, kindCount(r, k)]).filter(([, n]) => n);
    const bar = parts.length ? parts.map(([k, n]) => `<i class="${KINDS[k][0]}" style="flex:${n}"></i>`).join("") : `<i class="good" style="flex:1"></i>`;
    const sum = parts.length ? parts.map(([k, n]) => `<span class="t-${KINDS[k][0]}">${n} ${KINDS[k][1]}</span>`).join(" · ") : `<span class="t-good">كل الفحوصات نجحت</span>`;
    return `<button type="button" class="dv-req" data-act="open" data-id="${safe(keyOf(r))}"><span class="dv-req-top"><b>#${safe(r.pull_request)} · ${safe(r.branch || r.repository)}</b><span class="pill ${tone}">${text}</span></span><span class="dv-req-bar">${bar}</span><small>${sum} · commit ${short(r.revision)}</small></button>`;
  }).join("")}</div>`;
}

function approvedHeals() {
  const items = Object.values(st.heals);
  const body = items.map(h => `<article class="sx-fix"><div class="sx-fix-top"><b dir="ltr">${safe(h.old)} ← ${safe(h.new)}</b><span class="pill good">معتمد</span></div>
    <small class="muted">${safe(h.by)} · ${safe(h.repository)} #${safe(h.pull_request)} · commit ${short(h.commit)}</small>${h.diff ? `<pre class="sx-diff">${diffHtml(h.diff)}</pre>` : ""}
    ${canDecide() ? `<div class="actions"><button type="button" data-act="revoke" data-id="${safe(h.old)}">إلغاء الاعتماد</button></div>` : ""}</article>`).join("");
  return section("إصلاحات الاختبارات المعتمدة", items.length, false, `<div class="sx-body">${body || '<p class="muted">لا توجد إصلاحات معتمدة. الفحوصات تستخدم المحدِّدات اللي في الكود.</p>'}</div>`);
}

function dashboard() {
  const rows = st.list, count = g => rows.filter(r => group(r) === g).length;
  const awaiting = count("awaiting"), heals = rows.reduce((n, r) => n + (r.decision ? 0 : r.heals), 0);
  const devWait = rows.filter(r => !r.decision && !r.qa.passed && !r.heals).length, approved = rows.filter(r => r.qa.approved_commit).length;
  const kinds = Object.values(KINDS).map(([tone, label], i) => ({ n: rows.reduce((n, r) => n + kindCount(r, Object.keys(KINDS)[i]), 0), tone, label }));
  const decisions = [{ n: approved, tone: "good", label: "وافقت" }, { n: rows.filter(r => r.decision === "rejected").length, tone: "bad", label: "رفضت" }, { n: rows.filter(r => !r.decision).length, tone: "grey", label: "بدون قرار" }];
  const kpi = (label, n, tone) => `<div class="dv-kpi ${n ? tone : ""}" role="group" aria-label="${label}: ${n}"><strong>${n}</strong><span>${label}</span></div>`;
  const pick = `<label class="sx-pick"><span>اختيار الطلب</span><select class="request-pick" data-act="filter">${GROUPS.map(([g, l]) => `<option value="${g}"${st.filter === g ? " selected" : ""}>${l} (${count(g)})</option>`).join("")}</select></label>`;
  return `<h3 class="sx-sec sx-sec-first">حالة الطلبات الآن</h3><div class="dv-kpis">${kpi("جاهزة لقرارك", awaiting, "good")}${kpi("إصلاحات اختبار بانتظارك", heals, "wait")}${kpi("بانتظار إصلاح المطوّر", devWait, "bad")}${kpi("وصلت فريق الأمن", approved, "good")}</div>
  <div class="dv-grid-wrap">
    <section class="qa-card dv-card dv-wide dv-main"><h3 class="card-title">طلبات الدمج ونتيجة فحصها</h3>${pick}${reqCards(rows.filter(r => group(r) === st.filter))}</section>
    <section class="qa-card dv-card dv-pair dv-wide"><small class="muted">كل الطلبات</small><div class="dv-pair-grid">
      <div><h3 class="card-title">سبب فشل الفحوصات</h3>${kinds.some(p => p.n) ? `<div class="dv-donut-row">${donut(kinds)}${legend(kinds)}</div>` : '<p class="muted">لا توجد فحوصات فاشلة.</p>'}</div>
      <div><h3 class="card-title">قرارات الجودة</h3><div class="dv-donut-row">${donut(decisions)}${legend(decisions)}</div></div>
    </div>
    <div class="dv-pair-fate"><h3 class="card-title">إصلاحات الاختبارات</h3><div class="dv-pills"><div class="wait"><b>${heals}</b><span>بانتظار اعتمادك</span></div><div class="good"><b>${Object.keys(st.heals).length}</b><span>معتمدة</span></div></div></div>
    </section>
  </div>${approvedHeals()}`;
}

function rail() {
  const rows = st.list.filter(r => group(r) === st.tab);
  const pick = `<label class="sx-pick"><span>اختيار الطلب</span><select class="request-pick" data-act="pick">${rows.some(r => keyOf(r) === st.key) ? "" : '<option value="">اختر من القائمة…</option>'}${rows.map(r => `<option value="${safe(keyOf(r))}" ${keyOf(r) === st.key ? "selected" : ""}>#${safe(r.pull_request)} · ${safe(r.branch || r.repository)}</option>`).join("")}</select></label>`;
  return `<aside class="qa-rail"><div class="rail-tabs" role="tablist">${GROUPS.map(([g, l]) => `<button type="button" role="tab" aria-selected="${g === st.tab}" class="${g === st.tab ? "on" : ""}" data-act="tab" data-id="${g}">${l}<b>${st.list.filter(r => group(r) === g).length}</b></button>`).join("")}</div>${pick}</aside>`;
}

function verdict() {
  const rec = st.rec;
  if (!rec) return `<section class="qa-card qa-verdict qa-solo wait"><div class="verdict-top"><span class="eyebrow">نتيجة فحص الجودة</span></div><small class="ring-cap">${st.list.length ? "يُرجى اختيار طلب من القائمة" : "لا توجد طلبات بعد"}</small></section>`;
  const kinds = Object.entries(KINDS).map(([k, [tone, label]]) => ({ n: rec.findings.filter(f => (f.kind || "unclear") === k).length, tone, label }));
  const app = kinds[0].n, running = rec.recheck?.status === "running";
  const [tone, headline, why] =
    rec.decision?.decision === "approved" ? ["good", "وافقت الجودة، والنسخة عند فريق الأمن", ""]
    : rec.decision ? ["bad", "رفضت الجودة هذي النسخة", safe(rec.decision.reason)]
    : running ? ["wait", "إعادة الفحص شغالة…", "تاخذ تقريبًا دقيقة، والصفحة تتحدث بروحها"]
    : rec.qa.passed ? ["good", "كل الفحوصات نجحت، جاهز لقرارك", ""]
    : rec.heals.length ? ["wait", "اختبار مكسور، وفيه إصلاح مقترح بانتظارك", "التطبيق شغال، اللي تغيّر اسم العنصر في الصفحة"]
    : rec.recheck?.status === "failed" ? ["bad", "إعادة الفحص لقت مشاكل باقية", "تفاصيلها تحت في قسم إعادة الفحص"]
    : rec.recheck?.status === "error" ? ["bad", "تعذّرت إعادة الفحص", "تقدرين تعيدينها، أو ترفضين مع السبب"]
    : healedHere(rec) && !rec.recheck ? ["wait", "اعتمدتِ إصلاح الاختبار، باقي إعادة الفحص", "إعادة الفحص تشغّل الفحوصات بالإصلاح المعتمد على نفس النسخة"]
    : app ? ["bad", "يوجد " + app + " خطأ في التطبيق، بانتظار إصلاح المطوّر", ""]
    : ["wait", "يحتاج مراجعة يدوية", ""];
  const chart = rec.findings.length && !rec.qa.passed ? donut(kinds) : donut([{ n: 1, tone: "good", label: "نجح" }], "✓");
  const msg = st.error ? `<p class="sx-err" role="alert">${safe(st.error)}</p>` : st.note ? `<p class="qa-note" role="status">${safe(st.note)}</p>` : "";
  return `<section class="qa-card qa-verdict qa-solo ${tone}"><div class="verdict-top"><span class="eyebrow">نتيجة فحص الجودة · commit ${short(rec.revision)}</span></div>
    <div class="sx-why"><h2 class="sx-headline ${tone}">${headline}</h2>${why ? `<small class="muted">${why}</small>` : ""}<small class="muted">فحص المطوّر: ${safe(DEV[rec.developer_status] || rec.developer_status)}</small>${msg}</div><div class="qa-ring-wrap">${chart}</div></section>`;
}

function healBlock(rec) {
  if (!rec.heals.length) return "";
  const body = rec.heals.map(h => {
    const by = h.chosen_by === "llm" ? "اختاره النموذج من البدائل" : "بديل واحد في الصفحة";
    const change = Object.entries(h.selectors).map(([a, b]) => `<b dir="ltr">${safe(a)} ← ${safe(b)}</b>`).join("<br>");
    return `<article class="sx-fix"><div class="sx-fix-top"><span>${change}</span><span class="pill good">ثبت بإثبات مزدوج</span></div>
      <small class="muted">ينجح الحين، ويفشل لو انكسر السلوك نفسه · ${safe(by)}</small>
      <dl class="sx-kv"><dt>الفحوصات</dt><dd dir="ltr">${h.checks.map(safe).join("، ")}</dd><dt>بعد الإصلاح</dt><dd>${safe(h.after)}</dd></dl>
      ${h.diff ? `<pre class="sx-diff">${diffHtml(h.diff)}</pre>` : ""}
      ${canDecide() ? `<div class="actions"><button type="button" class="primary" data-act="heal" data-id="${safe(h.fingerprint)}">اعتماد الإصلاح</button><button type="button" data-act="healno" data-id="${safe(h.fingerprint)}">رفض</button></div>` : ""}</article>`;
  }).join("");
  return section("إصلاح الاختبار المقترح", rec.heals.length, true, `<div class="sx-body">${body}</div>`);
}

function recheckBlock(rec) {
  const c = rec.recheck;
  if (!c) return "";
  const [tone, text] = { running: ["wait", "شغالة…"], passed: ["good", "نجحت"], failed: ["bad", "لقت مشاكل باقية"], error: ["bad", "تعذّرت"] }[c.status];
  const list = c.details.map(d => `<li>${safe(d)}</li>`).join("") + c.findings.map(f => `<li><b>${safe(f.description)}</b></li>`).join("");
  return `<section class="qa-card dv-card"><div class="sx-fix-top"><h3 class="card-title">إعادة الفحص بالإصلاحات المعتمدة</h3><span class="pill ${tone}">${text}</span></div>${list ? `<ul class="sx-list muted">${list}</ul>` : ""}</section>`;
}

function decisionBlock(rec) {
  let body;
  if (rec.decision) {
    const ok = rec.decision.decision === "approved";
    body = `<p><span class="pill ${ok ? "good" : "bad"}">${ok ? "تمت الموافقة" : "تم الرفض: " + safe(rec.decision.reason)}</span></p><small class="muted">${safe(rec.decision.by)} · <bdi>${safe(rec.decision.at.slice(0, 16).replace("T", " "))}</bdi></small>`;
  } else if (!canDecide()) {
    body = `<p class="muted">القرار لمراجع الجودة، والمشرف يعاين بس.</p>`;
  } else if (st.form === "approve") {
    body = `<div class="sx-card"><p>الموافقة على <b>commit ${short(rec.revision)}</b> في <b>#${safe(rec.pull_request)}</b>؟</p>
      <ul class="sx-list"><li>القرار يُسجَّل باسمك وبهذا الـcommit، وأي commit جديد يلغيه.</li><li>بعد الموافقة تنتقل النسخة لفريق الأمن.</li></ul>
      <div class="actions"><button type="button" class="primary" data-act="approve">تأكيد الموافقة</button><button type="button" data-act="cancel">إلغاء</button></div></div>`;
  } else if (st.form === "reject") {
    body = `<div class="sx-card"><textarea id="note" class="sx-note" maxlength="500" placeholder="سبب الرفض (إلزامي)"></textarea><div class="actions"><button type="button" class="primary" data-act="reject">تأكيد الرفض</button><button type="button" data-act="cancel">إلغاء</button></div></div>`;
  } else {
    const recheck = healedHere(rec) && !rec.qa.passed && !rec.heals.length && rec.recheck?.status !== "running";
    body = `<p class="muted">${rec.qa.passed ? "هذا هو القرار النهائي لهذا الـcommit." : "الموافقة تحتاج فحص ناجح على هذي النسخة."}</p>
      <div class="actions"><button type="button" data-act="rejectform">رفض مع السبب</button><button type="button" class="primary" data-act="approveform"${rec.qa.passed ? "" : " disabled"}>الموافقة ونقلها للأمن</button>${recheck ? '<button type="button" data-act="recheck">إعادة الفحص بالإصلاحات المعتمدة</button>' : ""}</div>`;
  }
  return `<section id="decision" class="qa-card dv-card sx-decide"><h3 class="card-title">قرارك</h3><div class="sx-body">${body}</div></section>`;
}

function findingsBlock(rec) {
  const body = rec.findings.map(f => {
    const [tone, label] = KINDS[f.kind] || KINDS.unclear;
    return `<details class="sx-find"><summary><span><b>${safe(f.description)}</b><br><small class="muted">${safe(f.file)}${f.line ? ":" + f.line : ""}</small></span><span class="pill ${tone === "grey" ? "wait" : tone}">${label}</span></summary>
      <div class="sx-body"><dl class="sx-kv">${f.expected ? `<dt>المتوقع</dt><dd>${safe(f.expected)}</dd>` : ""}${f.actual ? `<dt>الفعلي</dt><dd>${safe(f.actual)}</dd>` : ""}<dt>الفحص</dt><dd dir="ltr">${safe(f.name)}</dd><dt>البصمة</dt><dd>${safe(f.fingerprint.slice(0, 16))}</dd></dl></div></details>`;
  }).join("");
  const solved = rec.qa.passed && rec.findings.length ? '<p class="muted">هذي مشاكل فحص المطوّر، وانحلت بإعادة الفحص بالإصلاحات المعتمدة.</p>' : "";
  return section("المشاكل وتصنيفها", rec.findings.length, !rec.heals.length && !rec.qa.passed, `<div class="sx-body">${solved}${body || '<p class="muted">لا توجد مشاكل.</p>'}</div>`);
}

function detailsBlock(rec) {
  return section("تفاصيل الفحص", rec.details.length, false, `<div class="sx-body"><ul class="sx-list muted">${rec.details.map(d => `<li>${safe(d)}</li>`).join("") || "<li>لا توجد تفاصيل.</li>"}</ul></div>`);
}

function section(title, count, open, body) {
  return `<details class="qa-card qa-reqs-card qa-exc"${open ? " open" : ""}><summary><h3 class="card-title">${title}</h3><span>${count}</span></summary>${body}</details>`;
}

function diffHtml(d) {
  return d.split("\n").map(l => `<span class="${l.startsWith("+") && !l.startsWith("+++") ? "add" : l.startsWith("-") && !l.startsWith("---") ? "del" : l.startsWith("@@") ? "hunk" : ""}">${safe(l)}</span>`).join("\n");
}

function draw() {
  const page = st.view === "overview" ? greet() + dashboard()
    : `<button type="button" class="sx-backlink" data-act="overview">→ كل الطلبات</button>${greet()}<div class="qa-app">${rail()}<div class="qa-main">${verdict()}</div></div>
      <div class="qa-below">${st.rec ? healBlock(st.rec) + recheckBlock(st.rec) + decisionBlock(st.rec) + findingsBlock(st.rec) + detailsBlock(st.rec) : ""}</div>`;
  $("app").innerHTML = header() + `<div class="shell no-side"><main><div class="qa-page">${page}</div></main></div>`;
  wire();
}

async function openRequest(k) {
  clearTimeout(st.timer);
  st.key = k; st.form = ""; st.rec = null; st.view = "detail";
  const r = st.list.find(x => keyOf(x) === k);
  if (r) {
    st.tab = group(r);
    st.rec = await api(path(r));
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
    [st.list, st.heals] = await Promise.all([api("/qa/reports"), api("/qa/heals")]);
    const k = keep || decodeURIComponent(location.hash.slice(1));
    if (k && st.list.some(r => keyOf(r) === k)) { await openRequest(k); return; }
    st.view = "overview"; st.key = ""; st.rec = null; st.form = "";
    if (!st.list.some(r => group(r) === st.filter)) st.filter = GROUPS.map(([g]) => g).find(g => st.list.some(r => group(r) === g)) || "awaiting";
    history.replaceState(null, "", location.pathname + location.search);
    draw();
  } catch (e) {
    $("app").innerHTML = header() + `<main><p class="sx-err" role="alert">${safe(e.message)}</p></main>`;
  }
}

function wire() {
  const root = $("app");
  // كل إجراء يرسل النسخة المعروضة، والسيرفر يرفضه لو الطلب تغيّر.
  const act = async (fn, done) => {
    st.error = ""; st.note = "";
    try { await fn(($("note")?.value || "").trim()); st.note = done; } catch (e) { st.error = e.message; }
    st.form = "";
    await load(st.key);
  };
  const post = (suffix, body) => api(path(st.rec) + suffix, { revision: st.rec.revision, ...body });
  root.querySelectorAll("[data-act]").forEach(el => {
    const a = el.dataset.act, id = el.dataset.id;
    if (a === "filter") el.onchange = () => { st.filter = el.value; draw(); };
    else if (a === "pick") el.onchange = () => el.value && openRequest(el.value).catch(e => { st.error = e.message; draw(); });
    else el.onclick = () => ({
      theme: () => { const t = theme() === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = t; try { localStorage.setItem("yaqidh-theme", t); } catch { /* اختياري */ } draw(); },
      back: () => { history.length > 1 ? history.back() : location.assign("/"); },
      menu: () => { const m = root.querySelector(".acct-menu"); m.hidden = !m.hidden; el.setAttribute("aria-expanded", String(!m.hidden)); },
      out: async () => { await fetch("/api/logout", { method: "POST" }); location.replace("/?role=login"); },
      tab: () => { st.tab = id; draw(); },
      open: () => { st.error = ""; st.note = ""; openRequest(id).catch(e => { st.error = e.message; draw(); }); },
      overview: () => { clearTimeout(st.timer); st.error = ""; st.note = ""; history.replaceState(null, "", location.pathname + location.search); st.key = ""; load(); },
      approveform: () => { st.form = "approve"; st.error = ""; draw(); },
      rejectform: () => { st.form = "reject"; st.error = ""; draw(); },
      cancel: () => { st.form = ""; draw(); },
      approve: () => act(() => post("/decision", { decision: "approved", reason: "" }), "تم تسجيل الموافقة. النسخة عند فريق الأمن الحين."),
      reject: () => act(async note => { if (!note) throw new Error("يجب كتابة سبب الرفض."); await post("/decision", { decision: "rejected", reason: note }); }, "تم تسجيل الرفض."),
      heal: () => act(() => post("/heals/decision", { fingerprint: id, decision: "approved" }), "اعتمدت الإصلاح."),
      healno: () => act(() => post("/heals/decision", { fingerprint: id, decision: "rejected" }), "تم رفض الإصلاح."),
      recheck: () => act(() => post("/recheck", {}), "بدأت إعادة الفحص…"),
      revoke: () => act(() => api("/qa/heals/revoke", { selector: id }), "انلغى اعتماد الإصلاح."),
    })[a]?.();
  });
}

window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
load();
