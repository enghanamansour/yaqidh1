# إعدادات مرحلة الجودة: نفس طريقة الإعدادات المشتركة (متغيرات البيئة أو ملف .env)، في ملف خاص بـ QA عشان ما نلمس الملف المشترك.
# QA_APP_MODULE فاضي = مرحلة الجودة غير موصولة، والنظام يشتغل مثل قبل ("فحص الجودة غير موصول").
# تنبيه: الفحص يشغّل كود طلب الدمج على هذا الجهاز. فعّليه للعرض التجريبي أو لمستودع تثقين فيه فقط.
# QA_HEAL_MODE=rules (الافتراضي) ما يرسل شي لأي نموذج. llm يفعّل اختيار البديل بنموذج تحددينه (محلي أو خارجي).
from __future__ import annotations

import os
import re
from dataclasses import dataclass, field
from pathlib import Path
from urllib.parse import urlsplit

from backend.shared.settings.settings import read_env_file

_MODULE = re.compile(r"^[A-Za-z_][A-Za-z0-9_]*(\.[A-Za-z_][A-Za-z0-9_]*)*$")
_LOCAL = {"localhost", "127.0.0.1", "::1"}


@dataclass(frozen=True)
class QaSettings:
    app_module: str = ""  # التطبيق اللي ينفحص، يتشغّل بـ python -m. مثل demo_app.app
    startup_timeout: float = 30  # كم ثانية ننتظر التطبيق يشتغل
    heal_mode: str = "rules"  # rules أو llm
    llm_base_url: str = ""  # رابط بصيغة OpenAI، مثل http://localhost:11434/v1 لنموذج محلي
    llm_model: str = ""
    llm_api_key: str = field(default="", repr=False)  # اختياري للنموذج المحلي


def load_qa_settings(env_file: Path | None = Path(".env"), environ: dict[str, str] | None = None) -> QaSettings:
    env = {**(read_env_file(env_file) if env_file else {}), **(os.environ if environ is None else environ)}
    get = lambda key: (env.get(key) or "").strip()  # noqa: E731
    module = get("QA_APP_MODULE")
    if module and not _MODULE.match(module):
        raise ValueError("QA_APP_MODULE لازم يكون اسم وحدة بايثون، مثل demo_app.app")
    timeout = float(get("QA_STARTUP_TIMEOUT") or QaSettings.startup_timeout)
    if not 1 <= timeout <= 300:
        raise ValueError("QA_STARTUP_TIMEOUT لازم يكون بين 1 و300 ثانية")
    mode = get("QA_HEAL_MODE") or "rules"
    if mode not in ("rules", "llm"):
        raise ValueError("QA_HEAL_MODE لازم يكون rules أو llm")
    url, model = get("QA_LLM_BASE_URL"), get("QA_LLM_MODEL")
    if mode == "llm":
        if not url or not model:
            raise ValueError("QA_HEAL_MODE=llm يحتاج QA_LLM_BASE_URL وQA_LLM_MODEL")
        parts = urlsplit(url)
        # The key never travels in clear text: plain http only to a model on this machine.
        # المفتاح ما ينرسل مكشوف: http بس لنموذج على نفس الجهاز، وغيره لازم https.
        if parts.scheme != "https" and not (parts.scheme == "http" and parts.hostname in _LOCAL):
            raise ValueError("QA_LLM_BASE_URL لازم يكون https، أو http لنموذج على نفس الجهاز")
    return QaSettings(app_module=module, startup_timeout=timeout, heal_mode=mode, llm_base_url=url, llm_model=model,
                      llm_api_key=get("QA_LLM_API_KEY"))
