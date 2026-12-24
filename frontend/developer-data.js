"use strict";

// Load stored reports only from this server. Never substitute sample rows on error.
// نجلب التقارير من خادم يقظ فقط ولا نستبدلها ببيانات تجريبية عند الخطأ.
window.loadDeveloperReports = async function (demo) {
  if (!demo) {
    const get = async path => {
      const response = await fetch("/developer/"+path, {cache:"no-store"});
      if(response.status===401) location.replace("?role=login");
      if(!response.ok) throw Error("Reports unavailable");
      return response.json();
    };
    const [records,connection]=await Promise.all([get("reports"),get("connection")]);
    const categories=new Map();
    const rows=[];
    for(const current of records){
      // Flatten saved revisions without combining their findings or decisions.
      // نعزل أحداث ومشاكل كل نسخة داخل سجل الطلب.
      for(const rec of [current,...(current.previous||[])]){
        const {repository,pull_request,revision,fix,verification,history}=rec;
        const events=history.map(({kind,at,actor_id})=>({actor:actor_id,kind:kind==="review_started"?"opened":kind==="review_done"?"checked":kind,at}));
        const findings=rec.findings.map(f=>{
          categories.set(f.name,{id:f.name,label:f.name});
          return {check_id:f.name,description:f.description||f.name,file_path:f.file,line_number:f.line,
            expected:f.raw_report?.expected,actual:f.raw_report?.actual};
        });
        // The isolated result never changes the submitted revision's QA status.
        // نجاح النسخة المعزولة لا يغيّر نتيجة فحص الطلب الأصلي.
        const proven=rec.status==="fix_ready_for_developer" && fix?.proven && fix.commit===revision && verification==="passed" && fix.diff;
        const status=rec.status==="error"?"check_error":rec.status==="fix_ready_for_developer"&&!proven?"needs_fix":rec.status;
        const outcome=status==="ready_for_qa_review"?"passed":status==="check_error"?"error":"failed";
        const unchecked=["running","qa_not_connected"].includes(status);
        const details=[...(rec.details||[])];
        if(rec.decision==="approved") details.push(["تم قبول الاقتراح. طبّقه يدويًا وارفع نسخة جديدة.","Accepted. Apply manually and push a new revision."]);
        if(rec.decision==="rejected") details.push(["رُفض الاقتراح. عدّل الكود يدويًا.","Suggestion rejected. Make the correction manually."]);
        if(status==="check_error"&&!details.length)details.push(["تعذّر إكمال الفحص. راجع سجل التشغيل.","Scan incomplete. Check the run log."]);
        const checked=history.find(e=>e.kind==="review_done"||e.kind==="error")?.at;
        // Mark snapshots explicitly so timestamps cannot promote an old revision.
        // نميز النسخ السابقة صراحة حتى لا تتقدم على النسخة الحالية بسبب التاريخ.
        rows.push({archived:rec!==current,ownerId:rec.owner_id,decider:rec.decided_by_id,title:rec.branch||repository,status,submission:{repository,pull_request,revision},
          updated_at:history.at(-1)?.at,checked_at:unchecked?null:checked,events,
          original_check:unchecked?null:{status:outcome,findings,details},
          proposal:proven?{patch:fix.diff,explanation:fix.explanation}:null,
          verification:verification?{status:verification}:null,fix_attempts:rec.fix_attempts,decision:rec.decision});
      }
    }
    return {rows,categories:[...categories.values()],demo:false,connection};
  }
  // Samples are available only in preview mode.
  // هذه البيانات مخصصة لوضع العرض التجريبي فقط.
  const repos = ["demo/maktabati", "demo/yaqidh"];
  const labels = [
    ["التحقق من عنوان الكتاب", "Validate book title"],
    ["تحديث البحث في المكتبة", "Update library search"],
    ["تحسين التنقل بين الصفحات", "Improve page navigation"],
    ["تحديث إعدادات الجلسة", "Update session settings"],
    ["إضافة فلتر التصنيفات", "Add category filter"],
    ["تحسين عرض التنبيهات", "Improve notification display"],
    ["تحديث صفحة الإعارة", "Update checkout page"],
    ["معالجة حالة القائمة الفارغة", "Handle the empty list"],
    ["ترتيب واجهة الفهرس", "Refine catalog layout"],
    ["تحسين نموذج التسجيل", "Improve registration form"],
  ];
  const categories = [
    { id:"validation", label:["التحقق من المدخلات","Input validation"], file:"app/forms.js", line:18 },
    { id:"navigation", label:["التنقل","Navigation"], file:"app/views.js", line:42 },
    { id:"rendering", label:["عرض الواجهة","Rendering"], file:"ui/catalog.js", line:27 },
  ];
  const findings = [
    { description:["النموذج يحفظ كتابًا بدون عنوان.","The form saves a book with an empty title."], expected:["منع الحفظ وإظهار رسالة.","Reject the request and show a message."], actual:["تم حفظ الكتاب.","The book was saved."] },
    { description:["زر الرجوع يفقد نتائج البحث السابقة.","Going back loses the previous search results."], expected:["استعادة نتائج البحث.","Restore the search results."], actual:["أُعيد ضبط النتائج.","Search results were reset."] },
    { description:["لا يظهر نص الحالة الفارغة.","The empty state message is missing."], expected:["ظهور رسالة عند خلو القائمة.","Show a message for an empty list."], actual:["ظهرت مساحة فارغة.","A blank area was shown."] },
  ];
  const states = ["fix_ready_for_developer","ready_for_qa_review","ready_for_qa_review","ready_for_qa_review","running","ready_for_qa_review","needs_fix","ready_for_qa_review","ready_for_qa_review","ready_for_qa_review"];
  const date = (days, minutes = 0) => {
    const value = new Date();
    value.setDate(value.getDate() - days);
    value.setHours(10, minutes, 0, 0);
    return value.toISOString();
  };

  // Fixtures model historical revisions and optional workflow evidence.
  // نسخ العرض تفصل بين الجولة الحالية وسجل النسخ وحالات الفرق اللاحقة.
  const rows = labels.map((title, index) => {
    const status = states[index];
    const type = index % categories.length;
    const category = categories[type];
    const finding = { ...findings[type], check_id:category.id, file_path:category.file, line_number:category.line };
    const passed = status === "ready_for_qa_review";
    const failed = status === "needs_fix" || status === "fix_ready_for_developer";
    // Only PR 128 demonstrates a whitespace-only title bypassing validation.
    // يوضح الطلب 128 كيف يتجاوز عنوان مكوّن من مسافات شرط التحقق.
    if (index === 0) Object.assign(finding, {
      file_path:"app/books.js", line_number:18,
      description:["السطر 18 يفحص طول العنوان قبل حذف المسافات. عند إدخال ثلاث مسافات يكون الطول 3، فيمرّ العنوان ثم يصبح فارغًا عند الحفظ.","Line 18 checks length before trimming. Three spaces have length 3, so validation passes and the saved title becomes empty."],
      expected:["رفض العنوان المكوّن من ثلاث مسافات برسالة «العنوان مطلوب». يبقى عدد الكتب 0.","Reject three spaces with a title-required error. The list stays empty."],
      actual:["نجح الحفظ وأصبح عدد الكتب 1. عنوان الكتاب المحفوظ سلسلة فارغة (\"\").","Save succeeded. The list contains one book with an empty title (\"\")."]
    });

    const proposal = index === 0 ? {
      explanation:["نظّف العنوان مرة واحدة قبل التحقق، ثم احفظ القيمة نفسها. بعد الإصلاح رُفضت المسافات الثلاث، وحُفظ «  يقظ  » باسم «يقظ».","Trim once before validation and save that same value. Three spaces are rejected, while “  Yaqidh  ” is saved as “Yaqidh”."],
      patch:`--- a/app/books.js
+++ b/app/books.js
@@ -15,11 +15,11 @@
 function addBook(books, input) {
     // Reject blank titles.
     // ارفض العناوين الفارغة.
-    if (input.length === 0) {
+    const title = input.trim();
+    if (title.length === 0) {
         throw Error("Title required");
     }
-    const title = input.trim();
     const book = { title };
     books.push(book);
     return book;
 }
`,
    } : null;
    const at = date([0,0,0,1,0,2,3,4,5,8][index], index);
    const events = [{ kind:"opened", at }];
    if (status !== "running") events.push({ kind:passed ? "qa_ready" : "checked", at });
    if (proposal) events.push({ kind:"proven", at });
    // Requests the security team holds (127, 126, 125, 123, 119) passed QA first.
    // الطلبات الموجودة عند الأمن مرّت على الجودة قبلها.
    if ([1,2,3,5,9].includes(index)) events.push({kind:"qa_approved", at}, {kind:"staging", at}, {kind:"security_running", at});
    if (index === 1) events.push({kind:"security_rejected", at});
    if (index === 7) events.push({kind:"qa_approved", at}, {kind:"staging", at}, {kind:"security_approved", at});
    return {
      title, status, checked_at:status === "running" ? null : at, updated_at:at,
      submission:{ repository:repos[index > 6 ? 1 : 0], pull_request:128 - index, revision:["a4c91e8","b97d2ad","c12e7fe","ef7b031","2c774bf","95ace03","10bd0a1","d49e150","39bbca8","4ad31c9"][index] + "93ebfd82a3b4c5d6e7f80123456abcdef0" },
      original_check: status === "running" ? null : { status:passed ? "passed" : failed ? "failed" : "error", findings:failed ? [finding] : [], details:status === "check_error" ? [["تعذّر بدء جلسة المتصفح.","The browser session could not start."]] : [] },
      proposal, verification:proposal ? {status:"passed"} : status === "needs_fix" ? {status:"failed"} : null,
      fix_attempts:proposal ? 2 : status === "needs_fix" ? 3 : 0,
      events,
    };
  });
  rows.push({ ...rows[0], submission:{...rows[0].submission, revision:"d6ef097ce843fd405cab1e582869cc676e74cd63"},
    status:"needs_fix", proposal:null, verification:{status:"failed"}, fix_attempts:3,
    checked_at:date(2), updated_at:date(2), events:[{kind:"checked", at:date(2)}],
  });
  return { rows:await followStory(rows, date), categories, demo:true };
};

// A guided demo visit shows all the sample requests. #128 joins them once pushed and follows the server's step.
// زيارة العرض تعرض كل الطلبات التجريبية، وطلب 128 ينضم بعد رفعه ويتبع الخطوة المحفوظة في الخادم.
async function followStory(rows, date) {
  if (!sessionStorage.getItem("yaqidhDemo")) return rows;
  const story = await fetch("/api/demo/story", {cache:"no-store"}).then(r => r.ok ? r.json() : null).catch(() => null);
  if (!story) return rows;
  const others = rows.filter(r => r.submission.pull_request !== 128);
  if (story.step === 0) return others;
  if (story.step === 1) return rows;
  const at = date(0);
  const last = story.step === 2 ? ["qa_ready"]
    : story.step === 6 ? ["qa_approved","security_passed","security_approved"]
    : story.step === 5 ? ["qa_approved","security_passed","security_running"]
    : ["qa_approved","security_failed","security_running"];
  return [{ ...rows[0], status:"ready_for_qa_review", proposal:null, verification:null, fix_attempts:0,
    original_check:{status:"passed", findings:[], details:[]}, events:[{kind:"opened",at}, ...last.map(kind => ({kind,at}))] }, ...others];
}
