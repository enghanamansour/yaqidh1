# مرحلة المطوّر.
# الثغرة أو المشكلة هنا هي نفس Finding المشترك (backend/shared/models)، مو نوع خاص بالمطوّر.

from dataclasses import dataclass
from enum import Enum

from backend.shared.models import Finding
from backend.shared.models.fingerprint import fingerprint

# مكان المشكلة لو الفاحص ما حدد ملف (Finding المشترك يطلب اسم ملف).
UNKNOWN_FILE = "(غير محدد)"


# Distinguish a detected issue from a check execution error.
# إذا تعطل الفاحص، راجع تشغيله قبل طلب اقتراح إصلاح للكود.
class CheckStatus(Enum):
    PASSED = "passed"
    FAILED = "failed"
    ERROR = "error"


# Identify the exact revision being reviewed.
# رقم طلب الدمج قد يبقى نفسه بعد تحديث الكود، لذلك نعتمد على معرّف النسخة في الفحص.
@dataclass(frozen=True)
class Submission:
    repository: str
    revision: str
    pull_request: int | None = None


def problem(
    description: str, *, file_path: str | None = None, line_number: int | None = None,
    check_id: str | None = None, expected: str | None = None, actual: str | None = None,
    tool: str = "playwright", severity: str = "high",
) -> Finding:
    """يبني Finding المشترك من مشكلة رصدها فحص الجودة.

    check_id يصير name (ويحدد قاعدة الاقتراح). السلوك المتوقع والفعلي ما لهم حقل في Finding، فيروحون في raw_report.
    """
    name = check_id or description[:60]
    file = file_path or UNKNOWN_FILE
    raw = {k: v for k, v in (("expected", expected), ("actual", actual)) if v}
    return Finding(tool=tool, name=name, file=file, line=line_number, severity=severity, description=description,
                   fingerprint=fingerprint(tool, name, file, description), raw_report=raw)


# Collect the check outcome, diagnostics, and findings.
# التفاصيل العامة مثل رسائل التشغيل توضع في details، والمشاكل المكتشفة في findings.
@dataclass(frozen=True)
class CheckRun:
    status: CheckStatus
    details: tuple[str, ...] = ()
    findings: tuple[Finding, ...] = ()
