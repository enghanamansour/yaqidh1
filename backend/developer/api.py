# مسارات HTTP لمرحلة المطوّر: إشعار GitHub، وقراءة التقارير، وقرار المطوّر على الإصلاح.
from __future__ import annotations

import hashlib
import hmac
import json
from typing import Annotated, Literal

from fastapi import APIRouter, BackgroundTasks, Depends, HTTPException, Request, Response
from pydantic import BaseModel

from backend.shared.auth import Principal, current_principal, demo_session
from backend.web import _local, _same_origin, _token

from .github import GitHubError, check_repo
from .service import DeveloperError, DeveloperService, parse_pull_request_event
from .store import DeveloperRecord, record_key

router = APIRouter(prefix="/developer", tags=["developer"])
MAX_WEBHOOK_BYTES = 5 * 1024 * 1024


def get_service(request: Request) -> DeveloperService:
    return request.app.state.developer_service


Service = Annotated[DeveloperService, Depends(get_service)]


# Resolve personal sessions only inside this router, without granting other teams' privileges.
# نسمح للحساب الشخصي بواجهة المطوّر فقط دون منحه صلاحيات الفرق الأخرى.
def viewer(request: Request, response: Response):
    response.headers["Cache-Control"] = "private, no-store"
    header = request.headers.get("authorization")
    if header:
        user = request.app.state.auth.identify(header.removeprefix("Bearer ").strip())
        if not user:
            raise HTTPException(401)
        return user, "api:" + user.name
    if not _local(request) or (request.method != "GET" and not _same_origin(request)):
        raise HTTPException(403)
    profile = demo_session.developer_identity(_token(request))
    if profile:
        return Principal(profile["name"], "developer"), profile["uid"]
    principal = current_principal(request, None)
    if principal.role not in ("qa", "security"):
        raise HTTPException(403)
    return principal, None


Viewer = Annotated[tuple, Depends(viewer)]


# Unassigned records are private. Never leak another owner's archived snapshots.
# نخفي الطلبات غير المسندة ونستبعد النسخ السابقة التي تخص مستخدمًا آخر.
def visible(rec, identity):
    who, uid = identity
    if who.role == "developer":
        if rec.owner_id != uid:
            return None
        return rec.model_copy(update={"previous": [r for r in rec.previous if r.owner_id == uid]})
    return rec


def version(rec):
    return hashlib.sha256(rec.model_dump_json().encode()).hexdigest()


# Derive the inbox from the current report, not from sample data.
# ننشئ الإشعارات من أحدث تقرير فعلي لكل طلب.
@router.get("/inbox")
def inbox(service: Service, identity: Viewer):
    who, uid = identity
    if who.role != "developer" or not isinstance(uid, int):
        raise HTTPException(403)
    seen = demo_session.report_reads(uid)
    items = []
    for rec in service.store.all():
        if rec.owner_id != uid:
            continue
        key = version(rec)
        items.append(dict(report=rec.release_id, repository=rec.repository, pull_request=rec.pull_request,
                          revision=rec.revision, status=rec.status, decision=rec.decision, version=key,
                          at=rec.history[-1].at if rec.history else "", unread=seen.get(rec.release_id) != key))
    return sorted(items, key=lambda item: item["at"], reverse=True)


@router.post("/inbox/read")
def read_updates(service: Service, identity: Viewer, versions: dict[str, str]):
    items = inbox(service, identity)
    demo_session.report_reads(identity[1], [(i["report"], i["version"]) for i in items
                                           if versions.get(i["report"]) == i["version"]])
    return {"ok": True}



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
    background.add_task(request.app.state.release_flow.resume, event)
    return {"accepted": True, "revision": event.revision[:8]}


# Surface wiring independently from results, even before the first PR arrives.
# نوضح حالة الربط حتى قبل وصول أول طلب دمج.
@router.get("/connection", dependencies=[Depends(viewer)])
def connection(service: Service, request: Request) -> dict:
    settings = request.app.state.settings
    return {"qa": service.qa is not None, "github": bool(settings.github_token and settings.github_webhook_secret)}


@router.get("/reports")
def list_reports(service: Service, identity: Viewer, ready_for_qa: bool = False) -> list[DeveloperRecord]:
    # QA can pull only clean current revisions. This does not grant merge permission.
    # يستطيع فريق الجودة طلب النسخ الحالية الناجحة دون اعتبارها موافقة دمج.
    return [allowed for r in service.store.all() if (not ready_for_qa or r.status == "ready_for_qa_review")
            and (allowed := visible(r, identity)) is not None]


@router.get("/reports/{owner}/{name}/{pull_request}")
def get_report(owner: str, name: str, pull_request: int, service: Service, identity: Viewer) -> DeveloperRecord:
    rec = service.store.get(record_key(_repo(owner, name), pull_request))
    rec = visible(rec, identity)
    if not rec or not rec.revision:
        raise HTTPException(status_code=404, detail="ما فيه تقرير لهذا الطلب")
    return rec


class Decision(BaseModel):
    revision: str
    decision: Literal["approved", "rejected"]


@router.post("/reports/{owner}/{name}/{pull_request}/fix/decision")
def decide(owner: str, name: str, pull_request: int, body: Decision, service: Service,
           identity: Viewer) -> DeveloperRecord:
    who, uid = identity
    if who.role != "developer":
        raise HTTPException(403)
    get_report(owner, name, pull_request, service, identity)
    try:
        return visible(service.decide(_repo(owner, name), pull_request, body.decision, who.name, body.revision, actor_id=uid), identity)
    except DeveloperError as e:
        raise HTTPException(status_code=409, detail=str(e)) from e
