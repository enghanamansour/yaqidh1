# نص تعليق طلب الدمج: حالة النسخة ومشاكل الجودة وثغرات الأمن. بدون كود وبدون الإصلاح المقترح (في اللوحة فقط).
from __future__ import annotations

import re

from backend.security.store import SecurityRecord
from backend.shared.models import Finding

from .store import DeveloperRecord

MARK = "<!-- yaqidh:developer -->"
MAX_COMMENT = 60000  # GitHub يقبل 65536 حرف
LABEL = {
    "running": "جاري الفحص", "qa_not_connected": "فحص الجودة غير موصول", "ready_for_qa_review": "جاهز لمراجعة الجودة البشرية",
    "needs_fix": "يحتاج إصلاحًا", "fix_ready_for_developer": "اقتراح جاهز لمراجعة المطوّر",
    "check_error": "تعذّر إكمال الفحص", "error": "حدث خطأ",
}
QA_VERDICT = {"ready_for_qa_review": "✅ نجح", "needs_fix": "❌ فشل", "fix_ready_for_developer": "❌ فشل"}


def _safe(text: str, limit: int = 300) -> str:
    """نص من أداة أو من كود الطلب: ما ينادي أحد، ولا يحط روابط أو HTML."""
    text = re.sub(r"\s+", " ", text or "").strip()[:limit]
    text = text.replace("&", "&amp;").replace("<", "&lt;").replace(">", "&gt;").replace("`", "'").replace("](", "] (")
    text = re.sub(r"@(?=[A-Za-z0-9_-])", "@\u200b", text)
    return re.sub(r"(?i)\b(https?)://", "\\1\u200b://", text)


def _findings(findings: list[Finding]) -> list[str]:
    lines = []
    for f in sorted(findings, key=lambda f: (f.severity != "high", f.file, f.line or 0)):
        lines.append(f"- **[{f.severity.upper()}]** `{_safe(f.name)}` في `{_safe(f.file)}{f':{f.line}' if f.line else ''}`")
        detail = [_safe(f.description), _safe(str(f.raw_report.get("actual") or ""))]
        if f.package:
            detail.append(f"المكتبة: {_safe(f.package)} {_safe(f.installed_version)}")
        if f.fixed_version:
            detail.append(f"النسخة المصلحة: {_safe(f.fixed_version)}")
        lines += [f"  {text}  " for text in detail if text]
    return lines


def _security(sec: SecurityRecord | None) -> list[str]:
    if sec is None:
        return ["#### فحص الأمن", "يبدأ بعد موافقة مراجع الجودة."]
    if sec.tools_not_run:
        verdict = f"⏳ ناقص، ما اشتغل: {', '.join(sec.tools_not_run)}"
    else:
        verdict = "✅ نجح" if sec.decision and sec.decision.result == "pass" else "❌ فشل"
    lines = [f"#### فحص الأمن: {verdict}"]
    if sec.approved_commit == sec.commit:
        lines.append("وافق مراجع الأمن. جاهز للإطلاق.")
    elif sec.rejected_commit == sec.commit:
        lines.append(f"رفضها مراجع الأمن: {_safe(sec.reject_reason)}")
    if any(f.proven and f.commit == sec.commit and k not in sec.fix_decisions for k, f in sec.fixes.items()):
        lines.append("فيه إصلاح مقترح اجتاز التجربة المعزولة، ينتظر قرار المطوّر.")
    return lines + ([f"عدد الثغرات: {len(sec.findings)}", ""] + _findings(sec.findings) if sec.findings else [])


def render_comment(rec: DeveloperRecord, dashboard_url: str, sec: SecurityRecord | None = None) -> str:
    sec = sec if sec and sec.scanned_commit and sec.scanned_commit == rec.revision else None
    lines = [MARK, "### يَقِــــظ: حالة الطلب", f"- النسخة: `{rec.revision[:8]}`"]
    if sec is None:
        lines.append(f"- الحالة: {LABEL.get(rec.status, rec.status)}")
    # Only verified suggestions are advertised and never applied by the agent.
    # لا نعلن إلا عن اقتراح مجرّب ويظل التطبيق بيد المطوّر.
    if rec.fix and rec.fix.proven and not rec.decision:
        lines.append("- فيه إصلاح مقترح اجتاز الفحص المعزول، ينتظر قرار المطوّر")
    if rec.decision == "approved":
        lines.append("- راجع المطوّر الاقتراح. بانتظار رفع التعديل يدويًا وإعادة الفحص.")
    elif rec.decision == "rejected":
        lines.append("- رفض المطوّر الإصلاح المقترح")
    if rec.status in QA_VERDICT:
        lines += ["", f"#### فحص الجودة: {QA_VERDICT[rec.status]}"]
        if rec.findings:
            lines += [f"عدد المشاكل: {len(rec.findings)}", "", *_findings(rec.findings)]
        lines += ["", *_security(sec)]
    text = "\n".join(lines)
    if len(text) > MAX_COMMENT:
        text = text[:MAX_COMMENT] + "\n\n(التعليق طويل، والباقي في اللوحة)"
    return f"{text}\n\n[التفاصيل الكاملة في اللوحة]({dashboard_url.rstrip('/')}/)"
