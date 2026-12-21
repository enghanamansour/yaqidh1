// Developer side of the security exception flow: ask for one on a medium finding; the security team decides.
// المطوّر يطلب الاستثناء للثغرة المتوسطة فقط، والقرار عند فريق الأمن.
(() => {
  const host = document.getElementById("sec-exceptions");
  if (!host) return;
  const esc = v => String(v ?? "").replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
  const L = (ar, en) => document.documentElement.lang === "en" ? en : ar;
  const get = async path => { const r = await fetch(path, { cache: "no-store" }); if (!r.ok) throw new Error(r.status); return r.json(); };
  let rows = [], note = "";

  async function load() {
    try {
      const session = await get("/api/session");
      if (session.role !== "developer" || session.preview) return;
      const releases = (await get("/security")).filter(r => !r.approved && !r.rejected);
      const records = await Promise.all(releases.map(r => get("/security/" + encodeURIComponent(r.release_id))));
      rows = records.flatMap(rec => rec.findings.filter(f => f.original_severity === "medium").map(f => ({
        release: rec.release_id, f, ask: (rec.exception_requests || {})[f.fingerprint], granted: !!rec.exceptions[f.fingerprint] })));
      draw();
    } catch { rows = []; draw(); }
  }

  function state(row) {
    if (row.granted) return `<span class="sec-state good">${L("وافق فريق الأمن", "Approved by security")}</span>`;
    if (row.ask?.status === "pending") return `<span class="sec-state wait">${L("بانتظار قرار الأمن", "Waiting for security")}</span>`;
    const again = row.ask?.status === "rejected" ? `<span class="sec-state bad">${L("رُفض الطلب", "Rejected")}</span>` : "";
    return again + `<button type="button" class="control" data-release="${esc(row.release)}" data-finding="${esc(row.f.fingerprint)}">${L("طلب استثناء", "Request exception")}</button>`;
  }

  function draw() {
    host.hidden = !rows.length;
    host.innerHTML = `<h3>${L("ثغرات أمنية متوسطة", "Medium security findings")}</h3>
      <p class="meta">${L("تقدر تطلب استثناء، والقرار لفريق الأمن.", "You can request an exception; the security team decides.")}</p>
      <ul>${rows.map(row => `<li><span><strong><bdi>${esc(row.f.name)}</bdi></strong><span class="meta"><bdi>${esc(row.release)} · ${esc(row.f.file)}${row.f.line ? ":" + esc(row.f.line) : ""}</bdi></span></span>${state(row)}</li>`).join("")}</ul>
      <p class="meta" role="status">${esc(note)}</p>`;
  }

  host.addEventListener("click", async event => {
    const button = event.target.closest("button[data-finding]");
    if (!button) return;
    button.disabled = true;
    const res = await fetch("/security/" + encodeURIComponent(button.dataset.release) + "/exception-requests",
      { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fingerprint: button.dataset.finding }) });
    note = res.ok ? "" : L("تعذّر إرسال الطلب، حدّث الصفحة.", "Could not send the request; reload the page.");
    await load();
  });
  new MutationObserver(draw).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
  load();
})();
