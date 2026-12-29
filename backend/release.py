# يوصل المراحل الثلاث على نفس طلب الدمج: موافقة مراجع الجودة تبدأ فحص الأمن، والنتيجة ترجع لـ GitHub.
# كود عادي: ما يوافق ولا يقرر، القرار للسياسة وللمراجعين.
from __future__ import annotations

import tempfile
from pathlib import Path
from threading import Lock

from backend.developer.github import GitHubError
from backend.developer.service import CONTEXT, DeveloperService, PullRequestEvent
from backend.developer.store import record_key
from backend.qa.review import QaReview
from backend.security.service import SecurityError, SecurityService
from backend.security.store import SecurityRecord
from backend.shared.fix import SandboxUnavailable

SECURITY_CONTEXT = "yaqidh/security"


def security_state(rec: SecurityRecord) -> tuple[str, str]:
    """حالة الـcommit على GitHub ووصفها، من سجل الأمن."""
    if rec.rejected_commit == rec.commit:
        return "failure", "رفضها مراجع الأمن"
    if rec.tools_not_run:
        return "error", f"فحص الأمن ناقص، ما اشتغل: {', '.join(rec.tools_not_run)}"
    if rec.decision is None:
        return "pending", "بانتظار فحص الأمن"
    if rec.decision.result != "pass":
        return "failure", "فيه ثغرات تمنع الإطلاق"
    if rec.approved_commit == rec.commit:
        return "success", "جاهز للإطلاق"
    return "pending", "بانتظار موافقة مراجع الأمن"


def needs_fix(rec: SecurityRecord) -> bool:
    """فيه ثغرات توقف الإطلاق، وما جرّبنا لها إصلاح على هذي النسخة."""
    return bool(rec.decision and rec.decision.result != "pass") and rec.rejected_commit != rec.commit \
        and not any(f.commit == rec.commit for f in rec.fixes.values())


class ReleaseFlow:
    def __init__(self, developer: DeveloperService, qa: QaReview, security: SecurityService):
        self.developer, self.qa, self.security = developer, qa, security
        self._scanning = Lock()

    def qa_decided(self, repository: str, pull_request: int, revision: str, decision: str) -> None:
        approved = decision == "approved"
        self._status(repository, revision, "success" if approved else "failure",
                     "وافق مراجع الجودة" if approved else "أرجعها مراجع الجودة للمطوّر", CONTEXT)
        if approved:
            self.scan(repository, pull_request, revision)

    def resume(self, event: PullRequestEvent) -> None:
        """إشعار معاد لنسخة وافقت عليها الجودة وشغل أمنها ما اكتمل (انقطع، أو أداة أو Docker ما اشتغل): نكمله."""
        if self.qa.status(event.repository, event.pull_request).approved_commit == event.revision:
            self.scan(event.repository, event.pull_request, event.revision)

    def scan(self, repository: str, pull_request: int, revision: str) -> None:
        key = record_key(repository, pull_request)
        with self._scanning:
            done = self.security.get(key)
            scanned = done.scanned_commit == revision and not done.tools_not_run
            if scanned and not needs_fix(done):
                return
            if not scanned:
                self._status(repository, revision, "pending", "جاري فحص الأمن", SECURITY_CONTEXT)
            try:
                with tempfile.TemporaryDirectory(prefix="yaqidh-sec-") as tmp:
                    self.developer.github.fetch_source(repository, revision, Path(tmp))
                    if not scanned:
                        self.security.scan(key, revision, Path(tmp), title=self.developer.store.get(key).title)
                        scanned = True
                        self.security_changed(key)
                    if needs_fix(self.security.get(key)):
                        self._propose_fix(key, Path(tmp))
            except (GitHubError, OSError):
                if not scanned:
                    self._status(repository, revision, "error", "تعذّر إكمال فحص الأمن", SECURITY_CONTEXT)

    def _propose_fix(self, key: str, project: Path) -> None:
        """يقترح إصلاح للثغرات الموقِفة ويجرّبه في النسخة المعزولة. التطبيق يبقى بيد المطوّر."""
        try:
            _, proposal = self.security.propose_fix(key, project)
        except (SecurityError, SandboxUnavailable) as e:
            self.security.fix_not_available(key, str(e))
        except Exception as e:  # noqa: BLE001 - نسجّل نوع الخطأ بس، الرسالة ممكن تحمل أسرار
            self.security.fix_not_available(key, f"خطأ في تجربة الإصلاح ({type(e).__name__})")
        else:
            if proposal.proven:
                self.security_changed(key)

    def security_changed(self, release_id: str) -> None:
        """نتيجة أو قرار جديد من الأمن: نحدّث حالة الـcommit والتعليق. الطلبات اللي مو من GitHub نتجاوزها."""
        rec, dev = self.security.get(release_id), self.developer.store.get(release_id)
        if not dev.repository or dev.revision != rec.commit:
            return
        self._status(dev.repository, rec.commit, *security_state(rec), SECURITY_CONTEXT)
        self.developer.refresh_comment(dev.repository, dev.pull_request)

    def _status(self, repository: str, revision: str, state: str, text: str, context: str) -> None:
        try:
            self.developer.github.set_status(repository, revision, state, text, context)
        except GitHubError:
            pass  # النتيجة محفوظة عندنا، وحالة GitHub ما تغيّر أي قرار
