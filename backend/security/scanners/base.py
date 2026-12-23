# أخطاء الأدوات: لو أداة ما اشتغلت نقول اسمها بوضوح، ولا نعتبر النتيجة "نظيفة" أبداً.
from __future__ import annotations


class ToolError(Exception):
    """أداة ما اشتغلت أو ما قدرنا نقرأ نتيجتها. ما تتحول أبداً إلى "ما فيه ثغرات"."""

    def __init__(self, tool: str, reason: str):
        self.tool = tool
        self.reason = reason
        super().__init__(f"{tool} ما اشتغل: {reason}")
