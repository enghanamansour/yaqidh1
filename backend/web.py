# لوحة المطوّر والدخول إليها (أصلها من عمل محمد، انتقلت من سيرفر مستقل إلى تطبيق FastAPI نفسه).
# نعرض ملفات الواجهة المحددة فقط من مجلد frontend، ولا نعرض مجلد المشروع، ولا نقبل إلا الطلبات من الجهاز نفسه.
from __future__ import annotations

import json
from pathlib import Path
from urllib.parse import urlsplit

from starlette.concurrency import run_in_threadpool
from fastapi import APIRouter, Request, Response

from backend.shared.auth import demo_session

ROOT = Path(__file__).resolve().parents[1] / "frontend"
ASSETS = {"index.html": "text/html", "developer.js": "text/javascript",
          "developer.css": "text/css", "developer-data.js": "text/javascript",
          "yaqidh-round-loop-dark.png": "image/png", "yaqidh-round-loop-light.png": "image/png"}
LOOPBACK = {"127.0.0.1", "localhost"}

router = APIRouter(include_in_schema=False)


def _local(request: Request) -> bool:
    """الطلب لازم يجي من الجهاز نفسه (يمنع DNS rebinding)."""
    return urlsplit("//" + request.headers.get("host", "")).hostname in LOOPBACK


def _same_origin(request: Request) -> bool:
    return request.headers.get("origin") == "http://" + request.headers.get("host", "")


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
    # Self-registered preview users must never query stored project reports.
    # الحسابات المسجلة للمعاينة لا تحصل على بيانات المشاريع الفعلية.
    info = {"role": demo_session.dashboard_role(role)}
    if role and (role == "member" or role.startswith("member:")):
        info["preview"] = True
    return _reply(200, json.dumps(info).encode())


# Both forms use the same origin and request size checks.
# نطبق قيود المصدر والحجم على التسجيل والدخول معًا.
@router.post("/api/register")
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
        if request.url.path == "/api/register":
            if set(payload) != {"username", "password", "role"}:
                return _reply(400)
            created = await run_in_threadpool(demo_session.register, payload["username"], payload["password"], payload["role"])
            return _reply(201 if created else 409)
        token = await run_in_threadpool(demo_session.login, payload.get("role"), payload.get("password"),
                                        _token(request), payload.get("username"))
    except ValueError:
        return _reply(400)
    except PermissionError:
        return _reply(429)
    if not token:
        return _reply(401)
    response = _reply(204)
    response.set_cookie("yaqidh_demo", token, path="/", httponly=True, samesite="strict", max_age=demo_session.LIFETIME)
    return response


@router.post("/api/logout")
def logout(request: Request) -> Response:
    if not _local(request) or not _same_origin(request):
        return _reply(403)
    demo_session.logout(_token(request))
    response = _reply(204)
    response.set_cookie("yaqidh_demo", "", path="/", httponly=True, samesite="strict", max_age=0)
    return response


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
