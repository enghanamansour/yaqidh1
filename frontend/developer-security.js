// Developer side of the security stage: decide on a proven fix, and ask for an exception on a medium finding.
// المطوّر يقرر في الإصلاح المجرّب، ويطلب الاستثناء للمتوسطة فقط، والقرار فيه عند فريق الأمن.
(() => {
  const host = document.getElementById("sec-exceptions");
  if (!host) return;
  const esc = v => String(window.yqText?.(v) ?? v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const L = (ar, en) => document.documentElement.lang === "en" ? en : ar;
  const get = async path => { const r = await fetch(path, { cache: "no-store" }); if (!r.ok) throw new Error(r.status); return r.json(); };
  let rows = [], fixes = [], rejected = [], releases = [], open = [], saved = [], titles = {}, note = "";
  // "PR-128" reads as "#128 · title", the same way the developer's own list names it.
  const label = id => id.replace(/^PR-|^.+-(?=\d+-[0-9a-f]{6}$)/, "#").replace(/^(#\d+)-[0-9a-f]{6}$/, "$1") + (titles[id] ? " · " + (window.yqText?.(titles[id]) ?? titles[id]) : "");

  // All sample requests show in the demo; #128 joins them once it reaches security.
  // كل الطلبات التجريبية تظهر، وطلب 128 ينضم لها بعد ما يوصل للأمن.
  async function storyOnly(list) {
    if (!sessionStorage.getItem("yaqidhDemo")) return list;
    const story = await fetch("/api/demo/story", {cache:"no-store"}).then(r => r.ok ? r.json() : null).catch(() => null);
    return story && story.step < 3 ? list.filter(r => r.release_id !== "PR-128") : list;
  }

  async function load() {
    try {
      const session = await get("/api/session");
      if (session.role !== "developer" || session.preview) { draw(); return; }
      releases = await storyOnly(await get("/security"));
      const every = await Promise.all(releases.map(r => get("/security/" + encodeURIComponent(r.release_id))));
      titles = Object.fromEntries(every.map(rec => [rec.release_id, rec.title]));
      saved = every;
      const all = every.filter((rec, i) => !releases[i].approved);
      // A rejected revision shows its reason only; nothing is left to decide on it.
      const isRejected = rec => !!rec.rejected_commit && rec.rejected_commit === rec.commit;
      rejected = all.filter(isRejected);
      const records = all.filter(rec => !isRejected(rec));
      open = records;
      rows = records.flatMap(rec => rec.findings.filter(f => f.original_severity === "medium").map(f => ({
        release: rec.release_id, f, ask: (rec.exception_requests || {})[f.fingerprint], granted: !!rec.exceptions[f.fingerprint] })));
      // Only a fix that passed the isolated test, on the revision still under review.
      fixes = records.flatMap(rec => Object.entries(rec.fixes).filter(([, fx]) => fx.proven && fx.commit === rec.commit).map(([id, fx]) => ({
        release: rec.release_id, id, fx, decision: rec.fix_decisions[id],
        names: rec.findings.filter(f => fx.fingerprints.includes(f.fingerprint)).map(f => f.name) })));
      draw();
    } catch { rows = []; fixes = []; rejected = []; releases = []; open = []; draw(); }
  }

  function state(row) {
    if (row.granted) return `<span class="sec-state good">${L("وافق فريق الأمن السيبراني", "Approved by security")}</span>`;
    if (row.ask?.status === "pending") return `<span class="sec-state wait">${L("بانتظار قرار الأمن السيبراني", "Waiting for security")}</span>`;
    const again = row.ask?.status === "rejected" ? `<span class="sec-state bad">${L("رُفض الطلب", "Rejected")}</span>` : "";
    return again + `<button type="button" class="control" data-release="${esc(row.release)}" data-finding="${esc(row.f.fingerprint)}">${L("طلب استثناء", "Request exception")}</button>`;
  }

  const diff = text => String(text).split("\n").map(line =>
    `<span class="${line[0] === "+" && !line.startsWith("+++") ? "add" : line[0] === "-" && !line.startsWith("---") ? "del" : ""}">${esc(line) || " "}</span>`).join("");

  // Review and approve sit side by side; declining comes after reading the change. / المراجعة والموافقة جنب بعض، والرفض بعد قراءة التعديل.
  const openFixes = new Set();

  function fixActions(row) {
    const key = row.release + "|" + row.id, shown = openFixes.has(key);
    const data = `data-release="${esc(row.release)}" data-fix="${esc(row.id)}"`;
    const review = `<button type="button" class="control" data-review="${esc(key)}" aria-expanded="${shown}">${shown ? L("إخفاء التعديل", "Hide change") : L("مراجعة الإصلاح", "Review fix")}</button>`;
    const change = shown ? `<pre dir="ltr">${diff(row.fx.diff)}</pre>` : "";
    if (row.decision) return `<span class="sec-pair one">${review}</span>${change}<p class="sec-done ${row.decision === "approved" ? "yes" : "no"}">${
      row.decision === "approved" ? L("✓ قبلت الإصلاح", "✓ Fix accepted") : L("رفضت الإصلاح", "You declined this fix")}</p>`;
    return `<p class="human-note">${L("👤 القرار هنا للإنسان البشري", "👤 A human decides here")}</p><span class="sec-pair">${review}<button type="button" class="control primary" ${data} data-decision="approved">${L("موافقة على الإصلاح", "Approve fix")}</button></span>${change}${
      shown ? `<span class="sec-pair one"><button type="button" class="control" ${data} data-decision="rejected">${L("رفض الإصلاح", "Decline fix")}</button></span>` : ""}`;
  }

  const fixBlock = () => !fixes.length ? "" : `<h3>${L("الإصلاحات المقترحة", "Proposed fixes")}</h3>
    <p class="meta">${L("نجحت في نسخة معزولة.", "Passed on an isolated copy.")}</p>
    <ul>${fixes.map(row => `<li class="sec-fix"><span><strong>${esc(row.fx.explanation || row.names.join("، "))}</strong><span class="meta"><bdi>${esc(label(row.release))}</bdi><br><bdi>${esc(row.names.join(", "))}</bdi></span></span>
      ${fixActions(row)}</li>`).join("")}</ul>`;

  const exceptionBlock = () => !rows.length ? "" : `<h3>${L("ثغرات أمنية متوسطة", "Medium security findings")}</h3>
    <p class="meta">${L("تقدر تطلب استثناء، والقرار لفريق الأمن السيبراني.", "You can request an exception; the security team decides.")}</p>
    <ul>${rows.map(row => `<li><span><strong><bdi>${esc(row.f.name)}</bdi></strong><span class="meta"><bdi>${esc(label(row.release))}</bdi><br><bdi>${esc(row.f.file)}${row.f.line ? ":" + esc(row.f.line) : ""}</bdi></span></span><span class="sec-actions">${state(row)}</span></li>`).join("")}</ul>`;

  const rejectedBlock = () => !rejected.length ? "" : `<h3>${L("رفضها فريق الأمن السيبراني", "Rejected by security")}</h3>
    <ul>${rejected.map(rec => `<li><span><strong><bdi>${esc(label(rec.release_id))}</bdi></strong><span class="meta">${L("السبب: ", "Reason: ")}${esc(rec.reject_reason)}</span></span></li>`).join("")}</ul>`;

  const nothing = (ar, en) => `<p class="meta">${L(ar, en)}</p>`;
  const item = (title, detail, tone, tag) => `<li><span><strong><bdi>${esc(title)}</bdi></strong><span class="meta">${detail}</span></span>${tag ? `<span class="sec-state ${tone}">${tag}</span>` : ""}</li>`;

  // Where each request stands with the security team. / وضع كل طلب عند فريق الأمن.
  function requestList() {
    if (!releases.length) return nothing("ما فيه طلبات في فحص الأمن السيبراني.", "No requests in the security check.");
    return `<ul>${releases.map(r => {
      const [tone, text] = r.rejected ? ["bad", L("رفضها فريق الأمن السيبراني", "Rejected by security")]
        : r.approved ? ["good", L("اعتمدها فريق الأمن السيبراني", "Approved by security")]
        : r.tools_not_run.length ? ["wait", L("الفحص لم يكتمل", "Scan incomplete")]
        : r.decision === "fail" ? ["bad", L("موقوف بسبب ثغرات", "Stopped by vulnerabilities")]
        : ["wait", L("بانتظار قرار الأمن السيبراني", "Waiting for security")];
      return item(label(r.release_id), "", tone, text);
    }).join("")}</ul>`;
  }

  function findingList() {
    const severity = { high: ["bad", L("عالية", "High")], medium: ["wait", L("متوسطة", "Medium")], low: ["good", L("منخفضة", "Low")],
      error: ["bad", L("عالية", "High")], warning: ["good", L("منخفضة", "Low")] };
    const list = open.flatMap(rec => rec.findings.map(f => ({ rec, f })));
    if (!list.length) return nothing("ما فيه ثغرات مفتوحة.", "No open vulnerabilities.");
    return `<ul>${list.map(({ rec, f }) => {
      const [tone, text] = severity[f.original_severity] || ["wait", esc(f.original_severity)];
      return item(f.name, `<bdi>${esc(label(rec.release_id))}</bdi><br><bdi>${esc(f.file)}${f.line ? ":" + esc(f.line) : ""}</bdi>`, tone,
        rec.exceptions[f.fingerprint] ? L("مستثناة", "Excepted") : text);
    }).join("")}</ul>`;
  }

  // Tool reports and the event log of each request, as saved by the security stage.
  // تقارير الأدوات وسجل الأحداث لكل طلب كما حفظتها مرحلة الأمن.
  const TOOLS = { semgrep: "Semgrep", trivy: "Trivy" };
  const EVENTS = { scan: ["فحص", "Scan"], exception: ["موافقة على استثناء", "Exception granted"], exception_requested: ["طلب استثناء", "Exception requested"],
    exception_request_rejected: ["رفض طلب استثناء", "Exception request declined"], fix_proposed: ["اقتراح إصلاح", "Fix proposed"], fix_not_available: ["تعذّر اقتراح إصلاح", "No fix available"], fix_decision: ["قرار على إصلاح", "Fix decision"],
    approval: ["موافقة", "Approval"], rejection: ["رفض", "Rejection"], new_commit: ["تعديل جديد على الكود", "New code change"] };

  function reportList() {
    const list = saved.flatMap(rec => Object.keys(rec.reports || {}).map(id => ({ rec, id })));
    if (!list.length) return nothing("ما فيه تقارير بعد.", "No reports yet.");
    return `<ul>${list.map(({ rec, id }) => `<li><span><strong><bdi>${esc(TOOLS[id] || id)}</bdi></strong><span class="meta"><bdi>${esc(label(rec.release_id))}</bdi></span></span>
      <button type="button" class="control sec-dl" data-report="${esc(id)}" data-of="${esc(rec.release_id)}" aria-label="${L("تنزيل التقرير", "Download report")}" title="${L("تنزيل التقرير", "Download report")}"><svg viewBox="0 0 20 20" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M10 3v10 M6 9l4 4 4-4 M4 17h12"/></svg></button></li>`).join("")}</ul>`;
  }

  function eventList() {
    const list = saved.flatMap(rec => (rec.history || []).map(e => ({ rec, e }))).sort((a, b) => Date.parse(b.e.at) - Date.parse(a.e.at));
    if (!list.length) return nothing("لا توجد أحداث بعد.", "No events yet.");
    return `<ul>${list.map(({ rec, e }) => item(EVENTS[e.kind] ? L(...EVENTS[e.kind]) : e.kind,
      `<bdi>${esc(label(rec.release_id))}</bdi><br><bdi>${esc(String(e.at).slice(0, 16).replace("T", " "))}</bdi>`)).join("")}</ul>`;
  }

  function draw() {
    const view = document.getElementById("dashboard")?.dataset.view || "overview";
    // How many requests have something here for the developer.
    const count = new Set([...rows, ...fixes].map(r => r.release).concat(rejected.map(r => r.release_id))).size;
    host.hidden = false;
    const empty = count ? "" : `<p class="meta">${L("ما فيه شيء أمني ينتظرك الآن.", "Nothing on security is waiting for you.")}</p>`;
    const body = view === "sec-requests" ? requestList()
      : view === "sec-findings" ? findingList()
      : view === "sec-fixes" ? fixBlock() || nothing("ما فيه إصلاح مقترح ينتظرك.", "No proposed fix is waiting for you.")
      : view === "sec-reports" ? reportList()
      : view === "sec-activity" ? eventList()
      : view === "sec-exceptions" ? exceptionBlock() || nothing("ما فيه ثغرات تقدر تطلب لها استثناء.", "Nothing to request an exception for.")
      : empty + rejectedBlock() + fixBlock() + exceptionBlock();
    host.innerHTML = body + `<p class="meta" role="status">${esc(note)}</p>`;
  }

  host.addEventListener("click", async event => {
    const review = event.target.closest("button[data-review]");
    if (review) {
      const key = review.dataset.review;
      openFixes.has(key) ? openFixes.delete(key) : openFixes.add(key);
      draw();
      return;
    }
    const download = event.target.closest("button[data-report]");
    if (download) {
      const { report, of } = download.dataset;
      const text = saved.find(rec => rec.release_id === of)?.reports?.[report];
      if (!text) return;
      const url = URL.createObjectURL(new Blob([text], { type: "application/json" })), a = document.createElement("a");
      a.href = url; a.download = `${of}-${report}-report.json`; a.click(); URL.revokeObjectURL(url);
      return;
    }
    const button = event.target.closest("button[data-release]");
    if (!button) return;
    button.disabled = true;
    const { release, finding, fix, decision } = button.dataset;
    const path = "/security/" + encodeURIComponent(release) + (fix ? "/fix/" + encodeURIComponent(fix) + "/decision" : "/exception-requests");
    const res = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(fix ? { decision } : { fingerprint: finding }) });
    note = res.ok ? "" : L("تعذّر إرسال الطلب، حدّث الصفحة.", "Could not send the request; reload the page.");
    await load();
  });
  new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  const desk = document.getElementById("dashboard");
  if (desk) new MutationObserver(changes => { if (changes.some(c => c.oldValue !== desk.dataset.view)) draw(); })
    .observe(desk, { attributes: true, attributeFilter: ["data-view"], attributeOldValue: true });
  load();
})();
