# اختيار البديل بالنموذج (اختياري، مطفي افتراضياً): لما يكون للعنصر المكسور أكثر من اسم بديل في الصفحة.
# النموذج يختار من البدائل اللي لقيناها بس، ونفس الإثبات المزدوج وموافقة المراجع يحكمون على اختياره.
# اللي ينرسل: وصف المتطلب، والمحدِّد القديم، والنص اللي يدور عليه الفحص (كلها من ملف الفحوصات)، وأسماء البدائل.
# ما ينرسل أي كود من المشروع ولا محتوى من الصفحة.
from __future__ import annotations

import json
from collections.abc import Callable
from typing import TYPE_CHECKING

from backend.security.fix import openai_compatible

if TYPE_CHECKING:
    from backend.qa.settings import QaSettings

# (system, user) -> reply, same shape as backend.security.fix.openai_compatible.
# نفس شكل دالة النموذج المشتركة (openai_compatible).
Complete = Callable[[str, str], str]
# (requirement, old selector, expected content, candidates) -> one candidate or None.
Choose = Callable[[str, str, str, list[str]], "str | None"]

SYSTEM = (
    "You fix a broken UI test. An element the test relies on was renamed. Pick which candidate attribute value "
    "is the same element, from the requirement, the old selector and the text the element shows. "
    "Reply with exactly one candidate value and nothing else, or NONE if you are not sure."
)


def chooser(settings: QaSettings) -> Choose | None:
    """None في الوضع الافتراضي (rules): ما فيه أي اتصال بنموذج."""
    if settings.heal_mode != "llm":
        return None
    return llm_chooser(openai_compatible(settings.llm_base_url, settings.llm_api_key or "none", settings.llm_model,
                                         timeout=30))


def llm_chooser(complete: Complete) -> Choose:
    def choose(requirement: str, selector: str, content: str, candidates: list[str]) -> str | None:
        user = json.dumps({"requirement": requirement, "old_selector": selector, "element_shows": content,
                           "candidates": candidates}, ensure_ascii=False)
        value = complete(SYSTEM, user).strip().strip("`'\" ")
        return value if value in candidates else None

    return choose
