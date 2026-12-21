// Guided demo for the landing page: a small agent walks the visitor through one request,
// playing developer, QA and security in turn. Everything here is a local replay with fake data.
// سيناريو تجريبي على الصفحة الرئيسية: وكيل صغير يرافق الزائر في طلب واحد ويمرّ على الأدوار الثلاثة. محاكاة محلية ببيانات وهمية.

(() => {
  const esc = text => String(text).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const agentIcon = "M12 2Q12 12 2 12Q12 12 12 22Q12 12 22 12Q12 12 12 2M20 2v5M17.5 4.5h5";
  const ROLES = [["developer", "المطوّر", "Developer"], ["qa", "فريق الجودة", "QA team"], ["security", "فريق الأمن", "Security team"], ["release", "الإصدار", "Release"]];
  const FIX1 = ["- if (!input.length) return false;", "+ const title = input.trim();", "+ if (!title.length) return false;"];
  const FIX2 = ['- cur.execute("SELECT * FROM books WHERE title=\'" + t + "\'")', '+ cur.execute("SELECT * FROM books WHERE title=?", (t,))'];

  // Each step: who plays, what the agent says, what the mini page shows, and the buttons.
  // كل خطوة: الدور الحالي، كلام الوكيل، محتوى الصفحة المصغّرة، والأزرار.
  const STEPS = [
    { role: 0, say: ["مرحبًا! أنا وكيل يقظ. دورك الآن مطوّر: عدّلت كود طلب الدمج وتريد رفعه. اضغط «ارفع طلب الدمج».", "Hi, I'm the Yaqidh agent. You are the developer: you changed some code and want to push it. Press “Push pull request”."],
      page: (L) => `<h4>${L("طلب دمج #128 · التحقق من عنوان الكتاب", "Pull request #128 · Book title check")}</h4><p class="ld-meta"><bdi>a4c91e8</bdi> · <bdi>app/books.js</bdi></p>
        ${code(["function addBook(books, input) {", "  if (!input.length) return false;", "  books.push(input.trim());", "  return true;", "}"], 1)}`,
      go: [["push", "ارفع طلب الدمج", "Push pull request", 1]] },
    { role: 0, say: ["فحصت الجودة والفحص فشل: عنوان من ثلاث مسافات يُحفظ فارغًا. اقترحتُ إصلاحًا وجرّبته في نسخة معزولة ونجح في 4 اختبارات. القرار لك: اعتمده وارفعه.", "The quality check failed: a title of three spaces is saved empty. I proposed a fix, tested it on an isolated copy, and it passed 4 tests. Your call: approve and push it."],
      page: (L) => `<h4>${L("فشل فحص الجودة", "Quality check failed")} <span class="ld-pill bad">${L("فشل", "Failed")}</span></h4>
        <p>${L("السطر 2 يحسب المسافات ضمن الطول، فيُحفظ عنوان فارغ بعد حذفها.", "Line 2 counts spaces toward the length, so an empty title is saved after trimming.")}</p>
        ${code(FIX1)}<p class="ld-ok">✓ ${L("نجح الاقتراح في 4 اختبارات محلية. الكود الأصلي لم يتغيّر.", "The suggestion passed 4 local tests. The original code is unchanged.")}</p>`,
      go: [["push", "اعتمد الإصلاح وارفعه", "Approve the fix and push", 2]] },
    { role: 1, say: ["أعدتُ الفحص تلقائيًا على النسخة الجديدة ونجحت كل الاختبارات. دورك الآن مراجع الجودة: وافق، أو أرجع الطلب للمطوّر.", "I re-ran the check on the new revision and every test passed. You are the QA reviewer: approve, or send it back to the developer."],
      page: (L) => `<h4>${L("مراجعة الجودة", "Quality review")} <span class="ld-pill ok">${L("نجح", "Passed")}</span></h4><p class="ld-meta"><bdi>b7e4f12</bdi></p>
        <ul class="ld-list"><li>✓ ${L("عنوان من ثلاث مسافات يُرفض", "A title of three spaces is rejected")}</li><li>✓ ${L("عنوان عادي يُحفظ بعد حذف الفراغات", "A normal title is saved after trimming")}</li><li>✓ ${L("عنوان فاضي يُرفض", "An empty title is rejected")}</li><li>✓ ${L("عنوان بفراغ داخلي يبقى كما هو", "A title with an inner space stays as is")}</li></ul>`,
      go: [["next", "موافقة الجودة", "Approve quality", 3], ["back", "إرجاع للمطوّر", "Send back to the developer", 1, "ghost"]] },
    { role: 0, say: ["الجودة وافقت وبدأ الفحص الأمني: لقيت ثغرة خطيرة (حقن SQL) وثغرة متوسطة في مكتبة. أصلحتُ الخطيرة في نسخة معزولة. اعتمدها وارفعها.", "Quality approved and the security check started: I found a high SQL injection and a medium library issue. I fixed the high one on an isolated copy. Approve and push it."],
      page: (L) => `<h4>${L("الفحص الأمني", "Security check")} <span class="ld-pill bad">${L("ثغرات موقِفة", "Blocking")}</span></h4>
        <ul class="ld-list"><li><b>sql-injection</b> · <span class="ld-pill bad">high</span> · <bdi>app/books.py:42</bdi></li><li><b>CVE-2024-6345</b> · <span class="ld-pill warn">medium</span> · setuptools</li></ul>
        ${code(FIX2)}<p class="ld-ok">✓ ${L("أُغلقت الثغرة الخطيرة في النسخة المعزولة.", "The high vulnerability is closed on the isolated copy.")}</p>`,
      go: [["push", "اعتمد الإصلاح وارفعه", "Approve the fix and push", 4]] },
    { role: 2, say: ["أعدتُ الفحص: أُغلقت الخطيرة، وبقيت ثغرة متوسطة طلب المطوّر استثناءً لها. دورك الآن مراجع الأمن: وافق على الإطلاق أو ارفض.", "I re-scanned: the high one is closed and one medium remains, for which the developer asked for an exception. You are the security reviewer: approve the release or reject."],
      page: (L) => `<h4>${L("قرار الأمن", "Security decision")} <span class="ld-pill warn">${L("بانتظارك", "Waiting for you")}</span></h4>
        <ul class="ld-list"><li>✓ sql-injection · ${L("أُغلقت", "closed")}</li><li><b>CVE-2024-6345</b> · <span class="ld-pill warn">medium</span> · ${L("طلب استثناء من المطوّر", "exception requested by the developer")}</li></ul>
        <p class="ld-meta">${L("الاستثناء يُمنح للمتوسطة فقط حسب السياسة.", "Exceptions are only allowed for medium findings by policy.")}</p>`,
      go: [["next", "الموافقة على الإطلاق", "Approve the release", 5], ["back", "رفض مع السبب", "Reject with a reason", 3, "ghost"]] },
    { role: 3, say: ["انتهت القصة: الطلب جاهز للإطلاق. الموافقة مربوطة بهذه النسخة فقط، وأي تعديل جديد يعيد الفحص من البداية.", "That's the story: the request is ready to release. The approval is bound to this revision only; any new change starts the checks again."],
      page: (L) => `<h4>${L("جاهز للإطلاق", "Ready to release")} <span class="ld-pill ok">${L("تمت الموافقة", "Approved")}</span></h4>
        <ul class="ld-list"><li>✓ ${L("الجودة: وافق مراجع الجودة", "Quality: approved by the QA reviewer")}</li><li>✓ ${L("الأمن: وافق مراجع الأمن", "Security: approved by the security reviewer")}</li><li>✓ ${L("مرتبط بالنسخة", "Bound to revision")} <bdi>c91f2ad</bdi></li></ul>`,
      go: [["restart", "ابدأ من جديد", "Start over", 0]] }
  ];

  function code(lines, mark) {
    return `<pre dir="ltr" class="ld-code">${lines.map((line, i) => {
      const kind = line[0] === "-" ? "del" : line[0] === "+" ? "ins" : (mark === i ? "mark" : "");
      return `<span class="${kind}">${esc(line)}</span>`;
    }).join("")}</pre>`;
  }

  window.guideDemo = function (L) {
    const root = document.getElementById("guide");
    if (!root) return;
    const state = window.guideDemo.state || (window.guideDemo.state = { step: 0 });
    const step = STEPS[state.step];
    root.innerHTML = `<p class="ld-note">${L("سيناريو تجريبي: البيانات وهمية ولا يتصل بأي مستودع.", "Demo scenario: the data is fake and nothing connects to a repository.")}</p>
      <div class="ld-roles">${ROLES.map(([, ar, en], i) => `<span class="${i === step.role ? "on" : i < step.role ? "past" : ""}">${L(ar, en)}</span>`).join("")}</div>
      <div class="ld-stage">
        <div class="ld-window"><div class="ld-bar"><i></i><i></i><i></i><span>${L(ROLES[step.role][1], ROLES[step.role][2])}</span></div>
          <div class="ld-page">${step.page(L)}</div></div>
        <aside class="ld-guide" aria-label="${L("مرشد يقظ", "Yaqidh guide")}">
          <div class="ld-bubble" role="status"><div class="ld-head"><b>${L("مرشد يَقِـــظ", "Yaqidh guide")}</b><span>${L("الخطوة", "Step")} ${state.step + 1} ${L("من", "of")} ${STEPS.length}</span></div>
            <p>${esc(L(step.say[0], step.say[1]))}</p>
            <div class="ld-actions">${step.go.map(([act, ar, en, to, kind]) => `<button type="button" class="${kind || "main"}" data-to="${to}">${L(ar, en)}</button>`).join("")}${state.step ? `<button type="button" class="ghost" data-to="0">${L("ابدأ من جديد", "Start over")}</button>` : ""}</div></div>
          <span class="ld-agent" aria-hidden="true"><span class="ld-art"></span></span>
        </aside></div>`;
    root.querySelectorAll("button[data-to]").forEach(button => button.onclick = () => {
      state.step = Number(button.dataset.to);
      window.guideDemo(L);
      const bubble = root.querySelector(".ld-guide");
      if (bubble && bubble.getBoundingClientRect().top < 0) bubble.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  };
})();
