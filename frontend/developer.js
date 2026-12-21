"use strict";

const $ = id => document.getElementById(id);
const labels = {
  title:["لوحة المطوّر","Developer dashboard"], subtitle:["تابع طلبات الدمج، وراجع نتائج الفحص والإصلاحات المجرّبة.","Track pull requests, review findings, and inspect verified fixes."],
  demo:["بيانات تجريبية","Demo data"], repos:["كل المستودعات","All repositories"], repoLabel:["المستودع","Repository"],
  language:["English","العربية"], theme:["تبديل المظهر","Toggle theme"], pulls:["طلبات الدمج","Pull requests"],
  search:["ابحث بالعنوان أو رقم الطلب","Search by title or PR number"], all:["كل الحالات","All statuses"],
  status:["حالة الفحص","Scan status"], ready_for_qa_review:["جاهز لمراجعة الجودة","Ready for human QA"],
  needs_fix:["يحتاج إصلاحًا","Needs a fix"], fix_ready_for_developer:["اقتراح جاهز لمراجعتك","Verified fix to review"],
  check_error:["تعذّر إكمال الفحص","Scan could not finish"], running:["جاري الفحص","Scan in progress"],
  summary:["التقرير","Report"], versions:["سجل النسخ","Revision history"], back:["العودة للطلبات","Back to requests"],
  revision:["النسخة المفحوصة","Scanned revision"], current:["النسخة الحالية","Current revision"], prior:["نسخة سابقة","Earlier revision"],
  findings:["المشاكل المكتشفة","Findings"], expected:["المتوقع","Expected"], actual:["الفعلي","Actual"],
  attempts:["تجارب الإصلاح المعزولة","Isolated fix trials"], proven:["إصلاح مجرّب","Verified fix"],
  copy:["نسخ التعديل","Copy patch"], copied:["تم نسخ التعديل","Patch copied"], copyError:["تعذّر النسخ. يمكنك تحديد التعديل ونسخه.","Copy failed. You can select and copy the patch."],
  noFix:["لم يتوفر اقتراح اجتاز الفحص المعزول.","No proposal passed isolated verification."],
  clean:["اجتازت نسخة طلب الدمج الفحص الآلي. القرار التالي لدى فريق الجودة.","The PR revision passed automated checks. Human QA is next."],
  pending:["هذه الجولة قيد الفحص.","This revision is being checked."],
  qa_rejected:["رفض فريق الجودة","QA rejected"], security_rejected:["رفض فريق الأمن","Security rejected"], released:["تم الإصدار","Released"],
  timeline:["سجل الأحداث","Activity"], opened:["بدأت جولة للنسخة","Revision review started"], checked:["سُجلت نتيجة الفحص","Scan result recorded"],
  qa_ready:["جاهز لمراجعة الجودة البشرية","Ready for human QA review"], qa_approved:["وافق فريق الجودة","Human QA approved"],
  staging:["الدمج إلى staging مسموح","Merge to staging allowed"], security_running:["بدأ الفحص الأمني","Security scan started"],
  security_approved:["وافق فريق الأمن","Human security approved"], qa_rescan:["إعادة فحص الجودة","QA rescan"], security_rescan:["إعادة الفحص الأمني","Security rescan"],
  analytics:["تحليلات الفحص","Scan analytics"], trend:["نتائج الفحص حسب اليوم","Daily scan outcomes"], types:["أكثر المشاكل تكرارًا","Top finding types"],
  period:["فترة التحليلات","Analytics period"], week:["آخر ٧ أيام","Last 7 days"], fortnight:["آخر ١٤ يومًا","Last 14 days"],
  passed:["اجتازت","Passed"], failed:["كشفت مشاكل","Findings"], error:["تعذّرت","Errors"],
  empty:["ما فيه طلبات تطابق الفلاتر.","No pull requests match these filters."], select:["اختر طلب دمج لعرض تقريره.","Select a pull request to view its report."],
  noData:["لا توجد بيانات لهذه الفترة.","No data for this period."], loading:["جارٍ تحميل الطلبات…","Loading pull requests…"],
  loadError:["تعذّر تحميل تقارير المطوّر.","Developer reports could not be loaded."], retry:["إعادة التحميل","Retry"],
  category:["نوع المشكلة","Finding type"], clear:["مسح فلتر المشكلة","Clear finding filter"],
  inbox:["مساحة المراجعة","Review workspace"], next:["الإجراء التالي","Next action"],
  reviewPatch:["راجع الإصلاح المجرّب","Review the verified fix"],
  investigate:["راجع نتائج الفحص","Inspect the findings"],
  follow:["تابع حالة النسخة","Track this revision"],
  openReport:["افتح التقرير","Open report"],
  path:["مسار النسخة","Revision path"], source:["نسخة الـPR","PR revision"],
  automated:["فحص الجودة","QA scan"], isolated:["تجربة الإصلاح","Fix trial"],
  human:["مراجعة بشرية","Human QA"], waiting:["بانتظار هذه المرحلة","Waiting for this stage"],
  currentStep:["المرحلة الحالية","Current stage"], completed:["تمت المرحلة","Stage completed"],
  noTrial:["التجربة غير مطلوبة","Trial not required"], patchFile:["التغيير المقترح","Proposed change"],
  reportOverview:["خلاصة الفحص","Scan summary"],
  isolatedPassed:["اجتاز التجربة المعزولة","Passed isolated verification"],
  findingIndex:["انتقل إلى مشكلة","Jump to a finding"],
  waitForQa:["انتظر مراجعة الجودة البشرية","Wait for human QA"],
  fixManually:["راجع الأدلة وعدّل الكود","Review the evidence and update the code"],
  inspectError:["راجع سبب تعذّر الفحص","Inspect the scan error"],
  reviewPatchHelp:["راجع فرق الكود. إذا اخترت تطبيقه، ارفع التعديل إلى طلب الدمج.","Review the patch. If you choose to apply it, push the update to the pull request."],
  fixManuallyHelp:["لم يتوفر إصلاح مجرّب. استخدم الأدلة أدناه لتحديد التعديل المناسب.","No verified fix is available. Use the evidence below to decide what to change."],
  inspectErrorHelp:["راجع تفاصيل التشغيل أدناه إن توفرت، ونسّق إعادة الفحص مع فريق الجودة.","Review any run details below and coordinate a rerun with QA."],
  pastHelp:["هذا التقرير يخص نسخة سابقة. ارجع لأحدث نسخة لمعرفة الإجراء الحالي.","This report belongs to an earlier revision. Return to the latest revision for the current action."],
  openCurrent:["عرض النسخة الحالية","Show current revision"],
  noLocation:["لم يحدد الفاحص موقعًا","The checker did not report a location"],
  before:["قبل","Before"], after:["بعد","After"],
  attemptTrend:["نجاح تجارب الإصلاح","Verified fixes by attempt"],
  attemptNumber:["المحاولة","Attempt"],
  rescanFirst:["بعد إعادة فحص الطلب","After the revised PR passes"],
};
const tones = {
  needs_fix:["warn","!"], fix_ready_for_developer:["accent","◇"], ready_for_qa_review:["ok","✓"],
  check_error:["bad","×"], running:["accent","⟳"], passed:["ok","✓"], failed:["warn","!"], error:["bad","×"],
};
const metrics = ["needs_fix","fix_ready_for_developer","ready_for_qa_review","check_error"];
const outcomes = ["passed","failed","error"];

function stored(key, fallback) {
  try { return localStorage.getItem(key) || fallback; } catch { return fallback; }
}

const state = {
  lang:stored("yaqidh-language","ar") === "en" ? "en" : "ar",
  theme:stored("yaqidh-theme","dark") === "light" ? "light" : "dark",
  repo:"", status:"", query:"", category:"", period:7,
  selected:null, revision:null, reportRow:null, tab:"summary", open:false, data:null, error:false,
};
const local = value => Array.isArray(value) ? value[state.lang === "ar" ? 0 : 1] : value;
const t = key => local(labels[key] || key);
const esc = value => String(value ?? "").replace(/[&<>"']/g, char => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[char]);
const keyFor = row => row.submission.repository + ":" + row.submission.pull_request;
const day = date => new Date(date).toDateString();
const number = value => new Intl.NumberFormat(state.lang).format(value);
const formatDate = (value, options) => new Intl.DateTimeFormat(state.lang, options).format(new Date(value));

function remember(key, value) {
  try { localStorage.setItem(key, value); } catch { /* Storage is optional. */ }
}

function option(value, label) {
  return '<option value="' + esc(value) + '">' + esc(label) + '</option>';
}

function badge(status) {
  const [tone, icon] = tones[status] || tones.running;
  return '<span class="badge" data-tone="' + tone + '"><span aria-hidden="true"' +
    (status === "running" ? ' class="spin"' : "") + '>' + icon + '</span>' + esc(t(status)) + '</span>';
}

// Keep only the latest revision per PR when calculating queue metrics.
// بطاقات المؤشرات وقائمة الطلبات تحسب كل طلب بحسب أحدث نسخة ضمن المستودع.
function currentRows() {
  const history = state.data.rows.filter(row => !state.repo || row.submission.repository === state.repo);
  const sorted = [...history].sort((left, right) => Date.parse(right.updated_at || right.checked_at || 0) - Date.parse(left.updated_at || left.checked_at || 0));
  const latest = new Map();
  for (const row of sorted) {
    if (!latest.has(keyFor(row))) latest.set(keyFor(row), row);
  }

  // Put requests with a concrete developer action at the top of the queue.
  // تظهر الاقتراحات المجرّبة وطلبات الإصلاح أولًا لتسهيل متابعة المطوّر.
  const priority = ["fix_ready_for_developer","needs_fix","check_error","running","ready_for_qa_review"];
  return [...latest.values()].sort((left,right) => priority.indexOf(left.status) - priority.indexOf(right.status));
}

function matchingRows(rows) {
  const query = state.query.trim().toLowerCase();
  return rows.filter(row => {
    const description = [row.title, row.submission.repository, row.submission.revision, "#" + row.submission.pull_request, row.submission.pull_request].flat().join(" ").toLowerCase();
    const categoryMatch = !state.category || row.original_check?.findings?.some(item => item.check_id === state.category);
    return (!query || description.includes(query)) && categoryMatch;
  });
}

function setStatus(value) {
  state.status = value;
  $("status").value = value;
  renderWorkspace();
}

function setCategory(value) {
  state.category = state.category === value ? "" : value;
  renderWorkspace();
  renderCharts();
  if (state.category) $("requests").querySelector('button')?.focus();
  else $("search").focus();
}

function clearFilter() {
  desk.filter=null;
  $("scope").hidden=true;
  state.category = "";
  renderWorkspace();
  renderCharts();
  $("search").focus();
}

function renderControls() {
  document.documentElement.lang = state.lang;
  document.documentElement.dir = state.lang === "ar" ? "rtl" : "ltr";
  document.documentElement.dataset.theme = state.theme;
  document.title = t("title") + " | Yaqidh";
  $("logo").src = "yaqidh-round-loop-" + state.theme + ".png";
  $("logo").alt = state.lang === "ar" ? "يقظ" : "Yaqidh";
  for (const [id,key] of Object.entries({title:"title",demo:"demo","pull-title":"pulls","analytics-title":"analytics","trend-title":"trend","types-title":"types","attempts-title":"attemptTrend"})) $(id).textContent = t(key);
  $("header-title").textContent = t("title");
  $("nav-inbox").textContent = t("inbox");
  $("nav-analytics").textContent = t("analytics");
  $("nav-inbox").parentElement.setAttribute("aria-label", t("title"));
  $("language").textContent = t("language");
  $("theme").textContent = state.theme === "dark" ? "☀" : "☾";
  $("theme").setAttribute("aria-label",t("theme"));
  $("theme").title = t("theme");
  $("search").placeholder = t("search");
  $("search").setAttribute("aria-label",t("search"));
  $("details").setAttribute("aria-label",t("summary"));

  const repositories = [...new Set((state.data?.rows || []).map(row => row.submission.repository))];
  for (const [id, values, selected, label] of [
    ["repo",option("",t("repos")) + repositories.map(repo => option(repo,repo)).join(""),state.repo,"repoLabel"],
    ["status",option("",t("all")) + [...metrics,"running"].map(status => option(status,t(status))).join(""),state.status,"status"],
    ["period",option(7,t("week")) + option(14,t("fortnight")),state.period,"period"],
  ]) {
    $(id).innerHTML = values;
    $(id).value = selected;
    $(id).setAttribute("aria-label",t(label));
  }
}

// Keep review filters separate from repository-wide overview numbers.
// نفصل فلاتر المراجعة عن إحصاءات المستودع في النظرة العامة.
const D = (ar,en) => local([ar,en]);
const desk = {view:location.hash==="#workspace"?"requests":"overview",compact:false, filter:null};
function navigation() {
  return {
    overview:["M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",D("نظرة عامة","Overview")],
    requests:["M6 6v12M4 4a2 2 0 1 0 4 0 2 2 0 1 0-4 0M4 20a2 2 0 1 0 4 0 2 2 0 1 0-4 0M18 20V9q0-5-5-5m3-3-3 3 3 3",t("pulls")],
    issues:["M12 3 2 21h20ZM12 10v4m0 3v1",D("المشكلات","Issues")],
    fixes:["M12 2Q12 12 2 12Q12 12 12 22Q12 12 22 12Q12 12 12 2M20 2v5M17 4h6",D("الإصلاحات المجرّبة","Verified fixes")],
    reports:["M5 2h10l5 5v15H5ZM9 12h7M9 16h5",D("التقارير","Reports")],
    activity:["M3 12a9 9 0 1 1 3 7M3 6v6h6M12 7v6l4 2",t("timeline")],
    settings:["M3 7h6m4 0h8M3 17h10m4 0h4M9 5h4v4H9zM13 15h4v4h-4z",D("الإعدادات","Settings")]
  };
}
function openDesk(view,filter=null,key=null,revision=null) {
  desk.view=view;
  desk.filter=filter;
  state.status=state.query=state.category="";
  state.selected=key;
  state.revision=revision;
  state.open=!!key;
  state.tab="summary";
  $("search").value="";
  render();
  window.scrollTo(0,0);
}
function stageOf(row) {
  const last=row.events?.at(-1)?.kind;
  return ["qa_ready","security_running","security_approved","qa_approved","staging","qa_rejected","security_rejected","released"].includes(last)?last:row.status;
}
function inDesk(row) {
  if(desk.filter) return desk.filter(row);
  if(desk.view==="issues") return row.original_check?.status==="failed";
  if(desk.view==="fixes") return !!verifiedPatch(row);
  return true;
}

// Only show a result recorded for this revision. A passed trial never grants approval.
// كل مرحلة تتبع أدلة النسخة المختارة، ونجاح تجربة الإصلاح لا يمنح موافقة بشرية.
function pipeline(row) {
  const events=row.events||[];
  const has=k=>events.some(e=>e.kind===k);
  const qa=row.original_check?.status;
  const steps=[
    [D("المطوّر","Developer"),"done","opened"],
    [D("وكيل الجودة","QA agent"),qa==="passed"?"done":qa==="failed"?"attention":qa==="error"?"error":"active","checked"],
    [D("فريق الجودة","QA team"),has("qa_rejected")?"error":has("qa_approved")?"done":qa==="passed"?"active":"wait","qa_approved"],
    ["Staging",has("staging")?"done":has("qa_approved")?"active":"wait","staging"],
    [D("وكيل الأمن","Security agent"),has("security_failed")?"attention":has("security_approved")||has("security_passed")?"done":has("security_running")?"active":"wait","security_running"],
    [D("فريق الأمن","Security team"),has("security_rejected")?"error":has("security_approved")?"done":has("security_passed")?"active":"wait","security_approved"],
    [D("الإصدار","Release"),has("released")?"done":has("security_approved")?"active":"wait","released"]
  ];
  return `<div class="rail">${steps.map(([label,phase,kind],i)=> {
    const rejection=i===2?"qa_rejected":i===5?"security_rejected":null;
    const event=events.find(e=>e.kind===(phase==="error"&&rejection?rejection:kind));
    const when=event?.at|| (i===1?row.checked_at:null);
    const info=phase==="error"&&rejection?t(rejection):i===0?row.submission.revision.slice(0,10):i===1&&qa?t(qa):i===6&&phase==="active"?D("جاهز للإصدار","Ready for release"):t(({done:"completed",active:"currentStep",wait:"waiting",attention:"needs_fix",error:"error"})[phase]);
    return `<button data-phase="${phase}" data-info="${esc(label+" · "+info+(when?" · "+formatDate(when,{day:"numeric",month:"short",hour:"numeric",minute:"2-digit"}):""))}"><i>${({done:"✓",active:"◉",attention:"!",error:"×",wait:"○"})[phase]}</i>${label}<small>${esc(info)}</small></button>`;
  }).join("")}</div><div class="rail-info" role="status"></div>`;
}
// Show later recorded stages without changing the original QA result.
 // نعرض المرحلة المسجلة لاحقًا مع الحفاظ على نتيجة فحص الجودة الأصلية.
function currentBadge(r) {
  const stage=stageOf(r);
  return stage===r.status || stage==="qa_ready" ? badge(r.status) :
    '<span class="badge" data-tone="accent">'+esc(t(stage))+'</span>';
}
function requestLink(r,extra="",history=false) {
  const s=r.submission;
  return `<button class="task" data-inspect="${esc(keyFor(r))}" data-version="${history?esc(s.revision):""}"><code dir="ltr">#${s.pull_request}</code><span>${esc(local(r.title))}<small>${esc(extra||s.repository)} · <bdi>${esc(s.revision.slice(0,7))}</bdi></small></span>${currentBadge(r)}<b>↗</b></button>`;
}
// The preview and both review tabs share a single immutable revision.
// تعرض المعاينة وتبويبات المراجعة بيانات النسخة نفسها دون تغييرها.
function actionBoard(tasks) {
  const selected=tasks.find(r=>keyFor(r)===desk.preview)||tasks[0];
  const key=selected?keyFor(selected):"";
  const preview=selected?summaryCard(selected):t("empty");
  return `<section class="panel work-table"><header><h2>${D("مهامي","My actions")} <span class="count">${number(tasks.length)}</span></h2><button class="control" data-group="1">${D("عرض الكل","View all")}</button></header>
    <div class="work-list">${tasks.map(r=>`<button data-preview="${esc(keyFor(r))}" aria-pressed="${keyFor(r)===key}"><code dir="ltr">#${r.submission.pull_request}</code>
    <span>${esc(local(r.title))}<small><bdi>${esc(r.submission.repository)}</bdi></small></span>${currentBadge(r)}
    <code dir="ltr">${esc(r.submission.revision.slice(0,7))}</code></button>`).join("")||esc(t("empty"))}</div></section>
    <aside class="panel brief">${preview}${selected?`<button class="primary-review" data-inspect="${esc(key)}">${verifiedPatch(selected)?D("مراجعة الإصلاح","Review fix"):D("فتح التقرير","Open report")} ↗</button>`:""}</aside>`;
}
function summaryCard(r,includeTrial=true) {
  const finding=r.original_check?.findings?.[0];
  const where=[finding?.file_path,finding?.line_number].filter(Boolean).join(":");
  return `<header><h2>${esc(local(r.title))}</h2><code dir="ltr">#${r.submission.pull_request}</code></header>
    <div class="brief-meta"><code dir="ltr">${esc(r.submission.revision.slice(0,7))}</code><code dir="ltr">${esc(where)}</code></div>
    <p>${esc(local(finding?.description||r.original_check?.details?.[0])||t(reportDecision(r,false)[0]))}</p>
    ${includeTrial?trialNote(r):""}`;
}
// A count is not evidence of the outcome of each attempt.
// عدد التجارب لا يخبرنا بنتيجة كل محاولة على حدة.
function trialNote(r) {
  const n=r.fix_attempts;
  if(!Number.isInteger(n)||n<1||n>3) return "";
  const ok=!!verifiedPatch(r);
  const text=ok?D("نجح الاختبار المعزول في المحاولة","Isolated test passed on attempt"):
    r.verification?.status==="failed"?D("لم يجتز الاقتراح الفحص المعزول","Isolated test failed"):t("attempts");
  return `<div class="trial-note" data-tone="${ok?"ok":"warn"}">${ok?"✓":"!"} ${text} <bdi>${n} / 3</bdi></div>`;
}
function routePanel(row,versions) {
  const historical=row!==versions[0];
  const history=versions.map((item,i)=>`<button data-revision="${esc(item.submission.revision)}" aria-pressed="${item===row}"><code dir="ltr">${esc(item.submission.revision.slice(0,12))}</code>
    <small>${t(i?"prior":"current")}</small>${currentBadge(item)}</button>`).join("");
  return `<div class="route-map">${pipeline(row)}
    ${row.fix_attempts?`<div class="branch-note">${trialNote(row)}<span>${historical?t("pastHelp"):verifiedPatch(row)?D("راجع الاقتراح وارفع تعديلك لإعادة الفحص.","Review and push your change for a fresh scan."):D("راجع المشكلة قبل رفع تعديل جديد.","Review the issue before updating the code.")}</span></div>`:""}
    <div class="route-pair"><div class="history"><h3>${t("versions")}</h3>${history}</div>
    <div class="route-result">${summaryCard(row,false)}<button class="control" data-tab="summary">${D("عرض تقرير النسخة","View revision report")} ↗</button></div></div>
    ${row.events?.length?`<ol class="event-strip">${row.events.map(e=>`<li>${esc(t(e.kind))} ${e.at?`<time>${esc(formatDate(e.at,{day:"numeric",month:"short",hour:"numeric",minute:"2-digit"}))}</time>`:""}</li>`).join("")}</ol>`:""}</div>`;
}

function showDesk() {
  const rows=currentRows(),view=desk.view,nav=navigation();
  const overview=view==="overview",review=["requests","issues","fixes"].includes(view);
  $("nav-inbox").parentElement.hidden=true;
  $("desk-nav").innerHTML=`<button id="fold" aria-label="${D("طي القائمة","Toggle sidebar")}" aria-expanded="${!desk.compact}">☰ <span>${D("مساحة المطوّر","Developer")}</span></button>`+
    Object.entries(nav).map(([id,[path,name]])=>`<button title="${name}" data-view="${id}" aria-pressed="${id===view}"><svg viewBox="0 0 24 24"><path d="${path}"/></svg><span>${name}</span></button>`).join("");
  $("dashboard").classList.toggle("compact",desk.compact);
  $("desk-name").classList.toggle("with-avatar",overview && !!state.data.demo);
  $("desk-name").hidden=false;
  $("desk-name").textContent=overview?(state.data.demo?D("مرحبًا، محمد","Welcome, Mohammed"):t("title")):nav[view][1];
  $("workspace").hidden=!review;
  $("analytics").hidden=$("metrics").hidden=$("actions").hidden=!overview;
  $("other").hidden=overview||review;
  $("scope").hidden=!desk.filter;
  $("scope").textContent=D("عرض كل الطلبات ×","Show all requests ×");
  if(overview) {
    const completed=rows.filter(r=>["passed","failed"].includes(r.original_check?.status));
    const passed=completed.filter(r=>r.original_check.status==="passed");
    const tasks=rows.filter(r=>["needs_fix","fix_ready_for_developer","check_error"].includes(r.status)||["qa_rejected","security_rejected"].includes(stageOf(r)));
    const fixes=rows.filter(verifiedPatch);
    const wait=rows.filter(r=>["qa_ready","security_passed"].includes(r.events?.at(-1)?.kind));
    desk.groups=[rows,tasks,fixes,passed,wait];
    const cards=[[t("pulls"),"⌘","accent"],[D("تحتاج انتباهك","Needs attention"),"!","warn"],[D("إصلاحات مجرّبة","Verified fixes"),"✧","accent"],[D("اجتياز الفحوص المكتملة","Completed checks passed"),"✓","ok"],[D("بانتظار مراجعة بشرية","Awaiting review"),"◷","accent"]];
    $("metrics").innerHTML=cards.map(([name,icon,tone],i)=>`<button class="metric" data-group="${i}" data-tone="${tone}"><i>${icon}</i><strong>${i===3?(completed.length?number(Math.round(100*passed.length/completed.length))+"%":"—"):number(desk.groups[i].length)}</strong><span>${name}</span></button>`).join("");
    desk.tasks=tasks;
    $("actions").innerHTML=actionBoard(tasks);
  } else if(view==="reports") $("other").innerHTML=rows.map(r=>requestLink(r)).join("")||t("empty");
  else if(view==="activity") $("other").innerHTML=state.data.rows.filter(r=>!state.repo||r.submission.repository===state.repo).flatMap(r=>(r.events||[]).map(e=>({e,r}))).sort((a,b)=>Date.parse(b.e.at)-Date.parse(a.e.at)).map(({r,e})=>requestLink(r,t(e.kind)+(e.at?" · "+formatDate(e.at,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"}):""),true)).join("")||t("noData");
  else if(view==="settings") $("other").innerHTML=`<h2>${D("تفضيلات العرض","Display preferences")}</h2><button class="control" data-pref="language">${t("language")}</button> <button class="control" data-pref="theme">${t("theme")}</button>`;
}

// Build chart drill-downs from the same period and repository as each plot.
// نربط تفاصيل الرسومات بالمدة والمستودع المختارين.
function extraCharts(daily,days) {
  const recent=currentRows().filter(r=>r.checked_at&&days.has(day(r.checked_at)));
  const stages=[...new Set(recent.map(stageOf))];
  const activity=state.data.rows.filter(r=>(!state.repo||r.submission.repository===state.repo)&&r.checked_at&&days.has(day(r.checked_at)));
  const trials=activity.filter(r=>r.fix_attempts>0&&["passed","failed"].includes(r.verification?.status));
  const success=trials.filter(r=>r.verification.status==="passed");
  const ratio=trials.length?Math.round(100*success.length/trials.length):0;
  desk.days=daily;
  $("more-charts").innerHTML=`<div class="panel chart-panel"><h3>${D("مراحل الطلبات","Request stages")}</h3>`+stages.map(k=>{
    const n=recent.filter(r=>stageOf(r)===k).length;
    return `<button class="chart-row" data-stage="${esc(k)}">${esc(t(k))}<strong>${number(n)}</strong></button><div class="track"><i style="width:${100*n/recent.length}%"></i></div>`;
  }).join("")+`</div><div class="panel chart-panel"><h3>${D("نجاح جولات الإصلاح","Successful repair rounds")}</h3><div class="gauge" style="--ratio:${ratio}%"><b>${trials.length?ratio+"%":"—"}</b></div><center>${success.length} / ${trials.length}</center></div><div class="panel chart-panel"><h3>${D("نشاط الفحص اليومي","Daily scan activity")}</h3><div class="heat" dir="ltr">`+daily.map(({date},i)=>{
    const n=activity.filter(r=>day(r.checked_at)===day(date)).length;
    return `<button data-day="${i}" title="${esc(formatDate(date,{month:"short",day:"numeric"}))} · ${n}" style="--level:${Math.min(n*28,100)}%">${date.getDate()}</button>`;
  }).join("")+`</div></div>`;
}
document.addEventListener("click",event=>{
  const b=event.target.closest("button");
  if(!b||page!=="developer") return;
  const d=b.dataset;
  if(b.id==="fold"){desk.compact=!desk.compact; $("dashboard").classList.toggle("compact",desk.compact); b.setAttribute("aria-expanded",String(!desk.compact))}
  if(b.id==="scope") openDesk("requests");
  if(d.preview){
    const scroll=$("actions").querySelector(".work-list").scrollTop;
    desk.preview=d.preview;
    $("actions").innerHTML=actionBoard(desk.tasks);
    $("actions").querySelector(".work-list").scrollTop=scroll;
    $("actions").querySelector('[aria-pressed="true"]').focus({preventScroll:true});
    if(innerWidth<=760) $("actions").querySelector(".brief").scrollIntoView({block:"nearest"});
  }
  if(d.view) openDesk(d.view);
  if(d.pref) $(d.pref).click();
  if(d.inspect) openDesk("requests",null,d.inspect,d.version||null);
  if(d.group!==undefined){
    const selected=desk.groups[d.group];
    openDesk("requests",d.group==="0"?null:r=>selected.includes(r));
  }
  if(d.stage){
    const period=desk.days.map(item=>day(item.date));
    openDesk("requests",r=>stageOf(r)===d.stage&&r.checked_at&&period.includes(day(r.checked_at)));
  }
  if(d.day!==undefined){
    const date=desk.days[d.day].date;
    const list=state.data.rows.filter(r=>(!state.repo||r.submission.repository===state.repo)&&r.checked_at&&day(r.checked_at)===day(date));
    openDesk("reports");
    $("other").innerHTML="<h2>"+esc(formatDate(date,{month:"long",day:"numeric"}))+"</h2>"+(list.map(r=>requestLink(r,"",true)).join("")||t("noData"));
  }
  if(d.info) b.closest(".rail").nextElementSibling.textContent=d.info;
  if(d.zoom!==undefined){const wide=$("details").classList.toggle("wide");b.textContent=wide?D("تصغير","Collapse"):D("توسيع","Expand");$("details").querySelector(".fix").scrollIntoView({block:"start"})}
  if(d.save!==undefined&&state.reportRow){
    const r=state.reportRow;
    // Export evidence for the selected revision and only include a verified patch.
    // نصدّر أدلة النسخة المعروضة ولا نرفق إلا التعديل الذي اجتاز التجربة.
    const report=[r.submission.repository+" #"+r.submission.pull_request,r.submission.revision,local(r.title),t(stageOf(r)),
      ...(r.original_check?.findings||[]).flatMap(f=>[f.file_path,f.line_number,local(f.description),local(f.expected),local(f.actual)]),
      ...(r.original_check?.details||[]).map(local),...(r.events||[]).map(e=>[e.at,t(e.kind)].join(" ")),verifiedPatch(r)||"" ];
    const a=document.createElement("a");
    a.href=URL.createObjectURL(new Blob([report.join("\n")],{type:"text/plain;charset=utf-8"}));
    a.download="report-"+r.submission.pull_request+".txt";
    a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),1000);
  }
});

function renderWorkspace() {
  const latest = currentRows();
  const rows = matchingRows(latest.filter(inDesk));
  const visible = rows.filter(row => !state.status || state.status === row.status);
  $("pull-count").textContent = number(visible.length);
  if (!visible.some(row => keyFor(row) === state.selected)) {
    state.selected = visible[0] ? keyFor(visible[0]) : null;
    state.revision = null;
    state.tab = "summary";
    state.open = false;
  }

  $("category-filter").innerHTML = state.category ? '<div class="filters"><button class="control" type="button" data-clear>' +
    esc(local(state.data.categories.find(category => category.id === state.category)?.label) || state.category) +
    ' <span aria-hidden="true">×</span><span class="sr-only"> ' + esc(t("clear")) + '</span></button></div>' : "";
  $("requests").innerHTML = visible.map(row => '<button class="request" type="button" data-row="' + esc(keyFor(row)) +
    '" aria-pressed="' + (state.selected === keyFor(row)) + '"><span><strong>' + esc(local(row.title)) +
    '</strong><span class="meta"><bdi>#' + esc(row.submission.pull_request) + ' · ' + esc(row.submission.repository) +
    ' · <code>' + esc(row.submission.revision.slice(0,7)) + '</code></bdi></span></span>' + currentBadge(row) + '</button>').join("") ||
    '<p class="empty">' + esc(t("empty")) + '</p>';
  renderDetail(visible.find(row => keyFor(row) === state.selected));
}

// Map report outcomes to the developer's next action in both report and workflow rail.
// الإجراء نفسه يظهر في الخلاصة ومسار الجولة، ويخص النسخة المفتوحة.
function reportDecision(row, historical) {
  if (historical) return ["prior","pastHelp"];
  if(["qa_rejected","security_rejected","released"].includes(stageOf(row))) return [stageOf(row),null];
  switch (row.status) {
    case "fix_ready_for_developer": return ["reviewPatch","reviewPatchHelp"];
    case "needs_fix": return ["fixManually","fixManuallyHelp"];
    case "check_error": return ["inspectError","inspectErrorHelp"];
    case "ready_for_qa_review":
      if (["security_approved","security_running","staging"].includes(stageOf(row))) return [stageOf(row),null];
      return row.events?.some(event => event.kind === "qa_approved")
        ? ["qa_approved",null] : ["waitForQa","clean"];
    default: return ["running","pending"];
  }
}

// Pair observed and expected behavior so developers can diagnose the failed check.
// مقارنة النتيجتين توضح سبب الفشل مع إبقاء موقع الكود بجانب وصف المشكلة.
function findingMarkup(finding, index) {
  const path = [finding.file_path, finding.line_number].filter(value => value != null).join(":");
  const outcomes = ["expected","actual"].filter(key => finding[key]).map(key => '<div class="evidence-cell" data-kind="' + key +
    '"><dt>' + esc(t(key)) + '</dt><dd>' + esc(local(finding[key])) + '</dd></div>').join("");
  return '<article class="finding" id="report-finding-' + index + '" tabindex="-1"><p class="finding-description">' + esc(local(finding.description)) + '</p>' +
    (path ? '<code dir="ltr" class="source-location">' + esc(path) + '</code>' : '<span class="meta">' + esc(t("noLocation")) + '</span>') +
    (outcomes ? '<dl class="evidence">' + outcomes + '</dl>' : "") + '</article>';
}

// Render a patch only when the backend marks the isolated verification as passed.
// الواجهة تعرض فرق الكود فقط للاقتراح الذي اجتاز التجربة المعزولة.
function verifiedPatch(row) {
  return row.status === "fix_ready_for_developer" && row.verification?.status === "passed" ? row.proposal?.patch : null;
}

// Escape source text before decorating keywords. Clipboard content stays untouched.
// نهرب نص الكود قبل تلوين الكلمات ونحتفظ بالتعديل الأصلي للنسخ.
function codeLine(cell,language) {
  const text = esc(cell.text);
  if (!cell.number || !language) return text;
  const keywords = language === "py"
    ? /\b(def|return|if|else|elif|class|import|raise|True|False|None|for|in|not|and|or)\b/g
    : /\b(function|const|let|var|if|else|class|return|true|false|throw|new|async|await|export|import|null)\b/g;
  return text.replace(keywords,"<b>$1</b>");
}

function diffMarkup(patch) {
  const language = patch.match(/^\+\+\+ [^\n]+\.(js|ts|jsx|tsx|py)\r?$/m)?.[1];
  // Align removed and added lines in each change block while retaining the raw patch for copying.
  // نطابق صفوف الحذف والإضافة للعرض، وزر النسخ يستخدم نص التعديل الأصلي.
  const rows = [];
  let removed = [], added = [];
  let oldLine = null;
  let newLine = null;
  let oldRemaining = 0;
  let newRemaining = 0;
  function flush() {
    for (let i = 0; i < Math.max(removed.length,added.length); i++) rows.push([removed[i],added[i]]);
    removed = [];
    added = [];
  }
  for (const raw of patch.split("\n")) {
    const line = raw.replace(/\r$/, "");
    const range = line.match(/^@@ -(\d+)(?:,(\d+))? \+(\d+)(?:,(\d+))? @@/);
    if (range) {
      flush();
      oldLine = Number(range[1]);
      oldRemaining = Number(range[2] ?? 1);
      newLine = Number(range[3]);
      newRemaining = Number(range[4] ?? 1);
      rows.push([{text:line,kind:"hunk"},{text:line,kind:"hunk"}]);
    } else if (oldRemaining > 0 && line.startsWith("-")) {
      removed.push({number:oldLine++,text:line,kind:"removed"});
      oldRemaining--;
    } else if (newRemaining > 0 && line.startsWith("+")) {
      added.push({number:newLine++,text:line,kind:"added"});
      newRemaining--;
    } else if (oldRemaining > 0 && newRemaining > 0 && line.startsWith(" ")) {
      flush();
      rows.push([{number:oldLine++,text:line},{number:newLine++,text:line}]);
      oldRemaining--;
      newRemaining--;
    } else if (line) {
      flush();
      rows.push([{text:line,kind:"hunk"},{text:line,kind:"hunk"}]);
    }
  }
  flush();
  return '<div class="diff-panes">' + ["before","after"].map((label,index) =>
    '<section class="diff-pane" data-side="' + label + '"><h4>' + esc(t(label)) +
    '</h4><pre class="diff" dir="ltr" tabindex="0" aria-label="' + esc(t(label)) + '"><code>' +
    rows.map(pair => {
      const cell = pair[index];
      return '<span class="' + (cell?.kind || "") + '" data-lines="' + (cell?.number ?? "") + '">' +
        (cell ? codeLine(cell,language) : "&nbsp;") + '</span>';
    }).join("") + '</code></pre></section>').join("") + '</div>';
}

function renderDetail(current) {
  $("workspace").classList.toggle("open",state.open);
  $("workspace").classList.toggle("browsing",!state.open);
  $("desk-name").hidden=state.open&& !$("workspace").hidden;
  $("details").classList.remove("wide");
  $("details").classList.toggle("archive",!!state.revision && current?.submission.revision!==state.revision);
  if (!current) {
    state.reportRow = null;
    $("details").innerHTML = '<p class="empty">' + esc(t("select")) + '</p>';
    return;
  }
  const history = state.data.rows.filter(row => keyFor(row) === keyFor(current))
    .sort((left,right) => Date.parse(right.updated_at || right.checked_at || 0) - Date.parse(left.updated_at || left.checked_at || 0));
  const row = history.find(item => item.submission.revision === state.revision) || current;
  const historical = row !== current;
  state.reportRow = row;
  const content = state.tab === "path" ? routePanel(row,history) : state.tab === "versions" ? history.map(item =>
    '<button class="request" type="button" data-revision="' + esc(item.submission.revision) + '"><span><code dir="ltr">' +
    esc(item.submission.revision.slice(0,12)) + '</code><span class="meta">' +
    esc(t(item === current ? "current" : "prior")) + '</span></span>' + currentBadge(item) + '</button>').join("") : summaryMarkup(row,historical);
  $("details").innerHTML = '<div class="detail-head"><div><button class="control mobile-back" type="button" data-back>' + esc(t("back")) +
    '</button><span class="meta"><bdi>#' + esc(row.submission.pull_request) + ' · ' + esc(row.submission.repository) + '</bdi></span><h2>' +
    esc(local(row.title)) + '</h2></div><code dir="ltr">'+esc(row.submission.revision.slice(0,12))+'</code>' + (historical ? '<strong class="archived">'+t('prior')+'</strong>' + '<button class="control" type="button" data-current>' + esc(t("openCurrent")) + '</button>' :
      "") +
    '</div><div class="tabs">' + ["summary","path","versions"].map(tab => '<button type="button" class="control" data-tab="' +
    tab + '" aria-pressed="' + (tab === state.tab) + '">' + esc(t(tab)) + '</button>').join("") +
    '<button class="control" data-save>'+D("تحميل التقرير","Download report")+'</button></div><div class="detail-content">' + content + '</div>';
}

// Present the decision first, followed by evidence and any verified change.
// المطوّر يقرأ قرار الفحص قبل تفاصيل المشكلة، ثم يراجع الإصلاح إذا اجتاز التجربة.
function summaryMarkup(row, historical) {
  const patch = verifiedPatch(row);
  const original = row.original_check;
  const [decision, help] = reportDecision(row,historical);
  const messages = (original?.details || []).map(detail => '<p>' + esc(local(detail)) + '</p>').join("");
  const items = original?.findings || [];
  const findingNav = items.length > 1 ? '<nav class="finding-index" aria-label="' + esc(t("findingIndex")) + '">' +
    items.map((item,index) => '<button type="button" data-finding="' + index + '"><span>' + number(index + 1) + '</span>' +
      esc(item.file_path || local(item.description)) + '</button>').join("") + '</nav>' : "";
  const findings = items.length ? '<section class="report-findings" aria-labelledby="findings-title"><div class="report-section-heading"><h3 id="findings-title">' +
    esc(t("findings")) + '</h3><span class="count">' + number(items.length) + '</span></div>' +
    findingNav + items.map(findingMarkup).join("") + '</section>' : "";
  const eventMarkup = row.events?.length ? '<details class="timeline"><summary>' + esc(t("timeline")) + ' <span class="count">' + number(row.events.length) + '</span></summary><ol>' +
    row.events.map(event => '<li>' + esc(t(event.kind)) + (event.at ? '<time class="meta" datetime="' + esc(event.at) + '">' +
    esc(formatDate(event.at,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})) + '</time>' : "") + '</li>').join("") + '</ol></details>' : "";
  return '<section class="progress" data-tone="' + tones[row.status][0] + '"><div class="report-section-heading"><h3>' +
    esc(t("reportOverview")) + '</h3>' + currentBadge(row) + '</div><p class="report-decision">' + esc(t(decision)) + '</p>' +
    (help ? '<p class="report-guidance">' + esc(t(help)) + '</p>' : "") + '<dl class="report-facts"><div><dt>' +
    esc(t("revision")) + '</dt><dd><code dir="ltr" title="' + esc(row.submission.revision) + '">' +
    esc(row.submission.revision.slice(0,12)) + '</code></dd></div>' +
    (row.fix_attempts ? '<div><dt>' + esc(t("attempts")) + '</dt><dd><bdi>' + number(row.fix_attempts) + ' / ' + number(3) + '</bdi></dd></div>' : "") + '</dl>' +
    messages + '</section><div class="review-layout">' + findings +
    (patch ? '<div class="fix"><div class="finding-head"><div><h3>' + esc(t("proven")) + '</h3><span class="verified-note">✓ ' +
    esc(t("isolatedPassed")) + '</span></div><button type="button" class="control" data-zoom>'+D("توسيع","Expand")+'</button><button type="button" class="control" data-copy>' +
    esc(t("copy")) + '</button></div><p>' + esc(local(row.proposal.explanation)) +
    '</p>' + diffMarkup(patch) + '</div>' : "") + '</div>' + eventMarkup;
}

// Count original scan outcomes, excluding isolated patch verification.
// التشارت يحسب نتائج الفحص الأول لكل جولة ويستبعد تجارب الاقتراحات.
function renderCharts() {
  const dates = Array.from({length:state.period},(_, index) => {
    const date = new Date();
    date.setDate(date.getDate() - state.period + 1 + index);
    return date;
  });
  const days = new Map(dates.map(date => [day(date), {date,passed:0,failed:0,error:0}]));
  for (const row of state.data.rows) {
    if (state.repo && state.repo !== row.submission.repository) continue;
    if (!row.checked_at || !outcomes.includes(row.original_check?.status)) continue;
    const entry = days.get(day(row.checked_at));
    if (entry) entry[row.original_check.status]++;
  }
  // Plot each outcome by day on a shared scale, with exact counts on focus.
  // نستخدم مقياسًا موحدًا للنتائج اليومية ونُظهر الأعداد عند التركيز على اليوم.
  const daily = [...days.values()];
  extraCharts(daily,days);
  const peak = Math.max(...daily.flatMap(entry => outcomes.map(key => entry[key])));
  const x = i => (i + 0.5) * 100 / daily.length;
  const y = count => 106 - 96 * count / (peak || 1);
  const series = outcomes.map(key => {
    const points = daily.map((entry,i) => x(i) + "," + y(entry[key])).join(" ");
    return '<polygon fill="var(--tone)" opacity=".12" data-tone="'+tones[key][0]+'" points="'+x(0)+',106 '+points+' '+x(daily.length-1)+',106"/><polyline data-tone="' + tones[key][0] + '" points="' + points + '" />';
  }).join("");
  $("trend").innerHTML = peak ? '<div class="legend">' + outcomes.map(key =>
    '<span data-tone="' + tones[key][0] + '"><b aria-hidden="true">●</b>' + esc(t(key)) +
    ' · ' + number(daily.reduce((sum,d) => sum + d[key],0)) + '</span>').join("") +
    '</div><div class="daily-plot" dir="ltr"><svg aria-hidden="true" viewBox="0 0 100 116" preserveAspectRatio="none">' +
    series + '</svg>' + daily.map((entry,i) => {
      const label = formatDate(entry.date,{month:"short",day:"numeric"});
      const tip = [label,...outcomes.map(key => t(key) + " " + number(entry[key]))].join(" · ");
      return '<button class="plot-day" data-day="'+i+'" aria-label="' + esc(tip) + '">' +
        outcomes.map(key => '<i data-tone="' + tones[key][0] + '" style="left:' + x(i) + '%;top:' + y(entry[key]) + 'px"></i>').join("") +
        '<span aria-hidden="true">' + (daily.length > 7 && i % 2 ? "" : number(entry.date.getDate())) +
        '</span><small dir="auto" aria-hidden="true">' + esc(tip) + '</small></button>';
    }).join("") + '</div>' : '<p class="empty">' + esc(t("noData")) + '</p>';

  const counts = new Map();
  for (const row of currentRows()) {
    if (!row.checked_at || !days.has(day(row.checked_at))) continue;
    for (const finding of row.original_check?.findings || []) {
      if (finding.check_id) counts.set(finding.check_id, (counts.get(finding.check_id) || 0) + 1);
    }
  }
  const ranked = [...counts].sort((a,b) => b[1] - a[1]);
  $("types").innerHTML = ranked.map(([id,count]) => '<div><button class="chart-row" type="button" data-category="' + esc(id) +
    '" aria-pressed="' + (state.category === id) + '"><span>' + esc(local(state.data.categories.find(category => category.id === id)?.label) || id) +
    '</span><strong>' + number(count) + '</strong></button><div class="track" aria-hidden="true"><i style="width:' +
    (count / ranked[0][1] * 100) + '%"></i></div></div>').join("") || '<p class="empty">' + esc(t("noData")) + '</p>';

  if(ranked.length) {
    const total=[...counts.values()].reduce((a,b)=>a+b,0);
    let angle=0;
    const colors=ranked.map((item,i)=>{const start=angle;angle+=100*item[1]/total;return "hsl("+(260+i*103)%360+" 75% 65%) "+start+"% "+angle+"%"});
    $("types").insertAdjacentHTML("afterbegin",'<div class="gauge" style="background:conic-gradient('+colors.join(",")+')"><b>'+total+'</b></div>');
    $("types").querySelectorAll("button").forEach((b,i)=>b.style.borderInlineStart="4px solid hsl("+(260+i*103)%360+" 75% 65%)");
  }
  // Count only verified repairs and group them by the trial that passed.
  // الرسم يحسب الإصلاحات المجرّبة حسب رقم المحاولة الناجحة ضمن المستودع والفترة.
  const attempts = [0,0,0];
  for (const row of state.data.rows) {
    if (state.repo && state.repo !== row.submission.repository) continue;
    if (!row.checked_at || !days.has(day(row.checked_at)) || !verifiedPatch(row)) continue;
    if (Number.isInteger(row.fix_attempts) && row.fix_attempts >= 1 && row.fix_attempts <= 3) attempts[row.fix_attempts - 1]++;
  }
  // The ring partitions verified fixes, not all attempted fixes.
  // الحلقة توزّع الإصلاحات الناجحة فقط حسب المحاولة التي نجحت فيها.
  const total = attempts.reduce((sum,n) => sum + n,0);
  const first = 100 * attempts[0] / (total || 1);
  const second = 100 * (attempts[0] + attempts[1]) / (total || 1);
  $("attempts-chart").innerHTML = total ? '<div class="trial-summary"><div class="trial-ring" style="--a:' +
    first + '%;--b:' + second + '%"><div><strong>' + number(total) + '</strong>' +
    local(["إجمالي النجاح","Verified fixes"]) + '</div></div><div class="trial-key">' +
    attempts.map((count,i) => '<div data-tone="' + ["ok","accent","warn"][i] + '"><b aria-hidden="true">●</b>' +
      t("attemptNumber") + ' ' + number(i+1) + '<strong>' + number(count) + '</strong></div>').join("") +
    '</div></div>' : '<p class="empty">' + esc(t("noData")) + '</p>';

}

function render() {
  renderControls();
  if (showPortal()) return;
  if (state.data) showDesk();
  $("dashboard").hidden = !state.data;
  $("load").innerHTML = state.data ? "" : state.error ? '<p class="empty">' + esc(t("loadError")) +
    ' <button type="button" class="control" data-retry>' + esc(t("retry")) + '</button></p>' : '<p class="empty">' + esc(t("loading")) + '</p>';
  $("demo").hidden = state.data ? !state.data.demo : true;
  if (state.data) {
    renderWorkspace();
    renderCharts();
  }
}

async function load() {
  state.error = false;
  render();
  try {
    state.data = await window.loadDeveloperReports();
  } catch {
    state.error = true;
  }
  render();
}

$("language").onclick = () => {
  state.lang = state.lang === "ar" ? "en" : "ar";
  remember("yaqidh-language",state.lang);
  render();
};
$("theme").onclick = () => {
  state.theme = state.theme === "dark" ? "light" : "dark";
  remember("yaqidh-theme",state.theme);
  render();
};
$("repo").onchange = event => {
  state.repo = event.target.value;
  desk.filter=null;
  state.category = "";
  if (state.data) render();
};
$("search").oninput = event => {
  state.query = event.target.value;
  renderWorkspace();
};
$("status").onchange = event => setStatus(event.target.value);
$("period").onchange = event => {
  state.period = Number(event.target.value);
  state.category = "";
  renderWorkspace();
  renderCharts();
};

document.addEventListener("click", async event => {
  const button = event.target.closest("button");
  if (!button) return;
  const {row,category,tab,revision} = button.dataset;

  if (row) {
    state.selected = row;
    state.revision = null;
    state.tab = "summary";
    state.open = true;
    renderWorkspace();
    $("details").focus();
  }
  if (category) {
    const period=desk.days.map(item=>day(item.date));
    openDesk("requests",r=>r.checked_at&&period.includes(day(r.checked_at)));
    setCategory(category);
  }
  if (tab || revision) {
    state.tab = tab || (state.tab==="path"?"path":"summary");
    if (revision) state.revision = revision;
    renderWorkspace();
    if (tab) $("details").querySelector('[data-tab="' + tab + '"]')?.focus();
    else $("details").focus();
  }
  if ("clear" in button.dataset) clearFilter();
  if ("finding" in button.dataset) {
    $("report-finding-" + button.dataset.finding)?.focus();
  }
  if ("current" in button.dataset) {
    state.revision = null;
    state.tab = "summary";
    renderWorkspace();
    $("details").focus();
  }
  if ("back" in button.dataset) {
    state.open = false;
    renderWorkspace();
    $("requests").querySelector('[aria-pressed="true"]')?.focus();
  }
  if ("retry" in button.dataset) await load();
  if ("copy" in button.dataset) {
    // Send the original proposal to the clipboard API, which may normalize line endings.
    // زر النسخ يرسل النص الأصلي للحافظة، ونظام التشغيل قد يوحّد نهايات الأسطر.
    const patch = state.reportRow && verifiedPatch(state.reportRow);
    if (!patch) return;
    try {
      await navigator.clipboard.writeText(patch);
      button.textContent = t("copied");
      $("announcement").textContent = t("copied");
    } catch {
      $("announcement").textContent = t("copyError");
      button.textContent = t("copyError");
    }
  }
});

// Demo routes select a view only. Production access must be authorized by the server.
// هذه مسارات عرض تجريبية فقط. عند الربط يتحقق الخادم من هوية المستخدم وصلاحياته.
const roles = {
  developer:["المطوّر","Developer","راجع نتائج الفحص وفرق الكود.","Inspect findings and compare patches.","</>"],
  qa:["فريق الجودة","Quality assurance","اختبر النسخة التي اجتازت الفحص الآلي.","Test revisions that passed automated QA.","✓"],
  security:["فريق الأمن","Security","راجع أدلة فحص النسخة المرحلية.","Review staging scan evidence.","◇"],
};
const route = new URLSearchParams(location.search).get("role");
let page = Object.hasOwn(roles,route) || route === "login" ? route :
  ["#workspace","#analytics"].includes(location.hash) ? "developer" : "home";

// Run two fixed functions against separate lists. Never execute visitor-provided code.
// نختبر دالتين محددتين على قائمتين منفصلتين دون تشغيل كود يدخله الزائر.
function bookDemo(L) {
  function original(books, input) {
    if (!input.length) return false;
    books.push(input.trim());
    return true;
  }
  function proposed(books, input) {
    const title = input.trim();
    if (!title.length) return false;
    books.push(title);
    return true;
  }
  const button = $("try-scan");
  const panel = $("sample");
  const result = $("sample-result");
  const label = L("جرّب الفحص","Run check");
  const delay = () => new Promise(resolve => setTimeout(resolve,matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 850));
  button.onclick = async () => {
    button.disabled = true;
    panel.className = "scanning";
    result.textContent = L("نختبر عنوانًا من ثلاث مسافات…","Testing a title of three spaces…");
    const books = [];
    original(books,"   ");
    await delay();
    panel.className = "found";
    const reason = L("السطر 2 يحسب المسافات ضمن الطول. بعد حذفها، حُفظ عنوان فارغ.","Line 2 counts spaces toward length. Trimming then saves an empty title.");
    result.textContent = reason;
    await delay();
    result.textContent = reason + " " + L("نجرب التعديل على نسخة منفصلة…","Testing on a separate copy…");
    const passed = books[0] === "" && [["   ",false],["",false],["  Yaqidh  ","Yaqidh"],["A B","A B"]].every(([input,expected])=>{
      const copy = [];
      const saved = proposed(copy,input);
      return expected === false ? !saved && !copy.length : saved && copy[0] === expected;
    });
    await delay();
    result.innerHTML = esc(reason) + (passed ? `<strong>✓ ${L("نجح الاقتراح في 4 اختبارات محلية","Suggestion passed 4 local tests")}</strong>
      <pre dir="ltr"><del>- if (!input.length) return false;
- books.push(input.trim());</del>
<ins>+ const title = input.trim();
+ if (!title.length) return false;
+ books.push(title);</ins></pre>${L("الاقتراح للمراجعة. لم يتغيّر الكود الأصلي.","Review the suggestion. The original code is unchanged.")}` : L("لم يجتز الاقتراح الاختبارات.","The suggestion failed the checks."));
    button.disabled = false;
    if (button.isConnected && button.getBoundingClientRect().bottom > 0 && button.getBoundingClientRect().top < innerHeight) {
      result.scrollIntoView({block:"nearest"});
    }
    button.textContent = L("إعادة الفحص","Run again");
  };
  button.textContent = label;
}

// Local navigation keeps the demo and all role previews on this site.
// تبقى التجربة ومعاينات الأدوار داخل الموقع دون ربط بمنصة خارجية.
function homeContent(L) {
  const links = [["home","الرئيسية","Home"],["about","عن يقظ","About"],["workflow","كيف يعمل؟","Workflow"],["try","جرّب يقظ","Demo"],["people","الأدوار","Roles"]];
  const nav = links.map(([id,a,b])=>`<a href="#${id}">${L(a,b)}</a>`).join("");
  $("home-nav").innerHTML = nav;
  $("home-nav").hidden = false;
  return `<section id="home"><div class="pitch"><small dir="ltr">YAQIDH  /  CODE REVIEW</small>
    <h1>${L("كودك تحت","Your code,")}<br><em>${L("عين يقظ.","in focus.")}</em></h1>
    <p>${L("وكيل ذكي يفحص جودة الكود وأمانه، ويختبر الإصلاح قبل اقتراحه عليك. يرافقك من أول طلب دمج حتى الإصدار، مع إبقاء القرار بيد فريقك.","Yaqidh checks quality and security and tests fixes before suggesting them. It stays with you from pull request to release, and your team keeps the decision.")}</p>
    <div class="cta"><a href="#workflow">${L("اكتشف كيف يعمل","Explore workflow")} ↓</a><a href="?role=login">${L("تسجيل الدخول","Sign in")}</a></div></div>
    <div class="reactor" dir="ltr" aria-hidden="true"><div class="stack-art"><i></i><i></i><i></i><div class="chip"></div></div>
    <b>&lt;/&gt;  ${L("المطوّر","Developer")}</b><b>✓  ${L("الجودة","QA")}</b><b>◇  ${L("الأمن","Security")}</b></div></section>
    <section id="about"><small>01  /  YAQIDH</small><h2>${L("عن يقظ","About Yaqidh")}</h2>
    <p>${L("كيف تعرف أن الإصلاح المقترح نجح؟ يعرض يقظ المشكلة وموقعها، ويختبر الحل في نسخة معزولة. حتى لو نجحت التجربة، تبقى نسخة طلب الدمج بحاجة إلى فحص مستقل بعد أن يرفع المطوّر تعديله.","How do you know a suggested fix works? Yaqidh locates the issue and tests the change in isolation. Even if the trial passes, the developer’s updated pull request must pass its own checks.")}</p></section>
    <section id="workflow"><small>02  /  WORKFLOW</small><h2>${L("كيف يعمل يقظ؟","How Yaqidh works")}</h2>
    <div id="orbit"></div><p>${L("إذا رفض فريق الجودة أو الأمن النسخة، تعود للمطوّر مع الملاحظات.","If either team rejects the revision, it returns to the developer with feedback.")}</p></section>
    <section id="try"><small>03  /  DEMO</small><h2>${L("جرّب الفحص بنفسك","Try a check")}</h2>
    <p>${L("مثال محلي محدد من طلب الدمج 128. هل يرفض النموذج عنوانًا من ثلاث مسافات؟","A fixed local example from PR 128. Does the form reject a title of three spaces?")}</p>
    <div id="sample"><div><bdi>app/books.js</bdi><pre dir="ltr"><code>1  function addBook(books, input) {
<mark>2    if (!input.length) return false;</mark>
3    books.push(input.trim());
4    return true;
5  }</code></pre><button id="try-scan"></button></div>
    <div><h3>${L("نتيجة الاختبار","Test result")}</h3><div id="sample-result" role="status">${L("المتوقع رفض العنوان وترك قائمة الكتب فارغة.","Expected: reject the title and leave the list empty.")}</div></div></div></section>
    <section id="people"><small>04  /  ROLES</small><h2>${L("مساحات الفريق","Team workspaces")}</h2><p>${L("اختر دورًا لمعاينة بيانات تجريبية.","Choose a role to preview demo data.")}</p>
    <div class="benefits">${Object.entries(roles).map(([id,r])=>`<a href="?role=${id}"><b dir="ltr">${esc(r[4])}</b><h3>${local(r)}</h3><p>${local(r.slice(2))}</p>↗</a>`).join("")}</div></section>
    <footer><img src="${$("logo").src}" alt="${$("logo").alt}"><nav>${nav}</nav><bdi>© ${new Date().getFullYear()} Yaqidh</bdi></footer>`;
}
// These branches illustrate the workflow without implying a live scan.
// المسارات تشرح ترتيب المراحل ولا تعرض حالة فحص حقيقي.
function drawLanding(L) {
  const mark = $("logo").parentElement.cloneNode(true);
  mark.querySelector("img").removeAttribute("id");
  mark.removeAttribute("href");
  document.body.classList.add("landing");
  // The same agent tests both stages before their respective human reviews.
  // الوكيل نفسه يفحص الجودة ثم الأمن، وتلي كل فحص مراجعة بشرية.
  const agentIcon = "M12 2Q12 12 2 12Q12 12 12 22Q12 12 22 12Q12 12 12 2M20 2v5M17.5 4.5h5";
  const nodes = [
    [300,93,"المطوّر","Developer","M8 6 2 12l6 6M16 6l6 6-6 6M14 3l-4 18"],
    [105,270,"وكيل الجودة","QA agent",agentIcon],
    [300,447,"فريق الجودة","QA team","M21 12a9 9 0 1 1-9-9h2M8 11l4 4 9-11"],
    [700,447,"وكيل الأمن","Security agent",agentIcon],
    [895,270,"فريق الأمن","Security team","M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6"],
    [700,93,"الإصدار","Release","M12 22V8m-5 5 5-5 5 5M4 3h16"]
  ];
  // One timeline controls the code marker, and the active reviewer.
  // نزامن موقع الكود والمرحلة من تسلسل واحد لتوضيح إعادة الفحص.
  const story = [
    [0,"accent"],
    [1,"warn"],
    [1,"warn"],
    [0,"accent"],
    [1,"ok"],
    [2,"warn"],
    [0,"accent","qa"],
    [1,"ok"],
    [2,"ok"],
    [3,"warn"],
    [3,"warn"],
    [0,"accent"],
    [1,"ok"],
    [3,"ok"],
    [4,"warn"],
    [0,"accent","sec"],
    [1,"ok"],
    [3,"ok"],
    [4,"ok"],
    [5,"ok"]
  ];
  // Return routes: a team that rejects sends the revision back to the developer.
  // مسارات الرجوع: إذا رفض فريق الجودة أو الأمن النسخة تعود للمطوّر مباشرة.
  const back = {qa:"M300 447 C 215 380 215 160 300 93", sec:"M895 270 C 800 215 470 215 300 93"};
  const arc = "M300 93 A395 205 0 0 0 105 270 A395 205 0 0 0 300 447 Q500 530 700 447 A395 205 0 0 0 895 270 A395 205 0 0 0 700 93";
  $("portal").innerHTML = homeContent(L);
  bookDemo(L);
  $("orbit").innerHTML = `<div class="circuit" dir="ltr">
    <svg class="wires" viewBox="0 0 1000 540" preserveAspectRatio="none" fill="none" aria-hidden="true">
      <defs><linearGradient id="halo"><stop stop-color="var(--accent)"/><stop offset=".52" stop-color="#9457ff" stop-opacity=".25"/><stop offset="1" stop-color="var(--ok)"/></linearGradient></defs>
      ${[-10,10].map(a=>`<g transform="rotate(${a} 500 270)" stroke="url(#halo)">
        <ellipse cx="500" cy="270" rx="424" ry="182" opacity=".45"/>
        <ellipse cx="500" cy="270" rx="439" ry="196" stroke-dasharray="1 8" opacity=".5"/>
        <ellipse class="drift" cx="500" cy="270" rx="424" ry="182" pathLength="100" stroke-width="3" stroke-dasharray="4 96"/>
      </g>`).join("")}
      ${Object.entries(back).map(([k,d])=>`<path id="back-${k}" d="${d}" stroke="var(--warn)" stroke-width="1.6" stroke-dasharray="7 7" opacity=".55"/>`).join("")}
      <path d="${arc}" opacity=".4"/><path id="flight" d="${arc}" stroke="var(--tone)" stroke-width="3" pathLength="100" stroke-dasharray="100"/>
    </svg>
    ${nodes.map(([x,y,ar,en,d])=>`<div class="station" style="left:${x/10}%;top:${y/5.4}%">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg><span>${L(ar,en)}</span></div>`).join("")}
    <b id="packet" aria-hidden="true">&lt;/&gt;</b>
  </div>
`;
  const circuit = $("portal").querySelector(".circuit");
  const stations = circuit.querySelectorAll(".station");
  const flight = $("flight");
  const length = flight.getTotalLength();
  const positions = nodes.map(([x,y]) => {
    let best = Infinity, offset = 0;
    for (let i=0;i<=400;i++) {
      const point = flight.getPointAtLength(length*i/400);
      const distance = Math.hypot(point.x-x,point.y-y);
      if (distance < best) { best = distance; offset = i/400; }
    }
    return offset;
  });

  // Stop the previous animation on language or theme changes and respect reduced motion.
  // نوقف الحركة السابقة عند تبديل اللغة أو المظهر ونراعي تفضيل تقليل الحركة.
  cancelAnimationFrame(drawLanding.frame);
  const paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let elapsed = drawLanding.elapsed || 0, last = 0, active = -1;
  function tick(now) {
    if (last && !paused) elapsed += Math.min(100,now-last);
    last = now;
    drawLanding.elapsed = elapsed;
    const time = elapsed/2700;
    const index = Math.floor(time)%story.length;
    const [stage,tone] = story[index];
    if (active !== index) {
      active = index;
      circuit.dataset.tone = tone;
      stations.forEach((node,i)=>node.classList.toggle("live",i===stage));


      $("packet").textContent = tone==="warn" ? "!" : "</>";
    }
    const route = story[index][2] ? $("back-"+story[index][2]) : null;
    const from = index ? positions[story[index-1][0]] : 0;
    const f = Math.min(1,(time%1)*3), eased = f*f*(3-2*f);
    document.querySelectorAll("[id^=back-]").forEach(path => path.style.opacity = path === route ? 1 : .55);
    let point, progress;
    if (route) {
      // Follow the return line for this step, and keep the main line at the rejecting team.
      progress = from;
      point = route.getPointAtLength(route.getTotalLength()*eased);
    } else {
      progress = from + (positions[stage]-from)*eased;
      point = flight.getPointAtLength(progress*length);
    }
    flight.style.strokeDashoffset = 100*(1-progress);
    $("packet").style.left = point.x/10+"%";
    $("packet").style.top = point.y/5.4+"%";
    if (!paused) drawLanding.frame = requestAnimationFrame(tick);
  }
  tick(performance.now());
  $("orbit").append(mark);
  // Scrub the journey as the diagram crosses the viewport, then resume playback.
  // يتبع العرض التمرير داخل الرسم، ثم يستأنف التشغيل ما لم يوقفه المستخدم.
  if (drawLanding.scroll) window.removeEventListener("scroll",drawLanding.scroll);
  drawLanding.scroll = () => {
    if (paused || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const box = $("orbit").getBoundingClientRect();
    const progress = (innerHeight * .7 - box.top) / (box.height + innerHeight * .3);
    if (progress < 0 || progress > 1) return;
    elapsed = progress * (story.length - .15) * 2700;
  };
  window.addEventListener("scroll",drawLanding.scroll,{passive:true});
  // Only the ambient light follows the pointer. The logo stays fixed.
  // يتبع الضوء حركة المؤشر ويبقى الشعار في مكانه.
  $("orbit").onpointermove = event => {
    if (event.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--light", (event.clientX-rect.left)+"px "+(event.clientY-rect.top)+"px");
  };
  $("orbit").onpointerleave = () => $("orbit").style.removeProperty("--light");
}
// Only the server can establish a session. The role picker selects a demo account.
// ينشئ الخادم الجلسة، واختيار الدور يحدد حساب العرض المطلوب فقط.
let chosenRole = Object.hasOwn(roles,route) ? route : "developer";
const loginUrl = role => "?role="+role;
function signIn(L) {
  const role=roles[chosenRole];
  $("portal").innerHTML=`<section class="signin"><aside>
    <span class="demo">${L("بيئة تجريبية","Demo environment")}</span>
    <div class="login-symbol" aria-hidden="true"><b>${esc(role[4])}</b></div>
    <h2>${local(role)}</h2><p>${local(role.slice(2))}</p>
    <div class="role-route" dir="ltr">DEV  →  QA  →  SECURITY</div></aside>
    <form id="credentials">
      <small>YAQIDH  /  WORKSPACE</small>
      <h1>${L("تسجيل الدخول","Sign in")}</h1>
      <p>${L("اختر دورك وأدخل كلمة مرور الديمو.","Select your role and enter the demo password.")}</p>
      <div class="role-picker">${Object.entries(roles).map(([id,r])=>`<button type="button" data-login="${id}" aria-pressed="${chosenRole===id}"><b dir="ltr">${esc(r[4])}</b>${local(r)}</button>`).join("")}</div>
      <label for="identity">${L("حساب العرض","Demo account")}</label>
      <input id="identity" name="username" dir="ltr" autocomplete="username" value="${chosenRole}" readonly>
      <label for="secret">${L("كلمة المرور","Password")}</label>
      <div class="secret-wrap"><input id="secret" type="password" dir="ltr" name="password" autocomplete="current-password" required maxlength="128" placeholder="••••••••••">
      <button id="reveal" type="button">${L("إظهار","Show")}</button></div>
      <div role="alert" id="auth-error"></div>
      <button class="primary-review" id="enter">${L("دخول إلى مساحة العمل","Enter workspace")} ←</button>
      <small class="login-note">${L("استخدم كلمة مرور العرض فقط. تنتهي الجلسة بعد ساعة.","Use only the demo password. Sessions expire after one hour.")}</small>
    </form></section>`;
  $("portal").querySelectorAll("[data-login]").forEach(b=>b.onclick=()=>{
    chosenRole=b.dataset.login;
    history.replaceState(null,"",loginUrl(chosenRole));
    signIn(L);
    $("secret").focus();
  });
  $("reveal").onclick=()=>{
    const show=$("secret").type==="password";
    $("secret").type=show?"text":"password";
    $("reveal").textContent=show?L("إخفاء","Hide"):L("إظهار","Show");
  };
  // Never persist passwords or put them into URLs.
  // لا نخزن كلمات المرور في المتصفح أو نضعها ضمن الروابط.
  $("credentials").onsubmit=async event=>{
    event.preventDefault();
    const form=event.currentTarget;
    const role=chosenRole;
    $("enter").disabled=true;
    $("auth-error").textContent="";
    try {
      const res=await fetch("/api/login",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({role,password:$("secret").value})});
      if(res.status===204) {location.replace(loginUrl(role));return;}
      if(!form.isConnected) return;
      if(res.status===401) $("auth-error").textContent=L("كلمة المرور غير صحيحة لهذا الدور.","Incorrect password for this role.");
      else if(res.status===429) $("auth-error").textContent=L("محاولات كثيرة. أعد المحاولة بعد دقيقة.","Too many attempts. Try again in one minute.");
      else throw Error();
      $("secret").select();
    } catch {
      $("auth-error").textContent=L("تعذّر الاتصال بخادم الدخول.","Sign-in service unavailable.");
    } finally {if(form.isConnected) $("enter").disabled=false;}
  };
}

async function startPortal() {
  if(!Object.hasOwn(roles,page)) return render();
  const role=page;
  // Fetch the demo dataset only after checking the server session for this role.
  // لا نطلب بيانات العرض إلا بعد تحقق الخادم من جلسة الدور المختار.
  try {
    const session=await fetch("/api/session",{cache:"no-store"}).then(r=>r.json());
    // فريق الأمن له لوحته الخاصة (security.html)، فنحوّله لها بعد التحقق من الجلسة.
    if(session.role===role && role==="security") { location.replace("security.html"); return; }
    if(session.role===role) {
      await new Promise((resolve,reject)=>{
        const script=document.createElement("script");
        script.onload=resolve; script.onerror=reject;
        script.src="developer-data.js?role="+role;
        document.head.append(script);
      });
      await load();
      return;
    }
  } catch { /* Fail closed if the session cannot be verified.
               نعود للدخول عند تعذر التحقق من الجلسة. */ }
  page="login";
  chosenRole=role;
  render();
}
function showPortal() {
  const L = (a,b) => local([a,b]);
  const dev = page === "developer";
  const home = page === "home";
  const login = page === "login";
  $("developer").hidden = !dev;
  $("portal").hidden = dev;
  $("repo").hidden = !dev;
  $("nav-inbox").parentElement.hidden = true;
  $("access").textContent = home ? L("تسجيل الدخول","Sign in") : login ? L("الرئيسية","Home") : L("تسجيل الخروج","Sign out");
  $("access").href = login ? "./" : "?role=login";
  if (!home && !login) $("access").onclick=async e=>{
    e.preventDefault();
    const res=await fetch("/api/logout",{method:"POST"});
    if(res.ok) location.replace("?role=login");
  };
  if (dev) return false;
  $("header-title").hidden = true;
  const title = home ? L("يقظ","Yaqidh") : login ? L("تسجيل الدخول","Sign in") : local(roles[page]);
  document.title = title + " | Yaqidh";
  if (home) {
    drawLanding(L);
    return true;
  }
  if (login) {signIn(L);return true;}
  $("portal").innerHTML = `<section class="gateway"><b class="eyebrow">${t("demo")}</b><h1>${title}</h1><p>${local(roles[page].slice(2))}</p><div id="desks"></div></section>`;
  // Derive read-only queues from the latest revision and its last recorded event.
  // نعرض آخر نسخة وحدث لكل طلب دون منح صلاحيات اعتماد من الواجهة.
  if (!state.data) {
    $("desks").textContent = state.error ? t("loadError") : t("loading");
    return true;
  }
  const stages = {qa_ready:L("بانتظار اختبار الجودة","Awaiting QA"), security_running:L("الفحص الأمني جارٍ","Security scan in progress"), security_approved:L("اعتمد فريق الأمن النسخة","Security approved"), checked:L("تم الفحص","Checked"), proven:t("reviewPatch"), opened:L("قيد الفحص","Scanning")};
  const items = currentRows().filter(r => {
    const last = r.events?.at(-1)?.kind;
    return page === "qa" ? last === "qa_ready" : last?.startsWith("security_");
  });
  $("desks").innerHTML = items.map(r=>`<article><bdi>#${r.submission.pull_request} · ${esc(r.submission.revision.slice(0,7))}</bdi><h2>${esc(local(r.title))}</h2><p>${esc(stages[r.events?.at(-1)?.kind] || r.status)}</p></article>`).join("") || esc(t("noData"));
  return true;
}
// Revalidate after history restoration to avoid showing a logged-out view.
// نتحقق مجددًا عند العودة من سجل المتصفح بعد تسجيل الخروج.
window.addEventListener("pageshow",event=>{if(event.persisted) location.reload()});
if(location.hostname==="127.0.0.1" && location.port==="8765") location.replace("http://127.0.0.1:8766/"+location.search+location.hash);
else startPortal();
