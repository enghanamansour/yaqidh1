# لوحة المطوّر والدخول إليها (أصلها من عمل محمد، انتقلت من سيرفر مستقل إلى تطبيق FastAPI نفسه).
# نعرض ملفات الواجهة المحددة فقط من مجلد frontend، ولا نعرض مجلد المشروع، ولا نقبل إلا الطلبات من الجهاز نفسه.
from __future__ import annotations

import json
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import APIRouter, Request, Response

from backend.shared.auth import demo_session

ROOT = Path(__file__).resolve().parents[1] / "frontend"
ASSETS = {"index.html": "text/html", "developer.js": "text/javascript",
          "developer.css": "text/css", "developer-data.js": "text/javascript",
          "security.html": "text/html", "security.js": "text/javascript", "security.css": "text/css", "security-theme.css": "text/css",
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
    return _reply(200, json.dumps({"role": role}).encode())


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
        token = demo_session.login(payload.get("role"), payload.get("password"), _token(request))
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
        if not role or request.query_params.get("role") != role:
            return _reply(403)
    return _reply(200, (ROOT / name).read_bytes(), ASSETS[name])
