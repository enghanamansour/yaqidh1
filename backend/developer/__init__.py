# مرحلة المطوّر.

from dataclasses import dataclass
from enum import Enum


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


# Capture the issue and its source location when available.
# إذا ما ظهر الملف أو السطر في التقرير، راجع البيانات اللي ترجعها أداة الفحص.
@dataclass(frozen=True)
class Finding:
    description: str
    file_path: str | None = None
    line_number: int | None = None

    # Keep rule matching and the observed behavior separate from the raw description.
    # معرّف الفحص يحدد قاعدة الاقتراح، والوصف المتوقع والفعلي يظهران في التقرير.
    check_id: str | None = None
    expected: str | None = None
    actual: str | None = None


# Collect the check outcome, diagnostics, and findings.
# التفاصيل العامة مثل رسائل التشغيل توضع في details، والمشاكل المكتشفة في findings.
@dataclass(frozen=True)
class CheckRun:
    status: CheckStatus
    details: tuple[str, ...] = ()
    findings: tuple[Finding, ...] = ()
