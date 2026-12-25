"use strict";
// بيانات تجريبية للوحة الجودة: نفس شكل ردود مسارات /qa، وكل إجراء يصير في المتصفح بس وما يوصل للسيرفر.
// كل نص [عربي, إنجليزي]، وsafe() في qa.js يعرضه بلغة الصفحة.
const QA_DEMO = (() => {
  const REPO = "demo/maktabati", ME = ["مراجع الجودة", "QA reviewer"];
  const need = (fingerprint, name, kind, line, [ar, en], actual) => ({ fingerprint, name, kind, line, file: "demo_app/app.py",
    description: ["ما تحقق المتطلب: " + ar, "Requirement not met: " + en], expected: [ar, en], actual });
  const SEARCH = ["البحث يلقى الكتب بالعنوان والمؤلف", "Search finds books by title and author"];
  const INJECTION = ["البحث ما يسمح لأحد يخرّب قاعدة البيانات", "Search cannot be used to tamper with the database"];
  const MISSING = ["العنصر [data-testid=book-card] ما انلقى في /search?q=Alchemist", "Element [data-testid=book-card] not found on /search?q=Alchemist"];
  const DIFF = `--- a/backend/qa/checks/maktabti.py
+++ b/backend/qa/checks/maktabti.py
@@ -31,7 +31,7 @@
 def _search_selector_works(page, base_url):
     page.goto(f"{base_url}/search?q=Alchemist")
-    need(page, "[data-testid=book-card]", "Paulo Coelho")
+    need(page, "[data-testid=book-item]", "Paulo Coelho")
@@ -124,7 +124,7 @@
 def search_finds_books_by_title_and_author(page, base_url, project_dir):
     for term, shown in SEARCHES.items():
         page.goto(f"{base_url}/search?q={term}")
-        need(page, "[data-testid=book-card]", shown)
+        need(page, "[data-testid=book-item]", shown)`;
  const PASSED = ["كل الفحوصات نجحت (8 من 8)", "All checks passed (8 of 8)"];

  const seed = () => [
    { pull_request: 9, revision: "b7d21f0c9e41", branch: "feature/card-redesign", developer_status: "needs_fix", passed: false,
      findings: [need("F-595cc28cd4", "search_finds_books_by_title_and_author", "test", null, SEARCH, MISSING),
        need("F-b490a4ccb7", "search_resists_sql_injection", "test", null, INJECTION, MISSING)],
      heals: [{ fingerprint: "F-595cc28cd4", name: "search_finds_books_by_title_and_author", selectors: { "[data-testid=book-card]": "[data-testid=book-item]" },
        diff: DIFF, after: ["ينجح", "Passes"], chosen_by: "rules", checks: ["search_finds_books_by_title_and_author", "search_resists_sql_injection"] }],
      details: [["تصنيف الفحصين: اختبار مكسور، العنصر تغيّر اسمه والمحتوى موجود", "Both checks: broken test, the element was renamed and the content is there"],
        ["إصلاح اختبار مقترح ([data-testid=book-card] → [data-testid=book-item]): ثبت إنه ينجح الحين ويفشل لو انكسر السلوك. ينتظر موافقة مراجع الجودة.",
          "Proposed test fix ([data-testid=book-card] → [data-testid=book-item]): proven to pass now and fail if the behaviour breaks. Waiting for the QA reviewer."]] },
    { pull_request: 7, revision: "a4c91e8f3b2d", branch: "feature/checkout", developer_status: "needs_fix", passed: false,
      findings: [need("F-5aa65a71b9", "errors_do_not_leak_internals", "app", 1, ["رسائل الخطأ ما تكشف أسرار النظام", "Error pages do not leak system internals"],
        ["صفحة الخطأ (HTTP 500) تكشف تفاصيل داخلية: Traceback و sqlite3 و Werkzeug Debugger", "The error page (HTTP 500) shows internals: Traceback, sqlite3, Werkzeug Debugger"]),
        need("F-b490a4ccb7", "search_resists_sql_injection", "app", 74, INJECTION, ["حقن SQL في البحث رجّع 12 كتاب لعنوان غير موجود", "SQL injection in search returned 12 books for a title that does not exist"]),
        need("F-241284eee4", "session_expires_after_inactivity", "app", 120, ["الجلسة تنتهي إذا المستخدم تركها", "The session ends when the user leaves it idle"],
          ["كوكي الجلسة بدون مدة انتهاء: الجلسة ما تنتهي أبدًا", "The session cookie has no expiry: the session never ends"])],
      heals: [], details: [["فحص متذبذب (نجح بعد إعادة): wrong_password_is_rejected", "Flaky check (passed on retry): wrong_password_is_rejected"],
        ["الثلاث مشاكل أخطاء في التطبيق، والإصلاح عند المطوّر", "All three are app defects, the fix is with the developer"]] },
    { pull_request: 12, revision: "c3e5a90d7f12", branch: "fix/search-and-session", developer_status: "ready_for_qa_review", passed: true, findings: [], heals: [], details: [PASSED] },
    { pull_request: 14, revision: "d81f2a6b0c37", branch: "feature/sign-in-page", developer_status: "ready_for_qa_review", passed: true, findings: [], heals: [], details: [PASSED],
      decision: { decision: "approved", reason: "", by: ME, at: "2026-12-22T10:40:00" } },
    { pull_request: 5, revision: "e02b7c94d5a8", branch: "feature/wishlist", developer_status: "ready_for_qa_review", passed: true, findings: [], heals: [], details: [PASSED],
      decision: { decision: "rejected", reason: ["زر الحفظ ما يبان في الجوال", "The save button is hidden on mobile"], by: ME, at: "2026-12-21T15:05:00" } },
  ].map(r => ({ repository: REPO, pull_request: r.pull_request, revision: r.revision, branch: r.branch, developer_status: r.developer_status,
    qa: { scanned_commit: r.revision, passed: r.passed, approved_commit: r.decision?.decision === "approved" ? r.revision : "" },
    decision: r.decision || null, findings: r.findings, heals: r.heals, details: r.details, recheck: null }));

  let recs, heals;
  function reset() {
    recs = seed();
    heals = { "[data-testid=login-btn]": { old: "[data-testid=login-btn]", new: "[data-testid=sign-in]", by: ME, repository: REPO, pull_request: 14, commit: "d81f2a6b0c37",
      diff: '-    page.click("[data-testid=login-btn]")\n+    page.click("[data-testid=sign-in]")' } };
  }
  reset();

  const copy = v => JSON.parse(JSON.stringify(v));
  const find = (repository, pull_request) => recs.find(r => r.repository === repository && r.pull_request === pull_request);
  function settle(r) {
    // إعادة الفحص بالتجربة تنجح بعد ثواني: الإصلاح المعتمد يصلّح الاختبار المكسور.
    if (r.recheck?.status === "running" && Date.now() >= r.recheck.done) {
      r.recheck = { status: "passed", details: [["الفحصين نجحوا بالإصلاح المعتمد", "Both checks passed with the approved fix"]], findings: [] };
      r.qa.passed = true;
    }
    return r;
  }
  function lists() {
    const rows = recs.map(settle).map(r => ({ repository: r.repository, pull_request: r.pull_request, revision: r.revision, branch: r.branch, qa: r.qa,
      decision: r.decision?.decision || "", heals: r.heals.length,
      kinds: r.findings.reduce((n, f) => ({ ...n, [f.kind]: (n[f.kind] || 0) + 1 }), {}) }));
    return copy([rows, heals]);
  }
  const get = r => copy(settle(find(r.repository, r.pull_request)));
  function post(rec, suffix, body) {
    const r = find(rec.repository, rec.pull_request);
    if (suffix === "/decision") {
      if (body.decision === "approved" && !r.qa.passed) throw new Error(L("الموافقة تحتاج فحص ناجح.", "Approval needs a passing check."));
      r.decision = { decision: body.decision, reason: body.reason, by: ME, at: new Date().toISOString() };
      if (body.decision === "approved") r.qa.approved_commit = r.revision;
    } else if (suffix === "/heals/decision") {
      const h = r.heals.find(x => x.fingerprint === body.fingerprint);
      r.heals = r.heals.filter(x => x !== h);
      if (h && body.decision === "approved") {
        Object.entries(h.selectors).forEach(([from, to]) => { heals[from] = { old: from, new: to, by: ME, repository: r.repository, pull_request: r.pull_request, commit: r.revision, diff: h.diff }; });
      }
    } else if (suffix === "/recheck") {
      r.recheck = { status: "running", details: [], findings: [], done: Date.now() + 3000 };
    }
    return {};
  }
  const revoke = selector => { delete heals[selector]; return {}; };
  return { reset, lists, get, post, revoke };
})();
