// Role switcher for visitors who came in through the demo button.
// زر التبديل بين الأدوار للي دخل من زر العرض فقط.
(() => {
  const FLAG = "yaqidhDemo";
  const current = location.pathname.endsWith("security.html") ? "security" : location.pathname.endsWith("qa.html") ? "qa" : new URLSearchParams(location.search).get("role");
  const roles = [["developer","المطوّر","Developer"],["qa","الجودة","QA"],["security","الأمن","Security"]];
  // Back on the landing or login page the demo visit is over.
  // الرجوع للرئيسية أو صفحة الدخول ينهي زيارة العرض.
  if (!roles.some(([id]) => id === current)) return sessionStorage.removeItem(FLAG);
  if (!sessionStorage.getItem(FLAG)) return;

  // A demo visit has nothing to sign in or out of, so every header shows the same items.
  // العرض ما فيه دخول ولا خروج، فكل اللوحات لها نفس الهيدر.
  const style = document.createElement("style");
  style.textContent = "#access,.hdr-account,[data-act=excrej]{display:none!important}.header-inner{flex-wrap:nowrap!important}.header-actions{width:auto!important;flex:0 0 auto!important;margin-inline-start:auto!important}[data-theme=light] .yd-bar{background:#fff!important;border-color:#d9cdf5!important;box-shadow:0 6px 18px #5b21d61f!important}[data-theme=light] .yd-bar button:not([aria-current]){color:#3b2a66!important}";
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
      const res = await fetch("/api/demo/enter",{method:"POST",headers:{"Content-Type":"application/json"},body:JSON.stringify({role:id})}).catch(() => null);
      if (res && res.ok) location.assign(id === "security" ? "/security.html" : "/?role=" + id + "&demo=1");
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
