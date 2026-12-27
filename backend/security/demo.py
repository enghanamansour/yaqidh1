# بيانات التجربة: ثلاثة طلبات تغطي كل الحالات، عشان أي زائر يقدر يجرّب الموافقة والرفض.
# تشتغل فقط لما YAQIDH_DEMO_MODE=1. كلها بيانات وهمية، ما فيه فحص حقيقي.
from __future__ import annotations

import json
import os
from datetime import datetime, timedelta, timezone

from backend.security.store import ExceptionAsk, SecurityRecord, SecurityStore


def enabled() -> bool:
    return os.environ.get("YAQIDH_DEMO_MODE") == "1"


def _finding(tool, name, file, line, severity, original, desc, fp, **extra):
    return {"tool": tool, "name": name, "file": file, "line": line, "severity": severity, "original_severity": original,
            "description": desc, "fingerprint": fp, "raw_report": {"check_id": name, "message": desc}, **extra}


def _record(release: str, commit: str, findings: list, decision: dict, **extra) -> SecurityRecord:
    rec = SecurityRecord.model_validate({
        "release_id": release, "commit": commit, "scanned_commit": commit, "findings": findings,
        "versions": {"trivy": "demo", "semgrep": "demo"}, "decision": decision, **extra})
    for tool in ("semgrep", "trivy"):  # تقرير تجريبي لكل أداة اشتغلت، مبني من نفس الثغرات الوهمية
        if tool not in rec.tools_not_run and tool not in rec.reports:
            rec.reports[tool] = json.dumps({"tool": tool, "demo": True, "results": [
                {"id": f.name, "path": f.file, "line": f.line, "severity": f.original_severity}
                for f in rec.findings if f.tool == tool]}, ensure_ascii=False, indent=2)
    rec.log("scan", detail="فحص تجريبي")
    return rec


def _history(rec: SecurityRecord, points: list[tuple[int, int, int]]) -> SecurityRecord:
    """points: (قبل كم يوم، عدد الثغرات، الموقِفة). آخر نقطة هي الحالية."""
    now = datetime.now(timezone.utc)
    rec.scans = [{"at": (now - timedelta(days=d)).isoformat(), "commit": rec.commit, "total": t, "blocking": b}
                 for d, t, b in points]
    rec.scans = [type(rec).model_fields["scans"].annotation.__args__[0].model_validate(x) for x in rec.scans]
    return rec


def _c(prefix: str) -> str:
    return prefix + "0" * (40 - len(prefix))


def _fix(fps, commit, file, old, new, why, attempts=1):
    diff = f"--- a/{file}\n+++ b/{file}\n@@ -1,1 +1,1 @@\n-{old}\n+{new}\n"
    tries = [{"number": i + 1, "ok": i == attempts - 1, "diff": "", "failures": [] if i == attempts - 1 else ["ظهرت ثغرة جديدة بعد الإصلاح"]}
             for i in range(attempts)]
    return {"fingerprints": fps, "commit": commit, "proven": True, "diff": diff, "attempts": tries, "explanation": why}


def build() -> list[SecurityRecord]:
    sql = _finding("semgrep", "sql-injection", "app/books.js", 42, "high", "error",
                   "بناء استعلام قاعدة البيانات (SQL) من مدخل المستخدم مباشرة.", "D-sql01", cwe="CWE-89")
    xss = _finding("semgrep", "reflected-xss", "app/templates/search.js", 17, "high", "error",
                   "عرض مدخل المستخدم في الصفحة بدون ترميز.", "D-xss01", cwe="CWE-79")
    cmd = _finding("semgrep", "os-command-injection", "app/export.js", 63, "high", "error",
                   "تنفيذ أمر نظام مبني من مدخل المستخدم.", "D-cmd01", cwe="CWE-78")
    jwt = _finding("semgrep", "hardcoded-jwt-secret", "app/auth.js", 11, "high", "error",
                   "مفتاح توقيع رموز الدخول (JWT) مكتوب داخل الكود.", "D-jwt01", cwe="CWE-798")
    hdr = _finding("semgrep", "missing-security-headers", "app/server.js", 8, "low", "warning",
                   "إعدادات حماية المتصفح، سياسة المحتوى (CSP) وفرض الاتصال المشفّر (HSTS)، غير مفعّلة.", "D-hdr01")
    dbg = _finding("semgrep", "express-debug-enabled", "app/server.js", 31, "low", "warning",
                   "وضع التصحيح مفعّل، ولا يجب أن يبقى في الإنتاج.", "D-dbg01", cwe="CWE-489")
    cve1 = _finding("trivy", "CVE-2021-23337", "package.json", None, "high", "high",
                    "ثغرة في lodash تسمح بحقن أوامر عبر دالة القوالب.", "D-cve01",
                    package="lodash", installed_version="4.17.20", fixed_version="4.17.21")
    cve2 = _finding("trivy", "CVE-2022-23539", "package.json", None, "high", "high",
                    "مكتبة jsonwebtoken تقبل أنواع مفاتيح ضعيفة في التوقيع.", "D-cve02",
                    package="jsonwebtoken", installed_version="8.5.1", fixed_version="9.0.0")
    cve3 = _finding("trivy", "CVE-2023-45857", "package.json", None, "high", "medium",
                    "ثغرة متوسطة في axios تسرّب رمز الحماية من تزوير الطلبات (CSRF).", "D-cve03",
                    package="axios", installed_version="1.5.1", fixed_version="1.6.0")
    cve4 = _finding("trivy", "CVE-2024-29041", "package.json", None, "low", "medium",
                    "إعادة توجيه مفتوحة في express.", "D-cve04",
                    package="express", installed_version="4.18.2", fixed_version="4.19.2")

    def blocked(fps):
        return {"result": "fail", "blocking": fps, "reasons": [f"{len(fps)} ثغرات high"]}

    ok = {"result": "pass", "blocking": [], "reasons": ["ما فيه ثغرات high"]}
    maktabati = _record("PR-128", "a4c91e893ebfd82a3b4c5d6e7f80123456abcdef0", [sql, xss, cve1, cve3, hdr], blocked(["D-cve03", "D-sql01", "D-xss01", "D-cve01"]), title="التحقق من عنوان الكتاب",
        fixes={"fix1": _fix(["D-sql01"], "a4c91e893ebfd82a3b4c5d6e7f80123456abcdef0", "app/books.js",
                            "    db.query(\"SELECT * FROM books WHERE title='\" + title + \"'\");", "    db.query(\"SELECT * FROM books WHERE title = ?\", [title]);",
                            "استعلام بمعاملات بدل دمج النص.", attempts=2),
               "fix2": _fix(["D-cve01"], "a4c91e893ebfd82a3b4c5d6e7f80123456abcdef0", "package.json", "\"lodash\": \"4.17.20\"", "\"lodash\": \"4.17.21\"", "ترقية lodash للنسخة المصححة.")})
    yaqidh = _record("PR-119", "4ad31c993ebfd82a3b4c5d6e7f80123456abcdef0", [cmd, jwt, cve2, dbg], blocked(["D-cmd01", "D-jwt01", "D-cve02"]), title="تحسين نموذج التسجيل",
        fixes={"fix1": _fix(["D-jwt01"], "4ad31c993ebfd82a3b4c5d6e7f80123456abcdef0", "app/auth.js", "const SECRET = \"change-me-123\";", "const SECRET = process.env.JWT_SECRET;",
                            "قراءة المفتاح من متغير بيئة بدل كتابته بالكود.")})
    notrun = _record("PR-125", "ef7b03193ebfd82a3b4c5d6e7f80123456abcdef0", [hdr], ok, title="تحديث إعدادات الجلسة", tools_not_run=["trivy"])
    clean = _record("PR-123", "95ace0393ebfd82a3b4c5d6e7f80123456abcdef0", [hdr, dbg, cve4], ok, title="تحسين عرض التنبيهات")
    tijari = _record("PR-126", "c12e7fe93ebfd82a3b4c5d6e7f80123456abcdef0", [dbg], ok, title="تحسين التنقل بين الصفحات")
    closed_ok = _record("PR-121", "d49e15093ebfd82a3b4c5d6e7f80123456abcdef0", [hdr], ok, title="معالجة حالة القائمة الفارغة", approved_commit="d49e15093ebfd82a3b4c5d6e7f80123456abcdef0")
    closed_ok.log("approval", by="مراجع الأمن السيبراني")
    closed_no = _record("PR-127", "b97d2ad93ebfd82a3b4c5d6e7f80123456abcdef0", [sql, cve1], blocked(["D-sql01", "D-cve01"]), title="تحديث البحث في المكتبة",
                        rejected_commit="b97d2ad93ebfd82a3b4c5d6e7f80123456abcdef0", reject_reason="حقن SQL في صفحة البحث، ارجعوا لنا بعد الإصلاح.")
    closed_no.log("rejection", by="مراجع الأمن السيبراني", detail=closed_no.reject_reason)
    maktabati.exception_requests["D-cve03"] = ExceptionAsk(  # طلب من المطوّر ينتظر قرار الأمن السيبراني
        fingerprint="D-cve03", requested_by="المطوّر", requested_at=(datetime.now(timezone.utc) - timedelta(hours=3)).isoformat())
    maktabati.log("exception_requested", by="المطوّر", detail="D-cve03")
    _history(maktabati, [(10, 3, 1), (6, 6, 4), (3, 6, 4), (0, 5, 4)])
    _history(yaqidh, [(8, 2, 1), (4, 5, 3), (0, 4, 3)])
    _history(notrun, [(5, 1, 0), (0, 1, 0)])
    _history(clean, [(4, 4, 0), (0, 3, 0)])
    _history(tijari, [(2, 2, 0), (0, 1, 0)])
    return [maktabati, yaqidh, notrun, clean, tijari, closed_ok, closed_no]


def seed(store: SecurityStore) -> None:
    """يرجّع بيانات التجربة كما كانت (يمسح قرارات الزائر)."""
    if hasattr(store, "reset"):  # العرض العام: مسح تغييرات الزائر يكفي
        store.reset()
        return
    for rec in build():
        store.save(rec)
