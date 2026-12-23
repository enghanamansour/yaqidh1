# مسارات مرحلة الأمن: الروابط اللي تكلمها الواجهة.
# الدور يُعرف من التوكن في السيرفر (انظر shared/auth). الاسم اللي يُسجَّل في السجل هو اسم صاحب التوكن، مو من الطلب.
from __future__ import annotations

from pathlib import Path
from typing import Annotated, Literal

from fastapi import APIRouter, Depends, HTTPException, Request
from pydantic import BaseModel

from backend.security import demo
from backend.security.gate import GateResult
from backend.security.service import ScanSummary, SecurityError, SecurityService
from backend.security.store import SecurityRecord
from backend.shared.auth import Principal, require_role
from backend.shared.models import FixProposal, QAStatus

router = APIRouter(prefix="/security", tags=["security"])


def get_service(request: Request) -> SecurityService:
    return request.app.state.security_service


Service = Annotated[SecurityService, Depends(get_service)]
Anyone = Depends(require_role("developer", "qa", "security", "system"))


def _bad(e: Exception) -> HTTPException:
    return HTTPException(status_code=409 if isinstance(e, SecurityError) else 400, detail=str(e))


class ScanRequest(BaseModel):
    commit: str
    project_dir: str


class ExceptionRequest(BaseModel):
    fingerprint: str
    justification: str = ""  # القرار بيد صاحب الأمن، والمبرر اختياري (السياسة تقرر هل هو إلزامي)


class ExceptionAskRequest(BaseModel):
    fingerprint: str


class FixRequest(BaseModel):
    project_dir: str
    fingerprints: list[str] | None = None


class FixDecisionRequest(BaseModel):
    decision: Literal["approved", "rejected"]


class RejectRequest(BaseModel):
    reason: str


class GateRequest(BaseModel):
    head_commit: str
    qa: QAStatus = QAStatus()


class ReleaseRow(BaseModel):
    release_id: str
    commit: str
    findings: int
    blocking: int
    decision: str | None
    tools_not_run: list[str]
    approved: bool
    rejected: bool
    fixes_waiting: int


@router.get("", dependencies=[Anyone])
def list_releases(service: Service) -> list[ReleaseRow]:
    """قائمة الطلبات للوحة (الأحدث أول): ملخص لكل طلب، والتفاصيل من GET /security/{id}."""
    rows = []
    for r in service.store.all():
        rows.append(ReleaseRow(
            release_id=r.release_id, commit=r.commit, findings=len(r.findings),
            blocking=len(r.decision.blocking) if r.decision else 0, decision=r.decision.result if r.decision else None,
            tools_not_run=r.tools_not_run, approved=bool(r.approved_commit) and r.approved_commit == r.commit,
            rejected=bool(r.rejected_commit) and r.rejected_commit == r.commit,
            fixes_waiting=sum(1 for k, f in r.fixes.items() if f.proven and f.commit == r.commit and k not in r.fix_decisions)))
    return rows


@router.get("/demo", dependencies=[Anyone])
def demo_info() -> dict:
    return {"enabled": demo.enabled()}


@router.post("/demo/reset")
def demo_reset(service: Service, _: Principal = Depends(require_role("security"))) -> dict:
    """زر «إعادة التجربة»: يرجّع بيانات التجربة. يشتغل فقط في وضع التجربة."""
    if not demo.enabled():
        raise HTTPException(status_code=404, detail="غير متاح")
    demo.seed(service.store)
    return {"ok": True}


@router.post("/{release_id}/scan")
def scan(release_id: str, body: ScanRequest, service: Service,
         _: Principal = Depends(require_role("developer", "system"))) -> ScanSummary:
    try:
        return service.scan(release_id, body.commit, Path(body.project_dir))
    except (SecurityError, ValueError) as e:
        raise _bad(e) from e


@router.get("/{release_id}", dependencies=[Anyone])
def record(release_id: str, service: Service) -> SecurityRecord:
    """كل شي للوحة: الثغرات مع تقرير الأداة الكامل، والقرار، والإصلاحات، والسجل."""
    try:
        return service.get(release_id)
    except ValueError as e:
        raise _bad(e) from e


@router.post("/{release_id}/exception-requests")
def request_exception(release_id: str, body: ExceptionAskRequest, service: Service,
                      who: Principal = Depends(require_role("developer"))) -> ScanSummary:
    """المطوّر يطلب استثناء لثغرة متوسطة. صاحب الأمن هو اللي يقرر."""
    try:
        return service.request_exception(release_id, body.fingerprint, who.name)
    except (SecurityError, ValueError) as e:
        raise _bad(e) from e


@router.post("/{release_id}/exception-requests/reject")
def reject_exception_request(release_id: str, body: ExceptionAskRequest, service: Service,
                             who: Principal = Depends(require_role("security"))) -> ScanSummary:
    try:
        return service.reject_exception_request(release_id, body.fingerprint, who.name)
    except (SecurityError, ValueError) as e:
        raise _bad(e) from e


@router.post("/{release_id}/exceptions")
def grant_exception(release_id: str, body: ExceptionRequest, service: Service,
                    who: Principal = Depends(require_role("security"))) -> ScanSummary:
    try:
        out = service.grant_exception(release_id, body.fingerprint, body.justification, who.name)
    except (SecurityError, ValueError) as e:
        raise _bad(e) from e
    return out


@router.post("/{release_id}/fix")
def propose_fix(release_id: str, body: FixRequest, service: Service,
                _: Principal = Depends(require_role("developer", "security", "system"))) -> dict:
    try:
        fix_id, proposal = service.propose_fix(release_id, Path(body.project_dir), body.fingerprints)
    except (SecurityError, ValueError) as e:
        raise _bad(e) from e
    except Exception as e:  # Docker غير متوفر وغيره: رسالة واضحة بدل خطأ خام
        if type(e).__name__ == "SandboxUnavailable":
            raise HTTPException(status_code=503, detail=str(e)) from e
        raise
    return {"fix_id": fix_id, "proposal": FixProposal.model_validate(proposal)}


@router.post("/{release_id}/fix/{fix_id}/decision")
def fix_decision(release_id: str, fix_id: str, body: FixDecisionRequest, service: Service,
                 who: Principal = Depends(require_role("developer"))) -> dict:
    try:
        service.developer_decision(release_id, fix_id, body.decision, who.name)
    except (SecurityError, ValueError) as e:
        raise _bad(e) from e
    return {"fix_id": fix_id, "decision": body.decision}


@router.post("/{release_id}/approve")
def approve(release_id: str, service: Service, who: Principal = Depends(require_role("security"))) -> dict:
    try:
        service.approve(release_id, who.name)
    except (SecurityError, ValueError) as e:
        raise _bad(e) from e
    return {"approved": True}


@router.post("/{release_id}/reject")
def reject(release_id: str, body: RejectRequest, service: Service,
           who: Principal = Depends(require_role("security"))) -> dict:
    try:
        service.reject(release_id, who.name, body.reason)
    except (SecurityError, ValueError) as e:
        raise _bad(e) from e
    return {"rejected": True}


@router.post("/{release_id}/gate", dependencies=[Anyone])
def gate(release_id: str, body: GateRequest, service: Service) -> GateResult:
    try:
        return service.gate(release_id, body.head_commit, body.qa)
    except ValueError as e:
        raise _bad(e) from e
