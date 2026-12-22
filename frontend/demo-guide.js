// The Yaqidh guide inside the dashboards: says what happened and what to do next.
// مرشد يَقِـــظ داخل اللوحات: يقول وش صار ووش الخطوة الجاية.
(() => {
  const current = location.pathname.endsWith("security.html") ? "security" : new URLSearchParams(location.search).get("role");
  if (!["developer","qa","security"].includes(current) || !sessionStorage.getItem("yaqidhDemo")) return;
  const L = (ar, en) => document.documentElement.lang === "en" ? en : ar;
  const json = {"Content-Type":"application/json"};
  const names = {developer:["المطوّر","developer"], qa:["مراجع الجودة","QA reviewer"], security:["مراجع الأمن","security reviewer"]};

  // Each step: who acts, what the guide says, and the buttons that act from the bubble.
  // لكل خطوة: من دوره، وش يقول المرشد، والأزرار اللي تنفّذ من الفقاعة.
  const steps = [
    ["developer", "أنت الآن <b>المطوّر</b>. ارفع طلبك رقم 128 ليبدأ <b>يَقِـــظ</b> فحصه.", "You are the <b>developer</b>. Push request #128 and <b>Yaqidh</b> starts checking it.", [["push","ارفع على GitHub","Push to GitHub"]]],
    ["developer", "فحص الجودة وجد مشكلة: عنوان من مسافات ينحفظ. افتح <b>#128</b> وراجع الاقتراح، ثم ارفع التعديل.", "The QA check found a problem: a title of spaces gets saved. Open <b>#128</b>, review the suggestion, then push.", [["push","ارفع التعديل","Push the fix"]]],
    ["qa", "نجح فحص الجودة. دورك كمراجع جودة: وافق، أو أرجع الطلب للمطوّر.", "The QA check passed. As the QA reviewer, approve it or return it.", [["qa_approve","موافقة","Approve"],["qa_return","أرجع للمطوّر","Return"]]],
    ["developer", "الجودة وافقت، والفحص الأمني وجد ثغرات. راجع <b>الإصلاحات الأمنية المقترحة</b> في لوحتك، ثم ارفع التعديل.", "QA approved, and the security scan found vulnerabilities. Review the <b>proposed security fixes</b>, then push.", [["push","ارفع التعديل","Push the fix"]]],
    ["developer", "أُغلقت الثغرات العالية وبقيت متوسطة. اضغط <b>«طلب استثناء»</b> على الثغرة في <b>#128</b>.", "The high ones are closed; one medium remains. Press <b>Request exception</b> on <b>#128</b>.", []],
    ["security", "دورك كمراجع أمن: افتح <b>PR-128</b>، وافق على الاستثناء ثم وافق على الإطلاق، أو ارفض.", "As the security reviewer, open <b>PR-128</b>, approve the exception and then the release, or reject.", []],
    [null, "انتهت القصة: الطلب <b>#128</b> جاهز للإطلاق، والموافقة مربوطة بنسخة الكود.", "Done: request <b>#128</b> is ready to release, approved for this exact revision.", []]
  ];

  const style = document.createElement("style");
  style.textContent = ".yg{position:fixed;z-index:59;inset-inline:0;bottom:12px;margin:auto;width:min(360px,92%);padding:12px 14px;border-radius:18px;background:#f1eefb;color:#1b1530;box-shadow:0 10px 30px #0009;font-size:.86rem;line-height:1.7}.yg header{display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:700;background:none;border:0;padding:0;position:static;min-height:0}.yg header b{color:#5b21d6}.yg header span{font-size:.75rem;color:#6b6486;font-weight:400;margin-inline-start:auto}.yg p{margin:6px 0 0}.yg p b{color:#5b21d6}.yg button{font-family:inherit;font-weight:700;cursor:pointer;border-radius:10px;border:1px solid #c9bdf0;background:none;color:#1b1530;padding:6px 12px}.yg button.main{background:linear-gradient(125deg,#8144ff,#5620ce);color:#fff;border-color:transparent}.yg div{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.yg .again{border:0;padding:8px 0 0;color:#5b21d6;text-decoration:underline;text-underline-offset:3px}.yg.closed{inset-inline:auto 12px;width:auto;padding:0;background:none;box-shadow:none}";
  document.head.append(style);
  const box = document.createElement("aside");
  box.className = "yg";
  document.body.append(box);
  document.body.style.paddingBottom = "200px";

  // Closing is remembered across roles, and a small button brings the guide back.
  // الإغلاق يبقى مع تبديل الأدوار، وزر صغير يرجّع المرشد.
  const CLOSED = "yaqidhGuideClosed";
  let step = null, shown = "";
  async function restart() {
    const res = await fetch("/api/demo/story",{method:"POST",headers:json,body:JSON.stringify({action:"reset"})}).catch(() => null);
    if (res && res.ok) go("developer");
  }
  async function act(action) {
    const res = await fetch("/api/demo/story",{method:"POST",headers:json,body:JSON.stringify({action})}).catch(() => null);
    // The dashboard reads its data once, so reload it to show the new step.
    // اللوحة تقرأ بياناتها مرة، فنعيد تحميلها لتطلع الخطوة الجديدة.
    if (res && res.ok) location.reload();
  }
  async function go(role) {
    const res = await fetch("/api/demo/enter",{method:"POST",headers:json,body:JSON.stringify({role})}).catch(() => null);
    if (res && res.ok) location.assign(role === "security" ? "/security.html" : "/?role=" + role + "&demo=1");
  }
  function draw() {
    if (step === null) return;
    const [who, ar, en, actions] = steps[step];
    const mine = !who || who === current;
    const closed = !!sessionStorage.getItem(CLOSED);
    const key = [step, closed, document.documentElement.lang].join();
    if (key === shown) return;
    shown = key;
    box.classList.toggle("closed", closed);
    if (closed) { box.innerHTML = `<button type="button" class="main" data-open>${L("مرشد يَقِـــظ","Yaqidh guide")}</button>`; return; }
    box.innerHTML = `<header><b>${L("مرشد يَقِـــظ","Yaqidh guide")}</b><span>${L("الخطوة","Step")} ${step+1} ${L("من","of")} ${steps.length}</span><button type="button" data-close aria-label="${L("إغلاق المرشد","Close the guide")}">✕</button></header>
      <p>${mine ? L(ar,en) : L(`الدور الآن على <b>${names[who][0]}</b>.`, `Now it is the <b>${names[who][1]}</b>'s turn.`)}</p>
      <div>${mine ? actions.map(([id,a,e],i) => `<button type="button" class="${i ? "" : "main"}" data-act="${id}">${L(a,e)}</button>`).join("")
        : `<button type="button" class="main" data-go="${who}">${L("بدّل إلى","Switch to")} ${L(...names[who])}</button>`}</div>
      <button type="button" class="again" data-restart>${L("↻ ابدأ من جديد","↻ Start over")}</button>`;
  }
  box.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.hasAttribute("data-close")) { sessionStorage.setItem(CLOSED,"1"); draw(); return; }
    if (button.hasAttribute("data-open")) { sessionStorage.removeItem(CLOSED); draw(); return; }
    button.disabled = true;
    if (button.hasAttribute("data-restart")) restart(); else if (button.dataset.go) go(button.dataset.go); else act(button.dataset.act);
  });
  // Decisions made on the dashboard itself move the story, so keep checking.
  // القرارات من أزرار اللوحة نفسها تحرّك القصة، فنتابعها.
  async function check() {
    const res = await fetch("/api/demo/story",{cache:"no-store"}).catch(() => null);
    if (res && res.ok) { step = (await res.json()).step; draw(); }
  }
  new MutationObserver(draw).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
  check();
  setInterval(check, 2000);
})();
