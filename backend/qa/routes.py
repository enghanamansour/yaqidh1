# مسارات مرحلة الجودة: الروابط اللي تكلمها الواجهة.
# الدور يُعرف من التوكن أو جلسة اللوحة في السيرفر (shared/auth)، والاسم اللي ينسجّل هو اسم صاحبها، مو من الطلب.
from __future__ import annotations

from collections.abc import Iterator
from contextlib import contextmanager
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, Header, HTTPException, Request
from pydantic import BaseModel, Field

from backend.developer.github import GitHubError, check_repo
from backend.shared.auth import Principal, current_principal, demo_session, require_role
from backend.shared.models import QAStatus

from .review import QaDataError, QaReview, QaReviewError

router = APIRouter(prefix="/qa", tags=["qa"])


def get_review(request: Request) -> QaReview:
    return request.app.state.qa_review


Review = Annotated[QaReview, Depends(get_review)]
Anyone = Depends(require_role("developer", "qa", "security", "system"))


def _reader(request: Request, authorization: Annotated[str | None, Header()] = None) -> None:
    """قراءة تقارير QA: فرق الجودة والأمن والنظام، والمشرف يعاينها للقراءة بس مثل بقية اللوحات."""
    if demo_session.session_role(request.cookies.get("yaqidh_demo", "")) == "admin":
        return
    if current_principal(request, authorization).role not in ("qa", "security", "system"):
        raise HTTPException(status_code=403, detail="ما عندك صلاحية لهذا الإجراء")


Readers = Depends(_reader)
Reviewer = Annotated[Principal, Depends(require_role("qa"))]  # القرار لمراجع QA بس، حتى النظام ما يوافق بداله


def _repo(owner: str, name: str) -> str:
    try:
        return check_repo(f"{owner}/{name}")
    except GitHubError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


@contextmanager
def _answering() -> Iterator[None]:
    """رفض المراجعة يرجع رسالته للمراجع: 409 للطلب اللي ما يصير الحين، و503 لملف بيانات تالف."""
    try:
        yield
    except QaReviewError as e:
        raise HTTPException(status_code=503 if isinstance(e, QaDataError) else 409, detail=str(e)) from e


def _pr(pull_request: int) -> int:
    if not 0 < pull_request < 2**31:
        raise HTTPException(status_code=400, detail="رقم الطلب غير صالح")
    return pull_request


class DecisionRequest(BaseModel):
    revision: str = Field(min_length=7, max_length=64)
    decision: Literal["approved", "rejected"]
    reason: str = Field(default="", max_length=2000)


class HealDecisionRequest(BaseModel):
    revision: str = Field(min_length=7, max_length=64)
    fingerprint: str = Field(min_length=1, max_length=64)
    decision: Literal["approved", "rejected"]


class RecheckRequest(BaseModel):
    revision: str = Field(min_length=7, max_length=64)


class RevokeRequest(BaseModel):
    selector: str = Field(min_length=1, max_length=200)


# The security gate takes this as body.qa (backend/security/routes.py: GateRequest.qa).
# بوابة الأمن تستلم هذا كما هو في body.qa.
@router.get("/status/{owner}/{name}/{pull_request}", dependencies=[Anyone])
def status(owner: str, name: str, pull_request: int, review: Review) -> QAStatus:
    return review.status(_repo(owner, name), _pr(pull_request))


@router.get("/reports", dependencies=[Readers])
def reports(review: Review) -> list[dict]:
    return review.queue()


@router.get("/reports/{owner}/{name}/{pull_request}", dependencies=[Readers])
def report(owner: str, name: str, pull_request: int, review: Review) -> dict:
    return review.view(_repo(owner, name), _pr(pull_request))


@router.post("/reports/{owner}/{name}/{pull_request}/decision")
def decide(owner: str, name: str, pull_request: int, body: DecisionRequest, request: Request, background: BackgroundTasks,
           review: Review, who: Reviewer) -> QAStatus:
    repository, pr = _repo(owner, name), _pr(pull_request)
    with _answering():
        status = review.decide(repository, pr, body.revision, body.decision, who.name, body.reason)
    # الموافقة تبدأ فحص الأمن، وهو طويل: نرد أول.
    background.add_task(request.app.state.release_flow.qa_decided, repository, pr, body.revision, body.decision)
    return status


@router.post("/reports/{owner}/{name}/{pull_request}/heals/decision")
def decide_heal(owner: str, name: str, pull_request: int, body: HealDecisionRequest, review: Review,
                who: Reviewer) -> dict:
    with _answering():
        return review.decide_heal(_repo(owner, name), _pr(pull_request), body.revision, body.fingerprint,
                                  body.decision, who.name)


@router.post("/reports/{owner}/{name}/{pull_request}/recheck", status_code=202)
def recheck(owner: str, name: str, pull_request: int, body: RecheckRequest, background: BackgroundTasks,
            review: Review, who: Reviewer) -> dict:
    repository, pr = _repo(owner, name), _pr(pull_request)
    with _answering():
        check = review.start_recheck(repository, pr, body.revision, who.name)
    background.add_task(review.run_recheck, repository, pr, body.revision)  # الفحص طويل: نرد أول
    return check.model_dump()


@router.get("/heals", dependencies=[Readers])
def heals(review: Review) -> dict:
    """إصلاحات الاختبارات الموافق عليها، ومع كل واحد الـ diff اللي يثبّته في الكود."""
    with _answering():
        return {old: o.model_dump() for old, o in review.approved_heals().items()}


@router.post("/heals/revoke")
def revoke(body: RevokeRequest, review: Review, _: Reviewer) -> dict:
    with _answering():
        revoked = review.revoke_heal(body.selector)
    if not revoked:
        raise HTTPException(status_code=404, detail="ما فيه إصلاح اختبار بهذا المحدِّد")
    return {"revoked": body.selector}
