// Developer side of the security stage: decide on a proven fix, and ask for an exception on a medium finding.
// المطوّر يقرر في الإصلاح المجرّب، ويطلب الاستثناء للمتوسطة فقط، والقرار فيه عند فريق الأمن.
(() => {
  const host = document.getElementById("sec-exceptions");
  if (!host) return;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const L = (ar, en) => document.documentElement.lang === "en" ? en : ar;
  const get = async path => { const r = await fetch(path, { cache: "no-store" }); if (!r.ok) throw new Error(r.status); return r.json(); };
  let rows = [], fixes = [], rejected = [], titles = {}, note = "";
  // "PR-128" reads as "#128 · title", the same way the developer's own list names it.
  const label = id => id.replace(/^PR-/, "#") + (titles[id] ? " · " + titles[id] : "");

  async function load() {
    try {
      const session = await get("/api/session");
      if (session.role !== "developer" || session.preview) { draw(); return; }
      const releases = (await get("/security")).filter(r => !r.approved);
      const all = await Promise.all(releases.map(r => get("/security/" + encodeURIComponent(r.release_id))));
      titles = Object.fromEntries(all.map(rec => [rec.release_id, rec.title]));
      // A rejected revision shows its reason only; nothing is left to decide on it.
      const isRejected = rec => !!rec.rejected_commit && rec.rejected_commit === rec.commit;
      rejected = all.filter(isRejected);
      const records = all.filter(rec => !isRejected(rec));
      rows = records.flatMap(rec => rec.findings.filter(f => f.original_severity === "medium").map(f => ({
        release: rec.release_id, f, ask: (rec.exception_requests || {})[f.fingerprint], granted: !!rec.exceptions[f.fingerprint] })));
      // Only a fix that passed the isolated test, on the revision still under review.
      fixes = records.flatMap(rec => Object.entries(rec.fixes).filter(([, fx]) => fx.proven && fx.commit === rec.commit).map(([id, fx]) => ({
        release: rec.release_id, id, fx, decision: rec.fix_decisions[id],
        names: rec.findings.filter(f => fx.fingerprints.includes(f.fingerprint)).map(f => f.name) })));
      draw();
    } catch { rows = []; fixes = []; rejected = []; draw(); }
  }

  function state(row) {
    if (row.granted) return `<span class="sec-state good">${L("وافق فريق الأمن", "Approved by security")}</span>`;
    if (row.ask?.status === "pending") return `<span class="sec-state wait">${L("بانتظار قرار الأمن", "Waiting for security")}</span>`;
    const again = row.ask?.status === "rejected" ? `<span class="sec-state bad">${L("رُفض الطلب", "Rejected")}</span>` : "";
    return again + `<button type="button" class="control" data-release="${esc(row.release)}" data-finding="${esc(row.f.fingerprint)}">${L("طلب استثناء", "Request exception")}</button>`;
  }

  const diff = text => String(text).split("\n").map(line =>
    `<span class="${line[0] === "+" && !line.startsWith("+++") ? "add" : line[0] === "-" && !line.startsWith("---") ? "del" : ""}">${esc(line) || " "}</span>`).join("");

  function fixState(row) {
    if (row.decision === "approved") return `<span class="sec-state good">${L("قبلت الإصلاح", "You accepted this fix")}</span>`;
    if (row.decision === "rejected") return `<span class="sec-state bad">${L("رفضت الإصلاح", "You declined this fix")}</span>`;
    const data = `data-release="${esc(row.release)}" data-fix="${esc(row.id)}"`;
    return `<button type="button" class="control" ${data} data-decision="approved">${L("قبول الإصلاح", "Accept fix")}</button>
      <button type="button" class="control" ${data} data-decision="rejected">${L("رفض", "Decline")}</button>`;
  }

  const fixBlock = () => !fixes.length ? "" : `<h3>${L("إصلاحات أمنية مقترحة", "Proposed security fixes")}</h3>
    <p class="meta">${L("نجحت في نسخة معزولة. القبول لا يطبّق التعديل تلقائيًا.", "Passed on an isolated copy. Accepting does not apply the patch.")}</p>
    <ul>${fixes.map(row => `<li><span><strong>${esc(row.fx.explanation || row.names.join("، "))}</strong><span class="meta"><bdi>${esc(label(row.release))}</bdi><br><bdi>${esc(row.names.join(", "))}</bdi></span></span>
      ${row.decision ? `<span class="sec-actions">${fixState(row)}</span>` : ""}
      <details class="sec-review"><summary>${L("مراجعة الإصلاح", "Review fix")}</summary><pre dir="ltr">${diff(row.fx.diff)}</pre>
      ${row.decision ? "" : `<span class="sec-actions">${fixState(row)}</span>`}</details></li>`).join("")}</ul>`;

  const exceptionBlock = () => !rows.length ? "" : `<h3>${L("ثغرات أمنية متوسطة", "Medium security findings")}</h3>
    <p class="meta">${L("تقدر تطلب استثناء، والقرار لفريق الأمن.", "You can request an exception; the security team decides.")}</p>
    <ul>${rows.map(row => `<li><span><strong><bdi>${esc(row.f.name)}</bdi></strong><span class="meta"><bdi>${esc(label(row.release))}</bdi><br><bdi>${esc(row.f.file)}${row.f.line ? ":" + esc(row.f.line) : ""}</bdi></span></span><span class="sec-actions">${state(row)}</span></li>`).join("")}</ul>`;

  const rejectedBlock = () => !rejected.length ? "" : `<h3>${L("رفضها فريق الأمن", "Rejected by security")}</h3>
    <ul>${rejected.map(rec => `<li><span><strong><bdi>${esc(label(rec.release_id))}</bdi></strong><span class="meta">${L("السبب: ", "Reason: ")}${esc(rec.reject_reason)}</span></span></li>`).join("")}</ul>`;

  function draw() {
    // How many requests have something here for the developer; shown on the security entry.
    const count = new Set([...rows, ...fixes].map(r => r.release).concat(rejected.map(r => r.release_id))).size;
    host.dataset.count = count;
    const badge = document.querySelector('#tracks [data-track="security"] b');
    if (badge) badge.textContent = count;
    host.hidden = false;
    const empty = count ? "" : `<p class="meta">${L("ما فيه شيء أمني ينتظرك الآن.", "Nothing on security is waiting for you.")}</p>`;
    host.innerHTML = empty + rejectedBlock() + fixBlock() + exceptionBlock() + `<p class="meta" role="status">${esc(note)}</p>`;
  }

  host.addEventListener("click", async event => {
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
  load();
})();
