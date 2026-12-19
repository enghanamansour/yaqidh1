# إصلاح ثغرات الأمن: ترقية المكتبات وإصلاح SQL injection.
from backend.security.fix.code import CodeProposer, openai_compatible, redact
from backend.security.fix.libraries import LibraryProposer
from backend.security.fix.prove import Before, make_prove

__all__ = ["Before", "CodeProposer", "LibraryProposer", "make_prove", "openai_compatible", "redact"]
