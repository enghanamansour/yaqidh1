"use strict";
// لوحة الأمن بالستايل القديم (security-theme.css)، مربوطة بمسارات /security الجديدة.
// كل نص جاي من السيرفر يمر عبر safe() قبل العرض. الدور والصلاحيات يقررها السيرفر من الجلسة.

const safe = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const short = c => safe((c || "").slice(0, 8));
const st = { trendReq: "", trendDays: 7, ovFilter: "open", view: "overview", recs: {}, demo: false, list: [], id: "", rec: null, tab: "", form: "", error: "" };
const $ = id => document.getElementById(id);
const theme = () => document.documentElement.dataset.theme;
const logo = () => "/assets/yaqidh-" + theme() + "-transparent.png";

const EVENT = { scan: "فحص", exception: "استثناء", fix_proposed: "اقتراح إصلاح", fix_decision: "قرار على إصلاح", approval: "موافقة", rejection: "رفض", new_commit: "commit جديد" };
const TOOLS = [["semgrep", "Semgrep", "فحص الكود", "⌗"], ["trivy", "Trivy", "المكتبات والأسرار", "◫"]];

function savedTheme() { try { return localStorage.getItem("yaqidh-theme") || "dark"; } catch { return "dark"; } }
document.documentElement.dataset.theme = savedTheme() === "light" ? "light" : "dark";

async function api(path, body) {
  const res = await fetch(path, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) {
    let msg = "تعذّر تنفيذ الطلب (" + res.status + ")";
    try { const j = await res.json(); if (typeof j.detail === "string") msg = j.detail; } catch { /* رد غير JSON */ }
    throw new Error(msg);
  }
  return res.status === 204 ? null : res.json();
}

// حالة الطلب لمراجع الأمن: تنتظر موافقتك / مفتوحة / مغلقة
function group(r) {
  if (r.approved || r.rejected) return "closed";
  return r.decision === "pass" && !r.tools_not_run.length ? "awaiting" : "open";
}
function tone(r) {
  if (r.tools_not_run.length || r.rejected || r.decision === "fail") return "bad";
  return r.approved ? "good" : "wait";
}

function header() {
  const light = theme() === "light";
  const back = `<button type="button" class="top-back top-back-end" data-act="back" aria-label="رجوع" title="رجوع"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;
  return `<header class="top"><div class="top-navigation"><div class="top-start"><a class="top-logo" href="/" aria-label="يَقِـــظ · الرئيسية"><img class="brand" alt="يَقِـــظ" src="${logo()}"></a></div><nav></nav></div>
    <div class="toolbar"><div class="top-control" role="group" aria-label="المظهر"><button type="button" data-act="theme" aria-pressed="false" aria-label="${light ? "الوضع الغامق" : "الوضع الفاتح"}" title="${light ? "الوضع الغامق" : "الوضع الفاتح"}">${light ? "☾" : "☀"}</button></div>
    <div class="hdr-account"><button type="button" class="acct" data-act="menu" aria-expanded="false"><span class="avatar" aria-hidden="true">م</span><span class="acct-text"><b>مراجع الأمن</b><small>مراجع الأمن السيبراني</small></span><span class="chev" aria-hidden="true">⋯</span></button><div class="acct-menu" hidden><button type="button" data-act="out">تسجيل الخروج</button></div></div>${back}</div></header>`;
}

function rail() {
  const groups = [["awaiting", "تنتظر موافقتك"], ["open", "مفتوحة"], ["closed", "مغلقة"]];
  const rows = st.list.filter(r => group(r) === st.tab);
  const pick = `<label class="rail-pick"><span>اختيار الطلب</span><select class="request-pick" data-act="pick">${st.id ? "" : '<option value="">—</option>'}${groups.map(([g, l]) => {
    const l2 = st.list.filter(r => group(r) === g);
    return l2.length ? `<optgroup label="${l}">${l2.map(r => `<option value="${safe(r.release_id)}" ${r.release_id === st.id ? "selected" : ""}>${safe(r.release_id)}</option>`).join("")}</optgroup>` : "";
  }).join("")}</select></label>`;
  return `<aside class="qa-rail"><span class="eyebrow">الطلبات</span>${pick}
    <div class="rail-tabs" role="tablist">${groups.map(([g, l]) => `<button type="button" role="tab" aria-selected="${g === st.tab}" class="${g === st.tab ? "on" : ""}" data-act="tab" data-id="${g}">${l}<b>${st.list.filter(r => group(r) === g).length}</b></button>`).join("")}</div>
    <div class="rail-list">${rows.length ? rows.map(r => `<div class="rail-item"><button type="button" class="rail-row ${tone(r)}${r.release_id === st.id ? " on" : ""}" data-act="open" data-id="${safe(r.release_id)}"><i></i><span class="rail-name">${safe(r.release_id)}</span><small>commit ${short(r.commit)}</small></button></div>`).join("") : '<p class="muted rail-empty">لا توجد طلبات هنا.</p>'}</div></aside>`;
}

// العدد مع المعدود بالعربي: ١ ثغرة، ٢ ثغرتين، ٣-١٠ ثغرات، أكثر ثغرة
function vuln(n, adj = "") {
  const [one, two, few, many] = adj ? ["ثغرة " + adj, "ثغرتين " + adj.replace(/ة$/, "تين"), "ثغرات " + adj, "ثغرة " + adj] : ["ثغرة", "ثغرتين", "ثغرات", "ثغرة"];
  return n === 1 ? one : n === 2 ? two : n <= 10 ? n + " " + few : n + " " + many;
}

function verdict() {
  const rec = st.rec;
  if (!rec) return `<section class="qa-card qa-verdict qa-solo wait"><div class="verdict-top"><span class="eyebrow">نتيجة الفحص</span></div>
    <div class="qa-ring-wrap"><svg viewBox="0 0 108 108" class="chart-donut qa-ring" role="img" aria-label="0 / 0"><circle class="qa-ring-track" cx="54" cy="54" r="39" pathLength="100"/><text x="54" y="60">0/0</text></svg></div>
    <small class="ring-cap">${st.list.length ? "يُرجى اختيار طلب من القائمة" : "لا توجد طلبات بعد"}</small></section>`;
  const total = rec.findings.length, blocking = rec.decision?.blocking?.length || 0, ok = total - blocking;
  const pct = total ? Math.round(ok / total * 100) : 100;
  const done = rec.approved_commit === rec.commit || rec.rejected_commit === rec.commit;
    const ring = `<div class="qa-ring-wrap"><svg viewBox="0 0 108 108" class="chart-donut qa-ring" role="img" aria-label="${ok} / ${total}"><circle class="qa-ring-track" cx="54" cy="54" r="39" pathLength="100"/><circle class="qa-ring-ok" cx="54" cy="54" r="39" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${100 - pct}"/><text x="54" y="60">${ok}/${total}</text></svg></div>`;
  const fixWaiting = Object.entries(rec.fixes).some(([k, f]) => f.proven && f.commit === rec.commit && !rec.fix_decisions[k]);
  const [stateTone, stateText, why] =
    rec.tools_not_run.length ? ["bad", "الفحص غير مكتمل", rec.tools_not_run.map(safe).join("، ") + " لم تعمل"]
    : !rec.scanned_commit ? ["wait", "لم يُفحص بعد", ""]
    : rec.approved_commit === rec.commit ? ["good", "تمت الموافقة على هذا الـcommit", ""]
    : rec.rejected_commit === rec.commit ? ["bad", "تم رفض هذا الـcommit", safe(rec.reject_reason)]
    : rec.decision?.result === "fail" ? ["bad", "يوجد " + vuln(blocking) + " توقف الإطلاق", fixWaiting ? "يوجد إصلاح مقترح بانتظار قرار المطوّر" : ""]
    : ["wait", "بانتظار موافقتك", "لا توجد ثغرات موقِفة"];
  const stoppers = rec.findings.filter(f => (rec.decision?.blocking || []).includes(f.fingerprint));
  const headline = rec.tools_not_run.length ? "لا يمكن الموافقة الآن: الفحص غير مكتمل"
    : done ? stateText
    : blocking ? `لا يمكن الموافقة الآن: يوجد ${vuln(blocking, "خطيرة")}`
    : rec.scanned_commit ? "يمكن الموافقة: لا توجد ثغرات موقِفة" : stateText;
  const list = !done && stoppers.length ? `<ul class="sx-list sx-stop">${stoppers.map(f => `<li><b>${safe(f.name)}</b> · <span class="muted">${safe(f.file)}${f.line ? ":" + f.line : ""}</span></li>`).join("")}</ul>` : "";
  const err = st.form.startsWith("exc:") && st.error ? `<p class="sx-err" role="alert">${safe(st.error)}</p>` : "";
  return `<section class="qa-card qa-verdict qa-solo ${stateTone}"><div class="verdict-top"><span class="eyebrow">نتيجة الفحص</span></div>
    <div class="sx-why"><h2 class="sx-headline ${stateTone}">${headline}</h2>${why && !done ? `<small class="muted">${why}</small>` : ""}${list}</div>${ring}
    <small class="ring-cap">الثغرات التي لا توقف الإطلاق من الإجمالي</small>
    <div class="sx-gate"><small class="muted">${safe(rec.release_id)} · commit ${short(rec.commit)}</small></div>${err}</section>`;
}

// قرارك: بعد الثغرات والإصلاح، ومعه تأكيد قبل الموافقة.
function decisionBlock(rec) {
  const total = rec.findings.length, blocking = rec.decision?.blocking?.length || 0;
  const done = rec.approved_commit === rec.commit || rec.rejected_commit === rec.commit;
  const err = !st.form.startsWith("exc:") && st.error ? `<p class="sx-err" role="alert">${safe(st.error)}</p>` : "";
  let body;
  if (done) {
    body = `<p><span class="pill ${rec.approved_commit === rec.commit ? "good" : "bad"}">${rec.approved_commit === rec.commit ? "تمت الموافقة على هذا الـcommit" : "تم الرفض: " + safe(rec.reject_reason)}</span></p>`;
  } else if (st.form === "approve") {
    body = `<div class="sx-card"><p>الموافقة على <b>commit ${short(rec.commit)}</b> في <b>${safe(rec.release_id)}</b>؟</p>
      <ul class="sx-list"><li>الثغرات: ${total}${blocking ? ` (منها <b>${blocking}</b> موقِفة)` : ""}</li><li>القرار يُسجَّل باسمك وبهذا الـcommit، وأي commit جديد يلغيه.</li></ul>
      <div class="actions"><button type="button" class="primary" data-act="approve">تأكيد الموافقة</button><button type="button" data-act="cancel">إلغاء</button></div></div>`;
  } else if (st.form === "reject") {
    body = `<div class="sx-card"><textarea id="note" class="sx-note" data-share-edit="reject-reason" placeholder="سبب الرفض (إلزامي)"></textarea><div class="actions"><button type="button" class="primary" data-act="reject">تأكيد الرفض</button><button type="button" data-act="cancel">إلغاء</button></div></div>`;
  } else {
    body = `<p class="muted">بعد مراجعة الثغرات والإصلاح: هذا هو القرار النهائي لهذا الـcommit.</p><div class="actions"><button type="button" data-act="rejectform">رفض مع السبب</button><button type="button" class="primary" data-act="approveform">موافقة</button></div>`;
  }
  return `<div id="decision">${section("قرارك", done ? "تم" : "", true, `<div class="sx-body">${body}${err}</div>`)}</div>`;
}

function metrics() {
  const r = st.rec;  // أرقام الطلب المفتوح فقط
  const blocking = r?.decision?.blocking?.length || 0;
  const waiting = r ? Object.entries(r.fixes).filter(([k, f]) => f.proven && f.commit === r.commit && !r.fix_decisions[k]).length : 0;
  const m = (label, value, t) => `<div class="metric ${t}"><strong>${r ? value : "—"}</strong><span>${label}</span></div>`;
  return `<div class="metric-row five sx-metrics">${m("ثغرات موقِفة", blocking, blocking ? "bad" : "good")}${m("ثغرات تمر", r ? r.findings.length - blocking : 0, "good")}${m("إصلاحات معلّقة", waiting, waiting ? "wait" : "")}</div>`;
}

function tools() {
  const rec = st.rec;
  const cards = TOOLS.map(([id, name, what, icon]) => {
    const mine = rec ? rec.findings.filter(f => f.tool === id) : [];
    const missing = rec && rec.tools_not_run.includes(id);
    const ver = rec ? Object.entries(rec.versions).filter(([k]) => k.startsWith(id)).map(([k, v]) => safe(k + " " + String(v).slice(0, 12))).join(" · ") : "";
    return `<div class="qa-card rep-card"><span class="rep-ico">${icon}</span><div class="rep-body"><b>${name}</b><small>${what} · ${rec ? (missing ? "لم تعمل" : mine.length + " ثغرة") : "—"}${ver ? " · " + ver : ""}</small></div>${missing ? '<span class="pill bad">ما اشتغلت</span>' : rec ? '<span class="pill good">تم</span>' : ""}</div>`;
  }).join("");
  const warn = rec?.tools_not_run.length ? `<p class="sx-err">النتيجة غير كاملة: «٠ ثغرات» هنا لا تعني السلامة، لأن ${rec.tools_not_run.map(safe).join("، ")} لم تعمل.</p>` : "";
  return `<section class="rep-section"><div class="rep-head"><h3 class="card-title">نتائج أدوات الأمن السيبراني</h3><small>التقرير كما أصدرته الأداة، بدون تعديل.</small></div>${cards}${warn}</section>`;
}

function section(title, count, open, body) {
  return `<details class="qa-card qa-reqs-card qa-exc"${open ? " open" : ""}><summary><h3 class="card-title">${title}</h3><span>${count}</span></summary>${body}</details>`;
}

function findings(rec) {
  const stop = new Set(rec.decision?.blocking || []);
  const items = [...rec.findings].sort((a, b) => stop.has(b.fingerprint) - stop.has(a.fingerprint));
  const body = items.map(f => {
    const s = stop.has(f.fingerprint), exc = rec.exceptions[f.fingerprint];
    const link = /^https:\/\//.test(f.link || "") ? `<a href="${safe(f.link)}" target="_blank" rel="noopener noreferrer">${safe(f.link)}</a>` : "";
    const excForm = s && !exc ? (st.form === "exc:" + f.fingerprint
      ? `<div class="sx-card"><textarea id="note" class="sx-note" data-share-edit="exception-reason" placeholder="مبرر الاستثناء (إلزامي)"></textarea><div class="actions"><button type="button" class="primary" data-act="exc" data-id="${safe(f.fingerprint)}">تأكيد الاستثناء</button><button type="button" data-act="cancel">إلغاء</button></div><small class="muted">السياسة تقرر هل تقبل الثغرة استثناء. السيرفر يرفض لو ما تقبل.</small></div>`
      : `<div class="actions"><button type="button" data-act="excform" data-id="${safe(f.fingerprint)}">طلب استثناء…</button></div>`) : "";
    return `<details class="sx-find"><summary><span><b>${safe(f.name)}</b><br><small class="muted">${safe(f.tool)} · ${safe(f.file)}${f.line ? ":" + f.line : ""}</small></span><span>${exc ? '<span class="pill wait">استثناء</span> ' : ""}<span class="pill ${s ? "bad" : "good"}">${f.severity === "high" ? "high" : "low"} · ${s ? "يوقف" : "يمر"}</span></span></summary>
      <div class="sx-body"><p>${safe(f.description)}</p><dl class="sx-kv">
        ${f.package ? `<dt>الحزمة</dt><dd>${safe(f.package)} ${safe(f.installed_version)}${f.fixed_version ? " ← " + safe(f.fixed_version) : ""}</dd>` : ""}
        ${f.cwe ? `<dt>CWE</dt><dd>${safe(f.cwe)}</dd>` : ""}<dt>مستوى الأداة</dt><dd>${safe(f.original_severity)}${f.tool_confidence ? " · ثقة " + safe(f.tool_confidence) : ""}</dd>
        ${link ? `<dt>رابط</dt><dd>${link}</dd>` : ""}${exc ? `<dt>الاستثناء</dt><dd>${safe(exc.justification)} (وافق: ${safe(exc.approved_by)})</dd>` : ""}
        <dt>البصمة</dt><dd>${safe(f.fingerprint.slice(0, 16))}</dd></dl>
        <details><summary class="muted">تقرير الأداة الكامل</summary><pre class="sx-raw">${safe(JSON.stringify(f.raw_report, null, 2))}</pre></details>${excForm}</div></details>`;
  }).join("");
  return section("الثغرات", rec.findings.length, true, `<div class="sx-body">${body || '<p class="muted">لا توجد ثغرات.</p>'}</div>`);
}

function diffHtml(d) {
  return d.split("\n").map(l => `<span class="${l.startsWith("+") && !l.startsWith("+++") ? "add" : l.startsWith("-") && !l.startsWith("---") ? "del" : l.startsWith("@@") ? "hunk" : ""}">${safe(l)}</span>`).join("\n");
}

function fixes(rec) {
  const entries = Object.entries(rec.fixes);
  const body = entries.length ? entries.map(([id, fx]) => {
    const dec = rec.fix_decisions[id], stale = fx.commit !== rec.commit;
    const pill = stale ? ["bad", "قديم: الكود تغيّر"] : fx.proven ? ["good", "ثبت في Docker"] : ["bad", "ما ثبت"];
    const who = dec ? (dec === "approved" ? "وافق المطوّر" : "رفض المطوّر") : fx.proven && !stale ? "بانتظار قرار المطوّر" : "";
    return `<div class="sx-body"><div class="actions"><span class="pill ${pill[0]}">${pill[1]}</span><small class="muted">${fx.attempts.length} محاولة · ${safe(who)}</small></div>
      ${fx.explanation ? `<p>${safe(fx.explanation)}</p>` : ""}${fx.note ? `<small class="muted">${safe(fx.note)}</small>` : ""}
      ${fx.proven && fx.diff ? `<pre class="sx-diff">${diffHtml(fx.diff)}</pre>` : ""}
      <ul class="sx-list">${fx.attempts.map(a => `<li>المحاولة ${a.number}: <span class="pill ${a.ok ? "good" : "bad"}">${a.ok ? "نجحت" : "فشلت"}</span>${a.failures.length ? " · " + a.failures.map(safe).join(" · ") : ""}</li>`).join("")}</ul></div>`;
  }).join("") : '<p class="rep-note muted">لا يوجد إصلاح مقترح. يبدأ من مرحلة المطوّر.</p>';
  return section("الإصلاح المقترح", entries.length, entries.length > 0, body);
}

function historyBlock(rec) {
  const rows = [...rec.history].reverse().slice(0, 30).map(e => `<li><b>${safe(EVENT[e.kind] || e.kind)}</b> · ${safe(e.by)} · <bdi>${safe(e.at.slice(0, 16).replace("T", " "))}</bdi>${e.detail ? " · " + safe(e.detail) : ""}</li>`).join("");
  return section("سجل الأحداث", rec.history.length, false, `<div class="sx-body"><ul class="sx-list muted">${rows}</ul></div>`);
}

function watchDecision() {
  const d = document.getElementById("decision"), j = document.querySelector(".sx-jump");
  if (!d || !j || !("IntersectionObserver" in window)) return;
  new IntersectionObserver(([e]) => j.classList.toggle("hide", e.isIntersecting)).observe(d);
}


/* ===== الداشبورد: رسوم تجاوب على أسئلة محددة ===== */
const CWE_NAME = { "CWE-89": "SQL Injection", "CWE-79": "Cross-site Scripting", "CWE-78": "OS Command Injection", "CWE-798": "Hardcoded Credentials", "CWE-489": "Active Debug Code" };
// التصنيف من بيانات الأداة نفسها: رمز CWE إن وُجد، وإلا اسم الأداة.
function kindOf(f) { return f.cwe ? (CWE_NAME[f.cwe] ? CWE_NAME[f.cwe] + " (" + f.cwe + ")" : f.cwe) : f.tool === "trivy" ? "ثغرات مكتبات (Trivy)" : "Semgrep بدون CWE"; }
function tally(items, key) {
  const m = new Map();
  items.forEach(x => m.set(key(x), (m.get(key(x)) || 0) + 1));
  return [...m.entries()].sort((a, b) => b[1] - a[1]);
}
function bars(rows, tone, onclick) {
  const max = Math.max(1, ...rows.map(r => r[1]));
  return `<ul class="dv-bars">${rows.map(([label, n, id]) => `<li${id ? ` data-act="open" data-id="${safe(id)}" tabindex="0" role="button"` : ""} title="${safe(label)}: ${n}"><span class="dv-l">${safe(label)}</span><span class="dv-t"><i class="${tone}" style="width:${Math.max(4, n / max * 100)}%"></i></span><b>${n}</b></li>`).join("")}</ul>`;
}
function donut(parts) {
  const total = parts.reduce((n, p) => n + p.n, 0) || 1;
  let off = 0;
  const segs = parts.filter(p => p.n).map(p => { const len = p.n / total * 100, el = `<circle class="dv-seg ${p.tone}" cx="60" cy="60" r="42" pathLength="100" stroke-dasharray="${Math.max(0, len - 2)} ${100 - Math.max(0, len - 2)}" stroke-dashoffset="${-off}"><title>${safe(p.label)}: ${p.n}</title></circle>`; off += len; return el; }).join("");
  return `<svg viewBox="0 0 120 120" class="dv-donut" role="img" aria-label="${parts.map(p => p.label + " " + p.n).join("، ")}"><circle class="dv-track" cx="60" cy="60" r="42" pathLength="100"/>${segs}<text x="60" y="66">${parts.reduce((n, p) => n + p.n, 0)}</text></svg>`;
}
function trendSeries(active, days) {
  const per = active.map(r => (st.recs[r.release_id]?.scans || []).map(p => ({ t: Date.parse(p.at), b: p.blocking })).sort((x, y) => x.t - y.t));
  const first = Math.min(...per.flat().map(p => p.t));
  if (!isFinite(first)) return [];
  const DAY = 864e5, end = new Date(); end.setHours(23, 59, 59, 999);
  const f0 = new Date(first); f0.setHours(23, 59, 59, 999);
  const from = new Date(Math.max(f0.getTime(), end.getTime() - (days - 1) * DAY));  // لا نعرض أيامًا قبل أول فحص
  const out = [];
  for (let t = from.getTime(); t <= end.getTime(); t += DAY) {
    // قيمة اليوم = آخر فحص لكل طلب حتى نهاية ذلك اليوم
    out.push({ t, v: per.reduce((n, sc) => n + (sc.filter(p => p.t <= t).pop()?.b || 0), 0) });
  }
  return out;
}
function lineChart(series) {
  if (series.length < 2) return `<p class="muted">لا يوجد تاريخ فحوص كافٍ بعد.</p>`;
  const W = 400, H = 210, L = 30, R = 14, T = 30, B = 30, maxV = Math.max(2, ...series.map(p => p.v)), t0 = series[0].t, t1 = series[series.length - 1].t || t0 + 1;
  const x = t => L + (t - t0) / Math.max(1, t1 - t0) * (W - L - R), y = v => T + (1 - v / maxV) * (H - T - B);
  const path = series.map((p, i) => (i ? "L" : "M") + x(p.t).toFixed(1) + " " + y(p.v).toFixed(1)).join(" ");
  const grid = [0, Math.round(maxV / 2), maxV].map(v => `<line class="dv-grid" x1="${L}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="dv-ax" x="${L - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("");
  const d = t => { const x = new Date(t); return x.getDate() + "/" + (x.getMonth() + 1); };
  const dots = series.map(p => `<circle class="dv-dot" cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${series.length > 31 ? 0 : 4.5}"/><circle class="dv-hit" cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${Math.min(14, Math.max(2, (W - L - R) / series.length / 2)).toFixed(1)}" data-tip="${vuln(p.v)} موقِفة بتاريخ ${d(p.t)}"/>`).join("");
  const step = Math.max(1, Math.ceil(series.length / 4));
  const dates = series.map((p, i) => (series.length - 1 - i) % step === 0 ? `<text class="dv-ax" x="${x(p.t).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === series.length - 1 ? "end" : "middle"}">${d(p.t)}</text>` : "").join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="dv-line" role="img" aria-label="اتجاه الثغرات الموقِفة من ${series[0].v} إلى ${series[series.length - 1].v}">${grid}<path class="dv-area" d="${path} L ${x(t1).toFixed(1)} ${y(0)} L ${x(t0).toFixed(1)} ${y(0)} Z"/><path class="dv-path" d="${path}"/>${dots}${dates}<text class="dv-tip" x="${W / 2 + 40}" y="9" text-anchor="middle"></text></svg>`;
}
function stacked(rows) {
  const max = Math.max(1, ...rows.map(r => r[1].reduce((n, p) => n + p.n, 0)));
  return `<ul class="dv-bars dv-stack">${rows.map(([label, parts, id]) => {
    const tot = parts.reduce((n, p) => n + p.n, 0);
    const segs = parts.filter(p => p.n).map(p => `<i class="${p.tone}" style="width:${p.n / max * 100}%" title="${safe(p.label)}: ${p.n}"></i>`).join("");
    return `<li${id ? ` data-act="open" data-id="${safe(id)}" tabindex="0" role="button"` : ""} title="${safe(label)}: ${tot}"><span class="dv-l">${safe(label)}</span><span class="dv-t dv-t2">${segs}</span><b>${tot}</b></li>`;
  }).join("")}</ul>`;
}
function oneBar(parts) {
  const tot = parts.reduce((n, p) => n + p.n, 0);
  if (!tot) return `<p class="muted">لا توجد ثغرات موقِفة.</p>`;
  return `<div class="dv-one" role="img" aria-label="${parts.map(p => p.label + " " + p.n).join("، ")}">${parts.filter(p => p.n).map(p => `<i class="${p.tone}" style="flex:${p.n}" title="${safe(p.label)}: ${p.n}"></i>`).join("")}</div>
    <ul class="dv-key">${parts.map(p => `<li><i class="${p.tone}"></i>${safe(p.label)} <b>${p.n}</b></li>`).join("")}</ul>`;
}
const RANGES = [[7, "٧ أيام"], [14, "١٤ يوم"], [30, "٣٠ يوم"], [90, "٣ أشهر"], [180, "٦ أشهر"]];
function scoped(active) {
  const one = active.filter(r => r.release_id === st.trendReq);
  return one.length ? one : active;
}
function scopePick(active) {
  if (!active.some(r => r.release_id === st.trendReq)) st.trendReq = "";
  const ids = [...active].map(r => r.release_id).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return `<label class="sx-pick dv-scope"><span>العرض</span><select class="request-pick" data-act="trendreq"><option value="">كل الطلبات المفتوحة</option>${ids.map(id => `<option value="${safe(id)}"${st.trendReq === id ? " selected" : ""}>${safe(id)}</option>`).join("")}</select></label>`;
}
function trendSub(active, recs, delta) {
  if (!st.trendReq) return "مجموع الطلبات المفتوحة · " + delta;
  const r = st.recs[st.trendReq];
  if (!r) return "";
  const now = r.scans.length ? r.scans[r.scans.length - 1].blocking : r.decision?.blocking?.length || 0;
  const prev = r.scans.length > 1 ? r.scans[r.scans.length - 2].blocking : now;
  const d = now - prev;
  return "طلب " + safe(st.trendReq) + " · " + (d < 0 ? `انخفضت بمقدار ${-d} عن الفحص السابق` : d > 0 ? `ارتفعت بمقدار ${d} عن الفحص السابق` : "بدون تغيير عن الفحص السابق");
}
function rangePick() {
  const i = Math.max(0, RANGES.findIndex(([v]) => v === st.trendDays));
  return `<div class="dv-range"><span class="dv-range-t">الفترة</span><input type="range" min="0" max="4" step="1" value="${i}" data-act="trend" aria-label="الفترة" aria-valuetext="${RANGES[i][1]}"></div>
    <div class="dv-range-l">${RANGES.map(([, l], k) => `<span class="${k === i ? "on" : ""}">${l}</span>`).join("")}</div>`;
}
function reqCards(active) {
  const rows = [...active].sort((a, b) => b.blocking - a.blocking || b.findings - a.findings || a.release_id.localeCompare(b.release_id, undefined, { numeric: true }));
  return `<div class="dv-reqs">${rows.map(r => {
    const [tone, text] = r.approved ? ["good", "معتمد"] : r.rejected ? ["bad", "مرفوض"] : r.tools_not_run.length ? ["wait", "فحص غير مكتمل"] : r.blocking ? ["bad", "موقوف"] : ["good", "جاهز للاعتماد"];
    const pass = r.findings - r.blocking;
    const bar = r.findings ? `<i class="bad" style="flex:${r.blocking}"></i><i class="good" style="flex:${pass}"></i>` : `<i class="none" style="flex:1"></i>`;
    return `<button type="button" class="dv-req" data-act="open" data-id="${safe(r.release_id)}"><span class="dv-req-top"><b>${safe(r.release_id)}</b><span class="pill ${tone}">${text}</span></span><span class="dv-req-bar">${bar}</span><small><span class="${r.blocking ? "t-bad" : ""}">${r.blocking} موقِفة</span> · <span class="${pass ? "t-good" : ""}">${pass} تمر</span></small></button>`;
  }).join("")}</div>`;
}

function dashboard() {
  const active = st.list.filter(r => group(r) !== "closed");
  const all = st.list.map(r => st.recs[r.release_id]).filter(Boolean);
  const recs = active.map(r => st.recs[r.release_id]).filter(Boolean);
  const blocking = active.reduce((n, r) => n + r.blocking, 0), pass = active.reduce((n, r) => n + r.findings - r.blocking, 0);
  const incomplete = active.filter(r => r.tools_not_run.length).length, awaiting = active.filter(r => group(r) === "awaiting").length;
  const stopped = active.filter(r => r.blocking).length, fixWait = active.reduce((n, r) => n + r.fixes_waiting, 0);
  const prev = recs.reduce((n, r) => n + (r.scans.length > 1 ? r.scans[r.scans.length - 2].blocking : r.decision?.blocking?.length || 0), 0);
  const diff = blocking - prev;
  const delta = diff < 0 ? `انخفضت بمقدار ${-diff} عن الفحص السابق` : diff > 0 ? `ارتفعت بمقدار ${diff} عن الفحص السابق` : "بدون تغيير عن الفحص السابق";
  // جاهزية الإصلاح للثغرات الموقِفة: من نتائج الفحص ومحاولات الإصلاح المحفوظة
  let proven = 0, upgrade = 0, none = 0;
  recs.forEach(r => (r.decision?.blocking || []).forEach(fp => {
    const f = r.findings.find(x => x.fingerprint === fp);
    if (Object.values(r.fixes).some(x => x.proven && x.commit === r.commit && x.fingerprints.includes(fp))) proven++;
    else if (f?.fixed_version) upgrade++; else none++;
  }));
  // مصير الإصلاحات المثبتة + عدد محاولات الإثبات
  let fwait = 0, fok = 0, fno = 0, tries = [];
  all.forEach(r => Object.entries(r.fixes).filter(([, f]) => f.proven && f.commit === r.commit).forEach(([k, f]) => {
    const d = r.fix_decisions[k]; d === "approved" ? fok++ : d === "rejected" ? fno++ : fwait++; tries.push(f.attempts.length);
  }));
  const avgTries = tries.length ? (tries.reduce((n, x) => n + x, 0) / tries.length).toFixed(1) : null;
  const approved = st.list.filter(r => r.approved).length, rejected = st.list.filter(r => r.rejected).length;
  const exceptions = all.reduce((n, r) => n + Object.keys(r.exceptions).length, 0);
  const findingsAll = recs.flatMap(r => r.findings.map(f => ({ ...f, release: r.release_id })));
  const perReq = active.map(r => [r.release_id, [{ n: r.blocking, tone: "bad", label: "موقِفة" }, { n: r.findings - r.blocking, tone: "good", label: "تمر" }], r.release_id]).sort((a, b) => b[1][0].n - a[1][0].n || b[1][1].n - a[1][1].n);
  const kinds = tally(findingsAll, kindOf).slice(0, 5), files = tally(findingsAll, f => f.file).slice(0, 5);
  const kpi = (label, n, tone) => `<div class="dv-kpi ${n ? tone : ""}" role="group" aria-label="${label}: ${n}"><strong>${n}</strong><span>${label}</span></div>`;
  const card = (title, sub, body, cls = "") => `<section class="qa-card dv-card ${cls}"><h3 class="card-title">${title}</h3>${sub ? `<small class="muted">${sub}</small>` : ""}${body}</section>`;
  return `<h3 class="sx-sec sx-sec-first">حالة الطلبات الآن</h3><div class="dv-kpis">${kpi("جاهزة للاعتماد", awaiting, "good", "awaiting")}${kpi("موقوفة", stopped, "bad", "open")}${kpi("إصلاحات بانتظار المطوّر", fixWait, "wait", "open")}${kpi("فحوصات لم تكتمل", incomplete, "wait", "open")}</div><!--split-->
  <div class="dv-grid-wrap">
    ${card("الطلبات وثغراتها", "", (st.pickHtml || "") + reqCards(st.list.filter(r => group(r) === st.ovFilter)), "dv-wide dv-main")}
    <section class="qa-card dv-card dv-pair"><small class="muted">كل الطلبات المفتوحة</small><div class="dv-pair-grid">
      <div><h3 class="card-title">الثغرات حسب الخطورة</h3><div class="dv-donut-row">${donut([{ n: blocking, tone: "bad", label: "موقِفة" }, { n: pass, tone: "good", label: "تمر" }])}<ul class="dv-key"><li><i class="bad"></i>موقِفة <b>${blocking}</b></li><li><i class="good"></i>تمر <b>${pass}</b></li></ul></div></div>
      <div><h3 class="card-title">جاهزية إصلاح الثغرات الموقِفة</h3>${proven + upgrade + none ? `<div class="dv-donut-row">${donut([{ n: proven, tone: "good", label: "إصلاح مثبت" }, { n: upgrade + none, tone: "grey", label: "بدون إصلاح مثبت" }])}<ul class="dv-key"><li><i class="good"></i>إصلاح مثبت <b>${proven}</b></li><li><i class="grey"></i>بدون إصلاح مثبت <b>${upgrade + none}</b></li></ul></div>` : `<p class="muted">لا توجد ثغرات موقِفة.</p>`}</div>
    </div>
    <div class="dv-pair-fate"><h3 class="card-title">مصير الإصلاحات المقترحة</h3>${avgTries ? `<small class="muted">متوسط محاولات الإثبات: ${avgTries}</small>` : ""}${oneBar([{ n: fwait, tone: "wait", label: "تنتظر المطوّر" }, { n: fok, tone: "good", label: "وافق المطوّر" }, { n: fno, tone: "bad", label: "رفضها المطوّر" }])}</div></section>
    ${card("الثغرات الموقِفة عبر الأيام", trendSub(active, recs, delta), scopePick(active) + lineChart(trendSeries(scoped(active), st.trendDays)) + rangePick())}
  </div>
  <details class="dv-more"><summary>تفاصيل أكثر</summary><div class="dv-grid-wrap">
    ${card("قراراتك", "على كل الطلبات", `<ul class="dv-key dv-big"><li><i class="good"></i>الموافقات <b>${approved}</b></li><li><i class="bad"></i>الرفض <b>${rejected}</b></li><li><i class="wait"></i>استثناءات ممنوحة <b>${exceptions}</b></li></ul>`)}
    ${card("أنواع الثغرات", "حسب CWE أو الأداة", bars(kinds, "brand"))}
    ${card("أكثر الملفات ثغرات", "", bars(files, "brand"))}
  </div></details>`;
}

function overview() {
  const rows = st.list.map(r => {
    const rec = st.recs[r.release_id], g = group(r), n = r.blocking;
    const [tone, text] = g === "closed" ? [r.approved ? "good" : "bad", r.approved ? "تمت الموافقة عليه" : "تم رفضه"]
      : r.tools_not_run.length ? ["wait", "الفحص غير مكتمل: " + r.tools_not_run.map(safe).join("، ") + " لم تعمل"]
      : n ? ["bad", "موقوف: " + vuln(n, "خطيرة")]
      : ["good", "جاهز للاعتماد"];
    const order = g === "closed" ? 3 : n ? 0 : r.tools_not_run.length ? 1 : 2;
    const top = (rec?.findings || []).filter(f => (rec.decision?.blocking || []).includes(f.fingerprint)).map(f => safe(f.name));
    const names = top.length ? top.slice(0, 3).map(n => `<span>${n}</span>`).join("") + (top.length > 3 ? `<span class="muted">+${top.length - 3} أخرى</span>` : "") : "";
    const meta = [(r.findings ? vuln(r.findings) : "بدون ثغرات") + (r.findings ? " بالمجموع" : ""), r.fixes_waiting ? (r.fixes_waiting === 1 ? "إصلاح مقترح" : r.fixes_waiting === 2 ? "إصلاحان مقترحان" : r.fixes_waiting + " إصلاحات مقترحة") : ""].filter(Boolean).join(" · ");
    return { order, g, html: `<button type="button" class="qa-card sx-ov ${tone}" data-act="open" data-id="${safe(r.release_id)}"><div class="sx-ov-top"><b>${safe(r.release_id)}</b><span class="pill ${tone}">${text}</span></div>${names ? `<div class="sx-ov-names">${names}</div>` : ""}<small class="muted">${meta} · commit ${short(r.commit)}</small></button>` };
  }).sort((a, b) => a.order - b.order);
  const groups = [["awaiting", "تنتظر موافقتك"], ["open", "مفتوحة"], ["closed", "مغلقة"]];
  const count = g => st.list.filter(r => group(r) === g).length;
  const tab = groups.some(([g]) => g === st.tab) ? st.tab : count("awaiting") ? "awaiting" : count("open") ? "open" : "closed";
  const shown = rows.filter(x => x.g === tab).map(x => x.html).join("");
  const pick = `<label class="sx-pick"><span>اختيار الطلب</span><select class="request-pick" data-act="filter">${groups.map(([g, l]) => `<option value="${g}"${st.ovFilter === g ? " selected" : ""}>${l} (${count(g)})</option>`).join("")}</select></label>`;
  st.pickHtml = pick;
  const [kpis, analysis] = dashboard().split("<!--split-->");
  return kpis + analysis;
}

function draw() {
  if (st.view === "overview") {
    $("app").innerHTML = header() + `<div class="shell no-side"><main><div class="qa-page"><header class="greet"><p class="greet-hi">أهلًا بك</p><h1 class="greet-title">لوحة متابعة الأمن السيبراني</h1></header>${overview()}${st.demo ? '<div class="sx-demo"><span>وضع التجربة: جرّب الموافقة والرفض</span><button type="button" data-act="demoreset">إعادة التجربة</button></div>' : ""}</div></main></div>`;
    wire();
    return;
  }
  const below = st.rec ? metrics() + tools() + findings(st.rec) + fixes(st.rec) + decisionBlock(st.rec) + historyBlock(st.rec) : metrics() + tools();
  $("app").innerHTML = header() + `<div class="shell no-side"><main><div class="qa-page"><button type="button" class="sx-backlink" data-act="overview">→ كل الطلبات</button><header class="greet"><p class="greet-hi">أهلًا بك</p><h1 class="greet-title">لوحة متابعة الأمن السيبراني</h1></header>
    <div class="qa-app">${rail()}<div class="qa-main">${verdict()}</div></div><div class="qa-below">${below}</div>${st.demo ? '<div class="sx-demo"><span>وضع التجربة: جرّب الموافقة والرفض</span><button type="button" data-act="demoreset">إعادة التجربة</button></div>' : ""}${st.rec ? '<div class="sx-jump"><a href="#decision" data-act="jump">الانتقال إلى قرارك ↓</a></div>' : ""}</div></main></div>`;
  wire();
  watchDecision();
}

async function openRelease(id) {
  st.id = id; st.error = ""; st.form = ""; st.rec = null; st.view = "detail";
  if (id) {
    st.rec = await api("/security/" + encodeURIComponent(id));
    history.replaceState(null, "", "#" + encodeURIComponent(id));
    const r = st.list.find(x => x.release_id === id);
    if (r) st.tab = group(r);
  }
  draw();
}

async function load(keep) {
  try {
    const session = await fetch("/api/session", { cache: "no-store" }).then(r => r.json());
    if (session.role !== "security") { location.replace("/?role=security"); return; }
    st.list = await api("/security");
    st.demo = (await api("/security/demo")).enabled;
    const id = keep || decodeURIComponent(location.hash.slice(1));
    if (id && st.list.some(r => r.release_id === id)) { st.tab = st.tab || "awaiting"; await openRelease(id); return; }
    // أول ما تفتح الصفحة: الصورة الكاملة لكل الطلبات
    const all = await Promise.all(st.list.map(r => api("/security/" + encodeURIComponent(r.release_id)).catch(() => null)));
    st.recs = Object.fromEntries(all.filter(Boolean).map(r => [r.release_id, r]));
    st.view = "overview"; st.id = ""; st.rec = null; st.form = "";
    history.replaceState(null, "", location.pathname + location.search);
    draw();
  } catch (e) {
    $("app").innerHTML = `<main><p class="sx-err" role="alert">${safe(e.message)}</p></main>`;
  }
}

function wire() {
  const root = $("app");
  const act = async fn => {
    const note = ($("note")?.value || "").trim();
    st.error = "";
    try { await fn(note); await load(st.id); } catch (e) { st.error = e.message; draw(); }
  };
  root.querySelectorAll("[data-act]").forEach(el => {
    const a = el.dataset.act, id = el.dataset.id;
    if (a === "trendreq") el.onchange = () => { st.trendReq = el.value; draw(); };
    else if (a === "trend") {
      el.oninput = () => el.closest(".dv-card").querySelectorAll(".dv-range-l span").forEach((x, k) => x.classList.toggle("on", k === +el.value));
      el.onchange = () => { st.trendDays = RANGES[+el.value][0]; draw(); };
    } else if (a === "filter") el.onchange = () => { st.ovFilter = el.value; draw(); };
    else if (a === "pick") el.onchange = () => el.value !== "" && openRelease(el.value).catch(e => { st.error = e.message; draw(); });
    else el.onclick = () => ({
      theme: () => { const t = theme() === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = t; try { localStorage.setItem("yaqidh-theme", t); } catch { /* اختياري */ } draw(); },
      back: () => { history.length > 1 ? history.back() : location.assign("/"); },
      menu: () => { const m = root.querySelector(".acct-menu"); m.hidden = !m.hidden; el.setAttribute("aria-expanded", String(!m.hidden)); },
      out: async () => { await fetch("/api/logout", { method: "POST" }); location.replace("/?role=login"); },
      tab: () => { st.tab = id; draw(); },
      open: () => openRelease(id).catch(e => { st.error = e.message; draw(); }),
      demoreset: async () => { try { await api("/security/demo/reset", {}); st.tab = ""; st.error = ""; history.replaceState(null, "", location.pathname + location.search); await load(); } catch (e) { st.error = e.message; draw(); } },
      filter: () => { st.ovFilter = el.value; draw(); },
      overview: () => { history.replaceState(null, "", location.pathname + location.search); st.id = ""; load(); },
      jump: () => { document.getElementById("decision")?.scrollIntoView({ behavior: "smooth", block: "start" }); },
      approveform: () => { st.form = "approve"; st.error = ""; draw(); },
      rejectform: () => { st.form = "reject"; draw(); },
      excform: () => { st.form = "exc:" + id; draw(); },
      cancel: () => { st.form = ""; draw(); },
      approve: () => act(() => api("/security/" + encodeURIComponent(st.id) + "/approve", {})),
      reject: () => act(async note => { if (!note) throw new Error("يجب كتابة سبب الرفض."); await api("/security/" + encodeURIComponent(st.id) + "/reject", { reason: note }); }),
      exc: () => act(async note => { if (!note) throw new Error("يجب كتابة مبرر الاستثناء."); await api("/security/" + encodeURIComponent(st.id) + "/exceptions", { fingerprint: id, justification: note }); }),
    })[a]?.();
  });
}

window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
load();

const showTip = e => {
  const h = e.target.closest?.(".dv-hit");
  if (!h) return;
  h.ownerSVGElement.querySelector(".dv-tip").textContent = h.dataset.tip;
};
document.addEventListener("click", showTip);
document.addEventListener("mouseover", showTip);
document.addEventListener("mouseout", e => {
  const h = e.target.closest?.(".dv-hit");
  if (h) h.ownerSVGElement.querySelector(".dv-tip").textContent = "";
});
