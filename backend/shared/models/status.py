# حالة QA كما تقرؤها مرحلة الأمن والبوابة: على أي commit انفحصت، ونجحت أو لا، وعلى أي commit وافق المراجع.
from __future__ import annotations

from pydantic import BaseModel


class QAStatus(BaseModel):
    scanned_commit: str = ""
    passed: bool | None = None  # None = ما فيه قرار بعد
    approved_commit: str = ""
