// Guided demo for the landing page: a small agent walks the visitor through one request,
// playing developer, QA and security in turn. Everything here is a local replay with fake data.
// سيناريو تجريبي على الصفحة الرئيسية: وكيل صغير يرافق الزائر في طلب واحد ويمرّ على الأدوار الثلاثة. محاكاة محلية ببيانات وهمية.

(() => {
  const esc = text => String(text).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const agentIcon = "M12 2Q12 12 2 12Q12 12 12 22Q12 12 22 12Q12 12 12 2M20 2v5M17.5 4.5h5";
  const ROLES = [["developer", "المطوّر", "Developer"], ["qa", "فريق الجودة", "QA team"], ["security", "فريق الأمن", "Security team"], ["release", "الإصدار", "Release"]];

  // Each step: who plays, the screen it shows (assets/demo-step<n>.png), what the agent says, and the buttons.
  // كل خطوة: الدور الحالي، صورة من واجهته، كلام الوكيل، والأزرار.
  const STEPS = [
    { role: 0, title: ["المطوّر يرفع الطلب", "Developer pushes"], shot: "developer", say: ["مرحبًا! أنا مساعد يَقِـــظ. دورك الآن مطوّر: وتريد أن ترفع كودك على الـ GitHub. اضغط «ارفع طلب الدمج».", "Hi, I'm the Yaqidh assistant. You are the developer: and you want to push your code to GitHub. Press “Push pull request”."],
      go: [["push", "ارفع طلب الدمج", "Push pull request", 1]] },
    { role: 0, title: ["فحص الجودة", "Quality check"], shot: "developer", say: ["فحص الجودة فشل، واقترحتُ إصلاحًا وجرّبته في نسخة معزولة ونجح. القرار لك: اعتمده وارفعه.", "The quality check failed. I proposed a fix, tried it on an isolated copy, and it passed. Your call: approve and push it."],
      go: [["push", "اعتمد الإصلاح وارفعه", "Approve the fix and push", 2]] },
    { role: 1, title: ["موافقة الجودة", "Quality approval"], shot: "qa", say: ["أعدتُ الفحص تلقائيًا على النسخة الجديدة ونجحت كل الاختبارات. دورك الآن مراجع الجودة: وافق، أو أرجع الطلب للمطوّر.", "I re-ran the check on the new revision and every test passed. You are the QA reviewer: approve, or send it back to the developer."],
      go: [["next", "موافقة الجودة", "Approve quality", 3], ["back", "إرجاع للمطوّر", "Send back to the developer", 1, "ghost"]] },
    { role: 0, title: ["فحص الأمن", "Security check"], shot: "security", say: ["الجودة وافقت وبدأ الفحص الأمني: لقيت ثغرات خطيرة (منها حقن SQL) وثغرة متوسطة في مكتبة. جهّزتُ إصلاحًا وجرّبته في نسخة معزولة. اعتمده وارفعه.", "Quality approved and the security check started: I found high findings (including SQL injection) and a medium library issue. I prepared a fix and tried it on an isolated copy. Approve and push it."],
      go: [["push", "اعتمد الإصلاح وارفعه", "Approve the fix and push", 4]] },
    { role: 2, title: ["قرار الأمن", "Security decision"], shot: "security", say: ["أعدتُ الفحص: لم تعد هناك ثغرات خطيرة. دورك الآن مراجع الأمن: وافق على الإطلاق أو ارفض.", "I re-scanned: no high findings remain. You are the security reviewer: approve the release or reject."],
      go: [["next", "الموافقة على الإطلاق", "Approve the release", 5], ["back", "رفض مع السبب", "Reject with a reason", 3, "ghost"]] },
    { role: 3, title: ["الإصدار", "Release"], shot: "release", say: ["انتهت القصة: الطلب جاهز للإطلاق. الموافقة مربوطة بهذه النسخة فقط، وأي تعديل جديد يعيد الفحص من البداية.", "That's the story: the request is ready to release. The approval is bound to this revision only; any new change starts the checks again."],
      go: [["restart", "ابدأ من جديد", "Start over", 0]] }
  ];

  // The visitor's current role stands out in colour. / دور الزائر الحالي بلون مميز.
  const ROLE_WORDS = /(دورك الآن |You are (?:the )?)(مطوّر|مراجع الجودة|مراجع الأمن|developer|QA reviewer|security reviewer)/;

  window.guideDemo = function (L) {
    const root = document.getElementById("guide");
    if (!root) return;
    const state = window.guideDemo.state || (window.guideDemo.state = { step: 0 });
    const step = STEPS[state.step];
    // The story is a chain: finished links turn green, only the current one is open.
    // القصة سلسلة: الحلقات المنتهية خضراء، والحالية وحدها مفتوحة.
    const card = `<div class="ld-card" role="status"><div class="ld-head"><span class="ld-art" aria-hidden="true"></span><b>${L("مرشد يَقِـــظ", "Yaqidh guide")}</b></div>
      <p>${esc(L(step.say[0], step.say[1])).replace(ROLE_WORDS, '$1<strong class="ld-role">$2</strong>')}</p>
      <img class="ld-shot" src="assets/demo-step${state.step + 1}.png?v=3" alt="${L("صورة توضيحية: " + step.title[0], "Illustration: " + step.title[1])}">
      <div class="ld-actions">${step.go.map(([act, ar, en, to, kind]) => `<button type="button" class="${kind || "main"}" data-to="${to}">${L(ar, en)}</button>`).join("")}</div></div>`;
    root.innerHTML = `<ol class="ld-chain">${STEPS.map((item, i) => {
      const kind = i < state.step ? "done" : i === state.step ? "now" : "";
      return `<li class="${kind}"${kind === "now" ? ' aria-current="step"' : ""}><span class="ld-node">${kind === "done" ? "✓" : i + 1}</span>
        <div class="ld-link"><span class="ld-title">${L(item.title[0], item.title[1])}</span>${kind === "now" ? card : ""}</div></li>`;
    }).join("")}</ol>${state.step && state.step < STEPS.length - 1 ? `<button type="button" class="restart" data-to="0">${L("ابدأ من جديد", "Start over")}</button>` : ""}`;
    root.querySelectorAll("button[data-to]").forEach(button => button.onclick = () => {
      state.step = Number(button.dataset.to);
      window.guideDemo(L);
      const bubble = root.querySelector(".ld-chain li.now");
      if (bubble && bubble.getBoundingClientRect().top < 0) bubble.scrollIntoView({ block: "center", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    });
  };
})();
