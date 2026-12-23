# حفظ مرحلة الجودة: قرارات مراجع QA لكل طلب دمج، وإصلاحات الاختبارات اللي وافق عليها.
# نتيجة الفحص نفسها ما ننسخها هنا: تنقرأ من سجل مرحلة المطوّر، فما يصير عندنا نسختين ممكن يختلفون.
from __future__ import annotations

import json
import os
import tempfile
import threading
from datetime import UTC, datetime
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field, TypeAdapter

from backend.shared.models import Finding
from backend.shared.store import RecordStore


def now() -> str:
    return datetime.now(UTC).isoformat(timespec="seconds")


class Decision(BaseModel):
    """قرار مراجع QA على نسخة (commit) محددة. أي commit جديد يحتاج قرار جديد."""

    at: str
    by: str
    revision: str
    decision: Literal["approved", "rejected"]
    reason: str = ""


class HealDecision(BaseModel):
    """قرار المراجع على اقتراح إصلاح اختبار."""

    at: str
    by: str
    revision: str
    fingerprint: str  # بصمة المشكلة اللي جاء معها الاقتراح
    decision: Literal["approved", "rejected"]
    selectors: dict[str, str] = Field(default_factory=dict)


class Recheck(BaseModel):
    """إعادة فحص نفس النسخة بعد اعتماد إصلاح اختبار. لما تخلص، نتيجتها تحل محل فحص مرحلة المطوّر لهذي النسخة."""

    at: str
    by: str
    revision: str
    status: Literal["running", "passed", "failed", "error"] = "running"
    selectors: dict[str, str] = Field(default_factory=dict)  # الإصلاحات المعتمدة اللي انفحص بها
    details: list[str] = Field(default_factory=list)
    findings: list[Finding] = Field(default_factory=list)


class QaRecord(BaseModel):
    release_id: str  # نفس مفتاح سجل مرحلة المطوّر (record_key)
    repository: str = ""
    pull_request: int = 0
    decisions: list[Decision] = Field(default_factory=list)
    heal_decisions: list[HealDecision] = Field(default_factory=list)
    rechecks: list[Recheck] = Field(default_factory=list)

    def decision_for(self, revision: str) -> Decision | None:
        """آخر قرار على هذي النسخة بالذات. قرار نسخة قديمة ما ينحسب."""
        found = [d for d in self.decisions if d.revision == revision]
        return found[-1] if found else None

    def recheck_for(self, revision: str) -> Recheck | None:
        found = [r for r in self.rechecks if r.revision == revision]
        return found[-1] if found else None


class QaStore(RecordStore[QaRecord]):
    def __init__(self, directory: Path):
        super().__init__(directory, QaRecord)


class HealOverride(BaseModel):
    """إصلاح اختبار موافق عليه: المحدِّد في كود الفحص -> المحدِّد الجديد. ينطبق على كل فحص بعده."""

    old: str
    new: str
    by: str
    at: str
    repository: str
    pull_request: int
    commit: str
    diff: str  # التعديل الدائم على ملف الفحوصات، يثبّته المراجع بـ commit


_OVERRIDES = TypeAdapter(dict[str, HealOverride])


class HealRegistry:
    """ملف JSON واحد لإصلاحات الاختبارات الموافق عليها. كتابة آمنة (ملف مؤقت ثم استبدال) وقفل بين الخيوط."""

    def __init__(self, path: Path):
        self.path = Path(path)
        self.path.parent.mkdir(parents=True, exist_ok=True)
        self._lock = threading.Lock()

    def all(self) -> dict[str, HealOverride]:
        if not self.path.exists():
            return {}
        return _OVERRIDES.validate_json(self.path.read_bytes())

    def selectors(self) -> dict[str, str]:
        """اللي تحتاجه الفحوصات: المحدِّد القديم -> الجديد."""
        return {old: o.new for old, o in self.all().items()}

    def add(self, overrides: list[HealOverride]) -> None:
        with self._lock:
            current = self.all()
            current.update({o.old: o for o in overrides})
            self._write(current)

    def remove(self, old: str) -> bool:
        with self._lock:
            current = self.all()
            if current.pop(old, None) is None:
                return False
            self._write(current)
            return True

    def _write(self, data: dict[str, HealOverride]) -> None:
        fd, tmp = tempfile.mkstemp(dir=self.path.parent, suffix=".tmp")
        try:
            with os.fdopen(fd, "w", encoding="utf-8") as f:
                json.dump({k: v.model_dump() for k, v in data.items()}, f, ensure_ascii=False, indent=2)
            os.replace(tmp, self.path)
        finally:
            if os.path.exists(tmp):
                os.unlink(tmp)
