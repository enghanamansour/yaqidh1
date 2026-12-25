# قصة العرض: طلب واحد (#128) يمشي من المطوّر للجودة للأمن. للتجربة فقط.
# المطوّر والجودة خطوات محفوظة بالذاكرة، ومرحلة الأمن تُستنتج من سجل الأمن نفسه.
from __future__ import annotations

from datetime import datetime, timezone

from backend.security import demo
from backend.security.policy import evaluate
from backend.security.store import ExceptionAsk

RELEASE = "PR-128"
MEDIUM = "D-cve03"
# 0 قبل الرفع · 1 فشل الجودة · 2 عند مراجع الجودة · 3 ثغرات أمنية · 4 استثناء المطوّر · 5 قرار الأمن · 6 جاهز
ACTOR = {"push": {0: "developer", 1: "developer", 3: "developer"}, "qa_approve": {2: "qa"}, "qa_return": {2: "qa"}}


def current(state: dict, store) -> int:
    """الخطوة الحالية. بعد إصلاح الثغرات نقرأ قرارات المطوّر والأمن السيبراني من السجل."""
    if state["step"] < 4:
        return state["step"]
    rec = store.get(RELEASE)
    if rec.approved_commit and rec.approved_commit == rec.commit:
        return 6
    if rec.rejected_commit and rec.rejected_commit == rec.commit:
        state["step"] = 3  # رجع للمطوّر
        return 3
    ask = rec.exception_requests.get(MEDIUM)
    return 5 if ask and ask.status in ("pending", "approved") else 4


def _fresh():
    rec = next(r for r in demo.build() if r.release_id == RELEASE)
    rec.exception_requests = {}
    rec.history = [e for e in rec.history if e.kind == "scan"]
    return rec


def _rescanned(policy):
    """بعد ما يرفع المطوّر الإصلاحات: تبقى المتوسطة وملاحظة منخفضة."""
    rec = _fresh()
    rec.commit = rec.scanned_commit = "b7d41f2" + "0" * 33
    rec.findings = [f for f in rec.findings if f.fingerprint in (MEDIUM, "D-hdr01")]
    rec.fixes, rec.fix_decisions = {}, {}
    rec.decision = evaluate(rec.findings, policy, rec.exceptions)
    return rec


def _rewind(state: dict, store, policy, step: int) -> None:
    """يبني الطلب من جديد على الخطوة المطلوبة (0 إلى 5)."""
    state["step"] = min(step, 4)
    rec = _rescanned(policy) if step >= 4 else _fresh()
    if step == 5:
        now = datetime.now(timezone.utc).isoformat()
        rec.exception_requests[MEDIUM] = ExceptionAsk(fingerprint=MEDIUM, requested_by="developer", requested_at=now)
        rec.log("exception_requested", by="developer", detail=MEDIUM)
    store.save(rec)


def act(state: dict, store, policy, action: str, role: str) -> bool:
    if action == "reset":
        state["step"] = 0
        store.save(_fresh())
        return True
    step = current(state, store)
    if action == "back":  # رجوع خطوة، لأي دور
        if step == 0:
            return False
        _rewind(state, store, policy, step - 1)
        return True
    if ACTOR.get(action, {}).get(step) != role:
        return False
    if action == "qa_return":
        state["step"] = 1
    elif action == "qa_approve":
        store.save(_fresh())
        state["step"] = 3
    elif step == 3:
        store.save(_rescanned(policy))
        state["step"] = 4
    else:
        state["step"] = step + 1  # أول رفع يكشف مشكلة ضمان الجودة، والثاني يصلحها
    return True
