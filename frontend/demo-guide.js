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
    ["developer", "أنت الآن <b>المطوّر</b>. اضغط <em>«ارفع على GitHub»</em>، وسيفحص <b>يَقِــــظ</b> تلقائيًا.", "You are the <b>developer</b>. Press <em>Push to GitHub</em> and <b>Yaqidh</b> checks automatically.", [["push","ارفع على GitHub","Push to GitHub"]]],
    ["developer", "<b>يَقِــــظ</b> وجد مشكلة واقترح لها إصلاحًا. اقرأه أولًا، ثم ارفع التعديل.", "<b>Yaqidh</b> found a problem and suggested a fix. Read it first, then push.", [["read","اقرأ الإصلاح","Read the fix"],["push","ارفع التعديل","Push the fix"]]],
    ["qa", "أنت الآن <b>مراجع الجودة</b>. وافق على الطلب.", "You are the <b>QA reviewer</b>. Approve the request.", [["qa_approve","موافقة","Approve"]]],
    ["developer", "الفحص الأمني وجد ثغرات واقترح لها إصلاحًا.", "The security scan found vulnerabilities and suggested fixes.", [["push","ارفع التعديل","Push the fix"]]],
    ["developer", "بقيت ثغرة متوسطة. اضغط <em>«طلب استثناء»</em> تحت <b>ثغرات أمنية متوسطة</b>.", "One medium vulnerability remains. Press <em>Request exception</em> under <b>Medium security findings</b>.", [["find","ودّني للزر","Show me the button"]]],
    ["security", "أنت الآن <b>مراجع الأمن</b>. وافق على <em>الاستثناء</em> ثم على <em>الإطلاق</em>.", "You are the <b>security reviewer</b>. Approve the <em>exception</em>, then the <em>release</em>.", [["find","ودّني للزر","Show me the button"]]],
    [null, "المنتج جاهز للإطلاق.", "The product is ready to release.", []]
  ];

  const style = document.createElement("style");
  style.textContent = ".yg{position:fixed;z-index:59;inset-inline:0;bottom:12px;margin:auto;width:min(360px,92%);padding:12px 14px;border-radius:18px;background:#f1eefb;color:#1b1530;box-shadow:0 10px 30px #0009;font-size:.86rem;line-height:1.7}.yg header{display:flex;align-items:center;justify-content:space-between;gap:8px;font-weight:700;background:none;border:0;padding:0;position:static;min-height:0}.yg header b{color:#5b21d6}.yg header span{font-size:.75rem;color:#6b6486;font-weight:400;margin-inline-start:auto}.yg p{margin:6px 0 0}.yg p b{color:#5b21d6}.yg p em{color:#db2777;font-style:normal;font-weight:700}.yg button{font-family:inherit;font-weight:700;cursor:pointer;border-radius:10px;border:1px solid #c9bdf0;background:none;color:#1b1530;padding:6px 12px}.yg button.main{background:linear-gradient(125deg,#8144ff,#5620ce);color:#fff;border-color:transparent}.yg div{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.yg-find #details .fix,.yg-find #sec-exceptions button[data-release=PR-128][data-finding],.yg-find [data-act=exc],.yg-find [data-act=approveform],.yg-find [data-act=approve]{outline:3px solid #db2777;outline-offset:3px}.yg .again{border:0;padding:8px 0 0;color:#5b21d6;text-decoration:underline;text-underline-offset:3px}.yg.closed{inset-inline:auto 12px;width:auto;padding:0;background:none;box-shadow:none}";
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
  // Scroll to the dashboard's own button and ring it, so the visitor presses it there.
  // ننزل للزر في اللوحة ونحط حوله إطار، والزائر يضغطه بنفسه.
  async function find(button) {
    button.disabled = false;
    // Other sample requests have their own buttons, so aim at #128 only. / طلبات ثانية لها أزرارها، فنقصد 128.
    let selector = '#sec-exceptions button[data-release="PR-128"][data-finding]';
    if (current === "security") {
      // The approval buttons sit inside the request, so open it first.
      // أزرار الموافقة داخل الطلب، فنفتحه أول.
      selector = '[data-act="exc"],[data-act="approveform"],[data-act="approve"]';
      // Another request may be open, so go to the list and open #128.
      // ممكن طلب ثاني مفتوح، فنروح للقائمة ونفتح 128.
      const open128 = () => document.querySelector('[data-act="open"][data-id="PR-128"]');
      document.querySelector('[data-act="page"][data-id="requests"]')?.click();
      for (let i = 0; i < 20 && !open128(); i++) await new Promise(done => setTimeout(done, 150));
      open128()?.click();
      await new Promise(done => setTimeout(done, 400));
    } else document.querySelector('#desk-nav [data-view="overview"]')?.click();
    let target = null;
    for (let i = 0; i < 20 && !(target = document.querySelector(selector)); i++) await new Promise(done => setTimeout(done, 150));
    if (!target) return;
    // The request view can redraw once after opening, so wait and take the button again.
    // صفحة الطلب ممكن تنرسم مرة ثانية بعد الفتح، فننتظر ونمسك الزر من جديد.
    await new Promise(done => setTimeout(done, 500));
    // The exception button sits inside folded rows, so unfold them.
    // زر الاستثناء داخل صفوف مطوية، فنفتحها.
    for (let row = document.querySelector(selector)?.closest("details"); row; row = row.parentElement.closest("details")) row.open = true;
    await new Promise(done => setTimeout(done, 200));
    const box = document.querySelector(selector)?.getBoundingClientRect();
    if (box) window.scrollTo({top: scrollY + box.top - innerHeight / 3, behavior: "instant"});
    document.body.classList.add("yg-find");
  }
  // Open request #128 where the suggested fix and its code change are shown.
  // نفتح طلب 128 عند الإصلاح المقترح وتعديل الكود.
  async function read(button) {
    button.disabled = false;
    const wait = async selector => {
      let found = null;
      for (let i = 0; i < 20 && !(found = document.querySelector(selector)); i++) await new Promise(done => setTimeout(done, 150));
      return found;
    };
    document.querySelector('#desk-nav [data-view="overview"]')?.click();
    (await wait('#actions [data-preview$=":128"]'))?.click();
    (await wait('#actions [data-inspect$=":128"]'))?.click();
    const fix = await wait("#details .fix");
    if (!fix) return;
    await new Promise(done => setTimeout(done, 300));
    window.scrollTo({top: scrollY + document.querySelector("#details .fix").getBoundingClientRect().top - 90, behavior: "instant"});
    document.body.classList.add("yg-find");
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
    if (closed) { box.innerHTML = `<button type="button" class="main" data-open>${L("مرشد يَقِــــظ","Yaqidh guide")}</button>`; return; }
    box.innerHTML = `<header><b>${L("مرشد يَقِــــظ","Yaqidh guide")}</b><span>${L("الخطوة","Step")} ${step+1} ${L("من","of")} ${steps.length}</span>${step ? `<button type="button" data-back aria-label="${L("الخطوة السابقة","Previous step")}" title="${L("الخطوة السابقة","Previous step")}">${L("→","←")}</button>` : ""}<button type="button" data-close aria-label="${L("إغلاق المرشد","Close the guide")}">✕</button></header>
      <p>${mine ? L(ar,en) : L(`الدور الآن على <b>${names[who][0]}</b>.`, `Now it is the <b>${names[who][1]}</b>'s turn.`)}</p>
      <div>${mine ? actions.map(([id,a,e],i) => `<button type="button" class="${i ? "" : "main"}" data-act="${id}">${L(a,e)}</button>`).join("")
        : `<button type="button" class="main" data-go="${who}">${L("انتقل إلى","Go to")} ${L(...names[who])}</button>`}</div>
      <button type="button" class="again" data-restart>${L("ابدأ من جديد","Start over")}</button>`;
  }
  box.addEventListener("click", event => {
    const button = event.target.closest("button");
    if (!button) return;
    if (button.hasAttribute("data-close")) { sessionStorage.setItem(CLOSED,"1"); draw(); return; }
    if (button.hasAttribute("data-open")) { sessionStorage.removeItem(CLOSED); draw(); return; }
    button.disabled = true;
    if (button.hasAttribute("data-back")) back(); else if (button.hasAttribute("data-restart")) restart(); else if (button.dataset.go) go(button.dataset.go); else if (button.dataset.act === "find") find(button); else if (button.dataset.act === "read") read(button); else act(button.dataset.act);
  });
  // Decisions made on the dashboard itself move the story, so keep checking.
  // القرارات من أزرار اللوحة نفسها تحرّك القصة، فنتابعها.
  async function check() {
    const res = await fetch("/api/demo/story",{cache:"no-store"}).catch(() => null);
    if (!res || !res.ok) return;
    const before = step;
    step = (await res.json()).step;
    draw();
    // A decision on the dashboard passed the turn on, so take the visitor there.
    // القرار من اللوحة نقل الدور، فنودّي الزائر لواجهة صاحبه.
    const who = steps[step][0];
    if (before !== null && before !== step && who && who !== current && !sessionStorage.getItem(CLOSED)) setTimeout(() => go(who), 1800);
  }
  new MutationObserver(draw).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
  // A reload or the back button can land on another role's page. Enter that role, so no sign-in form shows.
  // التحديث أو زر الرجوع ممكن يفتح واجهة دور ثاني، فندخّل الزائر فيه بدل صفحة الدخول.
  fetch("/api/session",{cache:"no-store"}).then(r => r.json()).then(session => { if (session.role !== current) go(current); }).catch(() => {});
  check();
  setInterval(check, 2000);
})();
