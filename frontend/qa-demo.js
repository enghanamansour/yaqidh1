"use strict";
// بيانات تجريبية للوحة الجودة: نفس طلبات لوحة المطوّر (developer-data.js) بشكل ردود مسارات /qa، عشان ما تختلف اللوحات.
// كل نص [عربي, إنجليزي]، وsafe() في qa.js يعرضه بلغة الصفحة. القرارات تبقى في المتصفح، إلا طلب القصة فيمشّيها.
const QA_DEMO = (() => {
  const ME = ["مراجع الجودة", "QA reviewer"], STORY = 128;
  const inTour = () => { try { return !!sessionStorage.getItem("yaqidhDemo"); } catch { return false; } };
  let recs = [], heals, decided;

  // تحسين التنقل (#126) غيّر اسم زر الرجوع، فانعتمد إصلاح لاختباره قبل ما توافق الجودة.
  const healOf126 = at => ({ "[data-testid=back-link]": { old: "[data-testid=back-link]", new: "[data-testid=back-button]", by: ME, at, repository: "demo/maktabati", pull_request: 126,
    commit: "c12e7fe93ebfd82a3b4c5d6e7f80123456abcdef0", diff: '-    page.click("[data-testid=back-link]")\n+    page.click("[data-testid=back-button]")' } });
  function reset() { heals = null; decided = {}; }
  reset();

  function source() {
    if (window.loadDeveloperReports) return Promise.resolve();
    return new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.onload = resolve;
      script.onerror = () => reject(new Error(L("تعذّر تحميل البيانات التجريبية.", "The demo data could not be loaded.")));
      script.src = "developer-data.js?v=40&role=qa";
      document.head.append(script);
    });
  }

  function record(row) {
    const { repository, pull_request, revision } = row.submission, passed = row.status === "ready_for_qa_review";
    const approved = row.events.find(e => e.kind === "qa_approved");
    const decision = decided[pull_request] || (approved ? { decision: "approved", reason: "", by: ME, at: approved.at } : null);
    const findings = row.original_check.findings.map(f => ({ fingerprint: `${f.check_id}-${pull_request}`, name: f.check_id, kind: "app",
      description: f.description, file: f.file_path, line: f.line_number, expected: f.expected, actual: f.actual }));
    return { repository, pull_request, revision, branch: row.title, developer_status: row.status, updated_at: row.updated_at,
      qa: { scanned_commit: revision, passed, approved_commit: decision?.decision === "approved" ? revision : "" },
      decision, findings, heals: [], recheck: null,
      details: passed ? [["كل الفحوصات نجحت", "All checks passed"]] : [["المشكلة خطأ في التطبيق، والإصلاح عند المطوّر", "This is an app defect, the fix is with the developer"]] };
  }

  async function lists() {
    await source();
    const { rows } = await window.loadDeveloperReports(true), seen = new Set();
    // آخر نسخة من كل طلب بس، واللي فحصه لسا شغال ما وصل الجودة.
    recs = rows.filter(r => !seen.has(r.submission.pull_request) && seen.add(r.submission.pull_request)).filter(r => r.original_check).map(record);
    heals ??= healOf126(recs.find(r => r.pull_request === 126)?.updated_at);
    return [recs.map(r => ({ ...r, decision: r.decision?.decision || "", heals: 0, kinds: r.findings.length ? { app: r.findings.length } : {} })), { ...heals }];
  }
  const get = r => recs.find(x => x.pull_request === r.pull_request);

  async function post(rec, suffix, body) {
    if (suffix !== "/decision") return;
    if (inTour() && rec.pull_request === STORY) {
      const res = await fetch("/api/demo/story", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: body.decision === "approved" ? "qa_approve" : "qa_return" }) });
      if (!res.ok) throw new Error(L("هذا الطلب ليس عند الجودة الآن.", "This request is not with QA right now."));
      return;
    }
    decided[rec.pull_request] = { decision: body.decision, reason: body.reason, by: ME, at: new Date().toISOString() };
  }
  const revoke = selector => { delete heals[selector]; };
  return { reset, lists, get, post, revoke };
})();
