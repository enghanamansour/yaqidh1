# محرك الإصلاح: يجرب التعديل في نسخة معزولة مؤقتة ويثبت إنه اشتغل.
# المسؤولة: صاحبة مرحلة الأمن. المراحل الثلاث تستخدمه.
from backend.shared.fix.engine import BadProposal, CannotPropose, Proposer, propose_and_prove
from backend.shared.fix.sandbox import Sandbox, SandboxError, SandboxUnavailable, apply_diff

__all__ = ["BadProposal", "CannotPropose", "Proposer", "Sandbox", "SandboxError", "SandboxUnavailable", "apply_diff",
           "propose_and_prove"]
