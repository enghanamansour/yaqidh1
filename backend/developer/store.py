# حفظ تقرير المطوّر لكل طلب دمج (PR): النسخة اللي انفحصت، والمشاكل، والإصلاح، وقرار المطوّر.
from __future__ import annotations

import hashlib
import re
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, model_validator

from backend.shared.models import Finding, FixProposal
from backend.shared.store import RecordStore


def record_key(repository: str, pull_request: int) -> str:
    """مفتاح ملف السجل: اسم المستودع ورقم الـPR (بحروف مسموحة فقط، مع بصمة قصيرة تمنع التصادم)."""
    slug = re.sub(r"[^A-Za-z0-9_-]", "_", repository)[:40]
    return f"{slug}-{pull_request}-{hashlib.sha1(repository.encode()).hexdigest()[:6]}"


class Event(BaseModel):
    at: str
    kind: str
    # Automated events have no human actor.
    # لا ننسب الأحداث الآلية إلى مستخدم بشري.
    actor_id: int | str | None = None
    by: str = ""
    detail: str = ""


class DeveloperRecord(BaseModel):
    release_id: str  # مفتاح الملف (record_key)
    # Persist the PR owner separately from the person making a decision.
    # نفصل معرّف صاحب الطلب عن معرّف متخذ القرار.
    owner_id: int | str | None = None
    decided_by_id: int | str | None = None
    repository: str = ""
    pull_request: int = 0
    title: str = ""
    branch: str = ""
    same_repo: bool = True
    revision: str = ""  # الـcommit اللي انفحص. أي commit جديد يبدأ تقرير جديد
    # running | qa_not_connected | ready_for_qa_review | needs_fix | fix_ready_for_developer | check_error | error
    status: str = ""
    findings: list[Finding] = Field(default_factory=list)
    fix: FixProposal | None = None
    fix_attempts: int = 0
    verification: str = ""  # passed أو failed أو error
    decision: Literal["", "approved", "rejected"] = ""
    decided_by: str = ""
    # Keep each revision's evidence separate from the current decision.
    # نحفظ أدلة كل نسخة دون توريث قرارها للنسخة التالية.
    details: list[str] = Field(default_factory=list)
    previous: list[DeveloperRecord] = Field(default_factory=list)
    comment_id: str = ""  # تعليقنا على الـPR (نعدّله بدل ما نكرره)
    history: list[Event] = Field(default_factory=list)

    # Old persisted reports may contain rejected drafts. Never expose those through the API.
    # نحجب مسودات المحاولات الفاشلة من التقارير القديمة عند قراءتها.
    @model_validator(mode="after")
    def verified_only(self):
        if self.fix:
            if not (self.fix.proven and self.fix.commit == self.revision and self.verification == "passed"
                    and self.status == "fix_ready_for_developer"):
                self.fix = None
            else:
                self.fix = self.fix.model_copy(update={"attempts": []})
        return self

    def log(self, kind: str, by: str = "", detail: str = "", actor_id: int | str | None = None) -> None:
        self.history.append(Event(at=datetime.now(UTC).isoformat(timespec="seconds"), kind=kind, actor_id=actor_id, by=by, detail=detail))

    def start(self, revision: str, branch: str, same_repo: bool) -> None:
        """commit جديد: نمسح كل نتائج وقرارات النسخة القديمة (نبقي سجل الأحداث ورقم التعليق)."""
        # Archive one flat snapshot per SHA, without nested history.
        # نحفظ تقريرًا مستقلًا لكل نسخة دون تكرار الأرشيف داخلها.
        if self.revision and self.revision != revision:
            self.previous = [r for r in self.previous if r.revision not in (revision, self.revision)]
            self.previous.append(self.model_copy(update={"previous": []}))
            self.history = []
        self.decided_by_id = None
        self.details = []
        self.revision, self.branch, self.same_repo = revision, branch, same_repo
        self.status, self.findings, self.fix, self.fix_attempts = "running", [], None, 0
        self.verification, self.decision, self.decided_by = "", "", ""


class DeveloperStore(RecordStore[DeveloperRecord]):
    def __init__(self, directory: Path):
        super().__init__(directory, DeveloperRecord)
