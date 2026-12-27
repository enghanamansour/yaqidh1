"use strict";
// بيانات تجريبية للوحة الجودة: نفس طلبات لوحة المطوّر (developer-data.js) بشكل ردود مسارات /qa، عشان ما تختلف اللوحات.
// كل نص [عربي, إنجليزي]، وsafe() في qa.js يعرضه بلغة الصفحة. القرارات تبقى في المتصفح، إلا طلب القصة فيمشّيها.
const QA_DEMO = (() => {
  const ME = ["مراجع الجودة", "QA reviewer"], story = { repository: "demo/maktabati", pull_request: 128 };
  let recs = [], labels = {};
  const decided = {}, RETURNED = "yaqidh-qa-returned";

  // رفض طلب القصة يرجّعه للمطوّر، فنحفظ القرار في التبويب لين يرفع نسخة ناجحة.
  function returned(passed) {
    if (passed) sessionStorage.removeItem(RETURNED);
    return JSON.parse(sessionStorage.getItem(RETURNED) || "null");
  }

  function source() {
    if (window.loadDeveloperReports) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.onload = resolve;
      script.onerror = () => reject(new Error(L("تعذّر تحميل البيانات التجريبية.", "The demo data could not be loaded.")));
      script.src = "developer-data.js?v=41&role=qa";
      document.head.append(script);
    });
  }

  function record(row) {
    const { repository, pull_request, revision } = row.submission, passed = row.status === "ready_for_qa_review";
    const approved = row.events.find(e => e.kind === "qa_approved");
    // الطلب اللي يحتاج إصلاح عند المطوّر رفضته الجودة بسبب المشكلة نفسها.
    const decision = decided[pull_request] || (pull_request === story.pull_request && inTour() && returned(passed))
      || (approved ? { decision: "approved", reason: "", by: ME, at: approved.at } : null)
      || (row.status === "needs_fix" ? { decision: "rejected", reason: row.original_check.findings[0].description, by: ME, at: row.updated_at } : null);
    const findings = row.original_check.findings.map(f => ({ fingerprint: `${f.check_id}-${pull_request}`, name: f.check_id, label: labels[f.check_id], kind: "app",
      description: f.description, file: f.file_path, line: f.line_number, expected: f.expected, actual: f.actual }));
    return { repository, pull_request, revision, branch: row.title, developer_status: row.status, updated_at: row.updated_at,
      qa: { scanned_commit: revision, passed, approved_commit: decision?.decision === "approved" ? revision : "" },
      decision, findings, events: row.events.map(e => e.kind), heals: [], recheck: null,
      details: passed ? [["كل الفحوصات نجحت", "All checks passed"]] : [["المشكلة خطأ في التطبيق، والإصلاح عند المطوّر", "This is an app defect, the fix is with the developer"]] };
  }

  async function lists() {
    await source();
    const { rows, categories } = await window.loadDeveloperReports(true), seen = new Set();
    labels = Object.fromEntries(categories.map(c => [c.id, c.label]));
    // آخر نسخة من كل طلب بس، واللي فحصه لسا شغال ما وصل الجودة.
    recs = rows.filter(r => !seen.has(r.submission.pull_request) && seen.add(r.submission.pull_request)).filter(r => r.original_check).map(record);
    return [recs.map(r => ({ ...r, decision: r.decision?.decision || "", heals: 0, kinds: r.findings.length ? { app: r.findings.length } : {} })), {}];
  }
  const get = r => recs.find(x => x.pull_request === r.pull_request);

  async function post(rec, suffix, body) {
    if (suffix !== "/decision") return;
    if (inTour() && rec.pull_request === story.pull_request) {
      const res = await fetch("/api/demo/story", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: body.decision === "approved" ? "qa_approve" : "qa_return" }) });
      if (!res.ok) throw new Error(L("هذا الطلب ليس عند الجودة الآن.", "This request is not with QA right now."));
      if (body.decision === "rejected") sessionStorage.setItem(RETURNED, JSON.stringify({ decision: "rejected", reason: body.reason, by: ME, at: new Date().toISOString() }));
      return;
    }
    decided[rec.pull_request] = { decision: body.decision, reason: body.reason, by: ME, at: new Date().toISOString() };
  }
  return { story, lists, get, post };
})();
