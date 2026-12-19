# مراجعة QA البشرية: المراجع يوافق أو يرفض على commit محدد، ويقرر على اقتراحات إصلاح الاختبارات.
# حالة QA للبوابة (QAStatus) ما تنحفظ: تنحسب كل مرة من الأدلة (سجل المطوّر + قرارات المراجع)،
# فنفس الأدلة تعطي نفس الحالة دايماً، وما أحد يقدر يفتح البوابة بكتابة حالة.
from __future__ import annotations

import re
from threading import RLock
from typing import Literal

from backend.developer.github import GitHub, GitHubError, check_repo
from backend.developer.store import DeveloperRecord, DeveloperStore, record_key
from backend.shared.models import QAStatus

from .store import Decision, HealDecision, HealOverride, HealRegistry, QaRecord, QaStore, now

# Statuses where a QA scan finished on the revision. Errors and "not connected" mean no scan.
# الحالات اللي فيها فحص QA خلص على النسخة. الخطأ و"غير موصول" يعني ما فيه فحص.
SCANNED = {"ready_for_qa_review", "needs_fix", "fix_ready_for_developer"}
MAX_REASON = 500


class QaReviewError(Exception):
    """طلب غير صالح في الحالة الحالية. يتحول لرد واضح للمراجع."""


def _clean(text: str, limit: int) -> str:
    return re.sub(r"[\r\n]+", " ", text or "").strip()[:limit]


class QaReview:
    def __init__(self, store: QaStore, developer: DeveloperStore, github: GitHub, heals: HealRegistry):
        self.store, self.developer, self.github, self.heals = store, developer, github, heals
        self._locks = [RLock() for _ in range(64)]

    def _lock(self, repository: str, pull_request: int) -> RLock:
        return self._locks[hash((repository, pull_request)) % len(self._locks)]

    def _records(self, repository: str, pull_request: int) -> tuple[DeveloperRecord, QaRecord]:
        key = record_key(check_repo(repository), pull_request)
        rec = self.store.get(key)
        rec.repository, rec.pull_request = repository, pull_request
        return self.developer.get(key), rec

    # --- حالة QA للبوابة ---

    def status(self, repository: str, pull_request: int) -> QAStatus:
        """نفس شكل QAStatus اللي تقرأه بوابة الأمن. كل قيمة تخص النسخة الحالية فقط."""
        dev, rec = self._records(repository, pull_request)
        if not dev.revision or dev.status not in SCANNED:
            return QAStatus()
        decision = rec.decision_for(dev.revision)
        rejected = decision is not None and decision.decision == "rejected"
        passed = dev.status == "ready_for_qa_review" and not rejected
        approved = decision is not None and decision.decision == "approved" and passed
        return QAStatus(scanned_commit=dev.revision, passed=passed, approved_commit=dev.revision if approved else "")

    def view(self, repository: str, pull_request: int) -> dict:
        """كل اللي يحتاجه مراجع QA: الحالة، والمشاكل بتصنيفها، واقتراحات إصلاح الاختبارات، والقرارات."""
        dev, rec = self._records(repository, pull_request)
        decision = rec.decision_for(dev.revision) if dev.revision else None
        return {
            "repository": repository, "pull_request": pull_request, "revision": dev.revision,
            "developer_status": dev.status, "qa": self.status(repository, pull_request).model_dump(),
            "decision": decision.model_dump() if decision else None,
            "findings": [{"fingerprint": f.fingerprint, "name": f.name, "description": f.description,
                          "file": f.file, "line": f.line, "kind": f.raw_report.get("kind", ""),
                          "actual": f.raw_report.get("actual", "")} for f in dev.findings],
            "heals": self._pending_heals(dev, rec), "details": dev.details,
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
            if decision == "approved" and dev.status != "ready_for_qa_review":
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
                self.heals.add([HealOverride(old=old, new=new, by=who, at=now(), repository=repository,
                                             pull_request=pull_request, commit=revision, diff=heal["diff"])
                                for old, new in heal["selectors"].items()])
            rec.heal_decisions.append(HealDecision(at=now(), by=who, revision=revision, fingerprint=fingerprint,
                                                   decision=decision, selectors=heal["selectors"]))
            self.store.save(rec)
            return heal | {"decision": decision}

    def revoke_heal(self, selector: str) -> bool:
        """يلغي إصلاح اختبار موافق عليه. الفحوصات الجاية ترجع تستخدم المحدِّد اللي في الكود."""
        return self.heals.remove(selector)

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
