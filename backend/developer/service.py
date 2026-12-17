# خدمة مرحلة المطوّر: تستقبل طلب الدمج، تشغّل المراجعة، تعلّق على الـPR، وترفع الإصلاح بعد موافقة المطوّر.
# الكود هنا عادي: ما يقرر شي بنفسه، القرار للفاحص والمطوّر.
from __future__ import annotations

import re
import tempfile
from dataclasses import dataclass
from pathlib import Path
from typing import Literal

from backend.shared.fix.engine import Proposer

from . import Submission
from .github import GitHub, GitHubError, check_branch, check_repo
from .routes import DeveloperReport, DeveloperStatus, QaChecks, review_submission
from .store import DeveloperRecord, DeveloperStore, record_key

ACTIONS = {"opened", "synchronize", "reopened"}  # أحداث الـPR اللي تبدأ مراجعة (synchronize = commit جديد)
CONTEXT = "yaqidh/developer"
_SHA = re.compile(r"^[0-9a-f]{7,64}$")
MARK = "<!-- yaqidh:developer -->"


class DeveloperError(Exception):
    """طلب غير صالح في الحالة الحالية. يتحول لرد واضح للمستخدم."""


@dataclass(frozen=True)
class PullRequestEvent:
    repository: str
    pull_request: int
    revision: str
    branch: str
    same_repo: bool


def parse_pull_request_event(payload: dict) -> PullRequestEvent | None:
    """يقرأ إشعار pull_request من GitHub. يرجّع None لو الحدث ما يهمنا أو شكله غير سليم."""
    try:
        if payload.get("action") not in ACTIONS:
            return None
        pr, repo = payload["pull_request"], payload["repository"]["full_name"]
        head = pr["head"]
        event = PullRequestEvent(
            repository=check_repo(repo), pull_request=int(payload["number"]), revision=str(head["sha"]).lower(),
            branch=check_branch(head["ref"]), same_repo=(head.get("repo") or {}).get("full_name") == repo)
    except (KeyError, TypeError, ValueError, GitHubError):
        return None
    return event if _SHA.match(event.revision) and event.pull_request > 0 else None


_STATE = {  # حالة التقرير -> (حالة الـcommit على GitHub، وصف قصير)
    "running": ("pending", "جاري الفحص"),
    "qa_not_connected": ("pending", "فحص الجودة غير موصول"),
    "ready_for_qa_review": ("success", "جاهز لمراجعة الجودة البشرية"),
    "needs_fix": ("failure", "فيه مشاكل تحتاج إصلاح"),
    "fix_ready_for_developer": ("failure", "فيه إصلاح مقترح بانتظار المطوّر"),
    "check_error": ("error", "تعذّر إكمال الفحص"),
    "error": ("error", "حدث خطأ"),
}
_LABEL = {
    "running": "جاري الفحص", "qa_not_connected": "فحص الجودة غير موصول", "ready_for_qa_review": "جاهز لمراجعة الجودة البشرية",
    "needs_fix": "يحتاج إصلاحًا", "fix_ready_for_developer": "اقتراح جاهز لمراجعة المطوّر",
    "check_error": "تعذّر إكمال الفحص", "error": "حدث خطأ",
}


def short_comment(rec: DeveloperRecord, dashboard_url: str) -> str:
    """تعليق قصير على الـPR: الحالة وعدد المشاكل ورابط للتفاصيل. ما فيه كود ولا تفاصيل المشاكل."""
    lines = [MARK, "### يقظ: مرحلة المطوّر", f"- النسخة: `{rec.revision[:8]}`", f"- الحالة: {_LABEL.get(rec.status, rec.status)}"]
    if rec.findings:
        lines.append(f"- عدد المشاكل: {len(rec.findings)}")
    if rec.fix and rec.fix.proven:
        lines.append("- فيه إصلاح مقترح اجتاز الفحص المعزول، ينتظر قرار المطوّر")
    if rec.decision == "approved" and rec.applied_commit:
        lines.append(f"- وافق المطوّر ورُفع الإصلاح في commit `{rec.applied_commit[:8]}`")
    elif rec.decision == "rejected":
        lines.append("- رفض المطوّر الإصلاح المقترح")
    lines.append(f"\n[التفاصيل الكاملة في لوحة المطوّر]({dashboard_url.rstrip('/')}/)")
    return "\n".join(lines)


class DeveloperService:
    def __init__(self, store: DeveloperStore, github: GitHub, *, qa: QaChecks | None, fixer: Proposer, dashboard_url: str):
        self.store, self.github, self.qa, self.fixer, self.dashboard_url = store, github, qa, fixer, dashboard_url

    # --- المراجعة ---

    def review(self, event: PullRequestEvent) -> None:
        """تشغّل المراجعة لهذا الـcommit. نستدعيها بعد ما نرد على GitHub (في الخلفية)."""
        key = record_key(event.repository, event.pull_request)
        rec = self.store.get(key)
        if rec.revision == event.revision and rec.status not in ("", "error", "qa_not_connected"):
            return  # نفس الـcommit انراجع (GitHub يعيد الإرسال أحياناً)
        rec.repository, rec.pull_request = event.repository, event.pull_request
        rec.start(event.revision, event.branch, event.same_repo)
        rec.log("review_started", detail=event.revision[:8])
        self.store.save(rec)
        self._status(rec)

        if self.qa is None:
            rec.status = "qa_not_connected"
            rec.log("qa_not_connected", detail="لا يوجد مكوّن فحص جودة موصول")
            self._save_if_current(rec)
            return
        try:
            with tempfile.TemporaryDirectory(prefix="yaqidh-dev-") as tmp:
                self.github.fetch_source(event.repository, event.revision, Path(tmp))
                report = review_submission(Submission(event.repository, event.revision, event.pull_request),
                                           self.qa, self.fixer, Path(tmp))
        except GitHubError as e:
            self._fail(rec, str(e))
            return
        except Exception as e:  # noqa: BLE001 - مكوّن الجودة قد يفشل بأي شكل: نسجّل نوع الخطأ فقط (الرسالة قد تحمل أسرار)
            self._fail(rec, f"خطأ في الفحص ({type(e).__name__})")
            return
        self._apply_report(rec, report)

    def _fail(self, rec: DeveloperRecord, detail: str) -> None:
        rec.status = "error"
        rec.log("error", detail=detail)
        if self._save_if_current(rec):
            self._status(rec)

    def _apply_report(self, rec: DeveloperRecord, report: DeveloperReport) -> None:
        rec.status = report.status.value
        rec.findings = list(report.original_check.findings)
        rec.fix = report.proposal if report.status is DeveloperStatus.FIX_READY_FOR_DEVELOPER else None
        rec.fix_attempts = report.fix_attempts
        rec.verification = report.verification.status.value if report.verification else ""
        rec.log("review_done", detail=rec.status)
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

    def _notify(self, rec: DeveloperRecord) -> None:
        self._status(rec)
        try:
            rec.comment_id = self.github.post_comment(rec.repository, rec.pull_request,
                                                      short_comment(rec, self.dashboard_url), rec.comment_id)
        except GitHubError as e:
            rec.log("github_error", detail=f"التعليق: {e}")
        self.store.save(rec)

    # --- قرار المطوّر على الإصلاح ---

    def decide(self, repository: str, pull_request: int, decision: Literal["approved", "rejected"], by: str) -> DeveloperRecord:
        rec = self.store.get(record_key(check_repo(repository), pull_request))
        if not rec.revision:
            raise DeveloperError("ما فيه تقرير لهذا الطلب")
        fix = rec.fix
        if fix is None or not fix.proven or fix.commit != rec.revision:
            raise DeveloperError("ما فيه إصلاح ثابت لهذا الـcommit")
        if rec.decision:
            raise DeveloperError("المطوّر قرر على هذا الإصلاح من قبل")
        by = re.sub(r"[\r\n]+", " ", by)[:80]
        if decision == "approved":
            if not rec.same_repo:
                raise DeveloperError("الطلب من fork: ما نقدر نرفع إصلاح على فرعه")
            try:
                # الإصلاح انثبت على commit معيّن: لو الفرع تحرّك ما نرفع (الإثبات ما يغطي الكود الجديد).
                if self.github.head_sha(rec.repository, rec.branch) != rec.revision:
                    raise DeveloperError("الكود تغيّر بعد الإثبات: انتظر فحص النسخة الجديدة")
                rec.applied_commit = self.github.push_fix(
                    rec.repository, rec.branch, rec.revision, fix.diff,
                    f"Yaqidh: apply proven fix\n\nApproved-by: {by}\nBase-commit: {rec.revision}")
            except GitHubError as e:
                rec.log("push_failed", by=by, detail=str(e))
                self.store.save(rec)
                raise DeveloperError(f"ما قدرنا نرفع الإصلاح: {e}") from e
        rec.decision, rec.decided_by = decision, by
        rec.log("fix_decision", by=by, detail=f"{decision} {rec.applied_commit[:8]}".strip())
        self.store.save(rec)
        self._notify(rec)
        return rec
