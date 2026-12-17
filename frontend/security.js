"use strict";
// لوحة الأمن: تقرأ من مسارات /security في السيرفر. كل نص قادم من السيرفر يمر عبر esc() قبل ما ينعرض.
// الدور والصلاحيات يقررها السيرفر من الجلسة؛ الأزرار هنا للتسهيل فقط.

const $ = id => document.getElementById(id);
const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;" })[c]);
const short = c => esc((c || "").slice(0, 8));
const st = { list: [], id: "", rec: null, gate: null, error: "", busy: false, form: "" };

const GATE = {
  scanning: ["جاري الفحص", "accent"], waiting: ["بانتظار موافقة", "warn"],
  rejected: ["مرفوض", "bad"], ready: ["جاهز للإطلاق", "ok"],
};
const WAITING = { developer: "المطوّر", qa: "فريق الجودة", security: "مراجع الأمن" };
const EVENT = { scan: "فحص", exception: "استثناء", fix_proposed: "اقتراح إصلاح", fix_decision: "قرار على إصلاح", approval: "موافقة", rejection: "رفض", new_commit: "commit جديد" };

function theme(next) {
  const t = next || localStorage.getItem("yaqidh-theme") || "dark";
  document.documentElement.dataset.theme = t;
  $("logo").src = "yaqidh-round-loop-" + t + ".png";
  $("theme").textContent = t === "dark" ? "☀" : "☾";
  try { localStorage.setItem("yaqidh-theme", t); } catch { /* التخزين اختياري */ }
}
theme();
$("theme").onclick = () => theme(document.documentElement.dataset.theme === "dark" ? "light" : "dark");
$("refresh").onclick = () => load(st.id);
$("signout").onclick = async e => {
  e.preventDefault();
  await fetch("/api/logout", { method: "POST" });
  location.replace("/?role=login");
};

async function api(path, body) {
  const res = await fetch(path, body === undefined ? { cache: "no-store" } : {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  if (!res.ok) {
    let msg = "تعذّر تنفيذ الطلب (" + res.status + ")";
    try { const j = await res.json(); if (typeof j.detail === "string") msg = j.detail; } catch { /* رد غير JSON */ }
    throw new Error(msg);
  }
  return res.status === 204 ? null : res.json();
}

async function load(keep) {
  $("load").hidden = false; $("load").textContent = "جاري التحميل…";
  try {
    const session = await fetch("/api/session", { cache: "no-store" }).then(r => r.json());
    if (session.role !== "security") { location.replace("/?role=security"); return; }
    st.list = await api("/security");
    st.id = keep && st.list.some(r => r.release_id === keep) ? keep : (location.hash.slice(1) || st.list[0]?.release_id || "");
    if (!st.list.some(r => r.release_id === st.id)) st.id = st.list[0]?.release_id || "";
    await openRelease(st.id, false);
    $("load").hidden = true; $("app").hidden = false;
  } catch (e) {
    $("load").textContent = e.message;
  }
}

async function openRelease(id, draw = true) {
  st.id = id; st.error = ""; st.form = "";
  st.rec = st.gate = null;
  if (id) {
    st.rec = await api("/security/" + encodeURIComponent(id));
    // QA غير موصول: نرسل حالة فاضية، فالبوابة تقول بصراحة إنها تنتظر فحص الجودة.
    st.gate = await api("/security/" + encodeURIComponent(id) + "/gate", { head_commit: st.rec.commit, qa: {} });
    history.replaceState(null, "", "#" + encodeURIComponent(id));
  }
  render();
  if (draw) $("details").focus({ preventScroll: true });
}

function render() { metrics(); releases(); details(); }

function metrics() {
  const sum = k => st.list.reduce((n, r) => n + k(r), 0);
  const items = [
    ["!", "ثغرات موقِفة", sum(r => r.blocking), "bad"],
    ["✓", "ثغرات تمر", sum(r => r.findings - r.blocking), "ok"],
    ["⇄", "إصلاحات تنتظر قرار المطوّر", sum(r => r.fixes_waiting), "warn"],
    ["▤", "عدد الطلبات", st.list.length, "accent"],
  ];
  $("metrics").innerHTML = items.map(([i, label, n, tone]) =>
    `<div class="metric" data-tone="${tone}"><i aria-hidden="true">${i}</i><strong>${n}</strong><span>${label}</span></div>`).join("");
}

function releases() {
  $("count").textContent = st.list.length;
  $("releases").innerHTML = st.list.length ? st.list.map(r => {
    const tone = r.tools_not_run.length || r.rejected ? "bad" : r.approved ? "ok" : r.decision === "fail" ? "bad" : r.decision === "pass" ? "warn" : "accent";
    const label = r.tools_not_run.length ? "أداة ما اشتغلت" : r.approved ? "موافق عليه" : r.rejected ? "مرفوض" : r.decision === "fail" ? r.blocking + " توقف الإطلاق" : r.decision === "pass" ? "بانتظار موافقتك" : "لم يُفحص";
    return `<button class="request" data-id="${esc(r.release_id)}" aria-pressed="${r.release_id === st.id}">
      <span><strong>${esc(r.release_id)}</strong><span class="meta">commit ${short(r.commit)} · ${r.findings} ثغرة</span></span>
      <span class="badge" data-tone="${tone}">● ${esc(label)}</span></button>`;
  }).join("") : `<p class="s-empty">ما فيه طلبات مفحوصة بعد. الفحص يبدأ من مرحلة المطوّر.</p>`;
  $("releases").querySelectorAll("[data-id]").forEach(b => b.onclick = () => openRelease(b.dataset.id).catch(e => { st.error = e.message; render(); }));
}

function checklist(rec, gate) {
  const blocking = rec.decision?.blocking?.length || 0;
  const rows = [
    [!rec.tools_not_run.length && !!rec.scanned_commit, rec.tools_not_run.length, "الأدوات اشتغلت كلها" + (rec.tools_not_run.length ? " (ما اشتغل: " + rec.tools_not_run.map(esc).join("، ") + ")" : "")],
    [rec.decision?.result === "pass", rec.decision?.result === "fail", blocking ? `فيه ${blocking} ثغرة موقِفة` : "لا توجد ثغرات موقِفة"],
    [!Object.keys(rec.fixes).some(k => rec.fixes[k].proven && !rec.fix_decisions[k]), false, "قرار المطوّر على الإصلاح المقترح"],
    [rec.approved_commit === rec.commit && !!rec.commit, rec.rejected_commit === rec.commit && !!rec.commit, "قرار مراجع الأمن (أنتِ)"],
  ];
  return `<ul class="checks">${rows.map(([ok, bad, t]) => `<li class="${bad ? "fail" : ok ? "done" : ""}">${t}</li>`).join("")}</ul>`;
}

function details() {
  const box = $("details");
  const rec = st.rec;
  if (!rec) { box.innerHTML = `<p class="s-empty">اختاري طلباً من القائمة.</p>`; return; }
  let [label, tone] = GATE[st.gate.state] || [st.gate.state, "accent"];
  // فحص الجودة غير موصول بالنظام بعد، فنقولها بصراحة بدل «جاري الفحص».
  if (st.gate.reasons.some(r => r.includes("الجودة"))) { label = "بانتظار فحص الجودة"; tone = "warn"; }
  const waiting = st.gate.waiting_on ? " · بانتظار " + (WAITING[st.gate.waiting_on] || esc(st.gate.waiting_on)) : "";
  box.innerHTML = `
    <div class="banner" data-tone="${tone}"><strong>${esc(label)}</strong><span>${st.gate.reasons.map(esc).join(" · ")}${waiting}</span>
      <span>${esc(rec.release_id)} · commit <bdi class="mono">${short(rec.commit)}</bdi></span></div>
    <div class="sec-block"><h3>شروط الإطلاق</h3>${checklist(rec, st.gate)}</div>
    ${findingsBlock(rec)}${fixesBlock(rec)}${decisionBlock(rec)}${toolsBlock(rec)}${historyBlock(rec)}
    ${st.error ? `<div class="sec-block"><p class="err" role="alert">${esc(st.error)}</p></div>` : ""}`;
  wire();
}

function findingsBlock(rec) {
  const blocking = new Set(rec.decision?.blocking || []);
  const items = [...rec.findings].sort((a, b) => blocking.has(b.fingerprint) - blocking.has(a.fingerprint));
  const body = items.map(f => {
    const stop = blocking.has(f.fingerprint), exc = rec.exceptions[f.fingerprint];
    const safeLink = /^https:\/\//.test(f.link || "") ? `<a href="${esc(f.link)}" target="_blank" rel="noopener noreferrer">${esc(f.link)}</a>` : "";
    return `<details class="s-finding"><summary>
        <span><strong>${esc(f.name)}</strong><span class="meta">${esc(f.tool)} · ${esc(f.file)}${f.line ? ":" + f.line : ""}</span></span>
        <span>${exc ? `<span class="tag" data-tone="warn">استثناء</span> ` : ""}<span class="tag" data-tone="${stop ? "bad" : "ok"}">${f.severity === "high" ? "high" : "low"}${stop ? " · يوقف" : " · يمر"}</span></span></summary>
      <div class="body"><p>${esc(f.description)}</p>
        <dl class="kv">
          ${f.package ? `<dt>الحزمة</dt><dd>${esc(f.package)} ${esc(f.installed_version)}${f.fixed_version ? " ← " + esc(f.fixed_version) : ""}</dd>` : ""}
          ${f.cwe ? `<dt>CWE</dt><dd>${esc(f.cwe)}</dd>` : ""}
          <dt>مستوى الأداة</dt><dd>${esc(f.original_severity)}${f.tool_confidence ? " · ثقة " + esc(f.tool_confidence) : ""}</dd>
          ${safeLink ? `<dt>رابط</dt><dd>${safeLink}</dd>` : ""}
          ${exc ? `<dt>الاستثناء</dt><dd>${esc(exc.justification)} (وافق: ${esc(exc.approved_by)})</dd>` : ""}
          <dt>البصمة</dt><dd class="mono">${esc(f.fingerprint.slice(0, 16))}</dd></dl>
        <details><summary>تقرير الأداة الكامل</summary><pre class="raw">${esc(JSON.stringify(f.raw_report, null, 2))}</pre></details>
        ${stop && !exc ? exceptionForm(f.fingerprint) : ""}</div></details>`;
  }).join("");
  return `<div class="sec-block"><h3>الثغرات (${rec.findings.length})</h3>${body || `<p class="s-empty">لا توجد ثغرات.</p>`}</div>`;
}

function exceptionForm(fp) {
  if (st.form !== "exc:" + fp) return `<div class="actions"><button class="btn" data-open="exc:${esc(fp)}">طلب استثناء…</button></div>`;
  return `<div><textarea id="note" data-share-edit="exception-reason" placeholder="مبرر الاستثناء (إلزامي)"></textarea>
    <div class="actions"><button class="btn primary" data-exc="${esc(fp)}">تأكيد الاستثناء</button><button class="btn" data-open="">إلغاء</button></div>
    <small class="meta">السياسة تقرر هل الثغرة تقبل استثناء. السيرفر يرفض لو ما تقبل.</small></div>`;
}

function diffHtml(diff) {
  return diff.split("\n").map(l => {
    const cls = l.startsWith("+") && !l.startsWith("+++") ? "add" : l.startsWith("-") && !l.startsWith("---") ? "del" : l.startsWith("@@") ? "s-hunk" : "";
    return `<span class="${cls}">${esc(l)}</span>`;
  }).join("\n");
}

function fixesBlock(rec) {
  const entries = Object.entries(rec.fixes);
  if (!entries.length) return `<div class="sec-block"><h3>الإصلاح المقترح</h3><p class="s-empty" style="padding:0">ما فيه إصلاح مقترح. يبدأ من مرحلة المطوّر.</p></div>`;
  return `<div class="sec-block"><h3>الإصلاح المقترح</h3>${entries.map(([id, fx]) => {
    const dec = rec.fix_decisions[id], stale = fx.commit !== rec.commit;
    const state = stale ? ["قديم: الكود تغيّر", "bad"] : fx.proven ? ["ثبت في Docker", "ok"] : ["ما ثبت", "bad"];
    const who = dec ? (dec === "approved" ? "وافق المطوّر" : "رفض المطوّر") : fx.proven && !stale ? "بانتظار قرار المطوّر" : "";
    return `<div class="s-finding" style="padding:12px 14px">
      <div class="actions" style="justify-content:space-between"><span class="tag" data-tone="${state[1]}">${state[0]}</span><span class="meta">${fx.attempts.length} محاولة · ${esc(who)}</span></div>
      ${fx.explanation ? `<p style="margin:8px 0">${esc(fx.explanation)}</p>` : ""}
      ${fx.note ? `<p class="meta">${esc(fx.note)}</p>` : ""}
      ${fx.proven && fx.diff ? `<pre class="s-diff mono">${diffHtml(fx.diff)}</pre>` : ""}
      <ul class="attempts" style="margin-top:8px">${fx.attempts.map(a => `<li>المحاولة ${a.number}: <span class="badge" data-tone="${a.ok ? "ok" : "bad"}">${a.ok ? "نجحت" : "فشلت"}</span>${a.failures.length ? " · " + a.failures.map(esc).join(" · ") : ""}</li>`).join("")}</ul></div>`;
  }).join("")}</div>`;
}

function decisionBlock(rec) {
  const done = rec.approved_commit === rec.commit || rec.rejected_commit === rec.commit;
  if (done) {
    const ok = rec.approved_commit === rec.commit;
    return `<div class="sec-block"><h3>قرارك</h3><p><span class="badge" data-tone="${ok ? "ok" : "bad"}">● ${ok ? "وافقتِ على هذا الـcommit" : "رفضتِ هذا الـcommit"}</span>${ok ? "" : "<br><span class='meta'>" + esc(rec.reject_reason) + "</span>"}</p></div>`;
  }
  const reject = st.form === "reject" ? `<textarea id="note" data-share-edit="reject-reason" placeholder="سبب الرفض (إلزامي)"></textarea>
      <div class="actions"><button class="btn danger" data-do="reject">تأكيد الرفض</button><button class="btn" data-open="">إلغاء</button></div>` : "";
  return `<div class="sec-block"><h3>قرارك</h3>
    <p class="meta" style="margin-bottom:10px">القرار يُسجَّل باسمك وبهذا الـcommit بالذات. أي commit جديد يلغيه.</p>
    <div class="actions"><button class="btn primary" data-do="approve" ${st.busy ? "disabled" : ""}>موافقة</button><button class="btn danger" data-open="reject">رفض مع سبب…</button></div>${reject}</div>`;
}

function toolsBlock(rec) {
  const v = Object.entries(rec.versions);
  const missing = rec.tools_not_run.length ? `<p class="err">ما اشتغل: ${rec.tools_not_run.map(esc).join("، ")}. النتيجة غير كاملة، و«٠ ثغرات» هنا لا تعني أمان.</p>` : "";
  return `<div class="sec-block"><h3>حالة الأدوات</h3>${missing}
    <dl class="kv">${v.map(([k, val]) => `<dt>${esc(k)}</dt><dd class="mono">${esc(val)}</dd>`).join("") || "<dt>—</dt><dd>لا توجد بيانات</dd>"}
    ${rec.components.length ? `<dt>مكوّنات</dt><dd>${rec.components.map(esc).join("، ")}</dd>` : ""}</dl></div>`;
}

function historyBlock(rec) {
  const rows = [...rec.history].reverse().slice(0, 30).map(e =>
    `<li><b>${esc(EVENT[e.kind] || e.kind)}</b> · ${esc(e.by)} · <bdi>${esc(e.at.slice(0, 16).replace("T", " "))}</bdi>${e.detail ? " · " + esc(e.detail) : ""}</li>`).join("");
  return `<div class="sec-block"><details><summary><h3 style="display:inline">سجل الأحداث (${rec.history.length})</h3></summary><ul class="hist" style="margin-top:10px">${rows}</ul></details></div>`;
}

function wire() {
  const box = $("details");
  box.querySelectorAll("[data-open]").forEach(b => b.onclick = () => { st.form = b.dataset.open; st.error = ""; details(); });
  const act = async fn => {
    const note = ($("note")?.value || "").trim();
    st.error = "";
    try { await fn(note); await load(st.id); } catch (e) { st.error = e.message; details(); }
  };
  box.querySelectorAll("[data-exc]").forEach(b => b.onclick = () => act(async note => {
    if (!note) throw new Error("اكتبي مبرر الاستثناء أول.");
    await api("/security/" + encodeURIComponent(st.id) + "/exceptions", { fingerprint: b.dataset.exc, justification: note });
  }));
  box.querySelectorAll("[data-do]").forEach(b => b.onclick = () => act(async note => {
    if (b.dataset.do === "reject") {
      if (!note) throw new Error("اكتبي سبب الرفض أول.");
      await api("/security/" + encodeURIComponent(st.id) + "/reject", { reason: note });
    } else {
      await api("/security/" + encodeURIComponent(st.id) + "/approve", {});
    }
  }));
}

window.addEventListener("pageshow", e => { if (e.persisted) location.reload(); });
load();
