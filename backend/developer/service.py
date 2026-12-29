# خدمة مرحلة المطوّر: تستقبل طلب الدمج، تشغّل المراجعة، تعلّق على الـPR، وتترك التطبيق للمطوّر.
# الكود هنا عادي: ما يقرر شي بنفسه، القرار للفاحص والمطوّر.
from __future__ import annotations

from collections.abc import Callable
from copy import deepcopy
from threading import RLock
import re
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from backend.security.store import SecurityStore
from backend.shared.fix.engine import Proposer

from . import Submission
from .comment import render_comment
from .github import GitHub, GitHubError, check_branch, check_repo
from .routes import DeveloperReport, DeveloperStatus, QaChecks, review_submission
from .store import DeveloperRecord, DeveloperStore, record_key

ACTIONS = {"opened", "synchronize", "reopened"}  # أحداث الـPR اللي تبدأ مراجعة (synchronize = commit جديد)
CONTEXT = "yaqidh/developer"
_SHA = re.compile(r"^[0-9a-f]{7,64}$")


class DeveloperError(Exception):
    """طلب غير صالح في الحالة الحالية. يتحول لرد واضح للمستخدم."""


@dataclass(frozen=True)
class PullRequestEvent:
    repository: str
    pull_request: int
    revision: str
    branch: str
    same_repo: bool
    author: str = ""
    title: str = ""


def parse_pull_request_event(payload: dict) -> PullRequestEvent | None:
    """يقرأ إشعار pull_request من GitHub. يرجّع None لو الحدث ما يهمنا أو شكله غير سليم."""
    try:
        if payload.get("action") not in ACTIONS:
            return None
        pr, repo = payload["pull_request"], payload["repository"]["full_name"]
        head = pr["head"]
        event = PullRequestEvent(
            repository=check_repo(repo), pull_request=int(payload["number"]), revision=str(head["sha"]).lower(),
            branch=check_branch(head["ref"]), same_repo=(head.get("repo") or {}).get("full_name") == repo,
            author=str((pr.get("user") or {}).get("login") or "")[:100], title=str(pr.get("title") or "")[:200])
    except (KeyError, TypeError, ValueError, GitHubError):
        return None
    return event if _SHA.match(event.revision) and event.pull_request > 0 else None


_STATE = {  # حالة التقرير -> (حالة الـcommit على GitHub، وصف قصير)
    "running": ("pending", "جاري الفحص"),
    "qa_not_connected": ("pending", "فحص الجودة غير موصول"),
    "ready_for_qa_review": ("pending", "بانتظار مراجعة الجودة البشرية"),
    "needs_fix": ("failure", "فيه مشاكل تحتاج إصلاح"),
    "fix_ready_for_developer": ("failure", "فيه إصلاح مقترح بانتظار المطوّر"),
    "check_error": ("error", "تعذّر إكمال الفحص"),
    "error": ("error", "حدث خطأ"),
}

class DeveloperService:
    def __init__(self, store: DeveloperStore, github: GitHub, *, qa: QaChecks | None, fixer: Proposer, dashboard_url: str,
                 owner_of: Callable[[str], int | None] = lambda _author: None, security: SecurityStore | None = None):
        self.store, self.github, self.qa, self.fixer, self.dashboard_url = store, github, qa, fixer, dashboard_url
        self.owner_of, self.security = owner_of, security  # حساب صاحب الطلب، ونتائج الأمن لنص التعليق

        # Serialize updates per PR in this server process, without blocking unrelated scans.
        # ننظم التحديثات للطلب نفسه داخل عملية الخادم دون قفل كل المراجعات.
        self._locks = [RLock() for _ in range(64)]

    def review(self, event: PullRequestEvent) -> None:
        with self._locks[hash((event.repository, event.pull_request)) % len(self._locks)]:
            self._review(event)

    def _review(self, event: PullRequestEvent) -> None:
        """تشغّل المراجعة لهذا الـcommit. نستدعيها بعد ما نرد على GitHub (في الخلفية)."""
        key = record_key(event.repository, event.pull_request)
        rec = self.store.get(key)
        if rec.owner_id is None and event.author and (owner := self.owner_of(event.author)) is not None:
            rec.owner_id = owner
            if rec.revision:
                self.store.save(rec)
        if rec.revision == event.revision and rec.status not in ("", "error", "qa_not_connected"):
            return  # نفس الـcommit انراجع (GitHub يعيد الإرسال أحياناً)
        # Do not let delayed webhooks replace a newer PR or promote unverified revisions.
        # لا نستبدل تقريرًا أحدث بإشعار قديم ولا نعتمد نسخة تعذر التحقق منها.
        head_error = False
        if self.qa is not None:
            try:
                if self.github.head_sha(event.repository, event.pull_request) != event.revision:
                    return
            except GitHubError:
                head_error = True
        rec.repository, rec.pull_request = event.repository, event.pull_request
        rec.start(event.revision, event.branch, event.same_repo)
        rec.title = event.title or rec.title
        rec.log("review_started", detail=event.revision[:8])
        self.store.save(rec)
        self._status(rec)

        if head_error:
            self._fail(rec, "تعذر التحقق من نسخة طلب الدمج")
            return
        if self.qa is None:
            rec.status = "qa_not_connected"
            rec.log("qa_not_connected", detail="لا يوجد مكوّن فحص جودة موصول")
            if self._save_if_current(rec):
                self._notify(rec)
            return
        try:
            with tempfile.TemporaryDirectory(prefix="yaqidh-dev-") as tmp:
                self.github.fetch_source(event.repository, event.revision, Path(tmp))
                report = review_submission(Submission(event.repository, event.revision, event.pull_request),
                                           self.qa, deepcopy(self.fixer), Path(tmp))
        except GitHubError as e:
            self._fail(rec, str(e))
            return
        except Exception as e:  # noqa: BLE001 - مكوّن الجودة قد يفشل بأي شكل: نسجّل نوع الخطأ فقط (الرسالة قد تحمل أسرار)
            self._fail(rec, f"خطأ في الفحص ({type(e).__name__})")
            return
        # A push during a slow check invalidates the result before any handoff.
        # إذا تغير الطلب أثناء الفحص نمنع تسليم النتيجة القديمة للجودة.
        try:
            if self.github.head_sha(event.repository, event.pull_request) != event.revision:
                self._fail(rec, "تغيّرت النسخة أثناء الفحص")
                return
        except GitHubError:
            self._fail(rec, "تعذر تأكيد النسخة بعد الفحص")
            return
        self._apply_report(rec, report)

    def _fail(self, rec: DeveloperRecord, detail: str) -> None:
        rec.status = "error"
        rec.details = [detail]
        rec.log("error", detail=detail)
        if self._save_if_current(rec):
            self._status(rec)

    def _apply_report(self, rec: DeveloperRecord, report: DeveloperReport) -> None:
        rec.status = report.status.value
        # Keep diagnostic text and only the proven patch, never failed drafts.
        # نحفظ تفاصيل الفحص والتعديل الناجح فقط دون مسودات التجارب.
        rec.details = list(report.original_check.details)
        if report.status is DeveloperStatus.NEEDS_FIX:
            rec.details.append("لم ينجح أي اقتراح في الفحص المعزول." if report.fix_attempts
                               else "لم يتوفر تعديل مناسب للتجربة. راجع المشكلة يدويًا.")
        rec.findings = list(report.original_check.findings)
        rec.fix = report.proposal if report.status is DeveloperStatus.FIX_READY_FOR_DEVELOPER else None
        rec.fix_attempts = report.fix_attempts
        rec.verification = report.verification.status.value if report.verification else ""
        rec.log("review_done", detail=rec.status)
        if report.status is DeveloperStatus.READY_FOR_QA_REVIEW:
            rec.log("qa_ready", detail=rec.revision)
        if self._save_if_current(rec):
            self._notify(rec)

    def _save_if_current(self, rec: DeveloperRecord) -> bool:
        """نحفظ فقط لو الـPR ما تحرّك لـcommit أحدث أثناء الفحص (وإلا نتيجتنا قديمة)."""
        current = self.store.get(record_key(rec.repository, rec.pull_request))
        if current.revision != rec.revision:
            return False
        rec.comment_id = current.comment_id or rec.comment_id
        self.store.save(rec)
        return True

    # --- GitHub (تعليق وحالة) ---

    def _status(self, rec: DeveloperRecord) -> None:
        state, text = _STATE.get(rec.status, ("error", "حالة غير معروفة"))
        try:
            self.github.set_status(rec.repository, rec.revision, state, text, CONTEXT)
        except GitHubError as e:
            rec.log("github_error", detail=f"حالة الـcommit: {e}")
            self.store.save(rec)

    def refresh_comment(self, repository: str, pull_request: int) -> None:
        with self._locks[hash((repository, pull_request)) % len(self._locks)]:
            self._comment(self.store.get(record_key(repository, pull_request)))

    def _notify(self, rec: DeveloperRecord) -> None:
        self._status(rec)
        self._comment(rec)

    def _comment(self, rec: DeveloperRecord) -> None:
        body = render_comment(rec, self.dashboard_url, self.security.get(rec.release_id) if self.security else None)
        try:
            rec.comment_id = self.github.post_comment(rec.repository, rec.pull_request, body, rec.comment_id)
        except GitHubError as e:
            rec.log("github_error", detail=f"التعليق: {e}")
        self.store.save(rec)

    # --- قرار المطوّر على الإصلاح ---

    # Record intent against the displayed SHA only. A new webhook starts a new review.
    # نسجل القرار على النسخة المعروضة فقط وننتظر رفع المطوّر نسخة جديدة لفحصها.
    def decide(self, repository: str, pull_request: int, decision: Literal["approved", "rejected"],
               by: str, revision: str, *, actor_id=None) -> DeveloperRecord:
        with self._locks[hash((repository, pull_request)) % len(self._locks)]:
            rec = self.store.get(record_key(check_repo(repository), pull_request))
            # Recheck ownership inside the same lock as the revision decision.
            # نتحقق من ملكية الطلب داخل قفل تسجيل القرار نفسه.
            if rec.owner_id != actor_id:
                raise DeveloperError("التقرير غير متاح")
            if revision != rec.revision or not revision:
                raise DeveloperError("تغيّرت النسخة، حدّث التقرير")
            if (rec.status != "fix_ready_for_developer" or not rec.fix or not rec.fix.proven
                    or rec.fix.commit != revision or rec.verification != "passed" or rec.decision):
                raise DeveloperError("لا يوجد اقتراح مجرّب بانتظار قرارك")
            # A decision cannot be attached to an outdated branch.
            # لا يُسجّل القرار إذا تغيّرت نسخة الطلب منذ فتح التقرير.
            try:
                if self.github.head_sha(repository, pull_request) != revision:
                    raise DeveloperError("تغيّر طلب الدمج، حدّث التقرير")
            except GitHubError as error:
                raise DeveloperError("تعذر التحقق من النسخة") from error
            rec.decision = decision
            rec.decided_by = re.sub(r"[\r\n]+", " ", by)[:80]
            rec.decided_by_id = actor_id
            rec.log("fix_decision", actor_id=actor_id, by=rec.decided_by, detail=decision)
            self.store.save(rec)
            self._notify(rec)
            return rec
