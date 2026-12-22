# مراجعة QA البشرية: المراجع يوافق أو يرفض على commit محدد، ويقرر على اقتراحات إصلاح الاختبارات.
# حالة QA للبوابة (QAStatus) ما تنحفظ: تنحسب كل مرة من الأدلة (سجل المطوّر + قرارات المراجع)،
# فنفس الأدلة تعطي نفس الحالة دايماً، وما أحد يقدر يفتح البوابة بكتابة حالة.
from __future__ import annotations

import re
from collections import Counter
from datetime import UTC, datetime, timedelta
from threading import RLock
from typing import Literal

from backend.developer import CheckStatus, Submission
from backend.developer.github import GitHub, GitHubError, check_repo
from backend.developer.store import DeveloperRecord, DeveloperStore, record_key
from backend.shared.models import Finding, QAStatus

from .service import QaService
from .store import Decision, HealDecision, HealOverride, HealRegistry, QaRecord, QaStore, Recheck, now

# Statuses where a QA scan finished on the revision. Errors and "not connected" mean no scan.
# الحالات اللي فيها فحص QA خلص على النسخة. الخطأ و"غير موصول" يعني ما فيه فحص.
SCANNED = {"ready_for_qa_review", "needs_fix", "fix_ready_for_developer"}
MAX_REASON = 500
# A recheck still "running" after this was cut off (the server restarted): a new one may start.
# إعادة فحص "شغالة" أكثر من كذا انقطعت (السيرفر رجع اشتغل)، فنسمح بوحدة جديدة.
STALE_RECHECK = timedelta(minutes=15)
# Repeating a recheck until it passes by luck is not a proof.
# تكرار إعادة الفحص لين تنجح بالصدفة مو إثبات.
MAX_RECHECKS = 3


class QaReviewError(Exception):
    """طلب غير صالح في الحالة الحالية. يتحول لرد واضح للمراجع."""


class QaDataError(QaReviewError):
    """ملف بيانات QA ما ينقرأ. مو خطأ من المراجع، فيرجع 503."""


def _clean(text: str, limit: int) -> str:
    return re.sub(r"[\r\n]+", " ", text or "").strip()[:limit]


def _summary(findings: list[Finding]) -> list[dict]:
    return [{"fingerprint": f.fingerprint, "name": f.name, "description": f.description, "file": f.file,
             "line": f.line, "kind": f.raw_report.get("kind", ""), "expected": f.raw_report.get("expected", ""),
             "actual": f.raw_report.get("actual", "")}
            for f in findings]


def _scan_passed(dev: DeveloperRecord, rec: QaRecord, approved: dict[str, str]) -> bool:
    """نتيجة فحص النسخة: إعادة فحص QA المكتملة لو فيه، وإلا فحص مرحلة المطوّر.
    إعادة الفحص ما تنحسب لو انلغى أي إصلاح اشتغلت به، لأن نتيجتها كانت مبنية عليه."""
    check = rec.recheck_for(dev.revision)
    if check is not None and check.status in ("passed", "failed") and check.selectors.items() <= approved.items():
        return check.status == "passed"
    return dev.status == "ready_for_qa_review"


class QaReview:
    def __init__(self, store: QaStore, developer: DeveloperStore, github: GitHub, heals: HealRegistry,
                 qa: QaService | None = None):
        self.store, self.developer, self.github, self.heals, self.qa = store, developer, github, heals, qa
        self._locks = [RLock() for _ in range(64)]

    def _lock(self, repository: str, pull_request: int) -> RLock:
        return self._locks[hash((repository, pull_request)) % len(self._locks)]

    def _records(self, repository: str, pull_request: int) -> tuple[DeveloperRecord, QaRecord]:
        key = record_key(check_repo(repository), pull_request)
        rec = self.store.get(key)
        rec.repository, rec.pull_request = repository, pull_request
        return self.developer.get(key), rec

    def approved_heals(self) -> dict[str, HealOverride]:
        try:
            return self.heals.all()
        except (OSError, ValueError) as e:
            raise QaDataError("ملف إصلاحات الاختبارات المعتمدة ما ينقرأ، راجع مسؤول النظام") from e

    def _approved(self) -> dict[str, str]:
        return {old: o.new for old, o in self.approved_heals().items()}

    # --- حالة QA للبوابة ---

    def status(self, repository: str, pull_request: int) -> QAStatus:
        """نفس شكل QAStatus اللي تقرأه بوابة الأمن. كل قيمة تخص النسخة الحالية فقط."""
        dev, rec = self._records(repository, pull_request)
        if not dev.revision or dev.status not in SCANNED:
            return QAStatus()
        decision = rec.decision_for(dev.revision)
        rejected = decision is not None and decision.decision == "rejected"
        try:
            approved = self._approved()
        except QaDataError:
            approved = {}  # ما نقدر نتأكد من الإصلاحات: إعادة الفحص ما تنحسب
        passed = _scan_passed(dev, rec, approved) and not rejected
        approved = decision is not None and decision.decision == "approved" and passed
        return QAStatus(scanned_commit=dev.revision, passed=passed, approved_commit=dev.revision if approved else "")

    def queue(self) -> list[dict]:
        """طلبات الدمج اللي خلص عليها فحص QA، الأحدث أولاً، مع حالة QA وتصنيف المشاكل وعدد اقتراحات إصلاح الاختبار."""
        rows = []
        for dev in self.developer.all():
            if dev.status not in SCANNED or not dev.repository:
                continue
            _, rec = self._records(dev.repository, dev.pull_request)
            decision = rec.decision_for(dev.revision)
            rows.append({"repository": dev.repository, "pull_request": dev.pull_request, "revision": dev.revision,
                         "branch": dev.branch, "developer_status": dev.status,
                         "qa": self.status(dev.repository, dev.pull_request).model_dump(),
                         "decision": decision.decision if decision else "", "findings": len(dev.findings),
                         "kinds": dict(Counter(f.raw_report.get("kind") or "unclear" for f in dev.findings)),
                         "heals": len(self._pending_heals(dev, rec)),
                         "updated_at": dev.history[-1].at if dev.history else ""})
        return sorted(rows, key=lambda r: r["updated_at"], reverse=True)

    def view(self, repository: str, pull_request: int) -> dict:
        """كل اللي يحتاجه مراجع QA: الحالة، والمشاكل بتصنيفها، واقتراحات إصلاح الاختبارات، والقرارات."""
        dev, rec = self._records(repository, pull_request)
        decision = rec.decision_for(dev.revision) if dev.revision else None
        check = rec.recheck_for(dev.revision) if dev.revision else None
        return {
            "repository": repository, "pull_request": pull_request, "revision": dev.revision,
            "developer_status": dev.status, "qa": self.status(repository, pull_request).model_dump(),
            "decision": decision.model_dump() if decision else None,
            "findings": _summary(dev.findings), "heals": self._pending_heals(dev, rec), "details": dev.details,
            "recheck": check.model_dump(exclude={"findings"}) | {"findings": _summary(check.findings)} if check else None,
        }

    # --- قرار المراجع على النسخة ---

    def decide(self, repository: str, pull_request: int, revision: str, decision: Literal["approved", "rejected"],
               by: str, reason: str = "") -> QAStatus:
        with self._lock(repository, pull_request):
            dev, rec = self._records(repository, pull_request)
            self._current(dev, revision)
            if rec.decision_for(revision):
                raise QaReviewError("فيه قرار على هذي النسخة من قبل")
            reason = _clean(reason, MAX_REASON)
            if decision == "approved" and not _scan_passed(dev, rec, self._approved()):
                raise QaReviewError("ما نقدر نوافق: فحص QA لهذي النسخة ما نجح")
            if decision == "rejected":
                if dev.status not in SCANNED:
                    raise QaReviewError("ما فيه فحص QA على هذي النسخة")
                if not reason:
                    raise QaReviewError("اكتب سبب الرفض")
            rec.decisions.append(Decision(at=now(), by=_clean(by, 80), revision=revision, decision=decision, reason=reason))
            self.store.save(rec)
            return self.status(repository, pull_request)

    # --- إصلاح الاختبارات ---

    def decide_heal(self, repository: str, pull_request: int, revision: str, fingerprint: str,
                    decision: Literal["approved", "rejected"], by: str) -> dict:
        with self._lock(repository, pull_request):
            dev, rec = self._records(repository, pull_request)
            self._current(dev, revision)
            heal = next((h for h in self._pending_heals(dev, rec) if h["fingerprint"] == fingerprint), None)
            if heal is None:
                raise QaReviewError("ما فيه اقتراح إصلاح اختبار مثبت بانتظار قرارك")
            who = _clean(by, 80)
            if decision == "approved":
                self.approved_heals()  # ملف تالف ما ينكتب فوقه
                self.heals.add([HealOverride(old=old, new=new, by=who, at=now(), repository=repository,
                                             pull_request=pull_request, commit=revision, diff=heal["diff"])
                                for old, new in heal["selectors"].items()])
            rec.heal_decisions.append(HealDecision(at=now(), by=who, revision=revision, fingerprint=fingerprint,
                                                   decision=decision, selectors=heal["selectors"]))
            self.store.save(rec)
            return heal | {"decision": decision}

    def revoke_heal(self, selector: str) -> bool:
        """يلغي إصلاح اختبار موافق عليه. الفحوصات الجاية ترجع تستخدم المحدِّد اللي في الكود."""
        self.approved_heals()
        return self.heals.remove(selector)

    # --- إعادة الفحص بعد اعتماد إصلاح اختبار ---

    def start_recheck(self, repository: str, pull_request: int, revision: str, by: str) -> Recheck:
        """يسجّل إعادة فحص شغالة. الفحص نفسه (run_recheck) طويل، فيشتغل في الخلفية بعد الرد."""
        with self._lock(repository, pull_request):
            dev, rec = self._records(repository, pull_request)
            if self.qa is None:
                raise QaReviewError("فحص الجودة غير موصول")
            self._current(dev, revision)
            if dev.status not in SCANNED:
                raise QaReviewError("ما فيه فحص QA على هذي النسخة")
            if rec.decision_for(revision):
                raise QaReviewError("فيه قرار على هذي النسخة من قبل")
            if not any(d.revision == revision and d.decision == "approved" for d in rec.heal_decisions):
                raise QaReviewError("إعادة الفحص تكون بعد اعتماد إصلاح اختبار على هذي النسخة")
            if not self._approved():
                raise QaReviewError("ما فيه إصلاح اختبار معتمد ينطبق، انلغى بعد اعتماده")
            if sum(r.revision == revision for r in rec.rechecks) >= MAX_RECHECKS:
                raise QaReviewError(f"وصلت حد إعادة الفحص ({MAX_RECHECKS}) لهذي النسخة")
            last = rec.recheck_for(revision)
            if last and last.status == "running" and datetime.now(UTC) - datetime.fromisoformat(last.at) < STALE_RECHECK:
                raise QaReviewError("إعادة الفحص شغالة، انتظر نتيجتها")
            check = Recheck(at=now(), by=_clean(by, 80), revision=revision)
            rec.rechecks.append(check)
            self.store.save(rec)
            return check

    def run_recheck(self, repository: str, pull_request: int, revision: str) -> None:
        """يفحص النسخة من جديد بالإصلاحات المعتمدة، ويحفظ النتيجة لو النسخة ما تغيّرت أثناء الفحص."""
        selectors: dict[str, str] = {}
        try:
            selectors = self._approved()
            run = self.qa.check_revision(Submission(repository, revision, pull_request), heal=False)
            status = {CheckStatus.PASSED: "passed", CheckStatus.FAILED: "failed"}.get(run.status, "error")
            details, findings = list(run.details), list(run.findings)
            if self._approved() != selectors:
                status, details, findings = "error", ["تغيّرت الإصلاحات المعتمدة أثناء إعادة الفحص"], []
            elif self.github.head_sha(repository, pull_request) != revision:
                status, details, findings = "error", ["تغيّر طلب الدمج أثناء إعادة الفحص"], []
        except Exception as e:  # noqa: BLE001 - نسجّل نوع الخطأ فقط (الرسالة قد تحمل أسرار)
            status, details, findings = "error", [f"تعذّرت إعادة الفحص ({type(e).__name__})"], []
        with self._lock(repository, pull_request):
            dev, rec = self._records(repository, pull_request)
            check = rec.recheck_for(revision)
            if check is None or check.status != "running":
                return
            if dev.revision != revision:
                status, details, findings = "error", ["تغيّرت النسخة أثناء إعادة الفحص"], []
            check.status, check.selectors, check.details, check.findings = status, selectors, details, findings
            self.store.save(rec)

    def _pending_heals(self, dev: DeveloperRecord, rec: QaRecord) -> list[dict]:
        """اقتراحات مثبتة على النسخة الحالية وما انقرر عليها. نفس الإصلاح قد يجي مع أكثر من مشكلة: نعرضه مرة."""
        decided = {(d.revision, d.fingerprint) for d in rec.heal_decisions}
        decided_selectors = {tuple(sorted(d.selectors.items())) for d in rec.heal_decisions if d.revision == dev.revision}
        out, seen = [], set()
        for f in dev.findings:
            heal = f.raw_report.get("heal")
            if not (isinstance(heal, dict) and heal.get("proven") is True and heal.get("commit") == dev.revision):
                continue
            selectors = heal.get("selectors")
            if not isinstance(selectors, dict) or not selectors:
                continue
            key = tuple(sorted(selectors.items()))
            if (dev.revision, f.fingerprint) in decided or key in decided_selectors or key in seen:
                continue
            seen.add(key)
            out.append({"fingerprint": f.fingerprint, "name": f.name, "selectors": dict(selectors),
                        "diff": heal.get("diff", ""), "after": heal.get("after", ""),
                        "chosen_by": heal.get("chosen_by", "rules"),
                        "checks": sorted(g.name for g in dev.findings
                                         if (g.raw_report.get("heal") or {}).get("selectors") == selectors)})
        return out

    def _current(self, dev: DeveloperRecord, revision: str) -> None:
        """القرار يخص النسخة المعروضة، وهي آخر commit في الطلب فعلاً (نسأل GitHub)."""
        if not dev.revision:
            raise QaReviewError("ما فيه تقرير لهذا الطلب")
        if revision != dev.revision:
            raise QaReviewError("تغيّرت النسخة، حدّث التقرير")
        try:
            if self.github.head_sha(dev.repository, dev.pull_request) != revision:
                raise QaReviewError("تغيّر طلب الدمج، حدّث التقرير")
        except GitHubError as e:
            raise QaReviewError("تعذر التحقق من النسخة") from e
