# حفظ حالة مرحلة الأمن: ملف JSON لكل إصدار (PR). كتابة آمنة (ملف مؤقت ثم استبدال) وقفل بين الخيوط.
from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from pydantic import BaseModel, Field

from backend.security.policy import Decision, ExceptionRecord
from backend.shared.models import Finding, FixProposal
from backend.shared.store import RecordStore

class Event(BaseModel):
    at: str
    kind: str  # scan, exception, fix_proposed, fix_decision, approval, rejection...
    by: str = "system"
    detail: str = ""


class ScanPoint(BaseModel):
    """نقطة في تاريخ الفحوص: تُستخدم لرسم اتجاه الثغرات عبر الزمن."""
    at: str
    commit: str
    total: int
    blocking: int


class ExceptionAsk(BaseModel):
    """طلب استثناء يرسله المطوّر. صاحب الأمن يوافق أو يرفض، وما يمنح استثناء بدون طلب."""
    fingerprint: str
    requested_by: str
    requested_at: str
    status: str = "pending"  # pending / approved / rejected
    decided_by: str = ""


class SecurityRecord(BaseModel):
    release_id: str
    title: str = ""  # اسم طلب الدمج، للعرض
    commit: str = ""  # آخر commit انفحص. أي commit جديد يصفّر الموافقات
    scanned_commit: str = ""  # الـ commit اللي اكتمل فحص الأمن عليه
    findings: list[Finding] = Field(default_factory=list)
    reports: dict[str, str] = Field(default_factory=dict)  # تقرير كل أداة كامل. قيم الأسرار تنحذف قبل الحفظ
    versions: dict[str, str] = Field(default_factory=dict)
    components: list[str] = Field(default_factory=list)
    tools_not_run: list[str] = Field(default_factory=list)
    decision: Decision | None = None
    exceptions: dict[str, ExceptionRecord] = Field(default_factory=dict)
    exception_requests: dict[str, ExceptionAsk] = Field(default_factory=dict)  # fingerprint -> طلب المطوّر
    fixes: dict[str, FixProposal] = Field(default_factory=dict)
    fix_decisions: dict[str, str] = Field(default_factory=dict)  # fix_id -> approved / rejected
    approved_commit: str = ""
    rejected_commit: str = ""
    reject_reason: str = ""
    history: list[Event] = Field(default_factory=list)
    scans: list[ScanPoint] = Field(default_factory=list)  # تاريخ الفحوص، الأقدم أول

    def log(self, kind: str, by: str = "system", detail: str = "") -> None:
        self.history.append(Event(at=datetime.now(timezone.utc).isoformat(), kind=kind, by=by, detail=detail[:500]))

    def reset_for_new_commit(self, commit: str) -> None:
        """commit جديد: كل الموافقات والقرارات والإصلاحات القديمة تنلغي، ونرجع من الأول."""
        if self.commit and self.commit != commit:
            self.log("new_commit", detail=f"{self.commit[:8]} إلى {commit[:8]}: الموافقات القديمة انلغت")
            self.decision, self.exceptions, self.fixes, self.fix_decisions = None, {}, {}, {}
            self.exception_requests = {}
            self.approved_commit = self.rejected_commit = self.reject_reason = ""
        self.commit = commit


class SecurityStore(RecordStore[SecurityRecord]):
    def __init__(self, directory: Path):
        super().__init__(directory, SecurityRecord)
