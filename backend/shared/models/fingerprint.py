# البصمة: رقم ثابت يعرّف الثغرة، عشان نعرف نفس الثغرة بعد الإصلاح.
from __future__ import annotations

import hashlib


def normalize_snippet(snippet: str) -> str:
    """نوحّد المسافات، فإعادة تنسيق الكود ما تغيّر البصمة."""
    return " ".join(snippet.split())


def fingerprint(tool: str, rule: str, file: str, snippet: str) -> str:
    """بصمة من هوية الثغرة (الأداة والقاعدة والملف والكود)، بدون رقم السطر.

    رقم السطر ما ندخله لأنه يتحرك لو تغيّر الكود فوقه، ونفقد تتبّع نفس الثغرة.
    """
    key = "\x1f".join([tool, rule, file, normalize_snippet(snippet)])
    return "F-" + hashlib.sha256(key.encode("utf-8")).hexdigest()[:10]
