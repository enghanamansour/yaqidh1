// The Yaqidh guide inside the dashboards: says what happened and what to do next.
// مرشد يَقِـــظ داخل اللوحات: يقول وش صار ووش الخطوة الجاية.
(() => {
  const current = location.pathname.endsWith("security.html") ? "security" : location.pathname.endsWith("qa.html") ? "qa" : new URLSearchParams(location.search).get("role");
  if (!["developer","qa","security"].includes(current) || !sessionStorage.getItem("yaqidhDemo")) return;
  const L = (ar, en) => document.documentElement.lang === "en" ? en : ar;
  const json = {"Content-Type":"application/json"};
  const names = {developer:["المطوّر","developer"], qa:["مراجع ضمان الجودة","Quality reviewer"], security:["مراجع الأمن السيبراني","security reviewer"]};

  // Each step: who acts, what the guide says, and the buttons that act from the bubble.
  // لكل خطوة: من دوره، وش يقول المرشد، والأزرار اللي تنفّذ من الفقاعة.
  const steps = [
    ["developer", "أنت الآن <b>المطوّر</b>. اضغط <em>«ارفع على GitHub»</em>، وسيفحص <b>يَقِــــظ</b> تلقائيًا.", "You are the <b>developer</b>. Press <em>Push to GitHub</em> and <b>Yaqidh</b> checks automatically.", [["push","ارفع على GitHub","Push to GitHub"]]],
    ["developer", "اكتشف <b>يَقِــــظ</b> مشكلة واقترح إصلاحها.<br>نجح الإصلاح في التجربة المعزولة، والقرار لك.", "<b>Yaqidh</b> found a problem and suggested a fix.<br>The fix passed the isolated test. Your call.", [["push","وافق على الإصلاح","Approve the fix"]]],
    ["qa", "أنت الآن <b>مراجع ضمان الجودة</b>. وافق على الطلب.", "You are the <b>quality reviewer</b>. Approve the request.", [["qa_approve","موافقة","Approve"]]],
    ["developer", "الفحص الأمني وجد ثغرات واقترح لها إصلاحًا. اقرأها، ثم وافق على الإصلاح.", "The security scan found vulnerabilities and suggested fixes. Read them, then approve.", [["push","وافق على الإصلاح","Approve the fix"]]],
    ["developer", "بقيت ثغرة متوسطة. اضغط <em>«طلب استثناء»</em> تحت <b>ثغرات أمنية متوسطة</b>.", "One medium vulnerability remains. Press <em>Request exception</em> under <b>Medium security findings</b>.", []],
    ["security", "أنت الآن <b>مراجع الأمن السيبراني</b>. وافق على <em>الاستثناء</em> ثم على <em>الإطلاق</em>.", "You are the <b>security reviewer</b>. Approve the <em>exception</em>, then the <em>release</em>.", []],
    [null, "المنتج جاهز للإطلاق.", "The product is ready to release.", []]
  ];

  const style = document.createElement("style");
  style.textContent = ".yg{position:fixed;z-index:59;inset-inline:0;bottom:12px;margin:auto;width:min(360px,92%);padding:12px 14px;border-radius:18px;background:#f1eefb;color:#1b1530;box-shadow:0 10px 30px #0009;font-size:.86rem;line-height:1.7}.yg header{display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:700;background:none;border:0;padding:0;position:static;min-height:0}.yg header b{color:#5b21d6}.yg header span{font-size:.75rem;color:#6b6486;font-weight:400;margin-inline-start:auto}.yg p{margin:6px 0 0}.yg p b{color:#5b21d6}.yg p em{color:#db2777;font-style:normal;font-weight:700}.yg button{font-family:inherit;font-weight:700;cursor:pointer;border-radius:10px;border:1px solid #c9bdf0;background:none;color:#1b1530;padding:6px 12px}.yg button.main{background:linear-gradient(125deg,#8144ff,#5620ce);color:#fff;border-color:transparent}.yg div{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.yg .again{border:0;padding:8px 0 0;color:#5b21d6;text-decoration:underline;text-underline-offset:3px}.yg.closed{inset-inline:auto 12px;width:auto;padding:0;background:none;box-shadow:none}";
  style.textContent += ".yg-spot{position:fixed;z-index:58;pointer-events:none;border:3px solid #ff4fc4;border-radius:16px;box-shadow:0 0 0 200vmax #07031299,0 0 24px 6px #ff4fc4aa;animation:yg-pulse 1.4s ease-in-out infinite}.yg-spot[hidden]{display:none}@keyframes yg-pulse{50%{border-color:#b98cff;box-shadow:0 0 0 200vmax #07031299,0 0 8px 2px #b98cffaa}}.yg ol{display:flex;gap:4px;margin:8px 0 2px;padding:0;list-style:none}.yg ol li{flex:1;height:5px;border-radius:9px;background:#d8cff3}.yg ol li.done{background:#6d28d9}.yg ol li.now{background:linear-gradient(90deg,#ed36d5,#905aff)}.yg{border:2px solid #8b5cf6;font-size:.92rem}";
  document.head.append(style);
  const box = document.createElement("aside");
  box.className = "yg";
  document.body.append(box);
  new ResizeObserver(() => document.documentElement.style.setProperty("--yg-space", box.offsetHeight + 22 + "px")).observe(box);
  document.body.style.paddingBottom = "200px";

  // Closing is remembered across roles, and a small button brings the guide back.
  // الإغلاق يبقى مع تبديل الأدوار، وزر صغير يرجّع المرشد.
  const CLOSED = "yaqidhGuideClosed";
  let step = null, shown = "";
  async function restart() {
    const res = await fetch("/api/demo/story",{method:"POST",headers:json,body:JSON.stringify({action:"reset"})}).catch(() => null);
    if (res && res.ok) go("developer");
  }
  // One step back, then on to whoever acted in it. / خطوة للوراء، ونروح لصاحبها.
  async function back() {
    const res = await fetch("/api/demo/story",{method:"POST",headers:json,body:JSON.stringify({action:"back"})}).catch(() => null);
    if (res && res.ok) go(steps[(await res.json()).step][0] || current);
  }
  async function act(action) {
    const res = await fetch("/api/demo/story",{method:"POST",headers:json,body:JSON.stringify({action})}).catch(() => null);
    // Move to whoever acts next. The page loads again, so it shows the new step.
    // ننتقل لواجهة صاحب الدور الجاي، والصفحة تنحمّل من جديد بالخطوة الجديدة.
    if (res && res.ok) go(steps[(await res.json()).step][0] || current);
  }
  // Take the visitor to the place of the current step and light it up.
  // نودّي الزائر لمكان الخطوة الحالية ونضوّيه.
  const spot = document.createElement("div");
  spot.className = "yg-spot";
  spot.hidden = true;
  document.body.append(spot);
  let target = null;
  function clear() { target = null; spot.hidden = true; }
  (function follow() {
    if (target) {
      const el = document.querySelector(target), r = el && el.getBoundingClientRect();
      spot.hidden = !r || !r.height;
      if (!spot.hidden) Object.assign(spot.style, {top:r.top - 6 + "px", left:r.left - 6 + "px", width:r.width + 12 + "px", height:r.height + 12 + "px"});
    }
    requestAnimationFrame(follow);
  })();
  const pause = ms => new Promise(done => setTimeout(done, ms));
  async function wait(selector) {
    let found = null;
    for (let i = 0; i < 60 && !(found = document.querySelector(selector)); i++) await pause(150);  // slow phones and first loads
    return found;
  }
  // For each step: open what is needed, and return what to light up. / لكل خطوة: نفتح المطلوب ونرجّع اللي نضوّيه.
  const places = {
    async 1() {
      document.querySelector('#desk-nav [data-view="overview"]')?.click();
      (await wait('#actions [data-preview$=":128"]'))?.click();
      (await wait('#actions [data-inspect$=":128"]'))?.click();
      return "#details .fix";
    },
    async 2() { return "#desks article"; },
    async 3() {
      document.querySelector('#desk-nav [data-view="overview"]')?.click();
      await wait('#sec-exceptions button[data-review^="PR-128|"]');
      // The page redraws after switching view, so take the button after it settles.
      // الصفحة تنرسم من جديد بعد تبديل العرض، فنمسك الزر بعد ما تستقر.
      await pause(400);
      const review = document.querySelector('#sec-exceptions button[data-review^="PR-128|"]');
      if (review?.getAttribute("aria-expanded") === "false") review.click();
      return '#sec-exceptions li.sec-fix:has([data-review^="PR-128|"])';
    },
    async 4() {
      document.querySelector('#desk-nav [data-view="overview"]')?.click();
      return '#sec-exceptions button[data-release="PR-128"][data-finding]';
    },
    async 5() {
      // The approval buttons sit inside the request. Another one may be open, so go to the list and open #128.
      // أزرار الموافقة داخل الطلب، وممكن طلب ثاني مفتوح، فنروح للقائمة ونفتح 128.
      document.querySelector('[data-act="page"][data-id="requests"]')?.click();
      (await wait('[data-act="open"][data-id="PR-128"]'))?.click();
      await pause(400);
      return '[data-act="exc"],[data-act="approveform"],[data-act="approve"]';
    }
  };
  async function show() {
    const at = step;
    if (!places[at] || steps[at][0] !== current) return;
    clear();
    const selector = await places[at]();
    if (!(await wait(selector)) || step !== at) return;
    // The request view can redraw once after opening, so wait before measuring.
    // الصفحة ممكن تنرسم مرة ثانية بعد الفتح، فننتظر قبل القياس.
    await pause(500);
    // Some buttons sit inside folded rows, so unfold them. / بعض الأزرار داخل صفوف مطوية.
    for (let row = document.querySelector(selector)?.closest("details"); row; row = row.parentElement.closest("details")) row.open = true;
    await pause(150);
    const r = document.querySelector(selector)?.getBoundingClientRect();
    if (!r) return;
    window.scrollTo({top: scrollY + r.top - Math.max(90, (innerHeight - box.offsetHeight - r.height) / 2), behavior: "instant"});
    target = selector;
  }
  // A tap anywhere outside the guide turns the light off. / أي ضغطة خارج المرشد تطفي الإضاءة.
  document.addEventListener("click", event => { if (event.isTrusted && !box.contains(event.target)) clear(); }, true);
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
    if (closed) { box.innerHTML = `<button type="button" class="main" data-open>${L("مرشد يَقِــــظ","Yaqidh guide")}</button>`; return; }
    box.innerHTML = `<header><b>${L("مرشد يَقِــــظ","Yaqidh guide")}</b><span>${L("الخطوة","Step")} ${step+1} ${L("من","of")} ${steps.length}</span>${step ? `<button type="button" data-back aria-label="${L("الخطوة السابقة","Previous step")}" title="${L("الخطوة السابقة","Previous step")}">${L("→","←")}</button>` : ""}<button type="button" data-close aria-label="${L("إغلاق المرشد","Close the guide")}">✕</button></header>
      <ol aria-hidden="true">${steps.map((_,i) => `<li class="${i < step ? "done" : i === step ? "now" : ""}"></li>`).join("")}</ol>
      <p>${mine ? L(ar,en) : L(`الدور الآن على <b>${names[who][0]}</b>.`, `Now it is the <b>${names[who][1]}</b>'s turn.`)}</p>
      <div>${mine ? actions.map(([id,a,e],i) => `<button type="button" class="${i ? "" : "main"}" data-act="${id}">${L(a,e)}</button>`).join("")
        : `<button type="button" class="main" data-go="${who}">${L("انتقل إلى","Go to")} ${L(...names[who])}</button>`}</div>
      <button type="button" class="again" data-restart>${L("ابدأ من جديد","Start over")}</button>`;
  }
  box.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.hasAttribute("data-close")) { sessionStorage.setItem(CLOSED,"1"); clear(); draw(); return; }
    if (button.hasAttribute("data-open")) { sessionStorage.removeItem(CLOSED); draw(); return; }
    button.disabled = true;
    // The tap shows at once, while the server answers. / الضغطة تبان فوراً وقت ما السيرفر يرد.
    if (button.dataset.act !== "show") { button.style.opacity = ".55"; button.textContent += "…"; }
    if (button.hasAttribute("data-back")) back(); else if (button.hasAttribute("data-restart")) restart(); else if (button.dataset.go) go(button.dataset.go); else if (button.dataset.act === "show") { button.disabled = false; show(); } else act(button.dataset.act);
  });
  // Decisions made on the dashboard itself move the story, so keep checking.
  // القرارات من أزرار اللوحة نفسها تحرّك القصة، فنتابعها.
  async function check() {
    const res = await fetch("/api/demo/story",{cache:"no-store"}).catch(() => null);
    if (!res || !res.ok) return;
    const before = step;
    step = (await res.json()).step;
    draw();
    if (before !== step) {
      clear();
      if (!sessionStorage.getItem(CLOSED)) setTimeout(show, 250);
    }
    // A decision on the dashboard passed the turn on, so take the visitor there.
    // القرار من اللوحة نقل الدور، فنودّي الزائر لواجهة صاحبه.
    // At the end of the story the visitor goes back to the developer. / نهاية القصة ترجّع الزائر للمطوّر.
    const who = step === steps.length - 1 ? "developer" : steps[step][0];
    if (before !== null && before !== step && who && who !== current && !sessionStorage.getItem(CLOSED)) setTimeout(() => go(who), 700);
  }
  new MutationObserver(draw).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
  // A reload or the back button can land on another role's page. Enter that role, so no sign-in form shows.
  // التحديث أو زر الرجوع ممكن يفتح واجهة دور ثاني، فندخّل الزائر فيه بدل صفحة الدخول.
  fetch("/api/session",{cache:"no-store"}).then(r => r.json()).then(session => { if (session.role !== current) go(current); }).catch(() => {});
  check();
  setInterval(check, 2000);
  // A decision on the dashboard is followed right away, not at the next tick. / قرار اللوحة نتابعه فوراً.
  document.addEventListener("click", event => { if (event.isTrusted && !box.contains(event.target)) setTimeout(check, 600); });
})();
