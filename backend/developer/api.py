# مسارات HTTP لمرحلة المطوّر: إشعار GitHub، وقراءة التقارير، وقرار المطوّر على الإصلاح.
from __future__ import annotations

import hashlib
import hmac
import json
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request
from pydantic import BaseModel

from backend.shared.auth import Principal, require_role

from .github import GitHubError, check_repo
from .service import DeveloperError, DeveloperService, parse_pull_request_event
from .store import DeveloperRecord, record_key

router = APIRouter(prefix="/developer", tags=["developer"])
MAX_WEBHOOK_BYTES = 5 * 1024 * 1024


def get_service(request: Request) -> DeveloperService:
    return request.app.state.developer_service


Service = Annotated[DeveloperService, Depends(get_service)]
Anyone = Depends(require_role("developer", "qa", "security", "system"))


def _repo(owner: str, name: str) -> str:
    try:
        return check_repo(f"{owner}/{name}")
    except GitHubError as e:
        raise HTTPException(status_code=400, detail=str(e)) from e


def verify_signature(secret: str, body: bytes, header: str) -> bool:
    """توقيع GitHub: sha256=HMAC(السر، الجسم). مقارنة بوقت ثابت."""
    expected = "sha256=" + hmac.new(secret.encode(), body, hashlib.sha256).hexdigest()
    return hmac.compare_digest(header.encode("utf-8", "ignore"), expected.encode())


@router.post("/webhook/github", status_code=202)
async def github_webhook(request: Request, background: BackgroundTasks, service: Service) -> dict:
    secret = request.app.state.settings.github_webhook_secret
    if not secret:  # بدون سر ما نقبل أي إشعار (ما نترك الباب مفتوح)
        raise HTTPException(status_code=503, detail="إشعارات GitHub غير مفعّلة (GITHUB_WEBHOOK_SECRET غير مضبوط)")
    if int(request.headers.get("content-length") or 0) > MAX_WEBHOOK_BYTES:
        raise HTTPException(status_code=413, detail="الإشعار كبير")
    body = await request.body()
    if len(body) > MAX_WEBHOOK_BYTES:
        raise HTTPException(status_code=413, detail="الإشعار كبير")
    if not verify_signature(secret, body, request.headers.get("x-hub-signature-256", "")):
        raise HTTPException(status_code=401, detail="توقيع غير صحيح")
    kind = request.headers.get("x-github-event", "")
    if kind == "ping":
        return {"ok": True}
    if kind != "pull_request":
        return {"ignored": kind}
    try:
        payload = json.loads(body)
    except ValueError as e:
        raise HTTPException(status_code=400, detail="JSON غير صالح") from e
    event = parse_pull_request_event(payload) if isinstance(payload, dict) else None
    if event is None:
        return {"ignored": "pull_request"}
    background.add_task(service.review, event)  # المراجعة طويلة: نرد على GitHub أول
    return {"accepted": True, "revision": event.revision[:8]}


# Surface wiring independently from results, even before the first PR arrives.
# نوضح حالة الربط حتى قبل وصول أول طلب دمج.
@router.get("/connection", dependencies=[Anyone])
def connection(service: Service, request: Request) -> dict:
    settings = request.app.state.settings
    return {"qa": service.qa is not None, "github": bool(settings.github_token and settings.github_webhook_secret)}


@router.get("/reports", dependencies=[Anyone])
def list_reports(service: Service, ready_for_qa: bool = False) -> list[DeveloperRecord]:
    # QA can pull only clean current revisions. This does not grant merge permission.
    # يستطيع فريق الجودة طلب النسخ الحالية الناجحة دون اعتبارها موافقة دمج.
    return [r for r in service.store.all() if not ready_for_qa or r.status == "ready_for_qa_review"]


@router.get("/reports/{owner}/{name}/{pull_request}", dependencies=[Anyone])
def get_report(owner: str, name: str, pull_request: int, service: Service) -> DeveloperRecord:
    rec = service.store.get(record_key(_repo(owner, name), pull_request))
    if not rec.revision:
        raise HTTPException(status_code=404, detail="ما فيه تقرير لهذا الطلب")
    return rec


class Decision(BaseModel):
    revision: str
    decision: Literal["approved", "rejected"]


@router.post("/reports/{owner}/{name}/{pull_request}/fix/decision")
def decide(owner: str, name: str, pull_request: int, body: Decision, service: Service,
           who: Annotated[Principal, Depends(require_role("developer"))]) -> DeveloperRecord:
    try:
        return service.decide(_repo(owner, name), pull_request, body.decision, who.name, body.revision)
    except DeveloperError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
