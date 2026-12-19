# البوابة: تقرأ النتائج وتعطي حالة الـ PR. ما تقرر شي بنفسها، القرار من السياسة والمحقّق والموافقات.
from __future__ import annotations

from enum import Enum

from pydantic import BaseModel, Field


class GateState(str, Enum):
    SCANNING = "scanning"  # جاري الفحص
    WAITING = "waiting"  # بانتظار موافقة (ونذكر مين)
    REJECTED = "rejected"  # مرفوض (ونذكر السبب)
    READY = "ready"  # جاهز للإطلاق


class GateInput(BaseModel):
    """كل اللي تحتاجه البوابة. كل موافقة أو فحص مربوط برقم الـ commit، فأي commit جديد يلغيها."""

    commit: str  # الـ commit اللي نسأل عنه
    head_commit: str  # أحدث commit في الـ PR كما أبلغ GitHub
    qa_scanned_commit: str = ""
    qa_passed: bool | None = None  # None = ما فيه قرار
    qa_approved_commit: str = ""  # الـ commit اللي وافق عليه مراجع QA
    security_scanned_commit: str = ""
    tools_not_run: list[str] = Field(default_factory=list)  # أدوات ما اشتغلت
    security_passed: bool | None = None  # قرار السياسة
    fix_awaiting_developer: bool = False  # فيه إصلاح مقترح والمطوّر ما قرر
    security_approved_commit: str = ""
    security_rejected_commit: str = ""
    security_reject_reason: str = ""


class GateResult(BaseModel):
    state: GateState
    reasons: list[str] = Field(default_factory=list)
    waiting_on: str = ""  # developer أو qa أو security


def check_gate(g: GateInput) -> GateResult:
    """القواعد بالترتيب. أول قاعدة تنطبق هي النتيجة.

    الإصلاح المطبّق يصير commit جديد، فإعادة فحص QA ثم الأمن بعده تنفرض بنفسها: كل فحص لازم يكون
    لنفس الـ commit، وأي موافقة قديمة تنلغي.
    """
    if g.commit != g.head_commit:
        return GateResult(state=GateState.REJECTED, reasons=[f"الـ commit {g.commit[:8]} قديم، الأحدث {g.head_commit[:8]}"])
    if g.tools_not_run:
        return GateResult(state=GateState.REJECTED, reasons=[f"{t} ما اشتغل" for t in sorted(g.tools_not_run)])
    # الترتيب الحقيقي للمراحل: QA يفحص ثم يوافق مراجعه، وبعدها يبدأ فحص الأمن.
    if g.qa_scanned_commit != g.commit:
        return GateResult(state=GateState.SCANNING, reasons=["جاري فحص الجودة لهذا الـ commit"])
    if g.qa_passed is not True:
        return GateResult(state=GateState.REJECTED, reasons=["فحص QA ما نجح"])
    if g.qa_approved_commit != g.commit:
        return GateResult(state=GateState.WAITING, waiting_on="qa", reasons=["بانتظار موافقة مراجع QA"])
    if g.security_scanned_commit != g.commit:
        return GateResult(state=GateState.SCANNING, reasons=["جاري فحص الأمن لهذا الـ commit"])
    if g.fix_awaiting_developer:
        return GateResult(state=GateState.WAITING, waiting_on="developer", reasons=["بانتظار قرار المطوّر على الإصلاح المقترح"])
    if g.security_passed is not True:
        return GateResult(state=GateState.REJECTED, reasons=["فيه ثغرة تمنع الإطلاق"])
    if g.security_rejected_commit == g.commit:
        reason = g.security_reject_reason or "مراجع الأمن رفض"
        return GateResult(state=GateState.REJECTED, reasons=[reason])
    if g.security_approved_commit != g.commit:
        return GateResult(state=GateState.WAITING, waiting_on="security", reasons=["بانتظار موافقة مراجع الأمن"])
    return GateResult(state=GateState.READY, reasons=["جاهز للإطلاق"])
