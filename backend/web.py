# لوحة المطوّر والدخول إليها (أصلها من عمل محمد، انتقلت من سيرفر مستقل إلى تطبيق FastAPI نفسه).
# نعرض ملفات الواجهة المحددة فقط من مجلد frontend، ولا نعرض مجلد المشروع، ولا نقبل إلا الطلبات من الجهاز نفسه.
from __future__ import annotations

import json
from pathlib import Path
from urllib.parse import urlsplit

from fastapi.responses import RedirectResponse
from starlette.concurrency import run_in_threadpool
from fastapi import APIRouter, Request, Response

from backend.security import demo as security_demo
from backend.security import story
from backend.shared.auth import demo_session

ROOT = Path(__file__).resolve().parents[1] / "frontend"
ASSETS = {"demo-switch.js": "text/javascript", "demo-guide.js": "text/javascript", "index.html": "text/html", "developer.js": "text/javascript",
          "developer.css": "text/css", "landing-demo.js": "text/javascript", "developer-security.js": "text/javascript", "developer-security.css": "text/css", "landing-demo.css": "text/css", "developer-data.js": "text/javascript",
          "qa.html": "text/html", "qa.js": "text/javascript", "qa-demo.js": "text/javascript", "qa.css": "text/css",
          "security.html": "text/html", "security.js": "text/javascript", "security.css": "text/css", "security-theme.css": "text/css",
          "yaqidh-round-loop-dark.png": "image/png", "yaqidh-round-loop-light.png": "image/png"}
LOOPBACK = {"127.0.0.1", "localhost"}

router = APIRouter(include_in_schema=False)


def _local(request: Request) -> bool:
    """الطلب لازم يجي من الجهاز نفسه (يمنع DNS rebinding). العرض العام يقبل الجميع."""
    if getattr(request.app.state, "public_demo", False):
        return True
    return urlsplit("//" + request.headers.get("host", "")).hostname in LOOPBACK


def _same_origin(request: Request) -> bool:
    schemes = ("http://", "https://") if getattr(request.app.state, "public_demo", False) else ("http://",)
    return request.headers.get("origin") in {s + request.headers.get("host", "") for s in schemes}


def _token(request: Request) -> str:
    return request.cookies.get("yaqidh_demo", "")


def _reply(status: int, body: bytes = b"", mime: str = "application/json") -> Response:
    # نفس الرؤوس الأمنية اللي حطها محمد.
    return Response(body, status_code=status, media_type=mime, headers={
        "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff", "X-Frame-Options": "DENY"})


@router.get("/api/session")
def session(request: Request) -> Response:
    if not _local(request):
        return _reply(403)
    role = demo_session.session_role(_token(request))
    # Only personal developers can open their own records. Other signups stay in preview.
    # يستطيع المطوّر الشخصي عرض طلباته فقط وتبقى بقية التسجيلات للمعاينة.
    info = {"role": demo_session.dashboard_role(role)}
    if role and role != "member:developer" and (role == "member" or role.startswith("member:")):
        info["preview"] = True
    return _reply(200, json.dumps(info).encode())


# Both forms use the same origin and request size checks.
# نطبق قيود المصدر والحجم على التسجيل والدخول معًا.
@router.post("/api/admin/disable")
@router.post("/api/admin/enable")
@router.post("/api/admin/remove")
@router.post("/api/admin/workspace")
@router.post("/api/register")
# Admin sign-in uses the existing session and attempt limits.
# نستخدم نفس ضوابط الجلسات ومحاولات الدخول للمشرف.
@router.post("/api/admin/login")
@router.post("/api/login")
async def login(request: Request) -> Response:
    if not _local(request) or not _same_origin(request):
        return _reply(403)
    raw = await request.body()
    # نحدد حجم بيانات الدخول ونقبل JSON فقط.
    if not 0 < len(raw) <= 1024 or request.headers.get("content-type", "").split(";")[0].strip() != "application/json":
        return _reply(400)
    try:
        payload = json.loads(raw)
    except (ValueError, RecursionError):
        return _reply(400)
    if not isinstance(payload, dict):
        return _reply(400)
    try:
        # Password hashing runs outside the event loop.
        # حساب بصمة كلمة المرور لا يعطل استجابة بقية الطلبات.
        # Share origin and size checks, but require the admin session for changes.
        # نتحقق من المصدر والحجم ونشترط جلسة المشرف لتعديل مساحة الحساب.
        # Require the stored identity on every administrative mutation.
        # نشترط معرّف الحساب في كل عملية إدارة.
        if request.url.path.startswith("/api/admin/") and request.url.path != "/api/admin/login":
            if await run_in_threadpool(demo_session.session_role, _token(request)) != "admin":
                return _reply(403)
            action = request.url.path.rsplit("/", 1)[1]
            fields = {"name", "role", "uid"}
            if action == "workspace":
                fields.add("new")
            if (set(payload) != fields or type(payload["uid"]) is not int or not 0 < payload["uid"] < 2**63
                    or not all(isinstance(payload[k], str) for k in fields - {"uid"})):
                return _reply(400)
            changed = await run_in_threadpool(demo_session.manage_user, action=action, **payload)
            return _reply(204 if changed else 409)
        if request.url.path == "/api/register":
            if set(payload) != {"username", "password", "role"}:
                return _reply(400)
            created = await run_in_threadpool(demo_session.register, payload["username"], payload["password"], payload["role"])
            return _reply(201 if created else 409)
        token = await run_in_threadpool(demo_session.login, payload.get("role"), payload.get("password"),
                                        _token(request), payload.get("username"),
                                        admin_only=request.url.path == "/api/admin/login")
    except ValueError:
        return _reply(400)
    except PermissionError:
        return _reply(429)
    if not token:
        return _reply(401)
    response = _reply(204)
    response.set_cookie("yaqidh_demo", token, path="/", httponly=True, samesite="strict", max_age=demo_session.LIFETIME)
    return response


# One click into a demo workspace, only in demo mode and only from this computer.
# دخول بضغطة للوحة التجريبية، في وضع التجربة فقط ومن نفس الجهاز.
@router.post("/api/demo/enter")
async def demo_enter(request: Request) -> Response:
    if not security_demo.enabled():
        return _reply(404)
    if not _local(request) or not _same_origin(request):
        return _reply(403)
    try:
        role = json.loads(await request.body())["role"]
    except (ValueError, KeyError, TypeError):
        return _reply(400)
    if role not in ("developer", "qa", "security"):
        return _reply(400)
    token = await run_in_threadpool(demo_session.enter, role, _token(request))
    if not token:
        return _reply(403)
    response = _reply(204)
    response.set_cookie("yaqidh_demo", token, path="/", httponly=True, samesite="strict", max_age=demo_session.LIFETIME)
    return response


# The guided story of one request. Demo mode and this computer only; each step needs its role.
# قصة الطلب في العرض: وضع التجربة ومن نفس الجهاز، وكل خطوة لها دورها.
def _story_reply(request: Request, service) -> Response:
    step = story.current(request.app.state.demo_story, service.store)
    return _reply(200, json.dumps({"step": step}).encode())


@router.get("/api/demo/story")
async def demo_story(request: Request) -> Response:
    if not security_demo.enabled():
        return _reply(404)
    if not _local(request) or not demo_session.session_role(_token(request)):
        return _reply(403)
    return _story_reply(request, request.app.state.security_service)


@router.post("/api/demo/story")
async def demo_story_act(request: Request) -> Response:
    if not security_demo.enabled():
        return _reply(404)
    role = demo_session.session_role(_token(request))
    if not _local(request) or not _same_origin(request) or role not in ("developer", "qa", "security"):
        return _reply(403)
    try:
        action = json.loads(await request.body())["action"]
    except (ValueError, KeyError, TypeError):
        return _reply(400)
    if action not in ("push", "qa_approve", "qa_return", "reset", "back"):
        return _reply(400)
    service = request.app.state.security_service
    if not story.act(request.app.state.demo_story, service.store, service.policy, action, role):
        return _reply(409)
    return _story_reply(request, service)


@router.post("/api/logout")
def logout(request: Request) -> Response:
    if not _local(request) or not _same_origin(request):
        return _reply(403)
    demo_session.logout(_token(request))
    response = _reply(204)
    response.set_cookie("yaqidh_demo", "", path="/", httponly=True, samesite="strict", max_age=0)
    return response


ASSET_TYPES = {".png": "image/png", ".woff2": "font/woff2"}


@router.get("/assets/{path:path}")
def static_asset(request: Request, path: str) -> Response:
    """الخطوط والشعارات فقط (png وwoff2) من مجلد frontend/assets. أي مسار يخرج عنه يرجع 404."""
    if not _local(request):
        return _reply(403)
    base = (ROOT / "assets").resolve()
    target = (base / path).resolve()
    if base not in target.parents or not target.is_file() or target.suffix not in ASSET_TYPES:
        return _reply(404)
    return _reply(200, target.read_bytes(), ASSET_TYPES[target.suffix])


# Profile changes require a same-origin personal developer session.
# تعديل الملف الشخصي يتطلب جلسة مطوّر شخصية وطلبًا من نفس المصدر.
@router.get("/api/developer/profile")
def profile(request: Request):
    data = demo_session.developer_identity(_token(request)) if _local(request) else None
    return _reply(200, json.dumps(data).encode()) if data else _reply(403)


@router.post("/api/developer/profile")
async def update_profile(request: Request):
    if not _local(request) or not _same_origin(request):
        return _reply(403)
    raw = await request.body()
    if len(raw)>4096 or request.headers.get("content-type", "").split(";")[0] != "application/json":
        return _reply(400)
    try:
        data = json.loads(raw)
        if not isinstance(data, dict) or set(data) != {"display","current","password"} or not all(isinstance(v,str) for v in data.values()):
            return _reply(400)
        await run_in_threadpool(demo_session.edit_profile, _token(request), **data)
        return _reply(204)
    except (ValueError, RecursionError):
        return _reply(400)
    except PermissionError:
        return _reply(429)


# Summarize local evidence without exposing patches, findings or credentials.
# نلخص أدلة الفحص المحلية دون كشف الكود أو تفاصيل النتائج أو مفاتيح الربط.
@router.get("/api/admin/overview")
def admin_overview(request: Request) -> Response:
    if not _local(request) or demo_session.session_role(_token(request)) != "admin":
        return _reply(403)
    app = request.app.state
    data = demo_session.admin_snapshot()
    settings = app.settings
    data["setup"] = [app.developer_service.qa is not None, bool(settings.llm_api_key and settings.llm_model),
                     bool(settings.github_token and settings.github_webhook_secret)]
    records, events = [], []

    def collect(stage, label, revision, status, record):
        records.append(dict(stage=stage, label=label, revision=revision, status=status,
                            owner_id=getattr(record,"owner_id",None), count=len(record.findings), attempts=getattr(record, "fix_attempts", None)))
        for event in record.history:
            events.append(dict(at=event.at, kind=event.kind, label=label, stage=stage, actor_id=getattr(event,"actor_id",None)))

    for item in app.developer_service.store.all():
        collect("developer", f"{item.repository} #{item.pull_request}", item.revision, item.status, item)
    # An approval belongs only to the exact release revision.
    # الموافقة مرتبطة بنسخة الإصدار نفسها فقط.
    for item in app.security_service.store.all():
        status = "incomplete"
        if item.commit and item.scanned_commit == item.commit:
            status = "approved" if item.approved_commit == item.commit else (
                "rejected" if item.rejected_commit == item.commit else "scanned")
        collect("security", item.release_id, item.commit, status, item)
    data.update(records=records, events=sorted(events, key=lambda e: e["at"], reverse=True)[:100])
    return _reply(200, json.dumps(data).encode())


# Authorize on the server before serving the admin workspace.
# نتحقق من جلسة المشرف على الخادم قبل فتح صفحة الإدارة.
@router.get("/admin")
def admin(request: Request) -> Response:
    if not _local(request):
        return _reply(403)
    if demo_session.session_role(_token(request)) != "admin":
        return RedirectResponse("/?role=login&next=admin", status_code=303, headers={"Cache-Control": "no-store"})
    return _reply(200, (ROOT / "index.html").read_bytes(), "text/html")


@router.get("/")
@router.get("/{name}")
def asset(request: Request, name: str = "index.html") -> Response:
    if not _local(request):
        return _reply(403)
    if name not in ASSETS:
        return _reply(404)
    if name == "developer-data.js":
        # اختيار الدور في الرابط ما يعطي صلاحية قراءة التقارير: لازم يطابق دور الجلسة.
        role = demo_session.session_role(_token(request))
        if not demo_session.can_view(role, request.query_params.get("role")):
            return _reply(403)
    return _reply(200, (ROOT / name).read_bytes(), ASSETS[name])
