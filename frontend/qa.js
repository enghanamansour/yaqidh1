"use strict";
// مساحة فريق الجودة: طلبات الدمج اللي خلص عليها فحص QA، وتصنيف المشاكل، واقتراحات إصلاح الاختبارات، وقرار المراجع.
// تستخدم أدوات لوحة المطوّر نفسها ($ وesc وD وdiffMarkup وfindingMarkup) عشان الشكل والسلوك يكونون واحد.
// الخادم يحسم الصلاحيات: مراجع QA يقرر، والمشرف يعاين للقراءة بس.

const qaDesk = {rows:null, error:"", selected:null, report:null, view:"overview", note:"", busy:false, timer:null, bound:false};
const qaKinds = {app:["bad",["خطأ في التطبيق","App defect"]], test:["warn",["اختبار مكسور","Broken test"]],
  unclear:["accent",["غير واضح، يحتاج مراجعة","Unclear, needs review"]]};
const qaKey = row => row.repository + "#" + row.pull_request;
const qaPath = row => "/qa/reports/" + row.repository + "/" + row.pull_request;

async function qaFetch(path, body) {
  const options = body ? {method:"POST", headers:{"Content-Type":"application/json"}, body:JSON.stringify(body)} : {cache:"no-store"};
  const response = await fetch(path, options);
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 || response.status === 403) throw Error(D("تقارير الجودة لحساب فريق الجودة أو المشرف. حسابات المعاينة ما تشوفها.",
    "QA reports are for the QA team or the admin. Preview accounts cannot see them."));
  if (!response.ok) throw Error(typeof data.detail === "string" ? data.detail : D("تعذّر تنفيذ الطلب","The request failed"));
  return data;
}

function qaTag(tone, text) {
  return '<span class="badge" data-tone="' + tone + '">' + esc(text) + '</span>';
}

// One status per request, from the QA status the security gate reads.
// حالة واحدة لكل طلب، من نفس حالة QA اللي تقرأها بوابة الأمن.
function qaStage(row) {
  if (row.qa.approved_commit) return ["ok", D("وافقت الجودة · دور الأمن","QA approved · security next")];
  if (row.decision === "rejected") return ["bad", D("رفضت الجودة","QA rejected")];
  if (row.qa.passed) return ["accent", D("بانتظار قرارك","Awaiting your decision")];
  if (row.heals) return ["warn", D("إصلاح اختبار بانتظارك","Test fix awaiting you")];
  return ["warn", D("بانتظار إصلاح المطوّر","Waiting for the developer")];
}

function qaFlow() {
  const steps = [["developer", D("المطوّر","Developer"), "</>"], ["qa", D("الجودة","Quality"), "✓"], ["security", D("الأمن","Security"), "◇"]];
  return '<nav class="qa-flow" aria-label="' + esc(D("مسار يقظ","Yaqidh flow")) + '">' + steps.map(([role, name, icon]) =>
    role === "qa" ? '<b aria-current="page"><i>' + icon + '</i>' + esc(name) + '</b>'
      : '<a href="' + loginUrl(role) + '"><i>' + icon + '</i>' + esc(name) + '</a>').join('<span aria-hidden="true">←</span>') + '</nav>';
}

function qaMetrics(rows) {
  const cards = [
    [D("بانتظار قرارك","Awaiting your decision"), "◷", "accent", rows.filter(r => r.qa.passed && !r.decision).length],
    [D("إصلاحات اختبار بانتظارك","Test fixes awaiting you"), "✧", "warn", rows.reduce((n, r) => n + r.heals, 0)],
    [D("بانتظار إصلاح المطوّر","Waiting for the developer"), "!", "warn", rows.filter(r => !r.qa.passed && !r.heals && !r.decision).length],
    [D("وافقت عليها الجودة","Approved by QA"), "✓", "ok", rows.filter(r => r.qa.approved_commit).length],
  ];
  return '<section class="metrics">' + cards.map(([name, icon, tone, n]) =>
    '<div class="metric" data-tone="' + tone + '"><i>' + icon + '</i><strong>' + number(n) + '</strong><span>' + esc(name) + '</span></div>').join("") + '</section>';
}

// The overview answers one question first: what needs the reviewer now, then how the requests stand.
// النظرة العامة تجاوب أول شي: وش يحتاج المراجع الحين، بعدها وين وصلت الطلبات.
function qaOverview(rows) {
  const count = test => rows.filter(test).length;
  const parts = [
    [count(r => r.qa.passed && !r.decision), D("بانتظار قرارك","awaiting your decision")],
    [count(r => !r.qa.passed && r.heals && !r.decision), D("فيها إصلاح اختبار بانتظارك","with a test fix awaiting you")],
    [count(r => !r.qa.passed && !r.heals && !r.decision), D("بانتظار إصلاح المطوّر","waiting for the developer")],
    [count(r => r.qa.approved_commit), D("وصلت فريق الأمن","handed to security")],
  ].filter(([n]) => n).map(([n, text]) => number(n) + " " + text);
  const brief = rows.length ? number(rows.length) + " " + D("طلبات دمج: ","pull requests: ") + parts.join(D("، ",", ")) + "." : D("ما فيه طلبات دمج خلص عليها فحص الجودة.","No pull requests have finished a QA scan.");
  const todo = rows.filter(r => !r.decision && (r.qa.passed || r.heals));
  const action = '<section class="panel qa-todo"><div class="panel-title"><h2>' + esc(D("يحتاج تدخلك","Needs you")) + '</h2><span class="count">' + number(todo.length) +
    '</span></div>' + (todo.map(row => {
      const [tone, text] = qaStage(row);
      return '<button class="request" type="button" data-qa-row="' + esc(qaKey(row)) + '"><span><strong>' + esc(row.branch || row.repository) +
        '</strong><span class="meta"><bdi>#' + esc(row.pull_request) + ' · ' + esc(row.repository) + '</bdi></span></span>' + qaTag(tone, text) + '</button>';
    }).join("") || '<p class="empty">' + esc(D("ما عليك شي الحين.","Nothing needs you right now.")) + '</p>') + '</section>';

  const stages = new Map();
  for (const row of rows) { const [tone, text] = qaStage(row); stages.set(text, [tone, (stages.get(text)?.[1] || 0) + 1]); }
  const stageChart = [...stages].map(([text, [tone, n]]) => '<div data-tone="' + tone + '"><div class="chart-row"><span>' + esc(text) + '</span><strong>' + number(n) +
    '</strong></div><div class="track"><i style="width:' + (100 * n / rows.length) + '%;background:var(--tone)"></i></div></div>').join("");

  const kinds = Object.keys(qaKinds).map(kind => [kind, rows.reduce((n, r) => n + (r.kinds?.[kind] || 0), 0)]).filter(([, n]) => n);
  const total = kinds.reduce((n, [, k]) => n + k, 0);
  let angle = 0;
  const arcs = kinds.map(([kind, n]) => { const start = angle; angle += 100 * n / total; return "var(--" + qaKinds[kind][0] + ") " + start + "% " + angle + "%"; });
  const kindChart = total ? '<div class="gauge" style="background:conic-gradient(' + arcs.join(",") + ')"><b>' + number(total) + '</b></div>' +
    kinds.map(([kind, n]) => '<div class="chart-row qa-kind" data-tone="' + qaKinds[kind][0] + '"><span>' + esc(local(qaKinds[kind][1])) + '</span><strong>' + number(n) + '</strong></div>').join("")
    : '<p class="empty">' + esc(D("ما فيه مشاكل.","No findings.")) + '</p>';

  const decisions = [[D("وافقت","Approved"), "ok", count(r => r.decision === "approved")], [D("رفضت","Rejected"), "bad", count(r => r.decision === "rejected")],
    [D("بدون قرار","No decision"), "accent", count(r => !r.decision)]];
  const peak = Math.max(1, ...decisions.map(([, , n]) => n));
  const decisionChart = '<ol class="trial-bars">' + decisions.map(([name, tone, n]) => '<li data-tone="' + tone + '"><div class="trial-column"><strong>' + number(n) +
    '</strong><i aria-hidden="true" style="height:' + (100 * n / peak) + '%"></i></div><span>' + esc(name) + '</span></li>').join("") + '</ol>';

  const panel = (title, body) => '<div class="panel chart-panel"><h3>' + esc(title) + '</h3>' + body + '</div>';
  return '<p class="panel qa-brief">' + esc(brief) + '</p>' + qaMetrics(rows) + action + '<section class="analytics"><div class="section-title"><h2>' +
    esc(D("تحليلات الجودة","QA analytics")) + '</h2></div><div class="charts">' +
    panel(D("وين وصلت الطلبات","Where requests stand"), stageChart || '<p class="empty">' + esc(D("ما فيه طلبات.","No requests.")) + '</p>') +
    panel(D("سبب الفشل","Why checks failed"), kindChart) + panel(D("قرارات الجودة","QA decisions"), decisionChart) + '</div></section>';
}

function qaList(rows) {
  return '<section class="panel list-panel"><div class="panel-title"><h2>' + esc(D("طلبات الدمج","Pull requests")) + '</h2><span class="count">' +
    number(rows.length) + '</span></div><div class="qa-requests">' + (rows.map(row => {
      const [tone, text] = qaStage(row);
      return '<button class="request" type="button" data-qa-row="' + esc(qaKey(row)) + '" aria-pressed="' + (qaKey(row) === qaDesk.selected) +
        '"><span><strong>' + esc(row.branch || row.repository) + '</strong><span class="meta"><bdi>#' + esc(row.pull_request) + ' · ' +
        esc(row.repository) + ' · <code>' + esc(row.revision.slice(0, 7)) + '</code></bdi></span></span>' + qaTag(tone, text) + '</button>';
    }).join("") || '<p class="empty">' + esc(D("ما فيه طلبات خلص عليها فحص الجودة.","No pull requests have finished a QA scan.")) + '</p>') + '</div></section>';
}

function qaFinding(f, index) {
  const [tone, label] = qaKinds[f.kind] || qaKinds.unclear;
  return '<div class="qa-finding">' + qaTag(tone, local(label)) + findingMarkup({description:f.description, file_path:f.file,
    line_number:f.line, expected:f.expected, actual:f.actual}, index) + '</div>';
}

function qaHeal(heal, canDecide) {
  const change = Object.entries(heal.selectors).map(([from, to]) => '<code dir="ltr">' + esc(from) + '</code> ← <code dir="ltr">' + esc(to) + '</code>').join("<br>");
  const by = heal.chosen_by === "llm" ? D("اختاره النموذج من البدائل","Chosen by the model") : D("بديل واحد في الصفحة","Single candidate on the page");
  return '<div class="fix qa-heal"><div class="finding-head"><div><h3>' + esc(D("إصلاح اختبار مقترح","Proposed test fix")) + '</h3><span class="verified-note">✓ ' +
    esc(D("ثبت إنه يشتغل الحين ويفشل لو انكسر السلوك","Proven: passes now, fails if the behaviour breaks")) + '</span></div></div>' +
    '<p>' + change + '</p><dl class="report-facts"><div><dt>' + esc(D("الفحوصات","Checks")) + '</dt><dd>' + esc(heal.checks.join("، ")) +
    '</dd></div><div><dt>' + esc(D("بعد الإصلاح","After the fix")) + '</dt><dd>' + esc(heal.after) + '</dd></div><div><dt>' +
    esc(D("المصدر","Source")) + '</dt><dd>' + esc(by) + '</dd></div></dl>' + diffMarkup(heal.diff) +
    (canDecide ? '<div class="dev-choice"><button class="control" data-qa-heal="approved" data-fingerprint="' + esc(heal.fingerprint) + '">' +
      esc(D("اعتماد الإصلاح","Approve the fix")) + '</button><button class="control" data-qa-heal="rejected" data-fingerprint="' + esc(heal.fingerprint) + '">' +
      esc(D("رفض","Reject")) + '</button><span>' + esc(D("الاعتماد يطبّق المحدِّد الجديد على كل فحص جاي.","Approval applies the new selector to every later scan.")) + '</span></div>' : "") + '</div>';
}

function qaRecheck(report) {
  const check = report.recheck;
  if (!check) return "";
  const text = {running:D("إعادة الفحص شغالة…","Recheck in progress…"), passed:D("نجحت إعادة الفحص بالإصلاحات المعتمدة","The recheck with approved fixes passed"),
    failed:D("إعادة الفحص لقت مشاكل باقية","The recheck still finds problems"), error:D("تعذّرت إعادة الفحص","The recheck could not run")}[check.status];
  const tone = {running:"accent", passed:"ok", failed:"warn", error:"bad"}[check.status];
  return '<section class="progress" data-tone="' + tone + '"><div class="report-section-heading"><h3>' + esc(D("إعادة الفحص","Recheck")) + '</h3>' +
    qaTag(tone, text) + '</div>' + check.details.map(d => '<p>' + esc(d) + '</p>').join("") +
    check.findings.map((f, i) => qaFinding(f, "r" + i)).join("") + '</section>';
}

function qaDecision(report, canDecide) {
  if (report.decision) {
    const ok = report.decision.decision === "approved";
    return '<section class="progress" data-tone="' + (ok ? "ok" : "bad") + '"><div class="report-section-heading"><h3>' + esc(D("قرار الجودة","QA decision")) +
      '</h3>' + qaTag(ok ? "ok" : "bad", ok ? D("وافقت","Approved") : D("رفضت","Rejected")) + '</div><p>' + esc(report.decision.by) + ' · ' +
      esc(formatDate(report.decision.at, {month:"short", day:"numeric", hour:"numeric", minute:"2-digit"})) + '</p>' +
      (report.decision.reason ? '<p>' + esc(report.decision.reason) + '</p>' : "") + '</section>';
  }
  if (!canDecide) return "";
  const recheck = report.heals.length === 0 && !report.qa.passed && report.recheck?.status !== "running";
  return '<section class="progress qa-decide"><div class="report-section-heading"><h3>' + esc(D("قرارك على هذي النسخة","Your decision on this revision")) + '</h3></div>' +
    '<textarea id="qa-reason" maxlength="500" rows="2" placeholder="' + esc(D("سبب الرفض (مطلوب للرفض)","Reason (required to reject)")) + '"></textarea>' +
    '<div class="dev-choice"><button class="control" data-qa-decide="approved"' + (report.qa.passed ? "" : " disabled") + '>' + esc(D("موافقة","Approve")) + '</button>' +
    '<button class="control" data-qa-decide="rejected">' + esc(D("رفض","Reject")) + '</button>' +
    (recheck ? '<button class="control" data-qa-recheck>' + esc(D("إعادة الفحص بالإصلاحات المعتمدة","Recheck with approved fixes")) + '</button>' : "") +
    '<span>' + esc(report.qa.passed ? D("الموافقة تنقل النسخة لفريق الأمن.","Approval hands the revision to security.")
      : D("الموافقة تحتاج فحص ناجح على هذي النسخة.","Approval needs a passing scan on this revision.")) + '</span></div></section>';
}

function qaDetail(canDecide) {
  const report = qaDesk.report;
  if (!report) return '<p class="empty">' + esc(qaDesk.selected ? D("جارٍ تحميل التقرير…","Loading the report…") : D("اختر طلب دمج لعرض تقريره.","Select a pull request to view its report.")) + '</p>';
  const row = qaDesk.rows.find(r => qaKey(r) === qaDesk.selected) || {};
  const [tone, text] = qaStage({...row, qa:report.qa, decision:report.decision?.decision || "", heals:report.heals.length});
  return '<div class="detail-head"><div><span class="meta"><bdi>#' + esc(report.pull_request) + ' · ' + esc(report.repository) + '</bdi></span><h2>' +
    esc(row.branch || report.repository) + '</h2></div><code dir="ltr">' + esc(report.revision.slice(0, 12)) + '</code></div><div class="detail-content">' +
    '<section class="progress" data-tone="' + tone + '"><div class="report-section-heading"><h3>' + esc(D("خلاصة الجودة","QA summary")) + '</h3>' + qaTag(tone, text) +
    '</div><dl class="report-facts"><div><dt>' + esc(D("فحص المطوّر","Developer scan")) + '</dt><dd>' + esc(t(report.developer_status)) + '</dd></div><div><dt>' +
    esc(D("حالة البوابة","Gate status")) + '</dt><dd>' + esc(report.qa.approved_commit ? D("جاهزة للأمن","Ready for security") : report.qa.passed ? D("نجح الفحص","Scan passed") : D("لم ينجح بعد","Not passing yet")) +
    '</dd></div></dl>' + (qaDesk.note ? '<p role="status" class="qa-note">' + esc(qaDesk.note) + '</p>' : "") + '</section>' +
    report.heals.map(heal => qaHeal(heal, canDecide)).join("") + qaRecheck(report) + qaDecision(report, canDecide) +
    (report.findings.length ? '<section class="report-findings"><div class="report-section-heading"><h3>' + esc(D("المشاكل وتصنيفها","Findings and their class")) +
      '</h3><span class="count">' + number(report.findings.length) + '</span></div>' + report.findings.map(qaFinding).join("") + '</section>' : "") +
    (report.details.length ? '<details class="timeline"><summary>' + esc(D("تفاصيل الفحص","Scan details")) + ' <span class="count">' + number(report.details.length) +
      '</span></summary><ol>' + report.details.map(d => '<li>' + esc(d) + '</li>').join("") + '</ol></details>' : "") + '</div>';
}

function qaHeals(heals, canDecide) {
  const items = Object.values(heals);
  return '<section class="panel qa-approved"><div class="panel-title"><h2>' + esc(D("إصلاحات الاختبارات المعتمدة","Approved test fixes")) + '</h2><span class="count">' +
    number(items.length) + '</span></div>' + (items.map(h => '<article class="finding"><p><code dir="ltr">' + esc(h.old) + '</code> ← <code dir="ltr">' + esc(h.new) +
      '</code></p><span class="meta"><bdi>' + esc(h.by) + ' · ' + esc(h.repository) + ' #' + esc(h.pull_request) + ' · ' + esc(h.commit.slice(0, 7)) + '</bdi></span>' +
      diffMarkup(h.diff || "") + (canDecide ? '<div class="dev-choice"><button class="control" data-qa-revoke="' + esc(h.old) + '">' + esc(D("إلغاء الاعتماد","Revoke")) +
      '</button><span>' + esc(D("الفحوصات الجاية ترجع للمحدِّد اللي في الكود.","Later scans go back to the selector in the code.")) + '</span></div>' : "") + '</article>').join("") ||
      '<p class="empty">' + esc(D("ما فيه إصلاحات معتمدة.","No approved fixes yet.")) + '</p>') + '</section>';
}

function drawQa() {
  const canDecide = sessionRole === "qa";
  if (!qaDesk.bound) qaBind();
  if (qaDesk.rows === null && !qaDesk.error) qaLoad();
  const nav = [["overview", "M4 4h6v6H4zM14 4h6v6h-6zM4 14h6v6H4zM14 14h6v6h-6z", D("نظرة عامة","Overview")], ["requests", "M6 6v12M4 4a2 2 0 1 0 4 0 2 2 0 1 0-4 0M4 20a2 2 0 1 0 4 0 2 2 0 1 0-4 0M18 20V9q0-5-5-5m3-3-3 3 3 3", D("طلبات الدمج","Pull requests")],
    ["heals", "M12 2Q12 12 2 12Q12 12 12 22Q12 12 22 12Q12 12 12 2M20 2v5M17 4h6", D("الإصلاحات المعتمدة","Approved fixes")]];
  const rows = qaDesk.rows || [];
  const body = qaDesk.error ? '<p class="empty">' + esc(qaDesk.error) + ' <button class="control" data-qa-retry>' + esc(D("إعادة التحميل","Retry")) + '</button></p>'
    : qaDesk.rows === null ? '<p class="empty">' + esc(D("جارٍ تحميل الطلبات…","Loading pull requests…")) + '</p>'
    : qaDesk.view === "heals" ? qaHeals(qaDesk.heals || {}, canDecide)
    : qaDesk.view === "overview" ? qaOverview(rows)
    : '<div class="workspace qa-workspace">' + qaList(rows) + '<section class="panel details">' + qaDetail(canDecide) + '</section></div>';
  $("portal").innerHTML = '<div class="qa-desk"><aside class="qa-nav"><span>✓ ' + esc(D("مساحة الجودة","Quality")) + '</span>' + nav.map(([id, path, name]) =>
    '<button data-qa-view="' + id + '" aria-pressed="' + (id === qaDesk.view) + '"><svg viewBox="0 0 24 24"><path d="' + path + '"/></svg><span>' + esc(name) +
    '</span></button>').join("") + '</aside><div class="qa-body"><div class="qa-top"><h1>' + esc(D("فريق الجودة","Quality assurance")) + '</h1>' +
    (canDecide ? "" : '<span class="demo">' + esc(D("معاينة المشرف للقراءة فقط","Admin preview, read only")) + '</span>') +
    '<button class="control" data-qa-refresh>' + esc(D("تحديث","Refresh")) + '</button></div>' + qaFlow() + body + '</div></div>';
}

async function qaLoad() {
  try {
    [qaDesk.rows, qaDesk.heals] = await Promise.all([qaFetch("/qa/reports"), qaFetch("/qa/heals")]);
    qaDesk.error = "";
    if (!qaDesk.rows.some(r => qaKey(r) === qaDesk.selected)) qaDesk.selected = qaDesk.rows[0] ? qaKey(qaDesk.rows[0]) : null;
    if (qaDesk.selected) await qaOpen(qaDesk.selected, true);
  } catch (error) {
    qaDesk.error = error.message;
  }
  drawQa();
}

async function qaOpen(key, quiet) {
  qaDesk.selected = key;
  qaDesk.report = null;
  if (!quiet) drawQa();
  const row = qaDesk.rows.find(r => qaKey(r) === key);
  try {
    qaDesk.report = await qaFetch(qaPath(row));
  } catch (error) {
    qaDesk.note = error.message;
  }
  clearTimeout(qaDesk.timer);
  if (qaDesk.report?.recheck?.status === "running") qaDesk.timer = setTimeout(() => { qaDesk.note = ""; qaLoad(); }, 4000);
  if (!quiet) drawQa();
}

// Every action posts the revision on screen: the server refuses it if the PR moved on.
// كل إجراء يرسل النسخة المعروضة، والخادم يرفضه لو الطلب تغيّر.
async function qaAct(path, body, done) {
  if (qaDesk.busy) return;
  qaDesk.busy = true;
  try {
    await qaFetch(path, body);
    qaDesk.note = done;
  } catch (error) {
    qaDesk.note = error.message;
  }
  qaDesk.busy = false;
  await qaLoad();
}

function qaBind() {
  qaDesk.bound = true;
  $("portal").addEventListener("click", event => {
    const b = event.target.closest("button");
    if (!b || page !== "qa") return;
    const d = b.dataset, report = qaDesk.report, row = report && qaDesk.rows.find(r => qaKey(r) === qaDesk.selected);
    if (d.qaView) { qaDesk.view = d.qaView; drawQa(); }
    if (d.qaRow) { qaDesk.note = ""; qaDesk.view = "requests"; qaOpen(d.qaRow); }
    if (d.qaRefresh !== undefined || d.qaRetry !== undefined) { qaDesk.rows = null; qaDesk.error = ""; drawQa(); }
    if (d.qaDecide && row) qaAct(qaPath(row) + "/decision", {revision:report.revision, decision:d.qaDecide, reason:$("qa-reason")?.value || ""},
      d.qaDecide === "approved" ? D("تم تسجيل الموافقة. النسخة عند فريق الأمن الحين.","Approval recorded. The revision is with security now.") : D("تم تسجيل الرفض.","Rejection recorded."));
    if (d.qaHeal && row) qaAct(qaPath(row) + "/heals/decision", {revision:report.revision, fingerprint:d.fingerprint, decision:d.qaHeal},
      d.qaHeal === "approved" ? D("اعتمدت الإصلاح. أعيدي الفحص عشان تشوفين النتيجة الجديدة.","Fix approved. Run a recheck to see the new result.") : D("تم رفض الإصلاح.","Fix rejected."));
    if (d.qaRecheck !== undefined && row) qaAct(qaPath(row) + "/recheck", {revision:report.revision}, D("بدأت إعادة الفحص…","Recheck started…"));
    if (d.qaRevoke) qaAct("/qa/heals/revoke", {selector:d.qaRevoke}, D("انلغى اعتماد الإصلاح.","Fix revoked."));
  });
}
