# بيانات التجربة: ثلاثة طلبات تغطي كل الحالات، عشان أي زائر يقدر يجرّب الموافقة والرفض.
# تشتغل فقط لما YAQIDH_DEMO_MODE=1. كلها بيانات وهمية، ما فيه فحص حقيقي.
from __future__ import annotations

import os

from backend.security.store import SecurityRecord, SecurityStore


def enabled() -> bool:
    return os.environ.get("YAQIDH_DEMO_MODE") == "1"


def _finding(tool, name, file, line, severity, original, desc, fp, **extra):
    return {"tool": tool, "name": name, "file": file, "line": line, "severity": severity, "original_severity": original,
            "description": desc, "fingerprint": fp, "raw_report": {"check_id": name, "message": desc}, **extra}


def _record(release: str, commit: str, findings: list, decision: dict, **extra) -> SecurityRecord:
    rec = SecurityRecord.model_validate({
        "release_id": release, "commit": commit, "scanned_commit": commit, "findings": findings,
        "versions": {"trivy": "demo", "semgrep": "demo"}, "decision": decision, **extra})
    rec.log("scan", detail="فحص تجريبي")
    return rec


def build() -> list[SecurityRecord]:
    sql = _finding("semgrep", "sql-injection", "demo_app/app.py", 42, "high", "error",
                   "بناء استعلام SQL من مدخل المستخدم مباشرة.", "D-sql01", cwe="CWE-89")
    cve = _finding("trivy", "CVE-2023-30861", "requirements.txt", None, "high", "high",
                   "ثغرة في مكتبة Flask تسرّب الجلسات.", "D-cve01", package="flask", installed_version="2.2.2", fixed_version="2.3.2")
    low = _finding("semgrep", "missing-security-headers", "demo_app/app.py", 8, "low", "warning",
                   "ترويسات الأمان غير مفعّلة.", "D-hdr01")
    blocked = _record("demo-maktabati-128", "a4c91e80" + "0" * 32, [sql, cve, low],
                      {"result": "fail", "blocking": ["D-sql01", "D-cve01"], "reasons": ["ثغرتان high"]},
                      fixes={"fix1": {"fingerprints": ["D-sql01"], "commit": "a4c91e80" + "0" * 32, "proven": True,
                                      "diff": "--- a/demo_app/app.py\n+++ b/demo_app/app.py\n@@ -42,1 +42,1 @@\n-    cur.execute(\"SELECT * FROM books WHERE t='\"+t+\"'\")\n+    cur.execute(\"SELECT * FROM books WHERE t=?\", (t,))\n",
                                      "attempts": [{"number": 1, "ok": True, "diff": "", "failures": []}],
                                      "explanation": "استعلام بمعاملات بدل دمج النص."}})
    clean = _record("demo-nadhif-130", "c7d2f410" + "0" * 32, [low],
                    {"result": "pass", "blocking": [], "reasons": ["ما فيه ثغرات high"]})
    closed = _record("demo-yaqidh-120", "9b01e3aa" + "0" * 32, [],
                     {"result": "pass", "blocking": [], "reasons": ["ما فيه ثغرات"]},
                     approved_commit="9b01e3aa" + "0" * 32)
    closed.log("approval", by="مراجع الأمن")
    return [blocked, clean, closed]


def seed(store: SecurityStore) -> None:
    """يرجّع بيانات التجربة كما كانت (يمسح قرارات الزائر)."""
    for rec in build():
        store.save(rec)
