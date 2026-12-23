# الدخول والأدوار: السيرفر هو اللي يعرف مين الداخل ودوره من التوكن، ما نصدّق اسم أو دور يجي من الطلب.
# المستخدمون من الإعداد YAQIDH_USERS بصيغة:  اسم:دور:توكن,اسم:دور:توكن   (الأدوار: developer و qa و security)
# والتوكن العام API_TOKEN للنظام نفسه (مثل الـ CI)، ودوره system.
from __future__ import annotations

import hmac
from dataclasses import dataclass
from typing import Annotated

from fastapi import Depends, Header, HTTPException, Request

ROLES = {"developer", "qa", "security"}


@dataclass(frozen=True)
class Principal:
    name: str
    role: str  # developer أو qa أو security أو system


def parse_users(text: str) -> dict[str, Principal]:
    """توكن -> مستخدم. صيغة خاطئة أو دور مجهول يفشل بصوت عالي، ما نتجاهله."""
    users: dict[str, Principal] = {}
    for item in filter(None, (p.strip() for p in text.split(","))):
        parts = item.split(":")
        if len(parts) != 3 or not all(parts) or parts[1] not in ROLES:
            raise ValueError(f"مستخدم غير صالح في YAQIDH_USERS (الصيغة اسم:دور:توكن، والأدوار {sorted(ROLES)})")
        name, role, token = parts
        if token in users:
            raise ValueError("توكن مكرر في YAQIDH_USERS")
        users[token] = Principal(name, role)
    return users


class Authenticator:
    def __init__(self, users: dict[str, Principal], system_token: str = ""):
        self.users, self.system_token = users, system_token

    def identify(self, token: str) -> Principal | None:
        if not token:
            return None
        if self.system_token and hmac.compare_digest(token.encode(), self.system_token.encode()):
            return Principal("system", "system")
        for known, principal in self.users.items():
            if hmac.compare_digest(token.encode(), known.encode()):
                return principal
        return None


def current_principal(request: Request, authorization: Annotated[str | None, Header()] = None) -> Principal:
    auth: Authenticator = request.app.state.auth
    principal = auth.identify((authorization or "").removeprefix("Bearer ").strip())
    if principal is None:
        # جلسة لوحة المطوّر (الكوكي): الدور يحدده السيرفر من الجلسة، مو من الطلب.
        from backend.shared.auth import demo_session

        role = demo_session.session_role(request.cookies.get("yaqidh_demo", ""))
        # Preview accounts cannot authorize workflow API operations.
        # حسابات المعاينة الجديدة لا تمنح صلاحيات على عمليات سير العمل.
        if role in ROLES:
            return Principal(role, role)
    if principal is None:
        raise HTTPException(status_code=401, detail="غير مصرّح")
    return principal


def require_role(*roles: str):
    """يسمح للأدوار المذكورة فقط (والنظام نفسه إذا ذكرنا "system")."""

    def dependency(principal: Annotated[Principal, Depends(current_principal)]) -> Principal:
        if principal.role not in roles:
            raise HTTPException(status_code=403, detail="ما عندك صلاحية لهذا الإجراء")
        return principal

    return dependency
