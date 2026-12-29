# الإعدادات: نقرأ المفاتيح والخيارات من متغيرات البيئة أو من ملف .env. ما نطبع أي قيمة أبداً.
from __future__ import annotations

import os
from dataclasses import dataclass, field
from pathlib import Path


def read_env_file(path: Path) -> dict[str, str]:
    """يقرأ سطور KEY=VALUE. القيم الفاضية تُتجاهل، ومتغيرات البيئة الحقيقية تغلب."""
    values: dict[str, str] = {}
    try:
        text = Path(path).read_text(encoding="utf-8")
    except OSError:
        return values
    for line in text.splitlines():
        line = line.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, _, value = line.partition("=")
        value = value.strip().strip('"').strip("'")
        if value:
            values[key.strip()] = value
    return values


@dataclass(frozen=True)
class Settings:
    llm_api_key: str = field(default="", repr=False)
    llm_model: str = ""
    llm_base_url: str = "https://api.groq.com/openai/v1"
    api_token: str = field(default="", repr=False)
    github_token: str = field(default="", repr=False)
    github_webhook_secret: str = field(default="", repr=False)
    github_api_url: str = "https://api.github.com"
    dashboard_url: str = "http://127.0.0.1:8766"  # الرابط اللي ينحط في تعليق الـPR
    semgrep_rules_dir: str = ""
    sandbox_image: str = "yaqidh-sandbox"
    policy_path: str = "config/policy.yaml"
    max_fix_attempts: int = 3
    users: str = field(default="", repr=False)  # اسم:دور:توكن,...
    github_users: str = ""  # حساب GitHub:حساب يقظ,... عشان المطوّر يشوف طلباته
    data_dir: str = "data"


def load_settings(env_file: Path | None = Path(".env"), environ: dict[str, str] | None = None) -> Settings:
    env = {**(read_env_file(env_file) if env_file else {}), **(os.environ if environ is None else environ)}

    def get(name: str, default: str = "") -> str:
        return env.get(name) or default

    return Settings(
        llm_api_key=get("LLM_API_KEY"), llm_model=get("LLM_MODEL"),
        llm_base_url=get("LLM_BASE_URL", Settings.llm_base_url),
        api_token=get("API_TOKEN"), github_token=get("GITHUB_TOKEN"),
        github_webhook_secret=get("GITHUB_WEBHOOK_SECRET"),
        github_api_url=get("GITHUB_API_URL", Settings.github_api_url),
        dashboard_url=get("DASHBOARD_URL", Settings.dashboard_url),
        semgrep_rules_dir=get("SEMGREP_RULES_DIR"),
        sandbox_image=get("SANDBOX_IMAGE", Settings.sandbox_image),
        policy_path=get("POLICY_PATH", Settings.policy_path),
        max_fix_attempts=int(get("MAX_FIX_ATTEMPTS", str(Settings.max_fix_attempts))),
        users=get("YAQIDH_USERS"), github_users=get("GITHUB_USERS"), data_dir=get("DATA_DIR", Settings.data_dir),
    )
