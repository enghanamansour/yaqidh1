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
from backend.security.service import SecurityService
from backend.security.store import SecurityRecord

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
        """إشعار معاد لنسخة وافقت عليها الجودة وفحص أمنها ما اكتمل (انقطع، أو أداة ما اشتغلت): نفحصها من جديد."""
        if self.qa.status(event.repository, event.pull_request).approved_commit == event.revision:
            self.scan(event.repository, event.pull_request, event.revision)

    def scan(self, repository: str, pull_request: int, revision: str) -> None:
        key = record_key(repository, pull_request)
        with self._scanning:
            done = self.security.get(key)
            if done.scanned_commit == revision and not done.tools_not_run:
                return
            self._status(repository, revision, "pending", "جاري فحص الأمن", SECURITY_CONTEXT)
            try:
                with tempfile.TemporaryDirectory(prefix="yaqidh-sec-") as tmp:
                    self.developer.github.fetch_source(repository, revision, Path(tmp))
                    self.security.scan(key, revision, Path(tmp), title=self.developer.store.get(key).title)
            except (GitHubError, OSError):
                self._status(repository, revision, "error", "تعذّر إكمال فحص الأمن", SECURITY_CONTEXT)
                return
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
