# حفظ تقرير المطوّر لكل طلب دمج (PR): النسخة اللي انفحصت، والمشاكل، والإصلاح، وقرار المطوّر.
from __future__ import annotations

import hashlib
import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from backend.shared.models import Finding, FixProposal
from backend.shared.store import RecordStore


def record_key(repository: str, pull_request: int) -> str:
    """مفتاح ملف السجل: اسم المستودع ورقم الـPR (بحروف مسموحة فقط، مع بصمة قصيرة تمنع التصادم)."""
    slug = re.sub(r"[^A-Za-z0-9_-]", "_", repository)[:40]
    return f"{slug}-{pull_request}-{hashlib.sha1(repository.encode()).hexdigest()[:6]}"


class Event(BaseModel):
    at: str
    kind: str
    by: str = ""
    detail: str = ""


class DeveloperRecord(BaseModel):
    release_id: str  # مفتاح الملف (record_key)
    repository: str = ""
    pull_request: int = 0
    branch: str = ""
    same_repo: bool = True  # false = الـPR من fork: ما نرفع عليه إصلاح
    revision: str = ""  # الـcommit اللي انفحص. أي commit جديد يبدأ تقرير جديد
    # running | qa_not_connected | ready_for_qa_review | needs_fix | fix_ready_for_developer | check_error | error
    status: str = ""
    findings: list[Finding] = Field(default_factory=list)
    fix: FixProposal | None = None
    fix_attempts: int = 0
    verification: str = ""  # passed أو failed أو error
    decision: Literal["", "approved", "rejected"] = ""
    decided_by: str = ""
    applied_commit: str = ""  # الـcommit اللي أنشأناه بعد موافقة المطوّر
    comment_id: str = ""  # تعليقنا على الـPR (نعدّله بدل ما نكرره)
    history: list[Event] = Field(default_factory=list)

    def log(self, kind: str, by: str = "", detail: str = "") -> None:
        self.history.append(Event(at=datetime.now(UTC).isoformat(timespec="seconds"), kind=kind, by=by, detail=detail))

    def start(self, revision: str, branch: str, same_repo: bool) -> None:
        """commit جديد: نمسح كل نتائج وقرارات النسخة القديمة (نبقي سجل الأحداث ورقم التعليق)."""
        self.revision, self.branch, self.same_repo = revision, branch, same_repo
        self.status, self.findings, self.fix, self.fix_attempts = "running", [], None, 0
        self.verification, self.decision, self.decided_by, self.applied_commit = "", "", "", ""


class DeveloperStore(RecordStore[DeveloperRecord]):
    def __init__(self, directory: Path):
        super().__init__(directory, DeveloperRecord)
