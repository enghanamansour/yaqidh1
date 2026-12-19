# فحوصات متجر "مكتبتي" التجريبي: ١٤ متطلب، لكل متطلب فحص واحد. نُقلت من يقظ الأصلي (qa_checks/).
# القاعدة: الفحص ينجح على تطبيق سليم ويفشل على تطبيق فيه الخلل. الخاصية الناقصة تفشل بصدق: فجوة لازم يشوفها المراجع.
# الفرق عن الأصلي: الفحوصات اللي تقرأ الكود تقرأه من project_dir (النسخة اللي تنفحص) بدل نسخة يقظ.
from __future__ import annotations

import re
import time
from pathlib import Path
from urllib.parse import quote

from .check import Check
from .classify import need

APP = "demo_app/app.py"
DB = "demo_app/db.py"
EMAIL, PASSWORD = "sara@example.com", "books2024"  # الحساب التجريبي المزروع في المتجر
SQLI_PAYLOAD = "zzznomatch' OR '1'='1' --"
BREAKING_INPUT = "')"  # علامة تنصيص وقوس يكسرون استعلام SQL المبني بالنص
LEAK_MARKERS = ("Traceback", "sqlite3", "OperationalError", "Werkzeug Debugger")


def _login(page, base_url, password=PASSWORD):
    page.goto(f"{base_url}/login")
    # Form labels stay on a working login page even if the fields are renamed. Not "Log in": the menu shows it too.
    # نصوص النموذج تبقى في صفحة دخول شغالة حتى لو تغيّرت أسماء الحقول. مو "Log in" لأنه يظهر في القائمة بعد.
    need(page, "input[name=email]", "Email").fill(EMAIL)
    need(page, "input[name=password]", "Password").fill(password)
    need(page, "main form button[type=submit]", "Password").click()


def _search_selector_works(page, base_url):
    """قبل ما نعدّ البطاقات ونتوقع صفر، نتأكد إن محدِّد البطاقة نفسه شغال. وإلا الفحص ينجح غلط لو تغيّر اسمها."""
    page.goto(f"{base_url}/search?q=Alchemist")
    need(page, "[data-testid=book-card]", "Paulo Coelho")


def _read(project_dir: Path, relative: str) -> str:
    path = Path(project_dir) / relative
    assert path.is_file(), f"ما لقينا الملف {relative} في النسخة"
    return path.read_text(encoding="utf-8", errors="replace")


# --- الأمن ---

def cart_requires_login(page, base_url, project_dir):
    page.goto(f"{base_url}/cart")
    assert "/login" in page.url, f"زائر بدون دخول وصل {page.url} بدل صفحة الدخول"


def wrong_password_is_rejected(page, base_url, project_dir):
    _login(page, base_url, password="not-the-password")
    need(page, "[data-testid=login-error]", "Incorrect email or password")
    assert page.locator("[data-testid=greeting]").count() == 0, "كلمة المرور الغلط دخّلت المستخدم"


def search_resists_sql_injection(page, base_url, project_dir):
    _search_selector_works(page, base_url)
    page.goto(f"{base_url}/search?q={quote(SQLI_PAYLOAD)}")
    cards = page.locator("[data-testid=book-card]").count()
    assert cards == 0, f"حقن SQL في البحث رجّع {cards} كتاب لعنوان غير موجود"


def errors_do_not_leak_internals(page, base_url, project_dir):
    response = page.goto(f"{base_url}/search?q={quote(BREAKING_INPUT)}")
    body = page.content()
    found = [m for m in LEAK_MARKERS if m in body]
    assert not found, f"صفحة الخطأ (HTTP {response.status}) تكشف تفاصيل داخلية: {', '.join(found)}"


def security_headers_are_set(page, base_url, project_dir):
    headers = page.goto(base_url).headers
    missing = [h for h in ("x-content-type-options", "x-frame-options") if h not in headers]
    assert not missing, f"ترويسات حماية ناقصة: {', '.join(missing)}"


# --- المتطلبات ---

def passwords_are_stored_hashed(page, base_url, project_dir):
    text = _read(project_dir, DB)
    assert "password_hash" in text, "جدول المستخدمين ما فيه عمود password_hash"
    assert "generate_password_hash" in text, "كلمات المرور المزروعة مو مشفّرة"


def session_expires_after_inactivity(page, base_url, project_dir):
    _login(page, base_url)
    session = [c for c in page.context.cookies() if c["name"] == "session"]
    assert session, "ما فيه كوكي جلسة بعد الدخول"
    expires = session[0]["expires"]
    assert expires != -1 and expires - time.time() <= 8 * 3600, "كوكي الجلسة بدون مدة انتهاء: الجلسة ما تنتهي أبداً"


def search_output_is_escaped(page, base_url, project_dir):
    payload = "<script>window.__xss=1</script>"
    page.goto(f"{base_url}/search?q={quote(payload)}")
    assert page.evaluate("window.__xss") != 1, "سكربت مكتوب في البحث اشتغل"


def _alchemist_quantity(page) -> str:
    rows = page.locator("[data-testid=cart-table] tbody tr").filter(has_text="The Alchemist")
    return rows.first.locator("td:nth-child(2)").inner_text().strip() if rows.count() else "0"


def cart_add_and_quantity_work(page, base_url, project_dir):
    _login(page, base_url)
    # Count the increase, not the total: a retry or an earlier run may have left the book in the cart already.
    # نحسب الزيادة مو المجموع: إعادة الفحص أو تشغيل قبله ممكن يكون حط الكتاب في السلة من قبل.
    page.goto(f"{base_url}/cart")
    before = _alchemist_quantity(page)
    for _ in range(2):  # مثل الشخص: يفتح الكتاب ويضغط الزر (فلو فيه رمز CSRF في النموذج ينرسل معه)
        page.goto(f"{base_url}/books/1")
        need(page, "[data-testid=add-to-cart]", "Add to cart").click()
    page.goto(f"{base_url}/cart")
    need(page, "[data-testid=cart-table]", "The Alchemist")
    after = _alchemist_quantity(page)
    assert before.isdigit() and after.isdigit() and int(after) - int(before) == 2, \
        f"إضافة نفس الكتاب مرتين غيّرت الكمية من {before!r} إلى {after!r}، والمتوقع زيادة 2"


# Search term -> text that only a found book shows (never the term itself, which the page may echo).
# كلمة البحث -> نص ما يظهر إلا لو الكتاب انلقى فعلاً (مو كلمة البحث نفسها، لأن الصفحة ممكن تعيدها).
SEARCHES = {"Alchemist": "Paulo Coelho", "Hosseini": "Mountains Echoed"}


def search_finds_books_by_title_and_author(page, base_url, project_dir):
    for term, shown in SEARCHES.items():
        page.goto(f"{base_url}/search?q={term}")
        need(page, "[data-testid=book-card]", shown)


def card_data_is_not_stored(page, base_url, project_dir):
    found = re.findall(r"\b(card_number|cvv|cvc|pan)\b", _read(project_dir, DB), re.I)
    assert not found, f"قاعدة البيانات تحفظ بيانات بطاقات: {', '.join(found)}"


def other_users_orders_are_not_visible(page, base_url, project_dir):
    response = page.goto(f"{base_url}/orders/1")
    assert response.status != 200 or "/login" in page.url, "زائر بدون دخول فتح الطلب رقم 1"


def upload_accepts_images_only(page, base_url, project_dir):
    response = page.request.post(f"{base_url}/upload", multipart={
        "file": {"name": "x.txt", "mimeType": "text/plain", "buffer": b"not an image"}})
    assert not 200 <= response.status < 300, f"/upload قبل ملف نصي (HTTP {response.status})"


def home_page_loads_fast(page, base_url, project_dir):
    start = time.monotonic()
    page.goto(base_url)
    elapsed = time.monotonic() - start
    assert elapsed < 3, f"الصفحة الرئيسية اخذت {elapsed:.1f} ثانية"


CHECKS = [
    Check("cart_requires_login", cart_requires_login, "السلة ما تنفتح إلا بتسجيل دخول", "R-01", APP, "def cart():"),
    Check("wrong_password_is_rejected", wrong_password_is_rejected, "كلمة المرور الخاطئة ما تدخل أحد", "R-02", APP,
          "check_password_hash("),
    Check("search_resists_sql_injection", search_resists_sql_injection, "البحث ما يسمح لأحد يخرّب قاعدة البيانات", "R-03",
          APP, "LIKE '%\" + q"),
    Check("errors_do_not_leak_internals", errors_do_not_leak_internals, "رسائل الخطأ ما تكشف أسرار النظام", "R-04", APP,
          "debug=True"),
    Check("security_headers_are_set", security_headers_are_set, "المتصفح يستلم إعدادات الحماية", "R-05", APP,
          "def security_headers("),
    Check("passwords_are_stored_hashed", passwords_are_stored_hashed, "كلمات المرور محفوظة مشفّرة", "R-06", DB,
          "password_hash TEXT"),
    Check("card_data_is_not_stored", card_data_is_not_stored, "بيانات البطاقات ما تُحفظ", "R-07", DB),
    Check("other_users_orders_are_not_visible", other_users_orders_are_not_visible, "كل مستخدم يشوف طلباته بس", "R-08", APP),
    Check("session_expires_after_inactivity", session_expires_after_inactivity, "الجلسة تنتهي إذا المستخدم تركها", "R-09",
          APP, 'session["user_id"], session["user_name"]'),
    Check("search_output_is_escaped", search_output_is_escaped, "البحث ما يشغّل أكواد خبيثة", "R-10",
          "demo_app/templates/catalog.html"),
    Check("upload_accepts_images_only", upload_accepts_images_only, "رفع الصور يقبل الصور فقط", "R-11", APP),
    Check("cart_add_and_quantity_work", cart_add_and_quantity_work, "السلة تضيف الكتب وتحسب الكمية", "R-12", APP,
          "ON CONFLICT(user_id, book_id)"),
    Check("search_finds_books_by_title_and_author", search_finds_books_by_title_and_author,
          "البحث يلقى الكتب بالعنوان والمؤلف", "R-13", APP, "LIKE '%\" + q"),
    Check("home_page_loads_fast", home_page_loads_fast, "الصفحة الرئيسية تفتح بسرعة", "R-14", APP, "def index():"),
]
