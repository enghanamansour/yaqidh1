# شكل اقتراح الإصلاح: وش جرّبنا، وكم محاولة، وهل ثبت نجاحه في النسخة المعزولة.
from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field


class Attempt(BaseModel):
    model_config = ConfigDict(extra="forbid")

    number: int = Field(ge=1)
    ok: bool
    diff: str = ""
    # سبب كل فشل، ويرجع للنموذج في المحاولة التالية.
    failures: list[str] = Field(default_factory=list)


class FixProposal(BaseModel):
    """نتيجة محاولات الإصلاح. يعرض المطوّر الـ diff فقط إذا proven = True."""

    model_config = ConfigDict(extra="forbid")

    fingerprints: list[str]  # الثغرات أو المشاكل اللي الإصلاح يستهدفها
    commit: str  # الـ commit اللي انجرّب عليه الإصلاح. أي commit جديد يلغيه
    proven: bool
    diff: str = ""  # فاضي إذا ما ثبت
    attempts: list[Attempt] = Field(default_factory=list)
    note: str = ""  # ليش ما ثبت، أو ملاحظة عن الإصلاح
    explanation: str = ""  # شرح الإصلاح للمطوّر (لو المقترِح يعرف يشرحه)
