// English for the sample text the demo server sends in Arabic.
// ترجمة نصوص العرض اللي تجي من الخادم بالعربي.
(() => {
  const EN = {
    "التحقق من عنوان الكتاب": "Validate book title",
    "تحسين نموذج التسجيل": "Improve registration form",
    "تحديث إعدادات الجلسة": "Update session settings",
    "تحسين عرض التنبيهات": "Improve notification display",
    "تحسين التنقل بين الصفحات": "Improve page navigation",
    "معالجة حالة القائمة الفارغة": "Handle the empty list",
    "تحديث البحث في المكتبة": "Update library search",
    "حقن SQL في صفحة البحث، ارجعوا لنا بعد الإصلاح.": "SQL injection on the search page. Send it back after the fix.",
    "بناء استعلام قاعدة البيانات (SQL) من مدخل المستخدم مباشرة.": "A SQL query is built straight from user input.",
    "عرض مدخل المستخدم في الصفحة بدون ترميز.": "User input is shown on the page without encoding.",
    "تنفيذ أمر نظام مبني من مدخل المستخدم.": "A system command is built from user input.",
    "مفتاح توقيع رموز الدخول (JWT) مكتوب داخل الكود.": "The signing key of login tokens (JWT) is written in the code.",
    "إعدادات حماية المتصفح، سياسة المحتوى (CSP) وفرض الاتصال المشفّر (HSTS)، غير مفعّلة.": "Browser protections, Content Security Policy (CSP) and enforced HTTPS (HSTS), are off.",
    "وضع التصحيح مفعّل، ولا يجب أن يبقى في الإنتاج.": "Debug mode is on and must not reach production.",
    "ثغرة في lodash تسمح بحقن أوامر عبر دالة القوالب.": "A lodash flaw allows command injection through templates.",
    "مكتبة jsonwebtoken تقبل أنواع مفاتيح ضعيفة في التوقيع.": "jsonwebtoken accepts weak key types when signing.",
    "ثغرة متوسطة في axios تسرّب رمز الحماية من تزوير الطلبات (CSRF).": "A medium axios flaw leaks the request forgery (CSRF) protection token.",
    "إعادة توجيه مفتوحة في express.": "Open redirect in express.",
    "استعلام بمعاملات بدل دمج النص.": "Use a parameterized query instead of joining text.",
    "ترقية lodash للنسخة المصححة.": "Upgrade lodash to the fixed version.",
    "قراءة المفتاح من متغير بيئة بدل كتابته بالكود.": "Read the key from an environment variable.",
    "فحص تجريبي": "Sample scan",
    "ظهرت ثغرة جديدة بعد الإصلاح": "A new finding appeared after the fix",
    "مراجع الأمن السيبراني": "Security reviewer",
    "المطوّر": "Developer"
};
  window.yqText = value => document.documentElement.lang === "en" && Object.hasOwn(EN, value) ? EN[value] : value;
})();
// Role switcher for visitors who came in through the demo button.
// زر التبديل بين الأدوار للي دخل من زر العرض فقط.
(() => {
  const FLAG = "yaqidhDemo";
  const current = location.pathname.endsWith("security.html") ? "security" : location.pathname.endsWith("qa.html") ? "qa" : new URLSearchParams(location.search).get("role");
  const roles = [["developer","المطوّر","Developer"],["qa","ضمان الجودة","Quality"],["security","الأمن السيبراني","Security"]];
  // Back on the landing or login page the demo visit is over.
  // الرجوع للرئيسية أو صفحة الدخول ينهي زيارة العرض.
  if (!roles.some(([id]) => id === current)) return sessionStorage.removeItem(FLAG);
  if (!sessionStorage.getItem(FLAG)) return;

  // A demo visit has nothing to sign in or out of, so every header shows the same items.
  // العرض ما فيه دخول ولا خروج، فكل اللوحات لها نفس الهيدر.
  const style = document.createElement("style");
  style.textContent = "#access,#dev-account,.hdr-account,.drawer-extra,[data-act=excrej]{display:none!important}.header-inner{flex-wrap:nowrap!important}.header-actions{width:auto!important;flex:0 0 auto!important;margin-inline-start:auto!important}[data-theme=light] .yd-bar{background:#fff!important;border-color:#d9cdf5!important;box-shadow:0 6px 18px #5b21d61f!important}[data-theme=light] .yd-bar button:not([aria-current]){color:#3b2a66!important}";
  document.head.append(style);
  const bar = document.createElement("nav");
  bar.className = "yd-bar";
  bar.style.cssText = "position:sticky;top:8px;z-index:60;margin:10px auto;width:min(340px,92%);box-sizing:border-box;display:flex;gap:4px;padding:5px;border-radius:999px;background:#17122a;border:1px solid #4a3a86;box-shadow:0 8px 26px #0008";
  const buttons = roles.map(([id]) => {
    const button = document.createElement("button");
    button.type = "button";
    button.style.cssText = "flex:1;padding:9px 0;border:0;border-radius:999px;font:700 .85rem inherit;font-family:inherit;cursor:pointer;color:#f1eefb;background:" + (id === current ? "linear-gradient(125deg,#8144ff,#5620ce)" : "transparent");
    if (id === current) button.setAttribute("aria-current", "page");
    button.onclick = async () => {
      if (id === current) return;
      // Light the chosen role at once. / نضوّي الدور المختار فوراً.
      buttons.forEach(b => { b.disabled = true; b.style.background = "transparent"; });
      button.style.background = "linear-gradient(125deg,#8144ff,#5620ce)";
      const res = await fetch("/api/demo/enter",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({role:id})}).catch(() => null);
      if (res && res.ok) location.assign(id === "security" ? "/security.html" : "/?role=" + id + "&demo=1");
      else label(), buttons.forEach((b, i) => { b.disabled = false; b.style.background = roles[i][0] === current ? "linear-gradient(125deg,#8144ff,#5620ce)" : "transparent"; });
    };
    bar.append(button);
    return button;
  });
  const label = () => {
    const en = document.documentElement.lang === "en";
    bar.setAttribute("aria-label", en ? "Switch demo role" : "تبديل دور العرض");
    roles.forEach(([, ar, name], i) => buttons[i].textContent = en ? name : ar);
  };
  label();
  new MutationObserver(label).observe(document.documentElement,{attributes:true,attributeFilter:["lang"]});
  // Under the header on every dashboard. The security page redraws itself, so put the bar back after each redraw.
  // تحت الهيدر في كل اللوحات. لوحة الأمن تعيد رسم نفسها، فنرجّع الشريط بعد كل رسم.
  const place = () => {
    const header = document.querySelector("body > header, #app > header");
    if (header) { if (header.nextElementSibling !== bar) header.after(bar); }
    else if (!bar.isConnected) document.body.prepend(bar);
  };
  place();
  new MutationObserver(place).observe(document.body,{childList:true,subtree:true});
})();
