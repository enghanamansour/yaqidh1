# نسخة العرض العامة (مثل Vercel): السيرفر ما يحفظ شي، تقدّم كل زائر في كوكيز متصفحه هو.
# بيانات وهمية فقط. ما ينفتح من المسارات إلا اللي يحتاجه العرض، والباقي 404.
from __future__ import annotations

import base64
import json
import re
import time
import zlib
from contextvars import ContextVar

from fastapi import FastAPI, Request, Response

from backend import web
from backend.security import demo
from backend.security.store import SecurityRecord
from backend.shared.auth import demo_session

STORY, PREFIX = "yq_story", "yq_r_"
MAX_AGE, MAX_COOKIE, MAX_JSON = 3600 * 6, 3900, 200_000
ROLES = ("developer", "qa", "security")
_visit: ContextVar[dict | None] = ContextVar("yaqidh_visit", default=None)

_RECORD = r"/security/PR-\d+"
_GET = re.compile(rf"^(/|/[A-Za-z0-9_.-]+|/assets/.+|/api/session|/api/developer/profile|/api/demo/story|/security|/security/demo|{_RECORD})$")
_POST = re.compile(rf"^(/api/demo/enter|/api/demo/story|/api/logout|/security/demo/reset|"
                   rf"{_RECORD}/(exception-requests|exception-requests/reject|exceptions|approve|reject|fix/\w+/decision))$")
_PAGES = {"/", *(f"/{name}" for name in web.ASSETS)}


def _allowed(method: str, path: str) -> bool:
    if method == "POST":
        return bool(_POST.match(path))
    if method not in ("GET", "HEAD") or not _GET.match(path):
        return False
    # مسار من مقطع واحد: ملفات الواجهة المعروفة و /security فقط (يمنع /docs و /admin).
    return path.count("/") > 1 or path in _PAGES or path == "/security"


def _pack(rec: SecurityRecord, at: float) -> str:
    data = rec.model_dump(mode="json", exclude={"reports"})  # التقارير ثابتة وكبيرة: ترجع من الأصل
    for keep in (20, 5, 0):
        data["history"] = data["history"][-keep:] if keep else []
        raw = json.dumps([at, data], ensure_ascii=False, separators=(",", ":")).encode()
        text = base64.urlsafe_b64encode(zlib.compress(raw, 9)).decode()
        if len(text) <= MAX_COOKIE:
            break
    return text


def _unpack(text: str) -> tuple[float, SecurityRecord] | None:
    """الكوكي يجي من المتصفح: أي قيمة تالفة تنتهمل ويرجع الأصل."""
    try:
        engine = zlib.decompressobj()
        raw = engine.decompress(base64.urlsafe_b64decode(text), MAX_JSON)
        if engine.unconsumed_tail:
            return None
        at, data = json.loads(raw)
        return float(at), SecurityRecord.model_validate(data)
    except (ValueError, TypeError, zlib.error, RecursionError):
        return None


class VisitorStore:
    """نفس واجهة SecurityStore: الأصل بيانات العرض، وفوقه تغييرات الزائر."""

    def __init__(self):
        self.base = {rec.release_id: rec for rec in demo.build()}

    def exists(self, release_id: str) -> bool:
        return release_id in self.base

    def get(self, release_id: str) -> SecurityRecord:
        visit = _visit.get()
        if visit and release_id in visit["records"]:
            return visit["records"][release_id][1].model_copy(deep=True)
        if release_id in self.base:
            return self.base[release_id].model_copy(deep=True)
        if not re.match(r"^[A-Za-z0-9_-]{1,64}$", release_id):
            raise ValueError("رقم الإصدار غير صالح")
        return SecurityRecord(release_id=release_id)

    def all(self) -> list[SecurityRecord]:
        visit = _visit.get()
        changed = visit["records"] if visit else {}
        order = {rid: i for i, rid in enumerate(self.base)}  # الأحدث أول، مثل ملفات السيرفر
        ids = sorted(self.base, key=lambda rid: (changed[rid][0] if rid in changed else 0, order[rid]), reverse=True)
        return [self.get(rid) for rid in ids]

    def save(self, record: SecurityRecord) -> None:
        visit = _visit.get()
        if visit is None or record.release_id not in self.base:
            return
        visit["records"][record.release_id] = (time.time(), record.model_copy(deep=True))
        visit["dirty"].add(record.release_id)

    def reset(self) -> None:
        visit = _visit.get()
        if visit is not None:
            visit["records"].clear()
            visit["dirty"].clear()
            visit["reset"] = True


class VisitorStory:
    """خطوة قصة العرض للزائر الحالي (تشبه القاموس state["step"])."""

    def __getitem__(self, key: str) -> int:
        visit = _visit.get()
        return visit["step"] if visit else 0

    def __setitem__(self, key: str, value: int) -> None:
        visit = _visit.get()
        if visit is not None:
            visit["step"], visit["step_dirty"] = value, True


def _read(request: Request, store: VisitorStore) -> dict:
    step = request.cookies.get(STORY, "0")
    visit = {"step": int(step) if step in ("0", "1", "2", "3", "4") else 0, "records": {}, "dirty": set(),
             "reset": False, "step_dirty": False}
    for name, value in request.cookies.items():
        release_id = name.removeprefix(PREFIX)
        found = _unpack(value) if name.startswith(PREFIX) and release_id in store.base else None
        if found and found[1].release_id == release_id:
            found[1].reports = dict(store.base[release_id].reports)
            visit["records"][release_id] = found
    return visit


def _write(request: Request, response: Response, visit: dict) -> None:
    options = {"path": "/", "httponly": True, "samesite": "strict", "secure": request.url.scheme == "https"
               or request.headers.get("x-forwarded-proto") == "https"}
    if visit["reset"]:
        for name in request.cookies:
            if name.startswith(PREFIX) and name.removeprefix(PREFIX) not in visit["dirty"]:
                response.delete_cookie(name, path="/")
    for release_id in visit["dirty"]:
        at, rec = visit["records"][release_id]
        response.set_cookie(PREFIX + release_id, _pack(rec, at), max_age=MAX_AGE, **options)
    if visit["step_dirty"]:
        response.set_cookie(STORY, str(visit["step"]), max_age=MAX_AGE, **options)


def install(app: FastAPI) -> None:
    store = VisitorStore()
    app.state.public_demo = True
    app.state.security_service.store = store
    app.state.demo_story = VisitorStory()
    demo_session.stateless(True)

    @app.middleware("http")
    async def visitor(request: Request, call_next):
        path = request.url.path
        if not _allowed(request.method, path):
            return Response(status_code=404)
        token = _visit.set(_read(request, store))
        try:
            response = await call_next(request)
            _write(request, response, _visit.get())
        finally:
            _visit.reset(token)
        if path.startswith("/assets/") and response.status_code == 200:
            response.headers["Cache-Control"] = "public, max-age=3600"
        elif response.status_code == 200 and path.endswith((".js", ".css")) and "v" in request.query_params:
            # ملف برقم نسخة (?v=) يتغيّر رابطه مع كل تعديل، فيحفظه المتصفح و CDN. اللي يعدّل ملف لازم يرفع رقمه.
            response.headers["Cache-Control"] = ("private, max-age=31536000, immutable" if path == "/developer-data.js"
                                                 else "public, max-age=31536000, s-maxage=31536000, immutable")
        elif response.status_code == 200 and path.endswith(".png"):
            response.headers["Cache-Control"] = "public, max-age=86400, s-maxage=86400"
        return response
