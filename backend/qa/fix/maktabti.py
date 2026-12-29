# إصلاحات معروفة لمشاكل متجر "مكتبتي". المفتاح هو معرّف الفحص في backend/qa/checks/maktabti.py.
from __future__ import annotations

from backend.developer.fix.blocks import BlockFixRule, Change
from backend.qa.checks.maktabti import APP

RULES = {
    "search_resists_sql_injection": BlockFixRule(
        "البحث: نمرر كلمة البحث كقيمة منفصلة بدل ما نلصقها داخل استعلام SQL، فما يقدر أحد يغيّر الاستعلام.",
        [[Change(
            APP,
            "    sql = \"SELECT * FROM books WHERE title LIKE '%\" + q + \"%' OR author LIKE '%\" + q + \"%' ORDER BY title\"\n"
            "    books = db.execute(sql).fetchall()\n",
            "    sql = \"SELECT * FROM books WHERE title LIKE ? OR author LIKE ? ORDER BY title\"\n"
            "    books = db.execute(sql, (f\"%{q}%\", f\"%{q}%\")).fetchall()\n")]]),
    "errors_do_not_leak_internals": BlockFixRule(
        "رسائل الخطأ: نطفي وضع debug، فالزائر يشوف رسالة عامة بدل تفاصيل النظام.",
        [[Change(APP, "debug=True)\n", "debug=False)\n")]]),
    "session_expires_after_inactivity": BlockFixRule(
        "الجلسة: تنتهي بعد 30 دقيقة بدون استخدام.",
        [[Change(APP, "app.config[\"DATABASE\"] = config.DATABASE\n",
                 "app.config[\"DATABASE\"] = config.DATABASE\n"
                 "app.config[\"PERMANENT_SESSION_LIFETIME\"] = 30 * 60\n"),
          Change(APP, "            session[\"user_id\"], session[\"user_name\"] = user[\"id\"], user[\"name\"]\n",
                 "            session[\"user_id\"], session[\"user_name\"] = user[\"id\"], user[\"name\"]\n"
                 "            session.permanent = True\n")]]),
    "cart_add_and_quantity_work": BlockFixRule(
        "السلة: إضافة كتاب موجود في السلة تزيد كميته بدل ما تتجاهله.",
        [[Change(APP, f"\"ON CONFLICT(user_id, book_id) {wrong}\",\n",
                 "\"ON CONFLICT(user_id, book_id) DO UPDATE SET quantity = quantity + 1\",\n")]
         for wrong in ("DO NOTHING", "DO UPDATE SET quantity = 1", "DO UPDATE SET quantity = quantity")]),
}
