// Guided demo for the landing page: a small agent walks the visitor through one request,
// playing developer, QA and security in turn. Everything here is a local replay with fake data.
// سيناريو تجريبي على الصفحة الرئيسية: وكيل صغير يرافق الزائر في طلب واحد ويمرّ على الأدوار الثلاثة. محاكاة محلية ببيانات وهمية.

(() => {
  const esc = text => String(text).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const agentIcon = "M12 2Q12 12 2 12Q12 12 12 22Q12 12 22 12Q12 12 12 2M20 2v5M17.5 4.5h5";
  const ROLES = [["developer", "المطوّر", "Developer"], ["qa", "فريق ضمان الجودة", "Quality team"], ["security", "فريق الأمن السيبراني", "Security team"], ["release", "الإصدار", "Release"]];

  // Each step: who plays, what the agent says, and the buttons. Its screen is assets/demo-step<n>.png.
  // كل خطوة: الدور الحالي، كلام الوكيل، والأزرار. وصورتها assets/demo-step<n>.png
  // after: where a new push goes when a reviewer sent the request back to this step.
  // after: الخطوة اللي يوصلها الرفع الجديد بعد ما يرجّع المراجع الطلب.
  const STEPS = [
    { role: 0, title: ["المطوّر يرفع الطلب", "Developer pushes"], say: ["أنت الآن في دور المطوّر. اضغط على «ارفع على GitHub»، وسيبدأ يَقِــــظ بفحص التغييرات تلقائيًا.", "You are now in the developer role. Press “Push to GitHub” and Yaqidh will start checking the changes automatically."],
      go: [["ارفع على GitHub", "Push to GitHub", 1]] },
    { role: 0, after: 2, title: ["فحص ضمان الجودة", "Quality check"], say: ["يَقِــــظ الآن مختبر جودة (Quality Assurance Tester).", "Yaqidh is now your quality assurance tester."],
      extra: "demo-step2b.png?v=21", alt: ["المطوّر يقبل الإصلاح المقترح على الجوال", "the developer accepts the suggested fix on a phone"],
      then: ["وأنت الآن في دور المطوّر.", "And you are now in the developer role."],
      // Shown one after another instead of a screenshot, so the testing is seen happening. / تظهر وحدة بعد وحدة بدل الصورة.
      checks: [["ok", "فتح التطبيق في المتصفح", "Opened the app in a browser"], ["ok", "جرّب الخصائص المطلوبة", "Tried the required features"], ["bad", "وجد مشكلة وحدّد مكانها", "Found a problem and located it"], ["ok", "اقترح إصلاحًا وجرّبه في نسخة معزولة ونجح", "Suggested a fix; it passed on an isolated copy"]],
      go: [["اعتمد الإصلاح وارفعه", "Approve the fix and push", 2]] },
    { role: 1, title: ["موافقة ضمان الجودة", "Quality approval"], say: ["يَقِــــظ الآن أعاد الفحص تلقائيًا على النسخة الجديدة ونجحت كل الاختبارات.\nدورك الآن مراجع ضمان الجودة البشري: وافق على الطلب.", "Yaqidh re-ran the check on the new revision and every test passed.\nYou are the human quality reviewer: approve the request."],
      go: [["موافقة ضمان الجودة", "Approve quality", 3]] },
    { role: 0, after: 4, title: ["فحص الأمن السيبراني", "Security check"], say: ["يَقِــــظ الآن مختبر الأمن السيبراني (Security Tester).", "Yaqidh is now your Security Tester."],
      extra: "demo-step4b.png", alt: ["المطوّر يوافق على إصلاح أمني على الجوال", "the developer approves a security fix on a phone"],
      checks: [["ok", "بدأ الفحص الأمني وشغّل أداتَي Semgrep وTrivy", "Started the security check and ran Semgrep and Trivy"], ["bad", "رصد ثغرات خطيرة وثغرة متوسطة", "Found high findings and a medium one"], ["ok", "اقترح إصلاحًا وجرّبه في نسخة معزولة ونجح", "Suggested a fix; it passed on an isolated copy"]],
      then: ["وأنت الآن في دور المطوّر.", "And you are now in the developer role."],
      go: [["اعتمد الإصلاح وارفعه", "Approve the fix and push", 4]] },
    { role: 0, title: ["طلب الاستثناء", "Exception request"], say: ["يَقِــــظ الآن أعاد الفحص تلقائيًا على النسخة الجديدة و أُغلقت الثغرات الخطيرة، وبقيت ثغرة واحدة متوسطة.\nدورك الآن كـ مطوّر: تبي تطلب لها استثناءً من فريق الأمن السيبراني.", "Yaqidh re-scanned the new revision: the high findings are closed and one medium finding remains.\nYou are now in the developer role: ask the security team for an exception."],
      go: [["طلب استثناء", "Request exception", 5]] },
    { role: 2, title: ["قرار الاستثناء", "Exception decision"], say: ["وصل طلب الاستثناء من المطوّر. دورك الآن مراجع الأمن السيبراني البشري: وافق على الاستثناء.", "The developer's exception request arrived. You are the human security reviewer: approve the exception."],
      go: [["الموافقة على الاستثناء", "Approve exception", 6]] },
    { role: 2, title: ["موافقة الأمن السيبراني", "Security approval"], say: ["لم تعد هناك ثغرات توقف إطلاق المنتج. دورك الآن مراجع الأمن السيبراني البشري: وافق على إطلاق المنتج أو ارفض.", "Nothing blocks the release now. You are the human security reviewer: approve the release or reject."],
      go: [["الموافقة على الإطلاق", "Approve the release", 7], ["رفض مع السبب", "Reject with a reason", 3, "ghost"]] },
    { role: 3, title: ["الإصدار", "Release"], say: ["المنتج جاهز للإطلاق.", "The product is ready to release."],
      go: [["ابدأ من جديد", "Start over", 0]] }
  ];
  const RETURNED = ["المراجع رجّع الطلب للمطوّر. دورك الآن مطوّر: عدّل الكود وارفعه من جديد ليفحصه يَقِــــظ مرة أخرى.", "The reviewer sent the request back. You are the developer: change the code and push again so Yaqidh re-checks it."];

  // The visitor's current role stands out in colour. / دور الزائر الحالي بلون مميز.
  const ROLE_WORDS = /(دورك الآن كـ |دورك الآن |أنت الآن في دور |وأنت الآن في دور |you are now in the |You are (?:now in the |the )?)(المطوّر|مطوّر|مراجع ضمان الجودة البشري|مراجع الأمن السيبراني البشري|developer|human QA reviewer|human security reviewer)/;

  const NAMES = /يَقِــــظ|Yaqidh|Quality Assurance Tester|quality assurance tester|Security Tester/g;

  // One line icon per step, in the steps' order. / أيقونة لكل خطوة بنفس ترتيبها.
  const ICONS = [
    "M12 16V4M7 9l5-5 5 5M5 20h14",
    "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14M16 16l4.5 4.5",
    "M9 4a4 4 0 1 0 0 8 4 4 0 0 0 0-8M2.5 20c1-4 3.5-5.5 6.5-5.5 1.5 0 2.800.4 3.900 1.200M14.500 17.500l2.200 2.200 4.300-4.400",
    "M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6z",
    "M14 3H6v18h12V7zM14 3v4h4M12 11v6M9 14h6",
    "M12 4v16M7 20h10M5 7h14M5 7l-3 6a3 3 0 0 0 6 0zM19 7l-3 6a3 3 0 0 0 6 0z",
    "M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-4.500",
    "M5 15c-1.500 1-2 5-2 6 1 0 5-.5 6-2M9 15l-1-4c2-5 6-8 13-8 0 7-3 11-8 13l-4-1zM15 8.500h.01"
  ];
  const icon = i => `<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ICONS[i]}"/></svg>`;

  window.guideDemo = function (L) {
    // Every picture is shown as a phone screen. / كل صورة تنعرض كشاشة جوال.
    // The phone shows the opposite theme to the page, so it stands out. / الجوال يعكس مظهر الموقع عشان يبرز.
    const shot = (file, alt, white) => `<div class="ld-phone${white ? " white" : ""}">${[["light", file], ["dark", file.replace(".png", "-dark.png")]].map(([theme, src]) => `<img class="shot-${theme}" src="assets/${src}" alt="${L("صورة توضيحية: " + alt[0], "Illustration: " + alt[1])}">`).join("")}</div>`;
    const root = document.getElementById("guide");
    if (!root) return;
    const state = window.guideDemo.state || (window.guideDemo.state = { step: 0 });
    // Steps already visited, so the visitor can walk back. / الخطوات اللي مرّ عليها، عشان يقدر يرجع.
    state.past = state.past || [];
    const step = STEPS[state.step];
    const say = state.returned ? RETURNED : step.say;
    const go = state.returned ? [["ارفع من جديد", "Push again", step.after]] : step.go;
    // The story is a chain: finished links turn green, only the current one is open.
    // القصة سلسلة: الحلقات المنتهية خضراء، والحالية وحدها مفتوحة.
    const card = `<div class="ld-card" role="status"><div class="ld-head"><span class="ld-art" aria-hidden="true"></span><b>${L("مرشد يَقِــــظ", "Yaqidh guide")}</b>${state.past.length ? `<button type="button" class="ld-back" data-prev aria-label="${L("الخطوة السابقة", "Previous step")}" title="${L("الخطوة السابقة", "Previous step")}"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></button>` : ""}</div>
      <p>${esc(L(say[0], say[1])).replace(ROLE_WORDS, '$1<strong class="ld-role">$2</strong>').replace(NAMES, '<strong class="ld-role">$&</strong>')}</p>
      ${step.checks && !state.returned ? `<ul class="ld-checks">${step.checks.map(([kind, ar, en]) => `<li class="${kind}"><i aria-hidden="true">${kind === "ok" ? "✓" : "✕"}</i><span>${L(ar, en)}</span></li>`).join("")}</ul><p class="ld-then">${esc(L(step.then[0], step.then[1])).replace(ROLE_WORDS, '$1<strong class="ld-role">$2</strong>')}</p>` : ""}
      ${shot(step.extra && !state.returned ? step.extra.split("?")[0] + "?v=21" : `demo-step${state.step + 1}.png?v=21`, step.extra && !state.returned ? step.alt : step.title, state.step === 0)}
      <div class="ld-actions">${go.map(([ar, en, to, kind]) => `<button type="button" class="${kind || "main"}" data-to="${to}"${kind ? " data-back" : ""}>${L(ar, en)}</button>`).join("")}</div></div>`;
    // All numbers sit in one column beside the card, none above or below it. / الأرقام بعمود واحد بجنب البطاقة، مو فوقها ولا تحتها.
    root.innerHTML = `<div class="ld-row"><ol class="ld-chain">${STEPS.map((item, i) => {
      const kind = i < state.step ? "done" : i === state.step ? "now" : "";
      return `<li class="${kind}"${kind === "now" ? ' aria-current="step"' : ""} aria-label="${L(item.title[0], item.title[1])}"><span class="ld-node">${kind === "done" ? "✓" : icon(i)}</span>${i <= state.step ? `<small class="ld-name">${L(item.title[0], item.title[1])}</small>` : ""}</li>`;
    }).join("")}</ol><div class="ld-main">${card}</div></div>${state.past.length && state.step < STEPS.length - 1 ? `<button type="button" class="restart" data-to="0">${L("ابدأ من جديد", "Start over")}</button>` : ""}`;
    const show = () => {
      window.guideDemo(L);
      // Always bring the new step's number to the top, so the move is seen. / رقم الخطوة الجديدة يطلع فوق دائماً عشان يبان الانتقال.
      const now = root.querySelector(".ld-row"), header = document.querySelector("header");
      if (now) window.scrollTo({ top: window.scrollY + now.getBoundingClientRect().top - (header?.getBoundingClientRect().bottom || 0) - 16,
        behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    };
    const move = button => {
      const to = Number(button.dataset.to);
      // Starting over forgets the path. / «ابدأ من جديد» يمسح اللي مرّ.
      if (to === 0) state.past = []; else state.past.push({ step: state.step, returned: state.returned });
      state.step = to;
      state.returned = button.hasAttribute("data-back");
      show();
    };
    const previous = root.querySelector("button[data-prev]");
    if (previous) previous.onclick = () => { Object.assign(state, state.past.pop()); show(); };
    // A developer push is followed by a short scan before the next screen. / بعد رفع المطوّر لحظة فحص قبل الشاشة التالية.
    const pushes = step.role === 0 && step !== STEPS[4];
    root.querySelectorAll("button[data-to]").forEach(button => button.onclick = () => {
      if (!pushes || !button.closest(".ld-actions")) return move(button);
      root.querySelectorAll(".ld-actions button, .ld-back").forEach(other => other.disabled = true);
      root.querySelector(".ld-card p").textContent = L("يَقِــــظ يفحص الطلب...", "Yaqidh is checking the request...");
      setTimeout(() => move(button), 2200);
    });
  };
})();
