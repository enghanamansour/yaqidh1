// Guided demo for the landing page: a small agent walks the visitor through one request,
// playing developer, QA and security in turn. Everything here is a local replay with fake data.
// سيناريو تجريبي على الصفحة الرئيسية: وكيل صغير يرافق الزائر في طلب واحد ويمرّ على الأدوار الثلاثة. محاكاة محلية ببيانات وهمية.

(() => {
  const esc = text => String(text).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const agentIcon = "M12 2Q12 12 2 12Q12 12 12 22Q12 12 22 12Q12 12 12 2M20 2v5M17.5 4.5h5";
  const ROLES = [["developer", "المطوّر", "Developer"], ["qa", "فريق الجودة", "QA team"], ["security", "فريق الأمن", "Security team"], ["release", "الإصدار", "Release"]];

  // Each step: who plays, which screenshot of that role's screen is shown, what the agent says, and the buttons.
  // كل خطوة: الدور الحالي، صورة من واجهته، كلام الوكيل، والأزرار.
  const STEPS = [
    { role: 0, shot: "developer", say: ["مرحبًا! أنا مساعد يَقِـــظ. دورك الآن مطوّر: عدّلت كود طلب الدمج وتريد رفعه على الـ GitHub. اضغط «ارفع طلب الدمج».", "Hi, I'm the Yaqidh assistant. You are the developer: you changed some code and want to push it to GitHub. Press “Push pull request”."],
      go: [["push", "ارفع طلب الدمج", "Push pull request", 1]] },
    { role: 0, shot: "developer", say: ["فحص الجودة فشل، واقترحتُ إصلاحًا وجرّبته في نسخة معزولة ونجح. القرار لك: اعتمده وارفعه.", "The quality check failed. I proposed a fix, tried it on an isolated copy, and it passed. Your call: approve and push it."],
      go: [["push", "اعتمد الإصلاح وارفعه", "Approve the fix and push", 2]] },
    { role: 1, shot: "qa", say: ["أعدتُ الفحص تلقائيًا على النسخة الجديدة ونجحت كل الاختبارات. دورك الآن مراجع الجودة: وافق، أو أرجع الطلب للمطوّر.", "I re-ran the check on the new revision and every test passed. You are the QA reviewer: approve, or send it back to the developer."],
      go: [["next", "موافقة الجودة", "Approve quality", 3], ["back", "إرجاع للمطوّر", "Send back to the developer", 1, "ghost"]] },
    { role: 0, shot: "developer", say: ["الجودة وافقت وبدأ الفحص الأمني: لقيت ثغرة خطيرة (حقن SQL) وثغرة متوسطة في مكتبة. أصلحتُ الخطيرة في نسخة معزولة. اعتمدها وارفعها.", "Quality approved and the security check started: I found a high SQL injection and a medium library issue. I fixed the high one on an isolated copy. Approve and push it."],
      go: [["push", "اعتمد الإصلاح وارفعه", "Approve the fix and push", 4]] },
    { role: 2, shot: "security", say: ["أعدتُ الفحص: أُغلقت الخطيرة، وبقيت ثغرة متوسطة طلب المطوّر استثناءً لها. دورك الآن مراجع الأمن: وافق على الإطلاق أو ارفض.", "I re-scanned: the high one is closed and one medium remains, for which the developer asked for an exception. You are the security reviewer: approve the release or reject."],
      go: [["next", "الموافقة على الإطلاق", "Approve the release", 5], ["back", "رفض مع السبب", "Reject with a reason", 3, "ghost"]] },
    { role: 3, shot: "release", say: ["انتهت القصة: الطلب جاهز للإطلاق. الموافقة مربوطة بهذه النسخة فقط، وأي تعديل جديد يعيد الفحص من البداية.", "That's the story: the request is ready to release. The approval is bound to this revision only; any new change starts the checks again."],
      go: [["restart", "ابدأ من جديد", "Start over", 0]] }
  ];

  window.guideDemo = function (L) {
    const root = document.getElementById("guide");
    if (!root) return;
    const state = window.guideDemo.state || (window.guideDemo.state = { step: 0 });
    const step = STEPS[state.step];
    root.innerHTML = `<div class="ld-roles">${ROLES.map(([, ar, en], i) => `<span class="${i === step.role ? "on" : i < step.role ? "past" : ""}">${L(ar, en)}</span>`).join("")}</div>
      <div class="ld-stage">
        <figure class="ld-shot"><img src="assets/demo-${step.shot}.png" width="922" height="728" alt="${L("صورة من واجهة " + ROLES[step.role][1], "Screenshot of the " + ROLES[step.role][2] + " screen")}"></figure>
        <aside class="ld-guide" aria-label="${L("مرشد يقظ", "Yaqidh guide")}">
          <div class="ld-bubble" role="status"><div class="ld-head"><b>${L("مرشد يَقِـــظ", "Yaqidh guide")}</b><span>${L("الخطوة", "Step")} ${state.step + 1} ${L("من", "of")} ${STEPS.length}</span></div>
            <p>${esc(L(step.say[0], step.say[1]))}</p>
            <div class="ld-actions">${step.go.map(([act, ar, en, to, kind]) => `<button type="button" class="${kind || "main"}" data-to="${to}">${L(ar, en)}</button>`).join("")}${state.step ? `<button type="button" class="restart" data-to="0">${L("ابدأ من جديد", "Start over")}</button>` : ""}</div></div>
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
