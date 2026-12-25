"use strict";

const $ = id => document.getElementById(id);
const labels = {
  qa_not_connected:["فاحص ضمان الجودة غير موصول","Quality checker disconnected"],
  waitingChecker:["بانتظار ربط فاحص ضمان الجودة. لم تُفحص النسخة بعد.","Waiting for the quality integration. This revision has not been checked."],
  fix_decision:["قرار المطوّر","Developer decision"],github_error:["تعذّر تحديث GitHub","GitHub update failed"],
  manualUpload:["طبّق التعديل وارفع نسخة جديدة","Apply manually and push a new revision"],
  title:["لوحة المطوّر","Developer dashboard"], subtitle:["تابع طلبات الدمج، وراجع نتائج الفحص والإصلاحات المجرّبة.","Track pull requests, review findings, and inspect verified fixes."],
  demo:["بيانات تجريبية","Demo data"], repos:["كل المستودعات","All repositories"], repoLabel:["المستودع","Repository"],
  language:["English","العربية"], theme:["تبديل المظهر","Toggle theme"], pulls:["طلبات الدمج","Pull requests"],
  search:["ابحث بالعنوان أو رقم الطلب","Search by title or pull request number"], all:["كل الحالات","All statuses"],
  status:["حالة الفحص","Scan status"], ready_for_qa_review:["جاهز لمراجعة ضمان الجودة","Ready for human quality review"],
  needs_fix:["يحتاج إصلاحًا","Needs a fix"], fix_ready_for_developer:["اقتراح جاهز لمراجعتك","Verified fix to review"],
  check_error:["تعذّر إكمال الفحص","Scan could not finish"], running:["جاري الفحص","Scan in progress"],
  summary:["التقرير","Report"], versions:["سجل النسخ","Revision history"], back:["العودة للطلبات","Back to requests"],
  revision:["النسخة المفحوصة","Scanned revision"], current:["النسخة الحالية","Current revision"], prior:["نسخة سابقة","Earlier revision"],
  findings:["المشاكل المكتشفة","Findings"], expected:["المتوقع","Expected"], actual:["الفعلي","Actual"],
  attempts:["تجارب الإصلاح المعزولة","Isolated fix trials"], proven:["إصلاح مقترح","Proposed fix"],
  copy:["نسخ التعديل","Copy patch"], copied:["تم نسخ التعديل","Patch copied"], copyError:["تعذّر النسخ. يمكنك تحديد التعديل ونسخه.","Copy failed. You can select and copy the patch."],
  noFix:["لم يتوفر اقتراح اجتاز الفحص المعزول.","No proposal passed isolated verification."],
  clean:["اجتازت نسخة طلب الدمج الفحص الآلي. القرار التالي لدى فريق ضمان الجودة.","The pull request revision passed automated checks. Human quality review is next."],
  pending:["هذه الجولة قيد الفحص.","This revision is being checked."],
  qa_rejected:["رفض فريق ضمان الجودة","Quality rejected"], security_rejected:["رفض فريق الأمن السيبراني","Security rejected"], released:["تم الإصدار","Released"],
  timeline:["سجل الأحداث","Activity"], opened:["بدأت جولة للنسخة","Revision review started"], checked:["سُجلت نتيجة الفحص","Scan result recorded"],
  qa_ready:["جاهز لمراجعة ضمان الجودة البشرية","Ready for human quality review"], qa_approved:["وافق فريق ضمان الجودة","Approved by the quality team"],
  staging:["الدمج إلى بيئة التجربة مسموح","Merge to staging allowed"], security_running:["بدأ الفحص الأمني","Security scan started"],
  security_approved:["وافق فريق الأمن السيبراني","Human security approved"], qa_rescan:["إعادة فحص ضمان الجودة","Quality rescan"], security_rescan:["إعادة الفحص الأمني","Security rescan"],
  analytics:["تحليلات الفحص","Scan analytics"], trend:["نتائج الفحص حسب اليوم","Daily scan outcomes"], types:["أكثر المشاكل تكرارًا","Top finding types"],
  period:["فترة التحليلات","Analytics period"], week:["آخر ٧ أيام","Last 7 days"], fortnight:["آخر ١٤ يومًا","Last 14 days"],
  passed:["اجتازت","Passed"], failed:["كشفت مشاكل","Findings"], error:["تعذّرت","Errors"],
  empty:["ما فيه طلبات تطابق الفلاتر.","No pull requests match these filters."], select:["اختر طلب دمج لعرض تقريره.","Select a pull request to view its report."],
  noData:["لا توجد بيانات لهذه الفترة.","No data for this period."], loading:["جارٍ تحميل الطلبات…","Loading pull requests…"],
  loadError:["تعذّر تحميل تقارير المطوّر.","Developer reports could not be loaded."], retry:["إعادة التحميل","Retry"],
  category:["نوع المشكلة","Finding type"], clear:["مسح فلتر المشكلة","Clear finding filter"],
  inbox:["مساحة المراجعة","Review workspace"], next:["الإجراء التالي","Next action"],
  reviewPatch:["راجع الإصلاح المقترح","Review the proposed fix"],
  investigate:["راجع نتائج الفحص","Inspect the findings"],
  follow:["تابع حالة النسخة","Track this revision"],
  openReport:["افتح التقرير","Open report"],
  path:["مسار النسخة","Revision path"], source:["نسخة طلب الدمج","pull request revision"],
  automated:["فحص ضمان الجودة","Quality scan"], isolated:["تجربة الإصلاح","Fix trial"],
  human:["مراجعة بشرية","Human quality"], waiting:["بانتظار هذه المرحلة","Waiting for this stage"],
  currentStep:["المرحلة الحالية","Current stage"], completed:["تمت المرحلة","Stage completed"],
  noTrial:["التجربة غير مطلوبة","Trial not required"], patchFile:["التغيير المقترح","Proposed change"],
  reportOverview:["خلاصة الفحص","Scan summary"],
  isolatedPassed:["اجتاز التجربة المعزولة","Passed isolated verification"],
  findingIndex:["انتقل إلى مشكلة","Jump to a finding"],
  waitForQa:["انتظر مراجعة ضمان الجودة البشرية","Wait for human quality review"],
  fixManually:["راجع الأدلة وعدّل الكود","Review the evidence and update the code"],
  inspectError:["راجع سبب تعذّر الفحص","Inspect the scan error"],
  reviewPatchHelp:["راجع فرق الكود. إذا اخترت تطبيقه، ارفع التعديل إلى طلب الدمج.","Review the patch. If you choose to apply it, push the update to the pull request."],
  fixManuallyHelp:["لم يتوفر إصلاح مجرّب. استخدم الأدلة أدناه لتحديد التعديل المناسب.","No verified fix is available. Use the evidence below to decide what to change."],
  inspectErrorHelp:["راجع تفاصيل التشغيل أدناه إن توفرت، ونسّق إعادة الفحص مع فريق ضمان الجودة.","Review any run details below and coordinate a rerun with the quality team."],
  pastHelp:["هذا التقرير يخص نسخة سابقة. ارجع لأحدث نسخة لمعرفة الإجراء الحالي.","This report belongs to an earlier revision. Return to the latest revision for the current action."],
  openCurrent:["عرض النسخة الحالية","Show current revision"],
  noLocation:["لم يحدد الفاحص موقعًا","The checker did not report a location"],
  before:["قبل","Before"], after:["بعد","After"],
  attemptTrend:["نجاح تجارب الإصلاح","Verified fixes by attempt"],
  attemptNumber:["المحاولة","Attempt"],
  rescanFirst:["بعد إعادة فحص الطلب","After the revised pull request passes"],
};
const tones = {
  needs_fix:["warn","!"], fix_ready_for_developer:["accent","◇"], ready_for_qa_review:["ok","✓"],
  qa_not_connected:["warn","○"], check_error:["bad","×"], running:["accent","⟳"], passed:["ok","✓"], failed:["warn","!"], error:["bad","×"],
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
    if (!row.archived && !latest.has(keyFor(row))) latest.set(keyFor(row), row);
  }

  // Put requests with a concrete developer action at the top of the queue.
  // تظهر الاقتراحات المجرّبة وطلبات الإصلاح أولًا لتسهيل متابعة المطوّر.
  const priority = ["fix_ready_for_developer","needs_fix","check_error","qa_not_connected","running","ready_for_qa_review"];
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
  $("logo").alt = state.lang === "ar" ? "يَقِــــظ" : "Yaqidh";
  for (const [id,key] of Object.entries({title:"title",demo:"demo","pull-title":"pulls","analytics-title":"analytics","trend-title":"trend","types-title":"types","attempts-title":"attemptTrend"})) $(id).textContent = t(key);
  $("header-title").textContent = t("title");
  $("nav-inbox").textContent = t("inbox");
  $("nav-analytics").textContent = t("analytics");
  $("nav-inbox").parentElement.setAttribute("aria-label", t("title"));
  $("language").textContent = D("EN","ع");  // Always the short sign. / دايمًا مختصر.
  $("theme").textContent = state.theme === "dark" ? "☀︎" : "☾︎";
  $("theme").setAttribute("aria-label",t("theme"));
  $("theme").title = t("theme");
  $("search").placeholder = t("search");
  $("search").setAttribute("aria-label",t("search"));
  $("details").setAttribute("aria-label",t("summary"));

  const repositories = [...new Set((state.data?.rows || []).map(row => row.submission.repository))];
  for (const [id, values, selected, label] of [
    ["repo",option("",t("repos")) + repositories.map(repo => option(repo,repo)).join(""),state.repo,"repoLabel"],
    ["status",option("",t("all")) + [...metrics,"running","qa_not_connected"].map(status => option(status,t(status))).join(""),state.status,"status"],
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
    fixes:["M12 2Q12 12 2 12Q12 12 12 22Q12 12 22 12Q12 12 12 2M20 2v5M17 4h6",D("الإصلاحات المقترحة","Proposed fixes")],
    reports:["M5 2h10l5 5v15H5ZM9 12h7M9 16h5",D("التقارير","Reports")],
    activity:["M3 12a9 9 0 1 1 3 7M3 6v6h6M12 7v6l4 2",t("timeline")]
  };
}
// Security entries of the side menu; developer-security.js fills them. / أقسام الأمن في القائمة الجانبية.
function securityNavigation() {
  const n=navigation();
  return {
    "sec-requests":[n.requests[0],t("pulls")],
    "sec-findings":[n.issues[0],D("الثغرات","Vulnerabilities")],
    "sec-fixes":[n.fixes[0],n.fixes[1]],
    "sec-exceptions":["M12 2 4 5v6c0 5 3.4 9.3 8 11 4.6-1.7 8-6 8-11V5z M9 12l2 2 4-4",D("الاستثناءات","Exceptions")],
    "sec-reports":[n.reports[0],n.reports[1]],
    "sec-activity":[n.activity[0],n.activity[1]]
  };
}
// Back goes to the previous screen of this dashboard, and home only when there is none.
// الرجوع للشاشة اللي قبلها في اللوحة، وللرئيسية بس إذا ما فيه قبلها.
const deskTrail=[];
const markDesk=()=>deskTrail.push({view:desk.view,filter:desk.filter,open:state.open,selected:state.selected});
$("dev-back").addEventListener("click",event=>{
  const last=deskTrail.pop();
  if(!last) return;
  event.preventDefault();
  Object.assign(desk,{view:last.view,filter:last.filter});
  Object.assign(state,{open:last.open,selected:last.selected,revision:null,tab:"summary"});
  render();
  window.scrollTo(0,0);
});
function openDesk(view,filter=null,key=null,revision=null) {
  if(view!==desk.view||!!key!==state.open) markDesk();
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
  if(!state.data.demo && row.status==="ready_for_qa_review") return "qa_ready";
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
function railSteps(row) {
  const events=row.events||[];
  const has=k=>events.some(e=>e.kind===k);
  const qa=row.original_check?.status;
  const steps=[
    [D("المطوّر","Developer"),"done","opened"],
    [D("وكيل ضمان الجودة","Quality agent"),row.status==="qa_not_connected"?"wait":qa==="passed"?"done":qa==="failed"?"attention":qa==="error"?"error":"active","checked"],
    [D("فريق ضمان الجودة","Quality team"),has("qa_rejected")?"error":has("qa_approved")?"done":qa==="passed"?"active":"wait","qa_approved"],
    ["Staging",has("staging")?"done":has("qa_approved")?"active":"wait","staging"],
    [D("وكيل الأمن السيبراني","Security agent"),has("security_failed")?"attention":has("security_approved")||has("security_passed")?"done":has("security_running")?"active":"wait","security_running"],
    [D("فريق الأمن السيبراني","Security team"),has("security_rejected")?"error":has("security_approved")?"done":has("security_passed")?"active":"wait","security_approved"],
    [D("الإصدار","Release"),has("released")?"done":has("security_approved")?"active":"wait","released"]
  ];
  return steps;
}
// The journey map from the old project, on every request: where it is now.
// خريطة رحلة الطلب من مشروعنا القديم، أعلى كل طلب: وين وصل الحين.
function journeyMap(row) {
  // Without a request yet, every stage is still ahead.
  // قبل رفع أي طلب، كل المراحل لسا قدامه.
  const all=row?railSteps(row).map(step=>step[1]):Array(7).fill("wait");
  // Staging sits between QA approval and the security check, so it is shown on the latter.
  const phases=[all[0],all[1],all[2],all[4],all[5],all[6]];
  const names=[["فتح","الطلب","Request","opened"],["فحص","ضمان الجودة","Quality","check"],["موافقة","ضمان","Quality","approval"],["الفحص","الأمني","Security","check"],["موافقة","الأمن","Security","approval"],["جاهز","للإطلاق","Ready to","release"]];
  // An approved release (or a released one) has nothing left ahead of it.
  const ready=all[6]!=="wait";
  const cur=ready?5:Math.max(phases.findIndex(phase=>phase!=="done"),0);
  const bad=!ready&&["attention","error"].includes(phases[cur]);
  const tone=ready?"good":bad?"bad":"wait";
  const note=ready?D("اعتمد المراجعان الطلب","Both reviewers approved")
    :phases[cur]==="attention"?D("يحتاج تعديلك","Needs your change")
    :phases[cur]==="error"?(cur===2?D("أرجعه مراجع ضمان الجودة","Returned by the quality reviewer"):cur===4?D("أرجعه مراجع الأمن السيبراني","Returned by security"):D("تعذّر الفحص","The check failed to run"))
    :cur===0?D("ارفع طلبك","Push your request")
    :cur===2?D("بانتظار مراجع ضمان الجودة","Waiting for the quality reviewer")
    :cur===4?D("بانتظار مراجع الأمن السيبراني","Waiting for the security reviewer")
    :cur===3&&all[3]==="active"?D("يجهّز بيئة التجربة","Preparing staging")
    :D("جاري الفحص","Checking");
  const rtl=document.documentElement.dir!=="ltr";
  const X=i=>rtl?330-i*60:30+i*60;
  const line=(cls,a,b)=>`<line class="${cls}" x1="${X(a)}" y1="62" x2="${X(b)}" y2="62"/>`;
  let svg=line("jm-track",0,5);
  if(cur>0) svg+=line("jm-ok",0,ready?5:cur-1);
  if(cur>0&&!ready) svg+=line("jm-next "+tone,cur-1,cur);
  names.forEach(([ar1,ar2,en1,en2],i)=>{
    const done=ready||i<cur, here=!ready&&i===cur, x=X(i), kind=done?"done":here?"now "+tone:"todo";
    if(here) svg+=`<circle class="jm-halo ${tone}" cx="${x}" cy="62" r="21"/>`;
    svg+=`<circle class="jm-st ${kind}" cx="${x}" cy="62" r="${here?15:12}"/><text class="jm-mark ${kind}" x="${x}" y="67">${done?"✓":here?(bad?"✕":"…"):i===5?"⚑":i+1}</text>`;
    // Each line is its own text: iPhone Safari breaks Arabic letters apart when a tspan starts a new line.
    // كل سطر نص لحاله: سفاري الآيفون يقطّع الحروف العربية إذا انكسر السطر بـ tspan.
    svg+=`<text class="jm-name ${kind}" x="${x}" y="99">${D(ar1,en1)}</text><text class="jm-name ${kind}" x="${x}" y="114">${D(ar2,en2)}</text>`;
    const third={2:"الجودة",4:"السيبراني"}[i];
    if(third && document.documentElement.lang!=="en") svg+=`<text class="jm-name ${kind}" x="${x}" y="129">${third}</text>`;
  });
  const px=X(cur), pin=Math.min(Math.max(px,36),324);
  svg+=`<rect class="jm-pin ${tone}" x="${pin-34}" y="4" width="68" height="22" rx="11"/><path class="jm-pin ${tone}" d="M${px-6} 25 L${px} 34 L${px+6} 25 Z"/><text class="jm-pin-text" x="${pin}" y="19">${ready?D("جاهز","Ready"):D("أنت هنا","You are here")}</text>`;
  const noteX=x=>Math.min(Math.max(x,70),290);
  if(bad&&cur>0){
    const bx=X(cur-1);
    svg+=`<path class="jm-back" d="M${px} 124 C${px} 148 ${bx} 148 ${bx} 130"/><path class="jm-back-head" d="M${bx-5} 137 L${bx} 128 L${bx+5} 137"/><text class="jm-note ${tone}" x="${noteX((px+bx)/2)}" y="166">${note}</text>`;
  } else svg+=`<text class="jm-note ${tone}" x="${noteX(px)}" y="136">${note}</text>`;
  const title=D("أين وصل طلبك","Where your request is");
  const legend=[["done","✓",D("نجحت","Passed")],["bad","✕",D("فشلت","Failed")],["flag","⚑",D("جاهز للإطلاق","Ready to release")]]
    .map(([cls,mark,text])=>`<li><i class="${cls}">${mark}</i>${text}</li>`).join("");
  return `<section class="journey"><h3>${title}</h3><svg viewBox="0 0 360 ${bad&&cur>0?176:146}" role="img" aria-label="${title}: ${names[cur][rtl?0:2]} ${names[cur][rtl?1:3]}، ${note}">${svg}</svg><ul>${legend}</ul></section>`;
}
function pipeline(row) {
  const events=row.events||[], steps=railSteps(row);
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
  // A recorded decision ends the review task, not the requirement for a new push.
  // ينتهي طلب القرار عند تسجيله وتبقى الحاجة لرفع نسخة جديدة.
  if(r.decision)return '<span class="badge" data-tone="warn">'+esc(r.decision==="approved"?D("بانتظار رفع التعديل","Awaiting push"):D("إصلاح يدوي","Manual fix"))+'</span>';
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
  const overview=view==="overview",review=["requests","issues","fixes"].includes(view),sec=securityNavigation();
  const item=([id,[path,name]])=>`<button title="${name}" data-view="${id}" aria-pressed="${id===view}"><svg viewBox="0 0 24 24"><path d="${path}"/></svg><span>${name}</span></button>`;
  const [first,...quality]=Object.entries(nav);
  $("nav-inbox").parentElement.hidden=true;
  $("desk-nav").innerHTML=`<button id="fold" aria-label="${D("طي القائمة","Toggle sidebar")}" aria-expanded="${!desk.compact}"><b class="fold-icon" aria-hidden="true">☰</b> <span>${D("مساحة المطوّر","Developer")}</span></button>`+
    item(first)+`<div class="nav-group">${D("ضمان الجودة","Quality")}</div>`+quality.map(item).join("")+`<div class="nav-group">${D("الأمن السيبراني","Security")}</div>`+Object.entries(sec).map(item).join("");
  $("dashboard").classList.toggle("compact",desk.compact);
  $("desk-name").classList.toggle("with-avatar",overview && !!state.data.demo);
  $("desk-name").hidden=false;
  $("desk-name").textContent=overview?(state.data.demo?D("مرحبًا سما","Welcome, Sama"):t("title")):(nav[view]||sec[view])[1];
  $("workspace").hidden=!review;
  $("analytics").hidden=$("metrics").hidden=$("actions").hidden=!overview;
  $("dashboard").dataset.view=view;
  $("other").hidden=overview||review||view in sec;
  $("scope").hidden=!desk.filter;
  // The guided demo keeps the request's journey on the first page.
  // العرض مع المرشد يخلي رحلة الطلب بالصفحة الأولى.
  if(sessionStorage.getItem("yaqidhDemo")){
    if(!$("story-map")){const box=document.createElement("div");box.id="story-map";$("metrics").before(box);}
    $("story-map").hidden=!overview;
    $("story-map").innerHTML=journeyMap(rows.find(r=>r.submission.pull_request===128));
  }
  $("scope").textContent=D("عرض كل الطلبات ×","Show all requests ×");
  if(overview) {
    const completed=rows.filter(r=>["passed","failed"].includes(r.original_check?.status));
    const passed=completed.filter(r=>r.original_check.status==="passed");
    const tasks=rows.filter(r=>["needs_fix","fix_ready_for_developer","check_error","qa_not_connected"].includes(r.status)||["qa_rejected","security_rejected"].includes(stageOf(r)));
    const fixes=rows.filter(r=>verifiedPatch(r)&&!r.decision);
    const wait=rows.filter(r=>["qa_ready","security_passed"].includes(stageOf(r)));
    desk.groups=[rows,tasks,fixes,passed,wait];
    const cards=[[t("pulls"),"⌘","accent"],[D("تحتاج انتباهك","Needs attention"),"!","warn"],[D("اقتراحات بانتظار قرارك","Awaiting your decision"),"✧","accent"],[D("اجتياز الفحوص المكتملة","Completed checks passed"),"✓","ok"],[D("بانتظار مراجعة بشرية","Awaiting review"),"◷","accent"]];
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
  }).join("")+`</div><div class="panel chart-panel"><h3>${D("نجاح جولات الإصلاح","Successful repair rounds")}</h3><div class="gauge" style="--ratio:${ratio}%"><b>${trials.length?ratio+"%":"—"}</b></div><center>${D(`${number(success.length)} من ${number(trials.length)}`,`${success.length} of ${trials.length}`)}</center></div><div class="panel chart-panel"><h3>${D("نشاط الفحص اليومي","Daily scan activity")}</h3><div class="heat" dir="ltr">`+daily.map(({date},i)=>{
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
  // Phones have no preview card: a task opens its full report.
  if(d.preview && innerWidth<=700) openDesk("requests",null,d.preview);
  else if(d.preview){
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
  if(row.decision==="approved") return ["manualUpload",null];
  if(row.decision==="rejected") return ["fixManually","fixManuallyHelp"];
  switch (row.status) {
    case "qa_not_connected": return ["qa_not_connected","waitingChecker"];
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
    '</div>' + journeyMap(row) + '<div class="tabs">' + ["summary","path","versions"].map(tab => '<button type="button" class="control" data-tab="' +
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
    row.events.map(event => '<li>' + esc(t(event.kind)) + (event.actor?' · ID #'+esc(event.actor):'') + (event.at ? '<time class="meta" datetime="' + esc(event.at) + '">' +
    esc(formatDate(event.at,{month:"short",day:"numeric",hour:"numeric",minute:"2-digit"})) + '</time>' : "") + '</li>').join("") + '</ol></details>' : "";
  return '<section class="progress" data-tone="' + tones[row.status][0] + '"><div class="report-section-heading"><h3>' +
    esc(t("reportOverview")) + '</h3>' + currentBadge(row) + '</div><p class="report-decision">' + esc(t(decision)) + '</p>' +
    (help ? '<p class="report-guidance">' + esc(t(help)) + '</p>' : "") + '<dl class="report-facts"><div><dt>' +
    esc(t("revision")) + '</dt><dd><code dir="ltr" title="' + esc(row.submission.revision) + '">' +
    esc(row.submission.revision.slice(0,12)) + '</code></dd></div>' +
    (row.fix_attempts ? '<div><dt>' + esc(t("attempts")) + '</dt><dd><bdi>' + number(row.fix_attempts) + ' / ' + number(3) + '</bdi></dd></div>' : "") + '</dl>' +
    (row.ownerId?`<small>${D("المطوّر","Developer")} <bdi>ID #${esc(row.ownerId)}</bdi></small>`:"")+
    messages + '</section><div class="review-layout">' + findings +
    (patch ? '<div class="fix"><div class="finding-head"><div><h3>' + esc(t("proven")) + '</h3><span class="verified-note">✓ ' +
    esc(t("isolatedPassed")) + '</span></div><button type="button" class="control" data-zoom>'+D("توسيع","Expand")+'</button><button type="button" class="control" data-copy>' +
    esc(t("copy")) + '</button></div><p>' + esc(local(row.proposal.explanation)) +
    '</p>' + diffMarkup(patch) +
    (!historical&&!row.decision?`<div class="dev-choice">
      <p class="human-note">${D("👤 القرار هنا للإنسان البشري","👤 A human decides here")}</p>
      <button class="control" data-dev-choice="approved">${D("قبول الاقتراح","Accept suggestion")}</button>
      <button class="control" data-dev-choice="rejected">${D("رفض الاقتراح","Decline suggestion")}</button>
      <span role="status"></span></div>`:row.decision?`<p class="dev-choice dev-done ${row.decision==="approved"?"yes":"no"}" role="status">${row.decision==="approved"?D("✓ قبلت الاقتراح","✓ Suggestion accepted"):D("رفضت الاقتراح","You declined this suggestion")}</p>`:"")+'</div>' : "") + '</div>' + eventMarkup;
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
  // Scale all three columns together and keep zero counts on the baseline.
  // نقارن المحاولات بمقياس واحد ونُظهر الصفر عند خط الأساس دون عمود وهمي.
  const total = attempts.reduce((sum,n) => sum + n,0);
  const trialPeak = Math.max(1,...attempts);
  $("attempts-chart").innerHTML = total ? `
    <div class="trial-total">${D("إجمالي النجاحات","Verified fixes")} <strong>${number(total)}</strong></div>
    <ol class="trial-bars">${attempts.map((count,i) => `
      <li data-tone="${["ok","accent","warn"][i]}">
        <div class="trial-column"><strong>${number(count)}</strong>
          <i aria-hidden="true" style="height:${100*count/trialPeak}%"></i>
        </div>
        <span>${t("attemptNumber")} ${number(i+1)}</span>
      </li>`).join("")}</ol>` : '<p class="empty">' + esc(t("noData")) + '</p>';

}

function render() {
  renderControls();
  if (showPortal()) return;
  if (state.data) showDesk();
  $("dashboard").hidden = !state.data;
  $("load").innerHTML = state.data ? "" : state.error ? '<p class="empty">' + esc(t("loadError")) +
    ' <button type="button" class="control" data-retry>' + esc(t("retry")) + '</button></p>' : '<p class="empty">' + esc(t("loading")) + '</p>';
  // Explicit source selection prevents samples from masking an empty or failed API.
  // نميز حالة الخادم الفارغة أو المتعطلة عن بيانات العرض التجريبي.
  $("demo").textContent=t("demo");
  $("demo").hidden=previewMode;
  // The source switch is off the interface.
  // زر تبديل مصدر التقارير أزلناه من الواجهة.
  $("switch-source").hidden=true;
  personalControls();
  $("refresh-reports").hidden=previewMode;
  $("refresh-reports").textContent=D("تحديث","Refresh");
  const connection=state.data?.connection;
  $("connection").textContent=connection?[
    connection.qa?D("فاحص ضمان الجودة موصول","Quality connected"):t("qa_not_connected"),
    connection.github?D("إعدادات GitHub موجودة","GitHub configured"):D("GitHub غير مُعدّ","GitHub not configured")
  ].join(" · "):"";
  if(state.data && !state.data.rows.length){
    $("load").textContent=sessionStorage.getItem("yaqidhDemo")?"":D("لا توجد طلبات مرتبطة بحسابك بعد. يمكنك استكشاف العرض التجريبي.","No requests linked to your account yet. You can explore the demo.");
  }
  if (state.data) {
    renderWorkspace();
    renderCharts();
  }
}

// Only the authorized developer session defaults to live records.
// نبدأ بتقارير الخادم لجلسة المطوّر المخوّلة وحدها.
// Personal tools use server identities. Preview never posts workflow decisions.
// أدوات المطوّر تعتمد على هوية الخادم ولا نرسل قرارات من العرض التجريبي.
let personal=null, inboxItems=[], inboxBusy=false;
const localPost=(path,data)=>fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
function personalControls(){
  const visible=page==="developer"&&canReadReports&&!!personal;
  $("dev-account").hidden=!visible;
  $("dev-inbox").hidden=!visible||previewMode;
  $("dev-account").textContent=personal?.display||personal?.name||D("حسابي","Profile");
  $("dev-account").title=D("الملف الشخصي","Profile");
  $("dev-inbox").textContent=D("الإشعارات","Notifications")+" · "+inboxItems.filter(i=>i.unread).length;
}
function devDialog(title,content){
  const box=$("dev-dialog");
  box.innerHTML=`<div class="dev-title"><h2 id="dev-title">${title}</h2><button class="control" aria-label="${D("إغلاق","Close")}">×</button></div>${content}<p role="status" id="dev-note"></p>`;
  box.querySelector("button").onclick=()=>box.close();
  box.showModal();
}
$("dev-account").onclick=()=>{
  const p=personal;
  devDialog(D("الملف الشخصي","Profile"),`<div class="dev-identity"><bdi>${esc(p.name)} · ID #${p.uid}</bdi><span>${D("مطوّر","Developer")}</span></div>
    ${!p.personal?D("حساب عرض ثابت. تعديل البيانات متاح للحسابات الشخصية.","Demo profile. Only personal accounts can be edited."):`
    <form id="dev-profile">
      <label>${D("الاسم المعروض","Display name")}<input name="display" maxlength="60" value="${esc(p.display)}" placeholder="${esc(p.name)}"></label>
      <details><summary>${D("تغيير كلمة المرور","Change password")}</summary>
      <label>${D("كلمة المرور الحالية","Current password")}<input name="current" type="password" autocomplete="current-password"></label>
      <label>${D("كلمة المرور الجديدة","New password")}<input name="password" type="password" autocomplete="new-password" minlength="8" maxlength="128"></label>
      <small>${D("٨ خانات على الأقل تشمل حرفًا كبيرًا وصغيرًا ورقمًا ورمزًا. تغييرها ينهي جميع الجلسات.","8+ characters with uppercase, lowercase, a number and a symbol. Changing it ends all sessions.")}</small>
      <label>${D("تأكيد كلمة المرور","Confirm password")}<input name="repeat" type="password" autocomplete="new-password"></label></details>
      <button class="control">${D("حفظ التغييرات","Save changes")}</button>
    </form>`}`);
  if(!p.personal)return;
  $("dev-profile").onsubmit=async e=>{
    e.preventDefault();
    const form=e.target, note=$("dev-note"),button=form.querySelector("button");
    const {display,current,password,repeat}=Object.fromEntries(new FormData(form));
    if(password!==repeat){note.textContent=D("كلمتا المرور غير متطابقتين.","Passwords do not match.");return;}
    button.disabled=true;
    try{
      const res=await localPost("/api/developer/profile",{display,current,password});
      if(res.status===429){note.textContent=D("انتظر دقيقة قبل المحاولة.","Wait a minute before retrying.");return;}
      if(!res.ok)throw Error();
      if(password){location.replace("/?role=login");return;}
      p.display=display.trim();
      personalControls();
      $("dev-dialog").close();
    }catch{note.textContent=D("تعذّر الحفظ. تحقق من الجلسة وبياناتك.","Save failed. Check your session and details.");}
    finally{button.disabled=false;}
  };
};

// Poll only the local inbox and leave the open revision untouched.
// نحدّث الإشعارات محليًا دون تبديل النسخة التي يراجعها المطوّر.
async function syncInbox(){
  if(!personal||previewMode||inboxBusy||document.hidden)return;
  inboxBusy=true;
  try{
    const res=await fetch("/developer/inbox",{cache:"no-store"});
    if([401,403].includes(res.status)){location.replace("/?role=login");return;}
    if(!res.ok)throw Error();
    inboxItems=await res.json();
    personalControls();
  }catch{$("dev-inbox").textContent=D("الإشعارات · تعذّر التحديث","Inbox · unavailable");}
  finally{inboxBusy=false;}
}
$("dev-inbox").onclick=async()=>{
  await syncInbox();
  const items=inboxItems;
  devDialog(D("آخر تحديث لكل طلب","Latest update per request"),items.length?items.map((item,i)=>`
    <button class="dev-update" data-update="${i}"><strong><bdi>${esc(item.repository)} #${item.pull_request}</bdi> ${item.unread?"●":""}</strong>
    <span>${esc(item.decision==="approved"?D("قُبل الاقتراح · بانتظار رفع التعديل","Accepted · awaiting push"):item.decision==="rejected"?D("رُفض الاقتراح","Proposal declined"):t(item.status==="error"?"check_error":item.status))}</span>
    <small dir="ltr">${esc(item.revision.slice(0,10))} · ${esc(item.at?new Date(item.at).toLocaleString(state.lang):"—")}</small></button>`).join(""):D("لا توجد إشعارات بعد.","No updates yet."));
  $("dev-dialog").querySelectorAll("[data-update]").forEach(btn=>btn.onclick=async()=>{
    const item=items[btn.dataset.update];
    $("dev-dialog").close();
    state.repo="";
    await load();
    if(!state.data||previewMode)return;
    const key=item.repository+":"+item.pull_request;
    openDesk("requests",null,key);
    await localPost("/developer/inbox/read",{[item.report]:item.version}).catch(()=>null);
    syncInbox();
  });
};

// Recording a decision never edits the source or promotes the PR to QA.
// تسجيل القرار لا يغير الكود ولا ينقل الطلب إلى الجودة.
$("details").addEventListener("click",async e=>{
  const btn=e.target.closest("[data-dev-choice]"),row=state.reportRow;
  if(!btn||!row||row.archived||row.decision||!verifiedPatch(row))return;
  const decision=btn.dataset.devChoice,{repository,pull_request,revision}=row.submission;
  if(!confirm(decision==="approved"?D("قبول الاقتراح؟ يبقى التطبيق ورفع التعديل بيدك.","Accept? Apply and push the change yourself."):D("رفض الاقتراح لهذه النسخة؟","Decline for this revision?")))return;
  // Demo data has no server record: keep the choice on this page only. / بيانات العرض: القرار يبقى في الصفحة فقط.
  if(previewMode){row.decision=decision;render();return;}
  const controls=btn.parentElement;
  controls.querySelectorAll("button").forEach(b=>b.disabled=true);
  try{
    const res=await localPost("/developer/reports/"+repository.split("/").map(encodeURIComponent).join("/")+"/"+pull_request+"/fix/decision",{decision,revision});
    if(!res.ok)throw Error();
    await load();
    syncInbox();
  }catch{
    controls.querySelector("span").textContent=D("تعذر تأكيد القرار. حدّث التقرير وتحقق من اتصال مصدر النسخة.","Decision not confirmed. Refresh and check the revision source.");
    controls.querySelectorAll("button").forEach(b=>b.disabled=false);
  }
});

let previewMode=true, canReadReports=false, loadId=0;
$("refresh-reports").onclick=()=>load();
$("switch-source").onclick=()=>{
  previewMode=!previewMode;
  Object.assign(desk,{view:"overview",filter:null,preview:null,tasks:[]});
  Object.assign(state,{repo:"",status:"",query:"",category:"",revision:null,selected:null,tab:"summary",open:false});
  $("search").value="";
  load();
};
async function load() {
  const id=++loadId;
  state.data=null;
  state.reportRow=null;
  desk.filter=null;
  state.error = false;
  render();
  try {
    const result = await window.loadDeveloperReports(previewMode);
    if(id!==loadId)return;
    state.data=result;
    syncInbox();
    if(state.repo&&!result.rows.some(r=>r.submission.repository===state.repo))state.repo="";
  } catch {
    if(id!==loadId)return;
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
    if (!state.open) markDesk();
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
  qa:["فريق ضمان الجودة","Quality assurance","اختبر النسخة التي اجتازت الفحص الآلي.","Test revisions that passed automated quality checks.","✓"],
  security:["فريق الأمن السيبراني","Security","راجع أدلة فحص النسخة المرحلية.","Review staging scan evidence.","◇"],
};
const route = new URLSearchParams(location.search).get("role");
// A fixed return path prevents arbitrary login redirects.
 // العودة إلى مسار ثابت تمنع التحويل إلى وجهات يحددها الرابط.
const adminLogin=route==="login" && new URLSearchParams(location.search).get("next")==="admin";
let page = location.pathname==="/admin" ? "admin" : Object.hasOwn(roles,route) || route === "login" ? route :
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
  const links = [["home","الرئيسية","Home"],["about","عن يَقِــــظ","About"],["problem","المشكلة","Problem"],["workflow","كيف يعمل؟","Workflow"],["features","المميزات","Features"],["try","المحاكاة","Simulation"],["people","العب دورك","Play"]];
  const nav = links.map(([id,a,b])=>`<a href="#${id}">${L(a,b)}</a>`).join("");
  $("home-nav").innerHTML = nav;
  $("home-nav").hidden = false;
  return `<section id="home"><div class="pitch"><small dir="ltr">YAQIDH  /  CODE REVIEW</small>
    <h1>${L("كــودك تحــت","Your code,")}<br><em>${L("عيــن يَقِــــظ.","in focus.")}</em></h1>
    <p>${L("وكيل ذكي لضمان جودة البرمجيات والأمن السيبراني، يختبر الإصلاح قبل اقتراحه عليك. يرافقك من أول طلب دمج حتى الإصدار، مع إبقاء القرار بيد فريقك.","An intelligent agent for software quality assurance and cybersecurity that tests each fix before suggesting it. It stays with you from pull request to release, and your team keeps the decision.")}</p>
    <div class="cta"><a href="#people" data-demo="developer">${L("العب دور الفريق","Play the team")}</a><a href="#workflow">${L("كيف يعمل","How it works")}</a></div></div>
    <div class="reactor" dir="ltr" aria-hidden="true"><div class="stack-art"><i></i><i></i><i></i><div class="chip"></div></div>
    <b>&lt;/&gt;  ${L("المطوّر","Developer")}</b><b>✓  ${L("ضمان الجودة","Quality assurance")}</b><b>◇  ${L("الأمن السيبراني","Cybersecurity")}</b></div></section>
    <section id="about" aria-labelledby="story-title">
      <div class="story-visual">${aboutArt(L)}</div>
      <div class="story-text">
        <small dir="ltr">01  /  YAQIDH</small>
        <h2 id="story-title">${L("عن يَقِــــظ","About Yaqidh")}</h2>
    <p class="about-copy" id="story-copy" aria-live="polite" aria-atomic="true">${formatAbout(L("يَقِــــظ (YAQIDH) هو وكيل ذكي يعمل بدورين متكاملين: الأول لاختبار جودة البرمجيات (Quality Assurance Testing)، والثاني لاختبار الأمن السيبراني (Security Testing). يقوم بفحص الكود واكتشاف الأخطاء والثغرات الأمنية وتحليلها، ثم يقترح على المطور إصلاحات برمجية بعد اختبارها في بيئة معزولة، لتسريع معالجة المشكلات. يتكامل مع GitHub لإعادة الفحص والتحقق من الإصلاحات، ويوثق النتائج في سجل أدلة ولوحة تحكم، مما يساعد على تسريع تطوير المشاريع وإطلاق الميزات الجديدة مع الحفاظ على ضمان الجودة والأمان.","Yaqidh (YAQIDH) is an intelligent agent with two complementary roles: software quality testing (Quality Assurance Testing) and cybersecurity testing (Security Testing). It scans the code, finds and analyses bugs and security vulnerabilities, then suggests fixes to the developer after testing them in an isolated environment, to speed up resolution. It integrates with GitHub to re-scan and verify fixes, and records the results in an evidence log and a dashboard, helping teams ship projects and new features faster while keeping quality and security."))}</p>
        <div class="story-tools">
          <button id="story-back" aria-label="${L("السابق","Previous")}"><svg width="20" height="20" viewBox="0 0 24 24"><path d="M20 12H4m7-7-7 7 7 7"/></svg></button>
          ${[0,1,2].map(i=>`<button data-chapter="${i}" aria-label="${L("المشهد","Scene")} ${i+1}">0${i+1}</button>`).join("")}
          <button id="story-next" aria-label="${L("التالي","Next")}"><svg width="20" height="20" viewBox="0 0 24 24"><path d="M4 12h16m-7-7 7 7-7 7"/></svg></button>
          <button id="story-all" aria-controls="story-copy"></button>
        </div>
      </div>
    </section>
    ${problemSection(L)}
    <section id="workflow"><small>03  /  WORKFLOW</small><h2>${L("كيف يعمل يَقِــــظ؟","How Yaqidh works")}</h2>
    <div id="orbit"></div></section>
    ${featuresSection(L)}
    <section id="try"><small>05  /  SIMULATION</small><h2>${L("مرحبــًا بك في محاكاة يَقِــــظ!","Welcome to the Yaqidh simulation!")}</h2>
    <p>${L("جرّب يَقِــــظ على مستودع حقيقي في GitHub، صُمّم ليحتوي على ثغرات أمنية متعمّدة، واستكشف قدراته في فحص الكود، واكتشاف الثغرات، <strong class='key-phrase'>واقتراح الإصلاحات</strong> المناسبة لها.","Try Yaqidh on a real GitHub repository, designed to contain deliberately planted vulnerabilities, and explore how it scans code, finds vulnerabilities and <strong class='key-phrase'>suggests suitable fixes</strong>.")}</p>
    <p><strong class="lets-go">${L("لنبدأ المحاكاة","Let's start")}</strong></p>
    <div id="guide"></div></section>
    <section id="people"><small>06  /  ROLES</small><h2>${L("العب دور الفريق","Play the team")}</h2><p>${L("اختر دورًا وادخل لوحته ببيانات تجريبية.","Choose a role to preview demo data.")}</p>
    <div class="benefits">${Object.entries(roles).map(([id,r])=>`<a href="?role=${id}" data-demo="${id}"><b dir="ltr">${esc(r[4])}</b><h3>${local(r)}</h3><p>${local(r.slice(2))}</p>↗</a>`).join("")}</div></section>
    <section id="final"><h2>${L("جاهز تجرّب؟","Ready to try it?")}</h2>
    <div class="cta"><a href="#people" data-demo="developer">${L("جرّب الديمو","Try the demo")}</a></div></section>
    <footer><img src="${$("logo").src}" alt="${$("logo").alt}"><nav>${nav}</nav><bdi>© ${new Date().getFullYear()} Yaqidh</bdi></footer>`;
}
// These branches illustrate the workflow without implying a live scan.
// المسارات تشرح ترتيب المراحل ولا تعرض حالة فحص حقيقي.
// The problem and the answer, drawn as in the old project: two sides passing the product back and forth.
// المشكلة والحل بنفس رسمة مشروعنا القديم: طرفين والمنتج رايح جاي بينهم.
// Draw a continuous ribbon for the two roles, isolated testing and recorded evidence.
// يرسم الشريط دورَي الوكيل ثم الاختبار المعزول وتوثيق الأدلة.
let aboutIndex=0, aboutFull=false;
function aboutArt(L){
  const layers=[-1,0,1].map((n,i)=>`<g transform="translate(300 ${204+n*72})">
    <path d="M-184 -14 -18 -99 Q0 -108 18 -99 L184 -14 Q208 0 184 14 L18 99 Q0 108 -18 99 L-184 14 Q-208 0 -184 -14Z" fill="url(#yaGlass)" stroke="url(#yaIce)" stroke-width="2"/>
    ${i===0?'<path d="m-32 -18 -40 18 40 18M32 -18 72 0 32 18M12 -28 -12 28" stroke="#fff" stroke-width="8"/>':""}</g>`).reverse().join("");
  return `<svg viewBox="0 0 600 440" class="story-art" fill="none" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true">
    <defs>
      <linearGradient id="yaIce" x1="0" y1="0" x2="1" y2=".4"><stop stop-color="#6431f5"/><stop offset=".27" stop-color="#cdb5ff"/><stop offset=".52" stop-color="#9550ff"/><stop offset=".75" stop-color="#6230f6"/><stop offset="1" stop-color="#5be8dd"/></linearGradient>
      <linearGradient id="yaGlass" x2=".9" y2="1"><stop stop-color="#b48aff"/><stop offset=".45" stop-color="#632de2"/><stop offset="1" stop-color="#241252"/></linearGradient>
      <filter id="yaWhite" color-interpolation-filters="sRGB"><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 -1 0 0 1 0"/></filter>
      <clipPath id="yaNoChat"><path clip-rule="evenodd" d="M206 89H357V176H446V329H206ZM274 247H336V309H274Z"/></clipPath>
      <radialGradient id="yaBloom"><stop stop-color="#763afa" stop-opacity=".36"/><stop offset="1" stop-color="#713dee" stop-opacity="0"/></radialGradient>
    </defs>
    <ellipse cx="300" cy="220" rx="300" ry="216" fill="url(#yaBloom)"/>
    <g data-illustration="0">
      <!-- خطوط تربط المطوّرة بالأمن السيبراني وضمان الجودة، ونقاطها تمشي للطرفين -->
      <g fill="none" stroke-width="7"><path class="art-link" d="M172 215H122" stroke="#5be8dd"/><path class="art-link" d="M428 215H478" stroke="#a97bff"/></g>
      <circle cx="174" cy="215" r="9" fill="#5be8dd"/><circle cx="426" cy="215" r="9" fill="#a97bff"/>
      <circle cx="300" cy="215" r="128" fill="url(#yaGlass)" stroke="url(#yaIce)" stroke-width="5"/>
      <!-- أيقونة المرشد بالأبيض، ومقصوص منها فقاعة الشات -->
      <image href="assets/guide-agent.png" x="206" y="89" width="240" height="240" filter="url(#yaWhite)" clip-path="url(#yaNoChat)"/>
      <!-- رمز المطوّر على اللابتوب بدل المفتاح -->
      <path d="M291 265 278 277 291 289M317 265 330 277 317 289M309 261 299 293" fill="none" stroke="#fff" stroke-width="5.5"/>
      <g transform="translate(76 196)"><g class="art-float"><path d="M0-56 48-39V3Q45 43 0 61Q-45 43-48 3V-39Z" fill="#0f7f72" stroke="#a7fff2" stroke-width="3"/><rect x="-19" y="-7" width="38" height="31" rx="6" fill="#fff"/><path d="M-11-7v-10a11 11 0 0 1 22 0v10" stroke="#fff" stroke-width="6"/></g></g>
      <g transform="translate(524 196)"><g class="art-float late"><rect x="-41" y="-52" width="82" height="106" rx="13" fill="#6d35e8" stroke="#e4d8ff" stroke-width="3"/><rect x="-19" y="-63" width="38" height="21" rx="8" fill="#fff"/>${[-19,9,37].map(y=>`<path d="M-26 ${y}l7 7 13-13M6 ${y}h20" stroke="#fff" stroke-width="6"/>`).join("")}</g></g>
      <text class="art-sec" x="84" y="312" text-anchor="middle">${L("الأمن السيبراني","Cybersecurity")}</text><text class="art-qa" x="516" y="312" text-anchor="middle">${L("ضمان الجودة","Quality assurance")}</text>
    </g>
    <g data-illustration="1">${layers}
      <g class="story-scan"><path d="M73 159H527" stroke="#76ffe1" stroke-width="3"/><circle cx="300" cy="159" r="6" fill="white"/></g>
    </g>
    <g data-illustration="2">
      <path d="M43 224H560M130 224C230 224 158 100 278 100H326C431 100 377 224 488 224M130 224C230 224 158 348 278 348H326C431 348 377 224 488 224" stroke="url(#yaIce)" stroke-width="5"/>
      <path d="M43 224H130C230 224 158 100 278 100H326C431 100 377 224 488 224H560" stroke="#fff" stroke-width="5" pathLength="100" class="story-trace"/>
      ${[[83,224],[300,100],[300,348],[523,224]].map(([x,y])=>`<g transform="translate(${x} ${y})"><circle r="31" fill="url(#yaGlass)" stroke="#c0a7ff" stroke-width="2"/><path d="M-11 0 -3 9 13 -9" stroke="white" stroke-width="5"/></g>`).join("")}
      <rect x="235" y="162" width="130" height="124" rx="26" fill="url(#yaGlass)" stroke="#d3b9ff" stroke-width="2"/>
      <path d="M270 200h60m-60 24h60m-60 24h34" stroke="#fff" stroke-width="7"/>
    </g>
  </svg>`;
}

// Preserve every character of the original copy, including the spaces between sentences.
// نحافظ على جميع أحرف النص الأصلي بما فيها المسافات بين الجمل.
function formatAbout(text){
  const emphasis=/(يَقِــــظ \(YAQIDH\)|Yaqidh \(YAQIDH\)|جودة البرمجيات|الأمن السيبراني|بيئة معزولة|سجل أدلة ولوحة تحكم|software quality testing|cybersecurity testing|an isolated environment|an evidence log and a dashboard)/g;
  return text.split(/(?<=\.)(?= )/).map(sentence=>`<span class="story-sentence">${esc(sentence).replace(emphasis,"<strong>$1</strong>")}</span>`).join("");
}

// Readers set the pace and can reveal the full text at any time.
// يتحكم القارئ في سرعة التنقّل ويمكنه إظهار النص كاملًا في أي وقت.
function setupStory(L){
  const section=$("about"), steps=section.querySelectorAll(".story-sentence");
  const show=(index,full=false)=>{
    aboutIndex=(index+steps.length)%steps.length;
    aboutFull=full;
    section.classList.toggle("story-full",full);
    steps.forEach((line,i)=>line.hidden=!full&&i!==aboutIndex);
    section.querySelectorAll("[data-illustration]").forEach((g,i)=>g.style.display=i===aboutIndex?"":"none");
    section.querySelectorAll("[data-chapter]").forEach((b,i)=>b.setAttribute("aria-pressed",String(!full&&i===aboutIndex)));
    $("story-all").textContent=full?L("عرض المشاهد","View scenes"):L("النص كاملًا","Full text");
    $("story-all").setAttribute("aria-expanded",String(full));
  };
  section.querySelectorAll("[data-chapter]").forEach((b,i)=>b.onclick=()=>show(i));
  $("story-all").onclick=()=>show(aboutIndex,!aboutFull);
  $("story-next").onclick=()=>show(aboutIndex+1);
  $("story-back").onclick=()=>show(aboutIndex-1);
  show(aboutIndex,aboutFull);
}
function problemSection(L) {
  const icon=d=>d==="mark"?`<i class="yq-mark" aria-hidden="true"></i>`:`<svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg>`;
  const shield="M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z", code="M8 7l-5 5 5 5M16 7l5 5-5 5M13.5 5l-3 14";
  const seq=(kind,actors,steps,foot)=>`<div class="seq ${kind}"><div class="seq-head">${actors.map(([d,ar,en])=>`<div class="seq-actor">${icon(d)}<span>${L(ar,en)}</span></div>`).join("")}</div>
    <ol>${steps.map(([to,ar,en])=>`<li class="${to}"><span>${L(ar,en)}</span><i aria-hidden="true"></i></li>`).join("")}</ol>${foot}</div>`;
  const dev=[code,"المطوّر","Developer"];
  return `<section id="problem"><small>02  /  PROBLEM</small><h2>${L("كل مراجعة تعني دورة انتظار جديدة","Every review means a new round of waiting")}</h2>
    <div class="seq-pair"><input type="radio" name="ps" id="ps-without" checked><input type="radio" name="ps" id="ps-with">
    <div class="ps-switch"><label for="ps-without">${L("بدون يَقِــــظ","Without Yaqidh")}</label><label for="ps-with">${L("مع يَقِــــظ","With Yaqidh")}</label></div>
    <article class="ps-bad">
      ${seq("seq-without",[[shield,"ضمان الجودة / الأمن السيبراني","Quality assurance / Cybersecurity"],dev],[
        ["to-start","يُرسل المنتج للمراجعة","The product is sent for review"],
        ["to-end","تُكتشف مشكلات، فيعود للمطوّر","Problems are found, so it goes back"],
        ["to-start","يُصلح المطوّر ويُرسله من جديد","The developer fixes and resends"],
        ["to-end","تُكتشف أخرى... وتتكرر الدورة","More appear... and it repeats"]], "")}
      <p>${L("وقت أطول، وجهد متكرر، وتأخير في الإطلاق.","More time, repeated effort and a late release.")}</p></article>
    <article class="ps-good">
      ${seq("seq-with",[["mark","يَقِــــظ","Yaqidh"],dev],[
        ["to-start","يرفع تعديله فيُفحص تلقائيًا","A push is checked automatically"],
        ["to-end","يكتشف المشكلات ويقترح تعديلها","Finds problems and suggests a fix"],
        ["to-start","يوافق المطوّر على الإصلاح، فيُعاد الفحص تلقائيًا","The developer approves the fix and it is re-checked"]], "")}
      <p>${L("من أول دمج إلى الإطلاق، وعين يَقِــــظ معكم. والموافقة النهائية بيد فريق الأمن السيبراني.","From the first merge to release, Yaqidh keeps watch with you. The cybersecurity team gives the final approval.")}</p></article></div></section>`;
}

// Only claims the code keeps.
// ما نكتب إلا ميزة يسويها الكود فعلًا.
function featuresSection(L) {
  const items = [
    ["إصلاح مجرَّب", "Tested fixes", "يُجرَّب الإصلاح في نسخة معزولة قبل اقتراحه.", "A fix is tried in an isolated copy before it is suggested."],
    ["شرح لكل مشكلة بالعربي", "Every finding explained", "ما المشكلة، وأين هي، وكيف تُصلح.", "What the problem is, where it is, and how to fix it."],
    ["القرار بيد الإنسان", "People decide", "يَقِــــظ يفحص ويقترح، ولا يوافق ولا يدمج.", "Yaqidh checks and suggests. It never approves or merges."],
    ["قواعد ثابتة", "Fixed rules", "العالية توقف الإصدار، والمنخفضة تمر. أما المتوسطة فتوقف الإصدار، ولا تمر إلا باستثناء يوافق عليه إنسان.", "High severity blocks the release and low passes. Medium blocks it too, and passes only with an exception approved by a human."],
    ["سجل لكل قرار", "A record of every decision", "الموافقة مربوطة بنسخة الكود، وتُلغى إذا تغيّر.", "Approval is tied to that version of the code and is cancelled when it changes."]
  ];
  return `<section id="features"><small>04  /  FEATURES</small><h2>${L("ما الذي يميّز يَقِــــظ؟","What sets Yaqidh apart?")}</h2>
    <ol class="feat">${items.map(([ar,en,textAr,textEn], i) => `<li><b aria-hidden="true">0${i+1}</b><div><h3>${L(ar,en)}</h3><p>${L(textAr,textEn)}</p></div></li>`).join("")}</ol></section>`;
}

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
    [105,270,"وكيل ضمان الجودة","Quality agent",agentIcon],
    [300,447,"فريق ضمان الجودة","Quality team","M21 12a9 9 0 1 1-9-9h2M8 11l4 4 9-11"],
    [700,447,"وكيل الأمن السيبراني","Security agent",agentIcon],
    [895,270,"فريق الأمن السيبراني","Security team","M12 2 3 6v5q0 7 9 11 9-4 9-11V6ZM8 12l3 3 5-6"],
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
    [2,"ok"],
    [3,"warn"],
    [3,"warn"],
    [0,"accent"],
    [1,"ok"],
    [3,"ok"],
    [4,"ok"],
    [5,"ok"]
  ];
  // One short line per step of the story, in the same order.
  // سطر قصير يشرح كل خطوة، بنفس ترتيب القصة.
  const notes = [
    ["المطوّر يرفع تعديله","The developer pushes a change"],
    ["وكيل ضمان الجودة يفحص التعديل","The quality agent checks it"],
    ["وجد مشكلة، ويقترح إصلاحها","It finds a problem and suggests a fix"],
    ["يعود للمطوّر ليوافق على الإصلاح","Back to the developer to approve the fix"],
    ["يُعاد فحص ضمان الجودة وينجح","The quality check runs again and passes"],
    ["فريق ضمان الجودة يراجع ويوافق","The quality team reviews and approves"],
    ["وكيل الأمن السيبراني يفحص التعديل","The security agent scans it"],
    ["وجد ثغرة، ويقترح إصلاحها","It finds a vulnerability and suggests a fix"],
    ["يعود للمطوّر ليوافق على الإصلاح","Back to the developer to approve the fix"],
    ["الكود تغيّر، فيُعاد فحص ضمان الجودة","The code changed, so quality checks it again"],
    ["ثم يُعاد فحص الأمن السيبراني وينجح","Then the security scan passes"],
    ["فريق الأمن السيبراني يراجع ويوافق","The security team reviews and approves"],
    ["المنتج جاهز للإصدار","Ready for release"]
  ];
  const arc = "M300 93 A395 205 0 0 0 105 270 A395 205 0 0 0 300 447 Q500 530 700 447 A395 205 0 0 0 895 270 A395 205 0 0 0 700 93";
  $("portal").innerHTML = homeContent(L);
  setupStory(L);
  guideDemo(L);
  $("orbit").innerHTML = `<div class="circuit" dir="ltr">
    <svg class="wires" viewBox="0 0 1000 540" preserveAspectRatio="none" fill="none" aria-hidden="true">
      <defs><linearGradient id="halo"><stop stop-color="var(--accent)"/><stop offset=".52" stop-color="#9457ff" stop-opacity=".25"/><stop offset="1" stop-color="var(--ok)"/></linearGradient></defs>
      ${[-10,10].map(a=>`<g transform="rotate(${a} 500 270)" stroke="url(#halo)">
        <ellipse cx="500" cy="270" rx="424" ry="182" opacity=".45"/>
        <ellipse cx="500" cy="270" rx="439" ry="196" stroke-dasharray="1 8" opacity=".5"/>
        <ellipse class="drift" cx="500" cy="270" rx="424" ry="182" pathLength="100" stroke-width="3" stroke-dasharray="4 96"/>
      </g>`).join("")}
      <path d="${arc}" opacity=".4"/><path id="flight" d="${arc}" stroke="var(--tone)" stroke-width="3" pathLength="100" stroke-dasharray="100"/>
    </svg>
    ${nodes.map(([x,y,ar,en,d])=>`<div class="station" style="left:${x/10}%;top:${y/5.4}%">
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="${d}"/></svg><span>${L(ar,en)}</span></div>`).join("")}
    <b id="packet" aria-hidden="true">&lt;/&gt;</b>
  </div>
`;
  const note = document.createElement("p");
  note.className = "orbit-note";
  $("orbit").after(note);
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
  // In demo mode one click opens the workspace, otherwise the link works as usual.
  // في وضع التجربة ضغطة وحدة تفتح اللوحة، وغير كذا الرابط يشتغل عادي.
  $("portal").querySelectorAll("a[data-demo]").forEach(link => link.addEventListener("click", async event => {
    event.preventDefault();
    const role = link.dataset.demo;
    const res = await fetch("/api/demo/enter",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({role})}).catch(()=>null);
    if (res && res.ok) {
      sessionStorage.setItem("yaqidhDemo","1");
      sessionStorage.removeItem("yaqidhGuideClosed");
      // Every visit from the landing page starts the story again.
      // كل دخول من الرئيسية يبدأ القصة من أولها.
      await fetch("/api/demo/story",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({action:"reset"})}).catch(()=>null);
      location.assign("?role="+role+"&demo=1");
    }
    else location.assign(link.getAttribute("href"));
  }));
  cancelAnimationFrame(drawLanding.frame);
  const paused = matchMedia("(prefers-reduced-motion: reduce)").matches;
  let elapsed = drawLanding.elapsed || 0, last = 0, active = -1;
  function tick(now) {
    // The first frame can be stamped before the first call, so time never runs backwards.
    // أول إطار ممكن يكون وقته قبل أول استدعاء، فما نخلي الوقت يرجع لورا.
    if (last && !paused) elapsed += Math.max(0,Math.min(100,now-last));
    last = now;
    drawLanding.elapsed = elapsed;
    const time = elapsed/2700;
    const index = Math.floor(time)%story.length;
    const [stage,tone] = story[index];
    if (active !== index) {
      active = index;
      circuit.dataset.tone = tone;
      note.dataset.tone = tone;
      note.textContent = L(...notes[index]);
      stations.forEach((node,i)=>node.classList.toggle("live",i===stage));


      $("packet").textContent = tone==="warn" ? "!" : "</>";
    }
    const from = index ? positions[story[index-1][0]] : 0;
    const f = Math.min(1,(time%1)*3);
    const progress = from + (positions[stage]-from)*f*f*(3-2*f);
    const point = flight.getPointAtLength(progress*length);
    flight.style.strokeDashoffset = 100*(1-progress);
    $("packet").style.left = point.x/10+"%";
    $("packet").style.top = point.y/5.4+"%";
    if (!paused) drawLanding.frame = requestAnimationFrame(tick);
  }
  tick(performance.now());
  // Replay starts the story again from the first step.
  // زر الإعادة يبدأ القصة من أول خطوة.
  if (!paused) {
    const replay = document.createElement("button");
    replay.type = "button";
    replay.className = "orbit-replay";
    replay.textContent = L("أعد التشغيل","Replay");
    // The first step has no movement, so start near its end.
    // أول خطوة ما فيها حركة، فنبدأ قرب نهايتها.
    replay.onclick = () => { elapsed = 1900; active = -1; };
    note.after(replay);
  }
  $("orbit").append(mark);
  // The journey plays on its own. Following the scroll made a touch jump to a later step.
  // الرحلة تشتغل لحالها. ربطها بالتمرير كان يخلي لمسة الشاشة تقفز لمرحلة ثانية.
  // Only the ambient light follows the pointer. The logo stays fixed.
  // يتبع الضوء حركة المؤشر ويبقى الشعار في مكانه.
  $("orbit").onpointermove = event => {
    if (event.pointerType !== "mouse" || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty("--light", (event.clientX-rect.left)+"px "+(event.clientY-rect.top)+"px");
  };
  $("orbit").onpointerleave = () => $("orbit").style.removeProperty("--light");
}
// Select a workspace only when creating a local account.
// نختار نوع المستخدم عند التسجيل فقط ويحدد الخادم اللوحة عند الدخول.
let accountMode="personal", sessionRole=null;
const loginUrl = role => role==="admin"?"/admin":"/?role="+role;
function signIn(L) {
  const signup=accountMode==="signup";
  const role=adminLogin?["إدارة يَقِــــظ","Yaqidh Admin","هذه المساحة مخصّصة للمشرف فقط.","This workspace is for administrators only.","⌘"]:["يَقِــــظ","Yaqidh","حساب واحد يفتح مساحة عملك مباشرة.","Your account opens your workspace automatically.","</>"];
  $("portal").innerHTML=`<section class="signin"><aside>
    <span class="demo">${L("بيئة تجريبية","Demo environment")}</span>
    <div class="login-symbol" aria-hidden="true"><b>${esc(role[4])}</b></div>
    <h2>${local(role)}</h2><p>${local(role.slice(2))}</p>
    <div class="role-route" dir="ltr">DEV  →  QA  →  SECURITY</div></aside>
    <form id="credentials" novalidate>
      <small>YAQIDH  /  WORKSPACE</small>
      <h1>${adminLogin?L("دخول المشرف","Admin sign-in"):signup?L("إنشاء حساب","Create account"):L("تسجيل الدخول","Sign in")}</h1>
      <div class="account-modes" ${adminLogin?"hidden":""}>${[["personal","تسجيل الدخول","Sign in"],["signup","إنشاء حساب","Sign up"]].map(([id,ar,en])=>`<button type="button" data-mode="${id}" aria-pressed="${id===accountMode}">${L(ar,en)}</button>`).join("")}</div>
      ${signup?`<label for="workspace-type">${L("نوع المستخدم","User type")}</label>
      <select id="workspace-type" required>
        <option value="">${L("اختر نوع المستخدم","Choose a user type")}</option>
        <option value="developer">${L("المطوّر","Developer")}</option>
        <option value="qa">${L("ضمان الجودة","Quality assurance")}</option>
        <option value="security">${L("الأمن السيبراني","Cybersecurity")}</option>
      </select>`:""}
      <label for="identity">${L("اسم المستخدم","Username")}</label>
      <input id="identity" name="username" dir="ltr" autocomplete="username" required maxlength="32" ${signup?'minlength="3" pattern="[A-Za-z0-9_]{3,32}"':""}>
      ${signup?`<small id="identity-hint" class="field-hint">${L("استخدم من 3 إلى 32 خانة من الأحرف الإنجليزية والأرقام والشرطة السفلية (_).","Use 3–32 English letters, digits or underscores (_).")}</small>`:""}
      <label for="secret">${L("كلمة المرور","Password")}</label>
      <div class="secret-wrap"><input id="secret" type="password" dir="ltr" name="password" autocomplete="${signup?"new-password":"current-password"}" minlength="${signup?8:1}" required maxlength="128" placeholder="••••••••••">
      <button id="reveal" type="button">${L("إظهار","Show")}</button></div>
      ${signup?`<div id="password-guide">
        <div class="strength-label"><span>${L("قوة كلمة المرور","Password strength")}</span><strong id="strength" aria-live="polite"></strong></div>
        <div class="strength-track" aria-hidden="true"><i></i><i></i><i></i></div>
        <small class="field-hint">${L("8 أحرف على الأقل، تشمل أحرفًا كبيرة وصغيرة وأرقامًا ورموزًا.","At least 8 characters, including uppercase and lowercase letters, numbers, and symbols.")}</small>
      </div>`:""}
      ${signup?`<label for="confirm">${L("تأكيد كلمة المرور","Confirm password")}</label><input type="password" id="confirm" dir="ltr" required maxlength="128" autocomplete="new-password">`:""}
      <div role="alert" id="auth-error"></div>
      <button class="primary-review" id="enter">${signup?L("إنشاء حساب والدخول","Create account and enter"):L("دخول إلى مساحة العمل","Enter workspace")} ${L("←","→")}</button>
      <small class="login-note">${L("لا تستخدم كلمة مرور حقيقية. تنتهي الجلسة بعد ساعة.","Use a unique demo password. Sessions expire after one hour.")}</small>
    </form></section>`;
  // Switching modes clears all password fields.
  // تبديل طريقة الدخول يمسح كلمات المرور المكتوبة.
  document.querySelectorAll("[data-mode]").forEach(b=>b.onclick=()=>{
    accountMode=b.dataset.mode;
    signIn(L);
    $("identity").focus();
  });
  // Only new accounts use these checks. The strength estimate is advisory.
  // نطبق الشروط على الحسابات الجديدة فقط ومؤشر القوة تقديري.
  if(signup){
    const field=$("secret"), guide=$("password-guide");
    field.setAttribute("aria-describedby","password-guide");
    const updateStrength=()=>{
      const value=field.value, size=Array.from(value).length;
      const checks=[size>=8, /[A-Z]/.test(value), /[a-z]/.test(value), /[0-9]/.test(value), /[\p{P}\p{S}]/u.test(value)];
      const valid=checks.every(Boolean);
      field.setCustomValidity(valid||!size?"":L("أكمل شروط كلمة المرور.","Meet all password requirements."));
      const level=!size?0:!valid||new Set(value).size<6?1:size<12||new Set(value).size<9?2:3;
      guide.dataset.level=level;
      $("strength").textContent=["—",L("ضعيفة","Weak"),L("متوسطة","Medium"),L("قوية","Strong")][level];
    };
    field.addEventListener("input",updateStrength);
    field.addEventListener("change",updateStrength);
    updateStrength();
  }
  $("reveal").onclick=()=>{
    const show=$("secret").type==="password";
    $("secret").type=show?"text":"password";
    $("reveal").textContent=show?L("إخفاء","Hide"):L("إظهار","Show");
  };
  // Show errors after leaving a field, then update them as the user corrects it.
  // نوضح الخطأ عند مغادرة الحقل ونحدّث الرسالة أثناء التصحيح.
  const fields=signup?["workspace-type","identity","secret","confirm"]:["identity","secret"];
  const hints={
    "workspace-type":L("تُفتح هذه اللوحة تلقائيًا عند الدخول.","This workspace opens automatically at sign-in."),
    identity:adminLogin?L("أدخل اسم حساب المشرف.","Enter your admin username."):L("استخدم اسم حسابك أو اسم حساب العرض مثل developer.","Use your username or a demo name such as developer."),
    secret:L("اكتب كلمة المرور كما سجلتها، مع مراعاة الأحرف الكبيرة والصغيرة.","Passwords are case-sensitive."),
    confirm:L("أعد كتابة كلمة المرور نفسها.","Enter the same password again.")
  };
  const showError=(id,message)=>{
    $(id+"-error").textContent=message;
    $(id).setAttribute("aria-invalid",String(Boolean(message)));
  };
  function check(id){
    const input=$(id), value=input.value;
    let message="";
    if(id==="workspace-type"&&!value)message=L("اختر نوع المستخدم للمتابعة.","Select a user type.");
    if(id==="identity"){
      if(!value.trim())message=L("أدخل اسم المستخدم.","Enter your username.");
      else if(signup&&/[^A-Za-z0-9_]/.test(value))message=L("استخدم أحرفًا إنجليزية وأرقامًا أو _ دون مسافات.","Use English letters, digits or _ without spaces.");
      else if(signup&&value.length<3)message=L("أدخل 3 خانات على الأقل.","Enter at least 3 characters.");
    }
    if(id==="secret"){
      if(!value)message=L("أدخل كلمة المرور.","Enter your password.");
      else if(signup&&!input.validity.valid)message=L("كلمة المرور لا تستوفي الشروط الموضّحة أعلاه.","Your password does not meet the requirements above.");
    }
    if(id==="confirm"){
      if(!value)message=L("أعد إدخال كلمة المرور.","Confirm your password.");
      else if(value!==$("secret").value)message=L("كلمتا المرور غير متطابقتين. راجع الحقلين.","Passwords differ. Check both entries.");
    }
    showError(id,message);
    return !message;
  }
  // Link each hint and error to its input for screen readers.
  // نربط كل حقل بتلميحه ورسالة الخطأ لقارئات الشاشة.
  for(const id of fields){
    const input=$(id), anchor=id==="secret"?input.parentElement:input;
    let hint=signup&&id==="secret"?$("password-guide"):$(id+"-hint");
    if(!hint){
      hint=document.createElement("small");
      hint.id=id+"-hint"; hint.className="field-hint"; hint.textContent=hints[id];
      anchor.after(hint);
    }
    const error=document.createElement("div");
    error.id=id+"-error";error.className="field-error";error.setAttribute("aria-live","polite");
    hint.after(error);
    input.setAttribute("aria-describedby",hint.id+" "+error.id);
    input.onblur=()=>check(id);
    input.addEventListener("input",()=>{
      $("auth-error").textContent="";
      if(error.textContent||id==="confirm"||id==="workspace-type")check(id);
      if(signup&&id==="secret"&&$("confirm").value)check("confirm");
    });
  }
  // Never persist passwords or put them into URLs.
  // لا نخزن كلمات المرور في المتصفح أو نضعها ضمن الروابط.
  $("credentials").onsubmit=async event=>{
    event.preventDefault();
    const form=event.currentTarget;

    const invalid=fields.filter(id=>!check(id));
    if(invalid.length){$(invalid[0]).focus();return;}
    let registered=false;
    $("enter").disabled=true;
    $("auth-error").textContent="";
    try {
      // Registration creates a local member, then uses normal sign-in.
      // ننشئ الحساب المحلي ثم نستخدم مسار الدخول المعتاد.
      const password=$("secret").value, username=$("identity").value;
      const post=(path,body)=>fetch(path,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify(body)});
      if(signup){
        if(password!==$("confirm").value){$("auth-error").textContent=L("كلمتا المرور غير متطابقتين.","Passwords do not match.");return;}
        const created=await post("/api/register",{username,password,role:$("workspace-type").value});
        if(!form.isConnected)return;
        if(created.status===409){$("identity").focus();showError("identity",L("اسم المستخدم محجوز، اختر اسمًا آخر.","Username unavailable. Choose another."));return;}
        if(created.status===400){$("auth-error").textContent=L("تحقق من الاسم وكلمة المرور.","Check your username and password.");return;}
        if(created.status!==201)throw Error();
        registered=true;
      }
      // Always route using the authenticated session, including demo usernames.
      // نفتح اللوحة بناء على الجلسة المؤكدة حتى للحسابات التجريبية.
      const res=await post(adminLogin?"/api/admin/login":"/api/login",{username,password});
      if(res.status===204) {
        const session=await fetch("/api/session",{cache:"no-store"}).then(r=>r.json());
        if(session.role==="admin"){location.replace("/admin");return;}
        const target=session.role;
        if(!Object.hasOwn(roles,target)) throw Error();
        location.replace(loginUrl(target));
        return;
      }
      if(!form.isConnected) return;
      if(registered) $("auth-error").textContent=L("تم إنشاء الحساب. جرّب تسجيل الدخول بعد دقيقة.","Account created. Sign in again in a minute.");
      else if(res.status===401) $("auth-error").textContent=L("اسم المستخدم أو كلمة المرور غير صحيحة. تحقق من البيانات وحاول مجددًا.","Incorrect username or password. Check both and try again.");
      else if(res.status===429) $("auth-error").textContent=L("محاولات كثيرة. أعد المحاولة بعد دقيقة.","Too many attempts. Try again in one minute.");
      else throw Error();
      $("secret").select();
    } catch {
      if(form.isConnected) $("auth-error").textContent=registered?
        L("تم إنشاء الحساب. افتح تسجيل الدخول للمتابعة.","Account created. Sign in to continue."):
        L("تعذّر إكمال الطلب. تأكد أن خادم يَقِــــظ يعمل ثم أعد المحاولة.","Could not complete the request. Check that Yaqidh is running and retry.");
    } finally {if(form.isConnected) $("enter").disabled=false;}
  };
}

// Load local summaries only. Never substitute developer demo reports.
// نقرأ ملخص الخادم المحلي فقط دون استخدام تقارير العرض التجريبية.
let adminData, adminTime, adminTab=0, adminLoading=false, adminError=false;
async function refreshAdmin(){
  if(adminLoading) return;
  adminLoading=true;
  adminError=false;
  drawAdmin();
  try {
    const res=await fetch("/api/admin/overview",{cache:"no-store"});
    if(res.status===403){location.replace("/?role=login&next=admin");return;}
    if(!res.ok) throw Error();
    adminData=await res.json();
    adminTime=new Date();
  } catch {adminError=true;}
  finally {adminLoading=false;drawAdmin();}
}

// Keep navigation and chart labels consistent across both languages.
// نوحّد عناوين التنقل والرسم في اللغتين.
function drawAdmin(){
  const L=(a,b)=>local([a,b]), root=$("portal");
  const icons=[
    "M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z",
    "M16 21v-2a5 5 0 0 0-5-5H7a5 5 0 0 0-5 5v2 M13 7a4 4 0 1 1-8 0 4 4 0 1 1 8 0 M17 4q6 3 0 7 M18 14q5 1 4 7",
    "M2 12h5l3-9 4 18 3-9h5",
    "M3 11a9 9 0 1 1 2 7 M3 4v7h6 M12 7v5l4 2",
    "M20 5v6h-6 M4 19v-6h6 M20 11a8 8 0 0 0-15-3 M4 13a8 8 0 0 0 15 3",
    "M12 2l9 4v6q-1 7-9 10-8-3-9-10V6z M8 12l3 3 5-6",
    "M6 8v9 M6 3a2.5 2.5 0 1 0 .1 0 M6 17a2.5 2.5 0 1 0 .1 0 M18 17a2.5 2.5 0 1 0 .1 0 M18 17V9q0-3-3-3h-3l3-3 M12 6l3 3"
  ];
  const icon=i=>`<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" aria-hidden="true"><path d="${icons[i]}"/></svg>`;
  const tabs=[L("نظرة عامة","Overview"),L("الحسابات","Accounts"),L("الفحوصات","Checks"),L("سجل الأحداث","Activity log")];
  const title=L("لوحة المشرف","Admin dashboard");
  document.title=title+" | Yaqidh";
  if(!adminData&&!adminLoading&&!adminError){refreshAdmin();return;}
  root.innerHTML=`<div class="adm">
    <div class="am-row am-heading"><div><small>YAQIDH &nbsp; / &nbsp; ADMIN</small><h1>${title}</h1></div>
    <div class="am-row"><small>${adminTime?L("آخر تحديث ","Updated ")+adminTime.toLocaleTimeString(state.lang):""}</small>
    <button id="am-refresh" ${adminLoading?"disabled":""}>${icon(4)}${adminLoading?L("جارٍ التحديث","Refreshing"):L("تحديث","Refresh")}</button></div></div>
    <nav>${tabs.map((t,i)=>`<button data-view="${i}" aria-pressed="${i===adminTab}">${icon(i)}${t}</button>`).join("")}</nav>
    <div id="am-body"></div></div>`;
  $("am-refresh").onclick=refreshAdmin;
  root.querySelector(".adm").onclick=e=>{
    const btn=e.target.closest("[data-view]");
    if(btn){adminTab=Number(btn.dataset.view);drawAdmin();window.scrollTo(0,0);}
  };
  const body=$("am-body");
  if(adminError){body.textContent=L("تعذّر تحميل البيانات. اضغط تحديث لإعادة المحاولة.","Could not load data. Refresh to retry.");return;}
  if(!adminData)return;
  const {users,sessions,records,setup,events,changes}=adminData;
  const names={developer:L("المطوّر","Developer"),qa:L("ضمان الجودة","Quality"),security:L("الأمن السيبراني","Security")};
  const keys=Object.keys(names);
  const colors=["#9965fa","#24baa5","#5798fa","#efaa48"];
  const dot=k=>`<i style="background:${colors[keys.indexOf(k)]}"></i>${names[k]}`;
  const empty=t=>`<div class="am-empty">${icon(2)}${t}</div>`;

  // Each segment counts accounts, not sessions or team permissions.
  // كل قطاع يحسب الحسابات دون تكرار الجلسات أو احتساب صلاحيات الاعتماد.
  if(adminTab===0){
    const prs=records.filter(r=>r.stage==="developer").length;
    const metrics=[[1,users.length,L("إجمالي الحسابات","Total accounts")],[2,sessions,L("الجلسات السارية","Active sessions")],[6,prs,L("طلبات الدمج","Pull requests")],[5,records.length-prs,L("سجلات الأمن السيبراني","Security records")]];
    let end=0;
    const legend=keys.map((k,i)=>{
      const n=users.filter(u=>u.role===k).length,start=end;
      end+=100*n/(users.length||1);
      return {arc:colors[i]+" "+start+"% "+end+"%",line:`<div class="am-row"><span>${dot(k)}</span><b>${n}</b></div>`};
    });
    body.innerHTML=`<div class="am-stats">${metrics.map(([id,n,t],i)=>`<article style="--tone:${colors[i]}"><span>${t}</span><strong>${n}</strong><em>${icon(id)}</em></article>`).join("")}</div>
    <div class="am-pair"><article><h2>${L("توزيع الحسابات","Account distribution")}</h2>
    <div class="am-chart"><div class="am-ring" style="background:conic-gradient(${users.length?legend.map(l=>l.arc).join(","):"var(--line),var(--line)"})"><div><strong>${users.length}</strong><small>${L("حسابات","Accounts")}</small></div></div>
    <div>${legend.map(l=>l.line).join("")}</div></div></article>
    <article><h2>${L("إعدادات الربط","Integration settings")}</h2>
    ${[L("فاحص ضمان الجودة","Quality checker"),L("نموذج اقتراح الإصلاح","Fix suggestion model"),L("استقبال طلبات الدمج","Pull request intake")].map((t,i)=>`<div class="am-row am-service"><span>${icon([2,6,5][i])}${t}</span><small class="am-pill" style="color:var(--${setup[i]?"ok":"warn"})">${setup[i]?L("مهيّأ","Configured"):L("غير مهيّأ","Not configured")}</small></div>`).join("")}
    <small>${L("حالة الإعداد المحلي فقط، دون اختبار الاتصال.","Local configuration only. No connection tests.")}</small></article></div>`;
  }

  // Filter locally and allow changes only for registered preview accounts.
  // نفلتر محليًا ونتيح التغيير لحسابات المعاينة المسجلة فقط.
  const search=L("بحث بالاسم","Search by name");
  if(adminTab<2){
    body.insertAdjacentHTML("beforeend",`<article><div class="am-row"><h2>${tabs[1]} · ${users.length}</h2>${adminTab===0?`<button data-view="1">${L("إدارة الحسابات","Manage accounts")}</button>`:`<div class="am-row"><input id="am-query" aria-label="${search}" placeholder="${search}"><select id="am-role" aria-label="${L("الدور","Role")}"><option value="">${L("كل الأدوار","All roles")}</option>${keys.map(k=>`<option value="${k}">${names[k]}</option>`).join("")}</select></div>`}</div>
    <div id="am-users"></div><small>${L("التعطيل مؤقت. بعد حذف الحساب الشخصي يمكن تسجيل الاسم مجددًا بمعرّف جديد.","Disabling is reversible. A deleted personal username can be registered with a new ID.")}</small></article>`);
    function list(){
      const q=$("am-query")?.value.trim().toLowerCase()||"", role=$("am-role")?.value;
      $("am-users").innerHTML=users.map((u,i)=>{
        if(!u.name.includes(q)||(role&&role!==u.role)||(!adminTab&&i>=5))return "";
        return `<div class="am-user"><b><em>${esc(u.name.slice(0,2).toUpperCase())}</em><span class="am-id"><bdi>${esc(u.name)}</bdi><small dir="ltr">ID #${u.uid}</small></span></b>
        <span>${dot(u.role)}</span><small>${u.fixed?L("حساب عرض","Demo"):L("حساب شخصي","Personal account")}</small>
        <div class="am-actions">${adminTab&&!u.fixed&&!u.disabled?`<select data-user="${i}" aria-label="${L("مساحة","Workspace")} ${esc(u.name)}">${keys.map(k=>`<option value="${k}" ${k===u.role?"selected":""}>${names[k]}</option>`).join("")}</select>`:""}
        <small style="color:var(--${u.disabled?"warn":"ok"})">${u.disabled?L("معطّل","Disabled"):L("نشط","Active")}</small>
        ${adminTab?`<button data-toggle-user="${i}">${u.disabled?L("إعادة التفعيل","Reactivate"):L("تعطيل","Disable")}</button><button class="am-remove" data-remove="${i}" aria-label="${L("حذف حساب","Remove account")} ${esc(u.name)}">${L("حذف الحساب","Remove account")}</button>`:""}</div></div>`;
      }).join("")||empty(L("لا توجد حسابات مطابقة","No matching accounts"));
    }
    list();
    if(adminTab){
      $("am-query").oninput=list;
      $("am-role").onchange=list;
      // Confirm by name before revoking access. Never remove a row optimistically.
      // نطلب كتابة اسم الحساب للتأكيد وننتظر نجاح الخادم قبل إزالة الصف.
       $("am-users").onclick=async e=>{
        // Send the stable ID with each action to protect newly registered namesakes.
        // نرسل المعرّف الثابت لحماية الحسابات الجديدة التي تحمل اسمًا سابقًا.
        const toggle=e.target.closest("[data-toggle-user]");
        if(toggle){
          const u=users[toggle.dataset.toggleUser], action=u.disabled?"enable":"disable";
          const target=u.name+" (ID #"+u.uid+")";
          if(!confirm(u.disabled?L("إعادة تفعيل "+target+"؟","Reactivate "+target+"?"):
            L("تعطيل "+target+" وإنهاء جلساته حتى إعادة تفعيله؟","Disable "+target+" and end its sessions?")))return;
          toggle.disabled=true;
          try{
            const res=await fetch("/api/admin/"+action,{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:u.uid,name:u.name,role:u.role})});
            if(!res.ok)throw Error();
          }catch{alert(L("تعذر تحديث حالة الحساب.","Could not update account status."));}
          await refreshAdmin();
          return;
        }
        const btn=e.target.closest("[data-remove]");
        if(!btn)return;
        const u=users[btn.dataset.remove], dialog=document.createElement("dialog");
        dialog.className="am-confirm";
        dialog.setAttribute("aria-labelledby","am-confirm-title");
        dialog.innerHTML=`<form><h2 id="am-confirm-title">${L("حذف حساب","Remove account")} <bdi>${esc(u.name)}</bdi>؟</h2>
          <p>${u.fixed?L("سيُعطّل حساب العرض نهائيًا على هذا الجهاز.","This demo account will be disabled permanently on this installation."):L("ستُحذف بيانات الدخول نهائيًا. يمكن تسجيل الاسم مجددًا بمعرّف جديد.","Login data will be deleted. Reusing this name will create a new identity.")}
          ${L("ستنتهي جلسات الحساب وتبقى أدلة الفحص.","Account sessions will end. Review evidence will remain.")}</p>
          <label>${L("للتأكيد، اكتب","To confirm, type")} <bdi>${esc(u.name)}</bdi>
          <input dir="ltr" autocomplete="off" required autofocus></label>
          <div class="am-actions"><button type="button">${L("إلغاء","Cancel")}</button>
          <button type="submit" class="am-remove" disabled>${L("تأكيد الحذف","Confirm removal")}</button></div></form>`;
        body.append(dialog);
        const field=dialog.querySelector("input"), submit=dialog.querySelector("[type=submit]");
        dialog.onclose=()=>dialog.remove();
        dialog.querySelector("[type=button]").onclick=()=>dialog.close();
        field.oninput=()=>{submit.disabled=field.value!==u.name;};
        dialog.querySelector("form").onsubmit=async event=>{
          event.preventDefault();
          if(submit.disabled||field.value!==u.name)return;
          submit.disabled=true;
          dialog.close();
          try{
            const res=await fetch("/api/admin/remove",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:u.uid,name:u.name,role:u.role})});
            if(!res.ok)throw Error();
          }catch{alert(L("تعذر تأكيد الحذف. راجع قائمة الحسابات.","Removal not confirmed. Check the account list."));}
          await refreshAdmin();
        };
        dialog.showModal();
      };
      $("am-users").onchange=async e=>{
        const el=e.target,u=users[el.dataset.user],next=el.value;
        el.value=u.role;
        if(!confirm(L("تغيير مساحة "+u.name+" إلى "+names[next]+" وإنهاء جلساته؟","Move "+u.name+" to "+names[next]+" and end their sessions?")))return;
        el.disabled=true;
        try{
          const res=await fetch("/api/admin/workspace",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({uid:u.uid,name:u.name,role:u.role,new:next})});
          if(!res.ok)throw Error();
        }catch{alert(L("تعذر حفظ التغيير. تحقق من الحساب والجلسة.","Could not save. Check the account and session."));}
        refreshAdmin();
      };
    }
  }

  // Keep isolated proposals distinct from QA readiness and release approval.
  // نفصل نجاح الاقتراح المعزول عن جاهزية الجودة واعتماد الإصدار.
  // Administrators monitor checks without changing PR ownership.
  // يراقب المشرف الفحوصات دون تغيير ملكية طلبات الدمج.
  if(adminTab===2){
    const labels={running:L("قيد الفحص","Running"),qa_not_connected:L("الفاحص غير مربوط","Quality offline"),needs_fix:L("يحتاج إصلاحًا","Needs fix"),fix_ready_for_developer:L("اقتراح للمطوّر","Proposal ready"),ready_for_qa_review:L("بانتظار ضمان الجودة","Awaiting quality review"),approved:L("اعتماد أمني","Security approved"),rejected:L("رفض أمني","Security rejected"),scanned:L("اكتمل الفحص","Scanned"),incomplete:L("غير مكتمل","Incomplete"),error:L("خطأ تشغيل","Error"),check_error:L("تعذّر الفحص","Check failed")};
    body.innerHTML=["developer","security"].map(k=>`<article><h2>${k==="developer"?L("طلبات الدمج · فحص ضمان الجودة","Pull requests · Quality"):L("الإصدارات · فحص الأمن السيبراني","Releases · Security")}</h2>
      ${records.filter(r=>r.stage===k).map(r=>`<div class="am-row am-service"><bdi>${esc(r.label)}</bdi><code dir="ltr">${esc(r.revision.slice(0,10)||"—")}</code><small>${L("نتائج","Findings")} ${r.count} ${r.attempts===null?"":L(" · تجارب الإصلاح "," · Fix attempts ")+r.attempts}</small><b>${labels[r.status]||esc(r.status)}</b>${r.owner_id?`<bdi>ID #${esc(r.owner_id)}</bdi>`:""}</div>`).join("")||empty(L("لا توجد فحوصات مسجّلة لهذه المرحلة.","No checks recorded for this stage."))}</article>`).join("");
  }
  if(adminTab===3){
    // Keep the historical ID visible even if a username is reused.
    // نعرض معرّف صاحب الحدث الأصلي حتى عند إعادة تسجيل الاسم.
    const actions={disable:L("تعطيل حساب","Account disabled"),enable:L("تفعيل حساب","Account enabled"),remove:L("حذف حساب","Account removed"),workspace:L("تغيير مساحة المعاينة","Preview workspace changed")};
    const log=events.map(e=>[Date.parse(e.at),e.label+(e.actor_id?" · ID #"+e.actor_id:""),t(e.kind),e.stage]).concat(changes.map(c=>[c.at*1000,c.name+" · ID #"+c.uid,actions[c.action],c.role]));
    body.innerHTML=`<article><h2>${L("آخر الأحداث · حتى 100 حدث","Recent activity · up to 100 events")}</h2>${log.sort((a,b)=>b[0]-a[0]).slice(0,100).map(([time,name,event,k])=>`<div class="am-row am-service"><span>${dot(k)}</span><bdi>${esc(name)}</bdi>${esc(event)}<small>${Number.isFinite(time)?new Date(time).toLocaleString(state.lang):"—"}</small></div>`).join("")||empty(L("ستظهر هنا أحداث الفحص وتغييرات الحسابات.","Checks and account changes will appear here."))}</article>`;
  }
}

// Where the demo is on, an ended session opens it again instead of showing sign-in.
// في وضع العرض، انتهاء الجلسة يفتح العرض من جديد بدل صفحة الدخول.
async function enterDemoInstead(role) {
  // Once per few seconds, so a refused session cannot reload forever.
  // مرة كل كم ثانية، عشان ما تصير إعادة تحميل بلا نهاية.
  if(Date.now()-Number(sessionStorage.getItem("yaqidhAutoEnter")||0)<10000) return false;
  const res=await fetch("/api/demo/enter",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({role})}).catch(()=>null);
  if(!res||!res.ok) return false;
  sessionStorage.setItem("yaqidhAutoEnter",String(Date.now()));
  sessionStorage.setItem("yaqidhDemo","1");
  location.replace(role==="security"?"/security.html":"/?role="+role+"&demo=1");
  return true;
}

async function startPortal() {
  if(page==="login" && !adminLogin && await enterDemoInstead("developer")) return;
  // Recheck the authenticated role before rendering the admin view.
  // نعيد فحص الدور قبل عرض لوحة المشرف.
  if(page==="admin"){
    const session=await fetch("/api/session",{cache:"no-store"}).then(r=>r.json()).catch(()=>null);
    if(session?.role!=="admin"){location.replace("/?role=login&next=admin");return;}
    sessionRole="admin";
    return render();
  }
  if(!Object.hasOwn(roles,page)) return render();
  const role=page;
  // Fetch the demo dataset only after checking the server session for this role.
  // لا نطلب بيانات العرض إلا بعد تحقق الخادم من جلسة الدور المختار.
  try {
    const session=await fetch("/api/session",{cache:"no-store"}).then(r=>r.json());
    // The server independently checks the selected workspace on every data request.
    // يتحقق الخادم من صلاحية اللوحة عند كل طلب للبيانات.
    sessionRole=session.role;
    canReadReports=role==="developer" && sessionRole==="developer";
    if(canReadReports){
      const result=await fetch("/api/developer/profile",{cache:"no-store"});
      if(!result.ok)throw Error();
      personal=await result.json();
      setInterval(syncInbox,30000);
      document.addEventListener("visibilitychange",syncInbox);
    }
    // A visitor coming from the demo button lands on the sample requests.
    // اللي يدخل من زر العرض يشوف الطلبات التجريبية مباشرة.
    previewMode=!canReadReports || new URLSearchParams(location.search).has("demo");
    // فريق الأمن له لوحته الخاصة (security.html)، فنحوّله لها بعد التحقق من الجلسة (حسابات المعاينة لا تدخلها).
    if(session.role===role && role==="security" && !session.preview) { location.replace("security.html"); return; }
    // وكذلك فريق الجودة (qa.html)، والمشرف يعاينها للقراءة. جولة العرض (demo) تبقى هنا لأن مرشدها يشتغل على هذي الصفحة.
    if(role==="qa" && !new URLSearchParams(location.search).has("demo") && ((session.role==="qa" && !session.preview) || session.role==="admin")) { location.replace("qa.html"); return; }
    if(sessionRole===role || sessionRole==="admin") {
      await new Promise((resolve,reject)=>{
        const script=document.createElement("script");
        script.onload=resolve; script.onerror=reject;
        script.src="developer-data.js?v=41&role="+role;
        document.head.append(script);
      });
      await load();
      return;
    }
  } catch { /* Fail closed if the session cannot be verified.
               نعود للدخول عند تعذر التحقق من الجلسة. */ }
  if(await enterDemoInstead(role)) return;
  page="login";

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
  // Reuse existing controls and their permissions inside the developer toolbar.
  // ننقل أدوات المطوّر نفسها مع الاحتفاظ بصلاحياتها ووظائفها.
  document.body.classList.toggle("dev-page",dev);
  // The QA page of the demo has the same back arrow. / صفحة الجودة لها نفس سهم الرجوع.
  $("dev-back").hidden=!(dev || page==="qa");
  $("dev-back").ariaLabel=L("رجوع","Back");
  if (dev) {
    $("desk-name").after($("repo"));
  } else {
    $("language").before($("repo"));
  }
  // The admin switches views without impersonating an approval role.
  // يتنقل المشرف بين اللوحات دون انتحال صلاحيات الاعتماد.
  $("switch-space")?.remove();
  if(sessionRole==="admin" && !home && !login){
    const picker=document.createElement("select");
    picker.id="switch-space";
    picker.setAttribute("aria-label",L("تبديل لوحة المشرف","Switch admin workspace"));
    picker.add(new Option(L("لوحة المشرف","Admin dashboard"),"admin",false,page==="admin"));
    for(const [key,item] of Object.entries(roles)) picker.add(new Option(L("مشرف · ","Admin · ")+local(item),key,false,key===page));
    picker.onchange=()=>location.assign(loginUrl(picker.value));
    $("access").before(picker);
  }
  $("nav-inbox").parentElement.hidden = true;
  $("access").textContent = home ? L("تسجيل الدخول","Sign in") : login ? L("الرئيسية","Home") : L("تسجيل الخروج","Sign out");
  $("access").href = login ? "./" : "?role=login";
  // The landing page has no sign-in button; visitors come in through the demo.
  // الرئيسية بدون زر دخول، والزائر يدخل من العرض.
  $("access").hidden = home;
  if (!home && !login) $("access").onclick=async e=>{
    e.preventDefault();
    const res=await fetch("/api/logout",{method:"POST"});
    if(res.ok) location.replace(sessionRole==="admin"?"/?role=login&next=admin":"/?role=login");
  };
  if (dev) return false;
  $("header-title").hidden = true;
  // Admin preview links preserve the original workflow permissions.
  // روابط المعاينة لا تغيّر صلاحيات الاعتماد في مسار العمل.
  if(page==="admin"){
    drawAdmin();
    return true;
  }
  const title = home ? L("يَقِــــظ","Yaqidh") : login ? L("تسجيل الدخول","Sign in") : local(roles[page]);
  document.title = title + " | Yaqidh";
  if (home) {
    drawLanding(L);
    return true;
  }
  if (login) {signIn(L);return true;}
  $("portal").innerHTML = `<section class="gateway"><h1>${title}</h1><p>${local(roles[page].slice(2))}</p><div id="desks"></div></section>`;
  // Derive read-only queues from the latest revision and its last recorded event.
  // نعرض آخر نسخة وحدث لكل طلب دون منح صلاحيات اعتماد من الواجهة.
  if (!state.data) {
    $("desks").textContent = state.error ? t("loadError") : t("loading");
    return true;
  }
  const stages = {qa_ready:L("بانتظار اختبار ضمان الجودة","Awaiting quality review"), security_running:L("الفحص الأمني جارٍ","Security scan in progress"), security_approved:L("اعتمد فريق الأمن السيبراني النسخة","Security approved"), checked:L("تم الفحص","Checked"), proven:t("reviewPatch"), opened:L("قيد الفحص","Scanning")};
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

// Phones: ☰ opens the side menu; choosing an item or tapping outside closes it.
// بالجوال: القائمة الجانبية تنفتح بالزر وتنقفل عند الاختيار أو الضغط خارجها.
(() => {
  const open = document.getElementById("menu-open"), nav = document.getElementById("desk-nav");
  if (!open || !nav) return;
  const set = on => { nav.classList.toggle("open", on); open.setAttribute("aria-expanded", on); };
  document.addEventListener("click", event => {
    const path = event.composedPath();
    if (path.includes(open)) set(!nav.classList.contains("open"));
    else if (!path.includes(nav) || path.some(el => el.tagName === "BUTTON")) set(false);
  });
  document.addEventListener("keydown", event => { if (event.key === "Escape") set(false); });
})();

// Phones: sign-out sits at the bottom of the side menu.
// بالجوال: تسجيل الخروج آخر القائمة الجانبية.
(() => {
  const nav = document.getElementById("desk-nav");
  if (!nav) return;
  const fill = () => {
    if (nav.querySelector(".drawer-extra")) return;
    const box = document.createElement("div"), out = document.createElement("button");
    box.className = "drawer-extra";
    out.type = "button";
    out.textContent = document.getElementById("access").textContent;
    out.onclick = () => document.getElementById("access").click();
    box.append(out);
    nav.append(box);
  };
  new MutationObserver(fill).observe(nav, { childList: true });
  fill();
})();
