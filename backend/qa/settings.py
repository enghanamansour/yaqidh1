# إعدادات مرحلة الجودة: نفس طريقة الإعدادات المشتركة (متغيرات البيئة أو ملف .env)، في ملف خاص بـ QA عشان ما نلمس الملف المشترك.
# QA_APP_MODULE فاضي = مرحلة الجودة غير موصولة، والنظام يشتغل مثل قبل ("فحص الجودة غير موصول").
# تنبيه: الفحص يشغّل كود طلب الدمج على هذا الجهاز. فعّليه للعرض التجريبي أو لمستودع تثقين فيه فقط.
from __future__ import annotations

import os
import re
from dataclasses import dataclass
from pathlib import Path

from backend.shared.settings.settings import read_env_file

_MODULE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$")


@dataclass(frozen=True)
class QaSettings:
    app_module: str = ""  # التطبيق اللي ينفحص، يتشغّل بـ python -m. مثل demo_app.app
    startup_timeout: float = 30  # كم ثانية ننتظر التطبيق يشتغل


def load_qa_settings(env_file: Path | None = Path(".env"), environ: dict[str, str] | None = None) -> QaSettings:
    env = {**(read_env_file(env_file) if env_file else {}), **(os.environ if environ is None else environ)}
    module = (env.get("QA_APP_MODULE") or "").strip()
    if module and not _MODULE.match(module):
        raise ValueError("QA_APP_MODULE لازم يكون اسم وحدة بايثون، مثل demo_app.app")
    timeout = float(env.get("QA_STARTUP_TIMEOUT") or QaSettings.startup_timeout)
    if not 1 <= timeout <= 300:
        raise ValueError("QA_STARTUP_TIMEOUT لازم يكون بين 1 و300 ثانية")
    return QaSettings(app_module=module, startup_timeout=timeout)
