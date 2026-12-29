"use strict";
// لوحة الأمن بالستايل القديم (security-theme.css)، مربوطة بمسارات /security الجديدة.
// كل نص جاي من السيرفر يمر عبر safe() قبل العرض. الدور والصلاحيات يقررها السيرفر من الجلسة.

// العربي والإنجليزي بنفس مفتاح الواجهات الأخرى، عشان الاختيار يمشي معك بين الصفحات.
function savedLang() { try { return localStorage.getItem("yaqidh-language") === "en" ? "en" : "ar"; } catch { return "ar"; } }
let lang = savedLang();
const L = (ar, en) => lang === "ar" ? ar : en;
function applyLang() {
  document.documentElement.lang = lang;
  document.documentElement.dir = lang === "ar" ? "rtl" : "ltr";
  document.title = L("لوحة متابعة الأمن السيبراني | يَقِــــظ", "Security dashboard | Yaqidh");
}
applyLang();

const safe = v => String(window.yqText?.(v) ?? v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
// الأسماء اللي يسجّلها السيرفر بالعربي، نعرضها بلغة الصفحة.
const NAMES = { developer: ["سما", "Sama"], "المطوّر": ["المطوّر", "Developer"], security: ["مراجع الأمن السيبراني", "Security reviewer"], "مراجع الأمن السيبراني": ["مراجع الأمن السيبراني", "Security reviewer"], qa: ["مراجع ضمان الجودة", "Quality reviewer"], system: ["النظام", "System"] };
const who = v => NAMES[v] ? NAMES[v][lang === "en" ? 1 : 0] : v;
// مستوى الخطورة يجي من أداة الفحص بالإنجليزي، ونعرضه بلغة الصفحة.
const LEVELS = { critical: ["حرجة", "Critical"], high: ["عالية", "High"], medium: ["متوسطة", "Medium"], low: ["منخفضة", "Low"] };
const level = v => LEVELS[v] ? L(...LEVELS[v]) : v;
const short = c => safe((c || "").slice(0, 8));
const st = { page: "home", drawer: false, reportId: "", trendReq: "", trendDays: 7, ovFilter: "open", view: "overview", recs: {}, list: [], id: "", rec: null, tab: "", form: "", error: "" };
const $ = id => document.getElementById(id);
const theme = () => document.documentElement.dataset.theme;
const logo = () => "/assets/yaqidh-" + theme() + "-transparent.png";

const EVENT = { scan: ["فحص", "Scan"], exception: ["موافقة على استثناء", "Exception granted"], exception_requested: ["طلب استثناء", "Exception requested"], exception_request_rejected: ["رفض طلب استثناء", "Exception request declined"], fix_not_available: ["تعذّر اقتراح إصلاح", "No fix available"], fix_proposed: ["اقتراح إصلاح", "Fix proposed"], fix_decision: ["قرار على إصلاح", "Fix decision"], approval: ["موافقة", "Approval"], rejection: ["رفض", "Rejection"], new_commit: ["تعديل جديد على الكود", "New code change"] };
const TOOLS = [["semgrep", "Semgrep", ["فحص الكود", "Code scan"], "⌗"], ["trivy", "Trivy", ["المكتبات والأسرار", "Libraries and secrets"], "◫"]];

function savedTheme() { try { return localStorage.getItem("yaqidh-theme") || "dark"; } catch { return "dark"; } }
document.documentElement.dataset.theme = savedTheme() === "light" ? "light" : "dark";

async function api(path, body) {
  const res = await fetch(path, body === undefined ? { cache: "no-store" } : { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) {
    let msg = L("تعذّر تنفيذ الطلب (", "Request failed (") + res.status + ")";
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

// Request numbers read the same on every dashboard.
// رقم الطلب يظهر بنفس الشكل في كل اللوحات.
const num = id => String(id).replace(/^PR-|^.+-(?=\d+-[0-9a-f]{6}$)/, "#").replace(/^(#\d+)-[0-9a-f]{6}$/, "$1");

const PAGES = [
  ["home", ["النظرة العامة", "Overview"], "M4 4h6v6H4z M14 4h6v6h-6z M4 14h6v6H4z M14 14h6v6h-6z"],
  ["requests", ["الطلبات وثغراتها", "Requests and findings"], "M6 8v8 M18 16V9a3 3 0 0 0-3-3h-4 M13 3l-3 3 3 3 M6 3a2.5 2.5 0 1 0 .01 0 M6 16a2.5 2.5 0 1 0 .01 0 M18 16a2.5 2.5 0 1 0 .01 0"],
  ["analysis", ["تحليلات الثغرات", "Vulnerability insights"], "M4 20V10 M10 20V4 M16 20v-7 M3 20h18"],
  ["fixes", ["الإصلاحات المقترحة", "Proposed fixes"], "M12 3q0 9-9 9q9 0 9 9q0-9 9-9q-9 0-9-9"],
  ["exceptions", ["الاستثناءات", "Exceptions"], "M12 3l8 3v6c0 5-8 9-8 9s-8-4-8-9V6z"],
  ["reports", ["تقارير الأدوات", "Tool reports"], "M12 3v10 M7 9l5 5 5-5 M5 20h14"],
  ["activity", ["سجل الأحداث", "Event log"], "M12 7v5l3 2 M12 3a9 9 0 1 0 .01 0"]
];
function sidebar() {
  const current = st.view === "detail" ? "requests" : st.page;
  const items = PAGES.map(([id, name, path]) => `<button type="button" data-act="page" data-id="${id}"${id === current ? ' aria-current="page"' : ""}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${path}"/></svg><span>${L(...name)}</span></button>`).join("");
  return `<button type="button" class="sx-shade${st.drawer ? " open" : ""}" data-act="drawer" aria-label="${L("إغلاق القائمة", "Close menu")}" tabindex="-1"></button><nav class="sx-side${st.drawer ? " open" : ""}" id="sx-side" aria-label="${L("أقسام لوحة الأمن السيبراني", "Security sections")}"><button type="button" class="sx-close" data-act="drawer" aria-label="${L("إغلاق القائمة", "Close menu")}">✕</button>${items}</nav>`;
}
// Drawn like the developer's "where your request is" map, with the security stages.
// بنفس رسمة «أين وصل طلبك» عند المطوّر، بمراحل الأمن.
function journey(steps, at, id) {
  const rtl = lang !== "en", ready = at < 0, cur = ready ? steps.length - 1 : at, bad = !ready && !!steps[cur][3];
  const tone = ready ? "good" : bad ? "bad" : "wait", note = ready ? L("جاهز للإطلاق", "Ready to release") : steps[cur][2];
  const X = i => rtl ? 320 - i * 70 : 40 + i * 70;
  const line = (cls, from, to) => `<line class="${cls}" x1="${X(from)}" y1="62" x2="${X(to)}" y2="62"/>`;
  let svg = line("jm-track", 0, 4);
  if (cur > 0) svg += line("jm-ok", 0, ready ? 4 : cur - 1);
  if (cur > 0 && !ready) svg += line("jm-next " + tone, cur - 1, cur);
  steps.forEach(([name], i) => {
    const done = ready || i < cur, here = !ready && i === cur, x = X(i), kind = done ? "done" : here ? "now " + tone : "todo";
    if (here) svg += `<circle class="jm-halo ${tone}" cx="${x}" cy="62" r="21"/>`;
    svg += `<circle class="jm-st ${kind}" cx="${x}" cy="62" r="${here ? 15 : 12}"/><text class="jm-mark ${kind}" x="${x}" y="67">${done ? "✓" : here ? (bad ? "✕" : "…") : i === 4 ? "⚑" : i + 1}</text>`;
    // كل كلمة نص لحاله: سفاري الآيفون يقطّع الحروف العربية إذا انكسر السطر بـ tspan.
    const words = name.split(" "), rows = words.length > 1 ? [words[0], words.slice(1).join(" ")] : words;
    svg += rows.map((w, k) => `<text class="jm-name ${kind}" x="${x}" y="${99 + k * 15}">${w}</text>`).join("");
  });
  const px = X(cur), pin = Math.min(Math.max(px, 36), 324);
  svg += `<rect class="jm-pin ${tone}" x="${pin - 34}" y="4" width="68" height="22" rx="11"/><path class="jm-pin ${tone}" d="M${px - 6} 25 L${px} 34 L${px + 6} 25 Z"/><text class="jm-pin-text" x="${pin}" y="19">${ready ? L("جاهز", "Ready") : L("أنت هنا", "You are here")}</text>`;
  svg += `<text class="jm-note ${tone}" x="${Math.min(Math.max(px, 90), 270)}" y="136">${note}</text>`;
  const title = L("أين وصل الطلب", "Where the request is");
  const legend = [["done", "✓", L("نجحت", "Passed")], ["bad", "✕", L("فشلت", "Failed")], ["flag", "⚑", L("جاهز للإطلاق", "Ready to release")]]
    .map(([cls, mark, text]) => `<li><i class="${cls}">${mark}</i>${text}</li>`).join("");
  return `<section class="journey"><h3>${title}${id ? ` · <bdi dir="ltr">${safe(num(id))}</bdi>` : ""}</h3><svg viewBox="0 0 360 146" role="img" aria-label="${title}: ${steps[cur][0]}، ${note}">${svg}</svg><ul>${legend}</ul></section>`;
}
function pipeline(rec) {
  const stop = rec.findings.filter(f => (rec.decision?.blocking || []).includes(f.fingerprint));
  const medium = stop.filter(f => f.original_severity === "medium"), other = stop.length - medium.length;
  const asked = medium.some(f => rec.exception_requests?.[f.fingerprint]?.status === "pending");
  const fixWaiting = Object.entries(rec.fixes).some(([k, f]) => f.proven && f.commit === rec.commit && !rec.fix_decisions[k] && f.fingerprints.some(x => stop.some(s => s.fingerprint === x)));
  const approved = rec.approved_commit === rec.commit, rejected = rec.rejected_commit === rec.commit;
  // كل مرحلة حالتها من بيانات الطلب نفسه: [الاسم، خلصت؟، وش ينتظر]
  const steps = [
    [L("الفحص الأمني", "Security scan"), !rec.tools_not_run.length && !!rec.scanned_commit, rec.tools_not_run.length ? L("أداة لم تعمل", "A tool did not run") : L("بانتظار الفحص", "Waiting for the scan"), rec.tools_not_run.length > 0],
    [L("الإصلاح", "Fixes"), !fixWaiting && !other, fixWaiting ? L("إصلاح مقترح ينتظر المطوّر", "A suggested fix awaits the developer") : L("بانتظار إصلاح المطوّر", "Waiting for the developer's fix")],
    [L("الاستثناء", "Exception"), !medium.length, asked ? L("طلب استثناء ينتظر قرارك", "An exception request awaits you") : L("بانتظار المطوّر", "Waiting for the developer")],
    [L("موافقتك", "Your approval"), approved, rejected ? L("رفضت الطلب", "You rejected it") : L("ينتظر موافقتك", "Awaiting your approval"), rejected],
    [L("جاهز للإطلاق", "Ready"), approved, ""]
  ];
  const at = steps.findIndex(x => !x[1]);
  return journey(steps, at, st.view === "overview" ? rec.release_id : "");
}
function header() {
  const light = theme() === "light";
  const back = `<button type="button" class="top-back top-back-end" data-act="back" aria-label="${L("رجوع", "Back")}" title="${L("رجوع", "Back")}"><svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 6l6 6-6 6"/></svg></button>`;
  return `<header class="top"><div class="top-navigation"><div class="top-start"><button type="button" class="sx-menu" data-act="drawer" aria-expanded="${st.drawer}" aria-controls="sx-side" aria-label="${L("القائمة", "Menu")}">☰</button><a class="top-logo" href="/" aria-label="${L("يَقِــــظ · الرئيسية", "Yaqidh · Home")}"><img class="brand" alt="${L("يَقِــــظ", "Yaqidh")}" src="${logo()}"></a></div><nav></nav></div>
    <div class="toolbar"><div class="top-control" role="group" aria-label="${L("المظهر", "Theme")}"><button type="button" data-act="lang" aria-label="${L("English", "العربية")}" title="${L("English", "العربية")}">${L("EN", "ع")}</button><button type="button" data-act="theme" aria-pressed="false" aria-label="${light ? L("الوضع الغامق", "Dark mode") : L("الوضع الفاتح", "Light mode")}" title="${light ? L("الوضع الغامق", "Dark mode") : L("الوضع الفاتح", "Light mode")}">${light ? "☾︎" : "☀︎"}</button></div>
    <div class="hdr-account"><button type="button" class="acct" data-act="menu" aria-expanded="false"><span class="avatar" aria-hidden="true">${L("م", "S")}</span><span class="acct-text"><b>${L("مراجع الأمن السيبراني", "Security reviewer")}</b><small>${L("مراجع الأمن السيبراني", "Cybersecurity reviewer")}</small></span><span class="chev" aria-hidden="true">⋯</span></button><div class="acct-menu" hidden><button type="button" data-act="out">${L("تسجيل الخروج", "Sign out")}</button></div></div>${back}</div></header>`;
}

function rail() {
  const groups = [["awaiting", L("تنتظر موافقتك", "Awaiting you")], ["open", L("مفتوحة", "Open")], ["closed", L("مغلقة", "Closed")]];
  const rows = st.list.filter(r => group(r) === st.tab);
  const pick = `<label class="sx-pick"><span>${L("اختيار الطلب", "Choose a request")}</span><select class="request-pick" data-act="pick">${rows.some(r => r.release_id === st.id) ? "" : '<option value="">${L("اختر من القائمة…", "Choose from the list…")}</option>'}${rows.map(r => `<option value="${safe(r.release_id)}" ${r.release_id === st.id ? "selected" : ""}>${safe(num(r.release_id))} · ${safe(st.recs[r.release_id]?.title || "")}</option>`).join("")}</select></label>`;
  return `<aside class="qa-rail"><div class="rail-tabs" role="tablist">${groups.map(([g, l]) => `<button type="button" role="tab" aria-selected="${g === st.tab}" class="${g === st.tab ? "on" : ""}" data-act="tab" data-id="${g}">${l}<b>${st.list.filter(r => group(r) === g).length}</b></button>`).join("")}</div>${pick}</aside>`;
}

// العدد مع المعدود بالعربي: ١ ثغرة، ٢ ثغرتين، ٣-١٠ ثغرات، أكثر ثغرة
function vuln(n, adj = "") {
  if (lang === "en") return n + (adj ? " blocking" : "") + (n === 1 ? " vulnerability" : " vulnerabilities");
  const [one, two, few, many] = adj ? ["ثغرة " + adj, "ثغرتين " + adj.replace(/ة$/, "تين"), "ثغرات " + adj, "ثغرة " + adj] : ["ثغرة", "ثغرتين", "ثغرات", "ثغرة"];
  return n === 1 ? one : n === 2 ? two : n <= 10 ? n + " " + few : n + " " + many;
}

function verdict() {
  const rec = st.rec;
  if (!rec) return `<section class="qa-card qa-verdict qa-solo wait"><div class="verdict-top"><span class="eyebrow">${L("نتيجة الفحص", "Scan result")}</span></div>
    <div class="qa-ring-wrap"><svg viewBox="0 0 108 108" class="chart-donut qa-ring" role="img" aria-label="0 / 0"><circle class="qa-ring-track" cx="54" cy="54" r="39" pathLength="100"/><text x="54" y="60">0/0</text></svg></div>
    <small class="ring-cap">${st.list.length ? L("يُرجى اختيار طلب من القائمة", "Choose a request from the list") : L("لا توجد طلبات بعد", "No requests yet")}</small></section>`;
  const total = rec.findings.length, blocking = rec.decision?.blocking?.length || 0, ok = total - blocking;
  const pct = total ? Math.round(ok / total * 100) : 100;
  const done = rec.approved_commit === rec.commit || rec.rejected_commit === rec.commit;
    const ring = `<div class="qa-ring-wrap"><svg viewBox="0 0 108 108" class="chart-donut qa-ring" role="img" aria-label="${ok} / ${total}"><circle class="qa-ring-track" cx="54" cy="54" r="39" pathLength="100"/><circle class="qa-ring-ok" cx="54" cy="54" r="39" pathLength="100" stroke-dasharray="100" stroke-dashoffset="${100 - pct}"/><text x="54" y="60">${ok}/${total}</text></svg></div>`;
  const fixWaiting = Object.entries(rec.fixes).some(([k, f]) => f.proven && f.commit === rec.commit && !rec.fix_decisions[k]);
  const [stateTone, stateText, why] =
    rec.tools_not_run.length ? ["bad", L("الفحص غير مكتمل", "Scan incomplete"), rec.tools_not_run.map(safe).join("، ") + L(" لم تعمل", " did not run")]
    : !rec.scanned_commit ? ["wait", L("لم يُفحص بعد", "Not scanned yet"), ""]
    : rec.approved_commit === rec.commit ? ["good", L("تمت الموافقة", "Approved"), ""]
    : rec.rejected_commit === rec.commit ? ["bad", L("تم الرفض", "Rejected"), safe(rec.reject_reason)]
    : rec.decision?.result === "fail" ? ["bad", L("يوجد " + vuln(blocking) + " توقف الإطلاق", vuln(blocking) + " stopping the release"), fixWaiting ? L("يوجد إصلاح مقترح بانتظار قرار المطوّر", "A suggested fix awaits the developer") : ""]
    : ["wait", L("بانتظار موافقتك", "Awaiting your approval"), ""];
  const headline = rec.tools_not_run.length ? L("لا يمكن الموافقة: الفحص غير مكتمل", "Cannot approve: scan incomplete")
    : done ? stateText
    : blocking ? L(`لا يمكن الموافقة: ${vuln(blocking, "خطيرة")} تمنع الإطلاق`, `Cannot approve: ${vuln(blocking, "خطيرة")} stopping the release`)
    : rec.scanned_commit ? L("جاهز للموافقة، لا توجد ثغرات خطيرة", "Ready to approve, nothing blocking") : stateText;
  const err = st.form.startsWith("exc:") && st.error ? `<p class="sx-err" role="alert">${safe(st.error)}</p>` : "";
  return `<section class="qa-card qa-verdict qa-solo ${stateTone}"><div class="verdict-top"><span class="eyebrow">${L("نتيجة الفحص", "Scan result")}</span></div>
    <div class="sx-why"><h2 class="sx-headline ${stateTone}">${headline}</h2>${why && !done ? `<small class="muted">${why}</small>` : ""}</div>${ring}
    ${err}</section>`;
}

// ${L("قرارك", "Your decision")}: بعد الثغرات والإصلاح، ومعه تأكيد قبل الموافقة.
function findings(rec) {
  const stop = new Set(rec.decision?.blocking || []);
  const items = [...rec.findings].sort((a, b) => stop.has(b.fingerprint) - stop.has(a.fingerprint));
  const body = items.map(f => {
    const s = stop.has(f.fingerprint), exc = rec.exceptions[f.fingerprint];
    const link = /^https:\/\//.test(f.link || "") ? `<a href="${safe(f.link)}" target="_blank" rel="noopener noreferrer">${safe(f.link)}</a>` : "";
    const ask = (rec.exception_requests || {})[f.fingerprint], canExc = !!ask && ask.status === "pending"; // الاستثناء يطلبه المطوّر، وصاحب الأمن يقرر
    const excForm = s && !exc && canExc
      ? `<p class="muted">${L("طلب استثناء من ", "Exception requested by ")}${safe(who(ask.requested_by))}.</p><p class="human-note">${L("👤 القرار هنا للإنسان البشري", "👤 A human decides here")}</p><div class="actions"><button type="button" class="primary" data-act="exc" data-id="${safe(f.fingerprint)}">${L("الموافقة على الاستثناء", "Approve exception")}</button><button type="button" data-act="excrej" data-id="${safe(f.fingerprint)}">${L("رفض الطلب", "Decline request")}</button></div>`
      : s && !exc && ask?.status === "rejected" ? `<p class="muted">${L("رُفض طلب الاستثناء.", "Exception request declined.")}</p>`
      : s && !exc && f.original_severity !== "medium" ? `<p class="muted">${L("هذه الثغرة لا تقبل استثناء حسب السياسة.", "Policy does not allow an exception for this one.")}</p>`
      : s && !exc ? `<p class="muted">${L("لم يُرسل المطوّر طلب استثناء لهذه الثغرة.", "The developer has not requested an exception.")}</p>` : "";
    return `<details class="sx-find${s && !exc && canExc ? " sx-find-med" : ""}"><summary><span><b>${safe(f.name)}</b>${s && !exc && canExc ? `<small class="sx-exc-tag">${L("طلب استثناء", "Exception requested")}</small>` : ""}<br><small class="muted">${safe(f.tool)} · ${safe(f.file)}${f.line ? ":" + f.line : ""}</small></span><span>${exc ? `<span class="pill wait">${L("استثناء", "Exception")}</span> ` : ""}<span class="pill ${s ? (f.original_severity === "medium" ? "warn" : "bad") : "good"}">${level(f.original_severity === "medium" ? "medium" : f.severity === "high" ? "high" : "low")} · ${s ? L("يوقف", "blocks") : L("يمر", "passes")}</span></span></summary>
      <div class="sx-body"><p>${safe(f.description)}</p><dl class="sx-kv">
        ${f.package ? `<dt>${L("الحزمة", "Package")}</dt><dd>${safe(f.package)} ${safe(f.installed_version)}${f.fixed_version ? " ← " + safe(f.fixed_version) : ""}</dd>` : ""}
        ${f.cwe ? `<dt>CWE</dt><dd>${safe(f.cwe)}</dd>` : ""}<dt>${L("مستوى الأداة", "Tool severity")}</dt><dd>${safe(level(f.original_severity))}${f.tool_confidence ? L(" · ثقة ", " · confidence ") + safe(level(f.tool_confidence)) : ""}</dd>
        ${link ? `<dt>${L("رابط", "Link")}</dt><dd>${link}</dd>` : ""}${exc ? `<dt>${L("الاستثناء", "Exception")}</dt><dd>${exc.justification ? safe(exc.justification) + " " : ""}(${L("وافق", "approved by")}: ${safe(who(exc.approved_by))})</dd>` : ""}
        <dt>${L("البصمة", "Fingerprint")}</dt><dd>${safe(f.fingerprint.slice(0, 16))}</dd></dl>
        <details><summary class="muted">${L("تقرير الأداة الكامل", "Full tool report")}</summary><pre class="sx-raw">${safe(JSON.stringify(f.raw_report, null, 2))}</pre></details>${excForm}</div></details>`;
  }).join("");
  return section(L("الثغرات", "Vulnerabilities"), rec.findings.length, true, `<div class="sx-body">${body || '<p class="muted">${L("لا توجد ثغرات.", "No vulnerabilities.")}</p>'}</div>`);
}

function fixes(rec) {
  const entries = Object.entries(rec.fixes);
  const body = entries.length ? entries.map(([id, fx]) => {
    const dec = rec.fix_decisions[id], stale = fx.commit !== rec.commit;
    const pill = stale ? ["bad", L("قديم: الكود تغيّر", "Outdated: code changed")] : fx.proven ? ["good", L("ثبت في Docker", "Proven in Docker")] : ["bad", L("ما ثبت", "Not proven")];
    const who = dec ? (dec === "approved" ? L("وافق المطوّر", "Developer approved") : L("رفض المطوّر", "Developer declined")) : fx.proven && !stale ? L("بانتظار قرار المطوّر", "Awaiting the developer") : "";
    const f = rec.findings.find(x => (fx.fingerprints || []).includes(x.fingerprint));
    const where = f ? `${safe(f.name)} · ${safe(f.file)}` : "";
    return `<article class="sx-fix"><div class="sx-fix-top"><b>${safe(fx.explanation || (f ? f.name : L("إصلاح مقترح", "Suggested fix")))}</b><span class="pill ${pill[0]}">${pill[1]}</span></div>
      ${where ? `<small class="muted">${where}</small>` : ""}${fx.note ? `<small class="muted">${safe(fx.note)}</small>` : ""}
      ${fx.proven && fx.diff ? `<pre class="sx-diff">${diffHtml(fx.diff)}</pre>` : ""}
      <details class="sx-tries"><summary>${L("المحاولات (", "Attempts (")}${fx.attempts.length})${who ? " · " + safe(who) : ""}</summary>
      <ul class="sx-list">${fx.attempts.map(a => `<li>${L("المحاولة ", "Attempt ")}${a.number}: <span class="pill ${a.ok ? "good" : "bad"}">${a.ok ? L("نجحت", "passed") : L("فشلت", "failed")}</span>${a.failures.length ? " · " + a.failures.map(safe).join(" · ") : ""}</li>`).join("")}</ul></details></article>`;
  }).join("") : `<p class="rep-note muted">${L("لا يوجد إصلاح مقترح. يَقِــــظ يجرّب إصلاحًا بعد الفحص إذا توفّر، والسبب في سجل الأحداث.", "No suggested fix. Yaqidh tries one after the scan when available; see the event log for the reason.")}</p>`;
  return section(L("الإصلاح المقترح", "Suggested fix"), entries.length, entries.length > 0, `<div class="sx-body">${body}</div>`);
}

function historyBlock(rec) {
  const rows = [...rec.history].reverse().map(e => `<li><b>${safe(EVENT[e.kind] ? L(...EVENT[e.kind]) : e.kind)}</b> · ${safe(who(e.by))} · <bdi>${safe(e.at.slice(0, 16).replace("T", " "))}</bdi>${e.detail ? " · " + safe(e.detail) : ""}</li>`).join("");
  return section(L("سجل الأحداث", "Event log"), rec.history.length, false, `<div class="sx-body"><ul class="sx-list muted">${rows || `<li>${L("لا توجد أحداث بعد.", "No events yet.")}</li>`}</ul></div>`);
}

function blockedDecision(rec) {
  const why = rec.tools_not_run.length ? L("الفحص غير مكتمل: ", "Scan incomplete: ") + rec.tools_not_run.map(safe).join("، ") + L(" لم تعمل.", " did not run.") : L("توجد ثغرات موقِفة. تُعالج، أو يطلب المطوّر استثناء للمتوسطة منها ويُوافَق عليه.", "There are blocking vulnerabilities. Fix them, or approve a developer exception for the medium ones.");
  return `<section id="decision" class="qa-card dv-card sx-decide"><h3 class="card-title">${L("قرارك", "Your decision")}</h3><div class="sx-body"><p class="muted">${why}</p><p class="human-note">${L("👤 القرار هنا للإنسان البشري", "👤 A human decides here")}</p><div class="actions"><button type="button" class="primary" disabled>${L("الموافقة على الإطلاق", "Approve release")}</button></div></div></section>`;
}

function decisionBlock(rec) {
  const total = rec.findings.length, blocking = rec.decision?.blocking?.length || 0;
  const done = rec.approved_commit === rec.commit || rec.rejected_commit === rec.commit;
  const err = !st.form.startsWith("exc:") && st.error ? `<p class="sx-err" role="alert">${safe(st.error)}</p>` : "";
  let body;
  if (done) {
    body = `<p><span class="pill ${rec.approved_commit === rec.commit ? "good" : "bad"}">${rec.approved_commit === rec.commit ? L("تمت الموافقة", "Approved") : L("تم الرفض: ", "Rejected: ") + safe(rec.reject_reason)}</span></p>`;
  } else if (st.form === "approve") {
    body = `<div class="sx-card"><p class="human-note">${L("👤 القرار هنا للإنسان البشري", "👤 A human decides here")}</p><p>${L("الموافقة على", "Approve")} <b>${L("النسخة", "version")} ${short(rec.commit)}</b> ${L("في", "in")} <b>${safe(num(rec.release_id))}</b>؟</p>
      <ul class="sx-list"><li>${L("الثغرات", "Vulnerabilities")}: ${total}${blocking ? ` (<b>${blocking}</b> ${L(L("موقِفة", "Blocking"), "blocking")})` : ""}</li><li>${L("القرار يُسجَّل باسمك وعلى هذي النسخة، وأي تعديل جديد يلغيه.", "The decision is recorded under your name for this version; a new code change cancels it.")}</li></ul>
      <div class="actions"><button type="button" class="primary" data-act="approve">${L("تأكيد الموافقة", "Confirm approval")}</button><button type="button" data-act="cancel">${L("إلغاء", "Cancel")}</button></div></div>`;
  } else if (st.form === "reject") {
    body = `<div class="sx-card"><textarea id="note" class="sx-note" data-share-edit="reject-reason" placeholder="${L("سبب الرفض (إلزامي)", "Rejection reason (required)")}"></textarea><div class="actions"><button type="button" class="primary" data-act="reject">${L("تأكيد الرفض", "Confirm rejection")}</button><button type="button" data-act="cancel">${L("إلغاء", "Cancel")}</button></div></div>`;
  } else {
    body = `<p class="human-note">${L("👤 القرار هنا للإنسان البشري", "👤 A human decides here")}</p><div class="actions"><button type="button" class="primary" data-act="approveform">${L("الموافقة على الإطلاق", "Approve release")}</button><button type="button" data-act="rejectform">${L("رفض", "Reject")}</button></div>`;
  }
  return `<section id="decision" class="qa-card dv-card sx-decide${done ? "" : " sx-bar"}" aria-label="${L("قرارك", "Your decision")}">${done ? `<h3 class="card-title">${L("قرارك", "Your decision")}</h3>` : ""}<div class="sx-body">${body}${err}</div></section>`;
}


function tools() {
  const rec = st.rec;
  const rows = TOOLS.map(([id, name, what, icon]) => {
    const missing = rec && rec.tools_not_run.includes(id), has = rec && rec.reports?.[id];
    const status = rec && missing ? `<span class="pill bad">${L("لم تعمل", "Did not run")}</span>` : "";
    const btn = has ? `<button type="button" class="sx-dl" data-act="report" data-id="${id}" aria-label="${L("تنزيل تقرير", "Download report:")} ${name}" title="${L("تنزيل التقرير", "Download report")}"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3v10M6 9l4 4 4-4M4 16h12"/></svg></button>` : rec ? `<small class="muted">${L("لا يوجد تقرير", "No report")}</small>` : "";
    return `<div class="sx-rep"><span class="rep-ico">${icon}</span><div><b>${name}</b><small class="muted">${L(...what)}</small></div>${status}${btn}</div>`;
  }).join("");
  const warn = rec?.tools_not_run.length ? `<p class="sx-err">${L("النتيجة غير كاملة: «٠ ثغرات» هنا لا تعني السلامة، لأن", "Incomplete result: zero findings does not mean safe, because")} ${rec.tools_not_run.map(safe).join("، ")} ${L("لم تعمل.", "did not run.")}</p>` : "";
  return `<section class="qa-card dv-card"><h3 class="card-title">${L("تقارير الأدوات", "Tool reports")}</h3>${rows}${warn}</section>`;
}

function section(title, count, open, body) {
  return `<details class="qa-card qa-reqs-card qa-exc"${open ? " open" : ""}><summary><h3 class="card-title">${title}</h3><span>${count}</span></summary>${body}</details>`;
}


function diffHtml(d) {
  return d.split("\n").map(l => `<span class="${l.startsWith("+") && !l.startsWith("+++") ? "add" : l.startsWith("-") && !l.startsWith("---") ? "del" : l.startsWith("@@") ? "hunk" : ""}">${safe(l)}</span>`).join("\n");
}



/* ===== الداشبورد: رسوم تجاوب على أسئلة محددة ===== */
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
  if (series.length < 2) return `<p class="muted">${L("لا يوجد تاريخ فحوص كافٍ بعد.", "Not enough scan history yet.")}</p>`;
  const W = 400, H = 210, PL = 30, R = 14, T = 30, B = 30, maxV = Math.max(2, ...series.map(p => p.v)), t0 = series[0].t, t1 = series[series.length - 1].t || t0 + 1;
  const x = t => PL + (t - t0) / Math.max(1, t1 - t0) * (W - PL - R), y = v => T + (1 - v / maxV) * (H - T - B);
  const path = series.map((p, i) => (i ? "L" : "M") + x(p.t).toFixed(1) + " " + y(p.v).toFixed(1)).join(" ");
  const grid = [0, Math.round(maxV / 2), maxV].map(v => `<line class="dv-grid" x1="${PL}" x2="${W - R}" y1="${y(v)}" y2="${y(v)}"/><text class="dv-ax" x="${PL - 6}" y="${y(v) + 4}" text-anchor="end">${v}</text>`).join("");
  const d = t => { const x = new Date(t); return x.getDate() + "/" + (x.getMonth() + 1); };
  const dots = series.map(p => `<circle class="dv-dot" cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${series.length > 31 ? 0 : 4.5}"/><circle class="dv-hit" cx="${x(p.t).toFixed(1)}" cy="${y(p.v).toFixed(1)}" r="${Math.min(14, Math.max(2, (W - PL - R) / series.length / 2)).toFixed(1)}" data-tip="${vuln(p.v)} ${L("موقِفة بتاريخ", "blocking on")} ${d(p.t)}"/>`).join("");
  const step = Math.max(1, Math.ceil(series.length / 4));
  const dates = series.map((p, i) => (series.length - 1 - i) % step === 0 ? `<text class="dv-ax" x="${x(p.t).toFixed(1)}" y="${H - 6}" text-anchor="${i === 0 ? "start" : i === series.length - 1 ? "end" : "middle"}">${d(p.t)}</text>` : "").join("");
  return `<svg viewBox="0 0 ${W} ${H}" class="dv-line" role="img" aria-label="${L("اتجاه الثغرات الموقِفة من", "Blocking vulnerabilities trend from")} ${series[0].v} ${L("إلى", "to")} ${series[series.length - 1].v}">${grid}<path class="dv-area" d="${path} L ${x(t1).toFixed(1)} ${y(0)} L ${x(t0).toFixed(1)} ${y(0)} Z"/><path class="dv-path" d="${path}"/>${dots}${dates}<text class="dv-tip" x="${W / 2 + 40}" y="9" text-anchor="middle"></text></svg>`;
}
function oneBar(parts) {
  const tot = parts.reduce((n, p) => n + p.n, 0);
  if (!tot) return `<p class="muted">${L("لا توجد ثغرات موقِفة.", "No blocking vulnerabilities.")}</p>`;
  return `<div class="dv-one" role="img" aria-label="${parts.map(p => p.label + " " + p.n).join("، ")}">${parts.filter(p => p.n).map(p => `<i class="${p.tone}" style="flex:${p.n}" title="${safe(p.label)}: ${p.n}"></i>`).join("")}</div>
    <ul class="dv-key">${parts.map(p => `<li><i class="${p.tone}"></i>${safe(p.label)} <b>${p.n}</b></li>`).join("")}</ul>`;
}
const RANGES = [[7, ["٧ أيام", "7 days"]], [14, ["١٤ يوم", "14 days"]], [30, ["٣٠ يوم", "30 days"]], [90, ["٣ أشهر", "3 months"]], [180, ["٦ أشهر", "6 months"]]];
function scoped(active) {
  const one = active.filter(r => r.release_id === st.trendReq);
  return one.length ? one : active;
}
function scopePick(active) {
  if (!active.some(r => r.release_id === st.trendReq)) st.trendReq = "";
  const ids = [...active].map(r => r.release_id).sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
  return `<label class="sx-pick dv-scope"><span>${L("العرض", "Show")}</span><select class="request-pick" data-act="trendreq"><option value="">${L("كل الطلبات المفتوحة", "All open requests")}</option>${ids.map(id => `<option value="${safe(id)}"${st.trendReq === id ? " selected" : ""}>${safe(num(id))}</option>`).join("")}</select></label>`;
}
function change(d) {
  return d < 0 ? L(`انخفضت بمقدار ${-d} عن الفحص السابق`, `down ${-d} since the previous scan`)
    : d > 0 ? L(`ارتفعت بمقدار ${d} عن الفحص السابق`, `up ${d} since the previous scan`)
    : L("بدون تغيير عن الفحص السابق", "no change since the previous scan");
}
function trendSub(active, recs, delta) {
  if (!st.trendReq) return L("مجموع الطلبات المفتوحة · ", "All open requests · ") + delta;
  const r = st.recs[st.trendReq];
  if (!r) return "";
  const now = r.scans.length ? r.scans[r.scans.length - 1].blocking : r.decision?.blocking?.length || 0;
  const prev = r.scans.length > 1 ? r.scans[r.scans.length - 2].blocking : now;
  const d = now - prev;
  return L("طلب ", "Request ") + safe(st.trendReq) + " · " + change(d);
}
function rangePick() {
  const i = Math.max(0, RANGES.findIndex(([v]) => v === st.trendDays));
  return `<div class="dv-range"><span class="dv-range-t">${L("الفترة", "Period")}</span><input type="range" min="0" max="4" step="1" value="${i}" data-act="trend" aria-label="${L("الفترة", "Period")}" aria-valuetext="${L(...RANGES[i][1])}"></div>
    <div class="dv-range-l">${RANGES.map(([, l], k) => `<span class="${k === i ? "on" : ""}">${L(...l)}</span>`).join("")}</div>`;
}
function reqCards(active) {
  const rows = [...active].sort((a, b) => b.blocking - a.blocking || b.findings - a.findings || a.release_id.localeCompare(b.release_id, undefined, { numeric: true }));
  return `<div class="dv-reqs">${rows.map(r => {
    const [tone, text] = r.approved ? ["good", L("معتمد", "Approved")] : r.rejected ? ["bad", L("مرفوض", "Rejected")] : r.tools_not_run.length ? ["wait", L("فحص غير مكتمل", "Incomplete")] : r.blocking ? ["bad", L("موقوف", "Blocked")] : ["good", L("جاهز للاعتماد", "Ready")];
    const pass = r.findings - r.blocking;
    const bar = r.findings ? `<i class="bad" style="flex:${r.blocking}"></i><i class="good" style="flex:${pass}"></i>` : `<i class="none" style="flex:1"></i>`;
    return `<button type="button" class="dv-req" data-act="open" data-id="${safe(r.release_id)}"><span class="dv-req-top"><b>${safe(num(r.release_id))}</b><span class="pill ${tone}">${text}</span></span><span class="dv-req-title">${safe(st.recs[r.release_id]?.title || "")}</span><span class="dv-req-bar">${bar}</span><small><span class="${r.blocking ? "t-bad" : ""}">${r.blocking} ${L(L("موقِفة", "Blocking"), "blocking")}</span> · <span class="${pass ? "t-good" : ""}">${pass} ${L(L("تمر", "Passing"), "passing")}</span></small></button>`;
  }).join("")}</div>`;
}

function reportsPage() {
  if (!st.list.length) return `<p class="muted">${L("لا توجد طلبات بعد", "No requests yet")}</p>`;
  if (!st.list.some(r => r.release_id === st.reportId)) st.reportId = st.list[0].release_id;
  st.rec = st.recs[st.reportId] || null;
  const pick = `<label class="sx-pick"><span>${L("اختيار الطلب", "Choose a request")}</span><select class="request-pick" data-act="reportpick">${st.list.map(r => `<option value="${safe(r.release_id)}"${r.release_id === st.reportId ? " selected" : ""}>${safe(num(r.release_id))} · ${safe(st.recs[r.release_id]?.title || "")}</option>`).join("")}</select></label>`;
  return pick + tools();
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
  const delta = change(diff);
  // جاهزية الإصلاح للثغرات الموقِفة: من نتائج الفحص ومحاولات الإصلاح المحفوظة
  let proven = 0, upgrade = 0, none = 0;
  recs.forEach(r => (r.decision?.blocking || []).forEach(fp => {
    const f = r.findings.find(x => x.fingerprint === fp);
    if (Object.values(r.fixes).some(x => x.proven && x.commit === r.commit && x.fingerprints.includes(fp))) proven++;
    else if (f?.fixed_version) upgrade++; else none++;
  }));
  // مصير الإصلاحات المثبتة + عدد محاولات الإثبات
  let fwait = 0, fok = 0, fno = 0;
  all.forEach(r => Object.entries(r.fixes).filter(([, f]) => f.proven && f.commit === r.commit).forEach(([k]) => {
    const d = r.fix_decisions[k]; d === "approved" ? fok++ : d === "rejected" ? fno++ : fwait++;
  }));
  const kpi = (label, n, tone, icon) => `<div class="dv-kpi ${n ? tone : ""}" role="group" aria-label="${label}: ${n}"><i aria-hidden="true">${icon}</i><strong>${n}</strong><span>${label}</span></div>`;
  const card = (title, sub, body, cls = "") => `<section class="qa-card dv-card ${cls}"><h3 class="card-title">${title}</h3>${sub ? `<small class="muted">${sub}</small>` : ""}${body}</section>`;
  return {
    home: `${focusTrack()}<div class="dv-kpis" aria-label="${L("حالة الطلبات الآن", "Requests right now")}">${kpi(L("جاهزة للاعتماد", "Ready to approve"), awaiting, "good", "✓")}${kpi(L("موقوفة", "Blocked"), stopped, "bad", "!")}${kpi(L("إصلاحات بانتظار المطوّر", "Fixes awaiting developer"), fixWait, "wait", "✦")}${kpi(L("فحوصات لم تكتمل", "Incomplete scans"), incomplete, "wait", "◷")}${kpi(L("استثناءات بانتظارك", "Exceptions awaiting you"), st.list.filter(r => group(r) !== "closed").reduce((n, r) => n + asks(r), 0), "wait", "⌘")}</div>${mine()}${lower()}`,
    requests: `<div class="dv-grid-wrap">
    ${panel("", "", requestRows(), L("لا توجد طلبات بعد.", "No requests yet."))}
  </div>`,
    analysis: `<div class="dv-grid-wrap">
    <section class="qa-card dv-card dv-pair"><small class="muted">${L("كل الطلبات المفتوحة", "All open requests")}</small><div class="dv-pair-grid">
      <div><h3 class="card-title">${L("الثغرات حسب الخطورة", "By severity")}</h3><div class="dv-donut-row">${donut([{ n: blocking, tone: "bad", label: L("موقِفة", "Blocking") }, { n: pass, tone: "good", label: L("تمر", "Passing") }])}<ul class="dv-key"><li><i class="bad"></i>${L("موقِفة", "Blocking")} <b>${blocking}</b></li><li><i class="good"></i>${L("تمر", "Passing")} <b>${pass}</b></li><li><i class="wait"></i>${L("استثناءات ممنوحة", "Exceptions granted")} <b>${recs.reduce((n, r) => n + Object.keys(r.exceptions).length, 0)}</b></li></ul></div></div>
      <div><h3 class="card-title">${L("جاهزية إصلاح الثغرات الموقِفة", "Fix readiness")}</h3>${proven + upgrade + none ? `<div class="dv-donut-row">${donut([{ n: proven, tone: "good", label: L("إصلاح مثبت", "Proven fix") }, { n: upgrade + none, tone: "grey", label: L("بدون إصلاح مثبت", "No proven fix") }])}<ul class="dv-key"><li><i class="good"></i>${L("إصلاح مثبت", "Proven fix")} <b>${proven}</b></li><li><i class="grey"></i>${L("بدون إصلاح مثبت", "No proven fix")} <b>${upgrade + none}</b></li></ul></div>` : `<p class="muted">${L("لا توجد ثغرات موقِفة.", "No blocking vulnerabilities.")}</p>`}</div>
    </div>
    <div class="dv-pair-fate"><h3 class="card-title">${L("حالة الإصلاحات", "Fix status")}</h3><div class="dv-pills"><div class="wait"><b>${fwait}</b><span>${L("تنتظر موافقة المطوّر", "Awaiting developer")}</span></div><div class="good"><b>${fok}</b><span>${L("وافق", "Approved")}</span></div><div class="bad"><b>${fno}</b><span>${L("رفض", "Declined")}</span></div></div></div>
    </section>
    ${card(L("الثغرات الموقِفة عبر الأيام", "Blocking vulnerabilities over time"), trendSub(active, recs, delta), scopePick(active) + lineChart(trendSeries(scoped(active), st.trendDays)) + rangePick())}
  </div>`,
    reports: panel("", "", reportRows(), L("لا توجد تقارير بعد.", "No reports yet.")),
    fixes: panel(L("الإصلاحات المقترحة", "Proposed fixes"), L("نجحت في نسخة معزولة. الموافقة عليها للمطوّر.", "Passed in an isolated copy. The developer approves them."), fixRows(true), L("لا توجد إصلاحات مقترحة.", "No proposed fixes.")),
    exceptions: panel(L("ثغرات أمنية متوسطة", "Medium security findings"), L("للثغرات المتوسطة فقط: يطلبها المطوّر، والقرار لك.", "Medium findings only: the developer asks, you decide."), mediumRows(), L("لا توجد ثغرات متوسطة.", "No medium findings.")),
    activity: panel("", "", activityRows(), L("لا توجد أحداث بعد.", "No events yet."))
  };
}

// Home reads like the developer's page: the track of one request on top, then what waits for a decision.
// الرئيسية بترتيب صفحة المطوّر: مسار طلب واحد فوق، وتحت البطاقات اللي ينتظر قرارك.
function focusTrack() {
  const open = st.list.filter(r => group(r) !== "closed");
  const row = open.find(r => r.release_id === "PR-128") || open.find(r => group(r) === "awaiting") || open[0];
  const rec = row && st.recs[row.release_id];
  return rec ? pipeline(rec) : "";
}
const asks = r => Object.values(st.recs[r.release_id]?.exception_requests || {}).filter(x => x.status === "pending").length;
function mine() {
  const rows = st.list.filter(r => group(r) !== "closed" && (group(r) === "awaiting" || asks(r)));
  const items = rows.map(r => `<button type="button" class="sx-task" data-act="open" data-id="${safe(r.release_id)}"><b dir="ltr">${safe(num(r.release_id))}</b><span>${safe(st.recs[r.release_id]?.title || "")}${asks(r) ? `<small class="wait">! ${L("طلب استثناء ينتظر قرارك", "Exception request awaits you")}</small>` : `<small>✓ ${L("جاهز لقرارك", "Ready for your decision")}</small>`}</span></button>`).join("");
  return `<section class="qa-card dv-card sx-mine"><header><h3 class="card-title">${L("مهامي", "My actions")} <span class="sx-count-pill">${rows.length}</span></h3><button type="button" class="sx-all" data-act="page" data-id="requests">${L("عرض الكل", "View all")}</button></header>${items || `<p class="muted">${L("لا يوجد طلب بانتظار قرارك.", "Nothing awaits your decision.")}</p>`}</section>`;
}
// The developer page lists what security rejected, then the proposed fixes; the same two lists from this side.
// صفحة المطوّر تعرض المرفوض ثم الإصلاحات المقترحة، وهنا نفس القائمتين من جهة الأمن.
const reqHead = r => `<bdi dir="ltr">${safe(num(r.release_id))}</bdi> · ${safe(st.recs[r.release_id]?.title || "")}`;
const reqOpen = r => `<button type="button" class="sx-all" data-act="open" data-id="${safe(r.release_id)}">${L("فتح الطلب", "Open request")}</button>`;
const panel = (title, sub, rows, empty) => rows.length || empty ? `<section class="qa-card dv-card">${title ? `<h3 class="card-title">${title}</h3>` : ""}${sub ? `<small class="muted">${sub}</small>` : ""}${rows.join("") || `<p class="muted">${empty}</p>`}</section>` : "";
// Proposed fixes of the requests still open; decided ones only when asked for.
// الإصلاحات المقترحة للطلبات المفتوحة، واللي انبتّ فيها تنعرض في صفحتها بس.
function fixRows(decided) {
  return st.list.filter(r => group(r) !== "closed").flatMap(r => {
    const rec = st.recs[r.release_id];
    return Object.entries(rec?.fixes || {}).filter(([k, f]) => f.proven && f.commit === rec.commit && (decided || !rec.fix_decisions[k])).map(([k, f]) => {
      const d = rec.fix_decisions[k];
      const [tone, text] = d === "approved" ? ["good", L("وافق المطوّر", "Approved by the developer")] : d === "rejected" ? ["bad", L("رفضه المطوّر", "Declined by the developer")] : ["wait", L("بانتظار موافقة المطوّر", "Awaiting the developer")];
      return `<div class="sx-row"><b>${reqHead(r)}</b><small>${f.fingerprints.map(x => safe(rec.findings.find(y => y.fingerprint === x)?.name || x)).join("، ")}</small><small class="${tone}">${text}</small>${reqOpen(r)}</div>`;
    });
  });
}
function mediumRows() {
  return st.list.filter(r => group(r) !== "closed").flatMap(r => {
    const rec = st.recs[r.release_id];
    return (rec?.findings || []).filter(f => f.original_severity === "medium").map(f => {
      const ok = rec.exceptions[f.fingerprint], pending = rec.exception_requests?.[f.fingerprint]?.status === "pending";
      const [tone, text] = ok ? ["good", L("وافقت على الاستثناء", "You approved the exception")] : pending ? ["wait", L("طلب استثناء ينتظر قرارك", "Exception request awaits you")] : ["muted", L("ما طلب المطوّر استثناء", "No exception requested")];
      return `<div class="sx-row"><b dir="ltr">${safe(f.name)}</b><small>${reqHead(r)}</small><small class="${tone}">${text}</small>${reqOpen(r)}</div>`;
    });
  });
}
// The developer page lists what security rejected, then the proposed fixes; the same lists from this side.
// صفحة المطوّر تعرض المرفوض ثم الإصلاحات المقترحة، وهنا نفس القوائم من جهة الأمن.
function lower() {
  const rejected = st.list.filter(r => r.rejected).map(r => `<div class="sx-row"><b>${reqHead(r)}</b><small>${L("السبب: ", "Reason: ")}${safe(st.recs[r.release_id]?.reject_reason || L("لم يُذكر", "Not given"))}</small>${reqOpen(r)}</div>`);
  const parts = panel(L("رفضتها", "Rejected by you"), "", rejected) + panel(L("الإصلاحات المقترحة", "Proposed fixes"), L("نجحت في نسخة معزولة.", "Passed in an isolated copy."), fixRows(false))
    + panel(L("ثغرات أمنية متوسطة", "Medium security findings"), L("المطوّر يطلب الاستثناء، والقرار لك.", "The developer asks for an exception, you decide."), mediumRows());
  return parts ? `<section class="qa-card dv-card sx-group">${parts}</section>` : "";
}
// Requests and tool reports as plain lists, like the developer's pages.
// الطلبات وتقارير الأدوات قوائم مثل صفحات المطوّر.
function requestRows() {
  return st.list.map(r => {
    const [tone, text] = r.approved ? ["good", L("معتمد", "Approved")] : r.rejected ? ["bad", L("مرفوض", "Rejected")] : r.tools_not_run.length ? ["wait", L("الفحص لم يكتمل", "Scan incomplete")] : r.blocking ? ["bad", L("موقوف بسبب ثغرات", "Stopped by vulnerabilities")] : ["wait", L("بانتظار قرارك", "Awaiting your decision")];
    return `<button type="button" class="sx-row sx-link" data-act="open" data-id="${safe(r.release_id)}"><b>${reqHead(r)}</b><small class="${tone}">${text}</small><small>${L(`${r.blocking} موقِفة · ${r.findings - r.blocking} تمر`, `${r.blocking} blocking · ${r.findings - r.blocking} passing`)}</small></button>`;
  });
}
function reportRows() {
  return st.list.flatMap(r => Object.keys(st.recs[r.release_id]?.reports || {}).map(id => {
    const name = TOOLS.find(tool => tool[0] === id)?.[1] || id;
    return `<div class="sx-row sx-file"><span><b><bdi>${safe(name)}</bdi></b><small>${reqHead(r)}</small></span><button type="button" class="sx-dl" data-act="report" data-of="${safe(r.release_id)}" data-id="${safe(id)}" aria-label="${L("تنزيل تقرير", "Download report:")} ${safe(name)}" title="${L("تنزيل التقرير", "Download report")}"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3v10 M6 9l4 4 4-4 M4 17h12"/></svg></button></div>`;
  }));
}
// Every recorded event of every request, newest first. / كل أحداث الطلبات، الأحدث أول.
function activityRows() {
  return st.list.flatMap(r => (st.recs[r.release_id]?.history || []).map(e => ({ r, e })))
    .sort((a, b) => b.e.at.localeCompare(a.e.at)).slice(0, 60)
    .map(({ r, e }) => `<div class="sx-row"><b>${safe(EVENT[e.kind] ? L(...EVENT[e.kind]) : e.kind)}</b><small>${reqHead(r)}</small><small>${safe(who(e.by))} · <bdi dir="ltr">${safe(e.at.slice(0, 16).replace("T", " "))}</bdi>${e.detail ? " · " + safe(e.detail) : ""}</small></div>`);
}

function overview() {
  const rows = st.list.map(r => {
    const rec = st.recs[r.release_id], g = group(r), n = r.blocking;
    const [tone, text] = g === "closed" ? [r.approved ? "good" : "bad", r.approved ? L("تمت الموافقة عليه", "Approved") : L("تم رفضه", "Rejected")]
      : r.tools_not_run.length ? ["wait", L("الفحص غير مكتمل: ", "Scan incomplete: ") + r.tools_not_run.map(safe).join("، ") + L(" لم تعمل", " did not run")]
      : n ? ["bad", L("موقوف: ", "Blocked: ") + vuln(n, "خطيرة")]
      : ["good", L("جاهز للاعتماد", "Ready")];
    const order = g === "closed" ? 3 : n ? 0 : r.tools_not_run.length ? 1 : 2;
    const top = (rec?.findings || []).filter(f => (rec.decision?.blocking || []).includes(f.fingerprint)).map(f => safe(f.name));
    const names = top.length ? top.slice(0, 3).map(n => `<span>${n}</span>`).join("") + (top.length > 3 ? `<span class="muted">+${top.length - 3} ${L("أخرى", "more")}</span>` : "") : "";
    const meta = [(r.findings ? vuln(r.findings) : L("بدون ثغرات", "No vulnerabilities")) + (r.findings ? L(" بالمجموع", " in total") : ""), r.fixes_waiting ? (r.fixes_waiting === 1 ? L("إصلاح مقترح", "1 suggested fix") : r.fixes_waiting === 2 ? L("إصلاحان مقترحان", "2 suggested fixes") : L(r.fixes_waiting + " إصلاحات مقترحة", r.fixes_waiting + " suggested fixes")) : ""].filter(Boolean).join(" · ");
    return { order, g, html: `<button type="button" class="qa-card sx-ov ${tone}" data-act="open" data-id="${safe(r.release_id)}"><div class="sx-ov-top"><b>${safe(num(r.release_id))}</b><span class="pill ${tone}">${text}</span></div>${names ? `<div class="sx-ov-names">${names}</div>` : ""}<small class="muted">${meta} · commit ${short(r.commit)}</small></button>` };
  }).sort((a, b) => a.order - b.order);
  const groups = [["awaiting", L("تنتظر موافقتك", "Awaiting you")], ["open", L("مفتوحة", "Open")], ["closed", L("مغلقة", "Closed")]];
  const count = g => st.list.filter(r => group(r) === g).length;
  const tab = groups.some(([g]) => g === st.tab) ? st.tab : count("awaiting") ? "awaiting" : count("open") ? "open" : "closed";
  const shown = rows.filter(x => x.g === tab).map(x => x.html).join("");
  if (!count(st.ovFilter)) st.ovFilter = tab;
  const pick = `<label class="sx-pick"><span>${L("اختيار الطلب", "Choose a request")}</span><select class="request-pick" data-act="filter">${groups.map(([g, l]) => `<option value="${g}"${st.ovFilter === g ? " selected" : ""}>${l} (${count(g)})</option>`).join("")}</select></label>`;
  st.pickHtml = pick;

  const d = dashboard();
  // As on the developer page, the charts sit under the lists. / مثل صفحة المطوّر: الرسوم تحت القوائم.
  if (st.page === "home") return d.home + `<section class="sx-insights"><h3 class="sx-sec">${L("تحليلات الفحص", "Scan insights")}</h3>${d.analysis}</section>`;
  return d[st.page] ?? d.home;
}
function draw() {
  if (st.view === "overview") {
    const title = st.page === "home" ? L("لوحة متابعة الأمن السيبراني", "Security dashboard") : L(...PAGES.find(p => p[0] === st.page)[1]);
    $("app").innerHTML = header() + sidebar() + `<div class="shell no-side"><main><div class="qa-page"><header class="greet"><h1 class="greet-title">${st.page === "home" ? (sessionStorage.getItem("yaqidhDemo") ? L("مرحبًا سعود", "Welcome, Saud") : L("مرحبًا بك", "Welcome")) : title}</h1></header>${overview()}</div></main></div>`;
    wire();
    return;
  }
  const row = st.rec && st.list.find(r => r.release_id === st.rec.release_id);
  const g = row && group(row);
  const decide = row && st.tab === g && g === "awaiting" ? decisionBlock(st.rec) : row && st.tab === g && g === "open" ? blockedDecision(st.rec) : "";
  const bar = decide.includes("sx-bar") ? decide : "";
  const below = (bar ? "" : decide) + (st.rec ? findings(st.rec) + fixes(st.rec) : "") + tools() + (st.rec ? historyBlock(st.rec) : "");
  $("app").innerHTML = header() + sidebar() + `<div class="shell no-side"><main><div class="qa-page"><button type="button" class="sx-backlink" data-act="overview">${L("→ كل الطلبات", "← All requests")}</button><header class="greet"><h1 class="greet-title">${st.rec ? `<bdi dir="ltr">${safe(num(st.rec.release_id))}</bdi> · ${safe(st.rec.title || "")}` : L("تفاصيل الطلب", "Request details")}</h1></header>
    <div class="qa-app">${rail()}<div class="qa-main">${st.rec ? pipeline(st.rec) : ""}${verdict()}</div></div><div class="qa-below">${below}</div>${bar}</div></main></div>`;
  wire();
}

// Back goes to the previous screen of this dashboard, like the developer page.
// الرجوع للشاشة اللي قبلها، مثل صفحة المطوّر.
const trail = [];
const mark = () => trail.push({ page: st.page, view: st.view, id: st.id });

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

// All sample requests show in the demo; #128 joins them once it reaches security.
// كل الطلبات التجريبية تظهر، وطلب 128 ينضم لها بعد ما يوصل للأمن.
async function storyOnly(list) {
  if (!sessionStorage.getItem("yaqidhDemo")) return list;
  const story = await fetch("/api/demo/story", {cache:"no-store"}).then(r => r.ok ? r.json() : null).catch(() => null);
  return story && story.step < 3 ? list.filter(r => r.release_id !== "PR-128") : list;
}

async function load(keep) {
  try {
    const session = await fetch("/api/session", { cache: "no-store" }).then(r => r.json());
    if (session.role !== "security") { location.replace("/?role=security"); return; }
    st.list = await storyOnly(await api("/security"));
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
    else if (a === "reportpick") el.onchange = () => { st.reportId = el.value; draw(); };
    else if (a === "pick") el.onchange = () => el.value !== "" && openRelease(el.value).catch(e => { st.error = e.message; draw(); });
    else el.onclick = () => ({
      lang: () => { lang = lang === "ar" ? "en" : "ar"; try { localStorage.setItem("yaqidh-language", lang); } catch { /* اختياري */ } applyLang(); draw(); },
      theme: () => { const t = theme() === "dark" ? "light" : "dark"; document.documentElement.dataset.theme = t; try { localStorage.setItem("yaqidh-theme", t); } catch { /* اختياري */ } draw(); },
      back: () => {
        const last = trail.pop();
        if (!last) return location.assign("/");
        st.page = last.page; st.drawer = false; window.scrollTo(0, 0);
        if (last.view === "detail") return openRelease(last.id).catch(e => { st.error = e.message; draw(); });
        if (st.view !== "detail") return draw();
        history.replaceState(null, "", location.pathname + location.search); st.id = ""; load();
      },
      menu: () => { const m = root.querySelector(".acct-menu"); m.hidden = !m.hidden; el.setAttribute("aria-expanded", String(!m.hidden)); },
      out: async () => { await fetch("/api/logout", { method: "POST" }); location.replace("/?role=login"); },
      tab: () => { st.tab = id; draw(); },
      open: () => (mark(), openRelease(id)).catch(e => { st.error = e.message; draw(); }),
      filter: () => { st.ovFilter = el.value; draw(); },
      report: () => {
        const of = el.dataset.of || st.rec?.release_id, text = (el.dataset.of ? st.recs[of] : st.rec)?.reports?.[id]; if (!text) return;
        const url = URL.createObjectURL(new Blob([text], { type: "application/json" })), a = document.createElement("a");
        a.href = url; a.download = `${of}-${id}-report.json`; a.click(); URL.revokeObjectURL(url);
      },
      overview: () => { history.replaceState(null, "", location.pathname + location.search); st.id = ""; st.page = "requests"; load(); },
      drawer: () => { st.drawer = !st.drawer; root.querySelectorAll(".sx-side,.sx-shade").forEach(n => n.classList.toggle("open", st.drawer)); root.querySelector(".sx-menu").setAttribute("aria-expanded", String(st.drawer)); },
      page: () => {
        if (id !== st.page || st.view === "detail") mark();
        st.page = id; st.drawer = false; window.scrollTo(0, 0);
        if (st.view !== "detail") return draw();
        history.replaceState(null, "", location.pathname + location.search); st.id = ""; load();
      },
      approveform: () => { st.form = "approve"; st.error = ""; draw(); },
      rejectform: () => { st.form = "reject"; draw(); },
      excform: () => { st.form = "exc:" + id; draw(); },
      cancel: () => { st.form = ""; draw(); },
      approve: () => act(() => api("/security/" + encodeURIComponent(st.id) + "/approve", {})),
      reject: () => act(async note => { if (!note) throw new Error(L("يجب كتابة سبب الرفض.", "Write a rejection reason.")); await api("/security/" + encodeURIComponent(st.id) + "/reject", { reason: note }); }),
      excrej: () => act(async () => { await api("/security/" + encodeURIComponent(st.id) + "/exception-requests/reject", { fingerprint: id }); }),
      exc: () => act(async () => { await api("/security/" + encodeURIComponent(st.id) + "/exceptions", { fingerprint: id, justification: "" }); }),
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
