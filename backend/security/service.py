# خدمة مرحلة الأمن: تربط الأدوات والسياسة والإصلاح والمحقّق والبوابة. كود عادي، والنموذج ما يقرر شي هنا.
from __future__ import annotations

from datetime import datetime, timezone

import uuid
from collections.abc import Callable
from pathlib import Path
from typing import Literal

from pydantic import BaseModel, Field

from backend.security.fix import Before, CodeProposer, LibraryProposer, make_prove
from backend.security.gate import GateInput, GateResult, check_gate
from backend.security.policy import ExceptionRecord, Policy, evaluate
from backend.security.scanners import ToolError
from backend.security.scanners.fingerprint import fingerprint  # noqa: F401  (لتسهيل الاستيراد من الخارج)
from backend.security.store import ExceptionAsk, ScanPoint, SecurityRecord, SecurityStore
from backend.security.verifier import check_diff
from backend.shared.fix import Sandbox, propose_and_prove
from backend.shared.fix.engine import Proposer
from backend.shared.models import Finding, FixProposal, QAStatus, clean_tool_output


class SecurityError(Exception):
    """طلب غير صالح في الحالة الحالية. يتحول لرد واضح للمستخدم."""


class ScanSummary(BaseModel):
    commit: str
    findings: int
    blocking: int
    tools_not_run: list[str] = Field(default_factory=list)
    decision: Literal["pass", "fail"] | None = None


class SecurityService:
    def __init__(self, store: SecurityStore, policy: Policy, *, trivy, semgrep, sandbox: Sandbox | None = None,
                 rules_dir: Path | None = None, code_proposer: Proposer | None = None, max_attempts: int = 3):
        self.store, self.policy = store, policy
        self.trivy, self.semgrep, self.sandbox = trivy, semgrep, sandbox
        self.rules_dir, self.code_proposer, self.max_attempts = rules_dir, code_proposer, max_attempts
        self.on_change: Callable[[str], None] = lambda _release_id: None  # قرار جديد: نبلّغ GitHub

    # --- الفحص ---

    def scan(self, release_id: str, commit: str, project_dir: Path, title: str = "") -> ScanSummary:
        rec = self.store.get(release_id)
        rec.title = title or rec.title
        rec.reset_for_new_commit(commit)
        rec.scanned_commit = ""
        findings: list[Finding] = []
        rec.tools_not_run, rec.reports, notes = [], {}, []
        for tool in (self.trivy, self.semgrep):
            try:
                result = tool.scan(Path(project_dir))
            except ToolError as e:
                rec.tools_not_run.append(e.tool)
                notes.append(str(e))
                continue
            findings += result.findings
            rec.reports[tool.name] = clean_tool_output(tool.name, result.raw)  # بدون قيم الأسرار
            rec.versions.update(result.versions)
            if tool.name == "trivy":
                rec.components = sorted(result.components)
        rec.findings = sorted({f.fingerprint: f for f in findings}.values(), key=lambda f: (f.file, f.line or 0, f.fingerprint))
        # لو أداة ما اشتغلت ما نصدر قرار "يمر": البوابة ترفض وتذكر اسمها.
        rec.decision = None if rec.tools_not_run else evaluate(rec.findings, self.policy, rec.exceptions)
        rec.scanned_commit = commit
        rec.scans.append(ScanPoint(at=datetime.now(timezone.utc).isoformat(), commit=commit, total=len(rec.findings),
                                   blocking=len(rec.decision.blocking) if rec.decision else 0))
        rec.log("scan", detail=f"{len(rec.findings)} ثغرة. " + "; ".join(notes))
        self.store.save(rec)
        return self._summary(rec)

    def _summary(self, rec: SecurityRecord) -> ScanSummary:
        return ScanSummary(commit=rec.commit, findings=len(rec.findings),
                           blocking=len(rec.decision.blocking) if rec.decision else 0,
                           tools_not_run=rec.tools_not_run, decision=rec.decision.result if rec.decision else None)

    def get(self, release_id: str) -> SecurityRecord:
        return self.store.get(release_id)

    # --- الاستثناءات ---

    def request_exception(self, release_id: str, fingerprint_: str, requested_by: str) -> ScanSummary:
        """المطوّر يطلب استثناء لثغرة. السياسة تحدد أي مستوى يقبل الطلب."""
        rec = self.store.get(release_id)
        finding = next((f for f in rec.findings if f.fingerprint == fingerprint_), None)
        if finding is None:
            raise SecurityError("الثغرة غير موجودة في آخر فحص")
        allowed = self.policy.exceptions.allowed_for
        if allowed and finding.original_severity not in allowed:
            raise SecurityError(f"الاستثناء ما ينفع لمستوى {finding.original_severity or 'غير معروف'}")
        if fingerprint_ in rec.exceptions:
            raise SecurityError("الثغرة مستثناة أصلاً")
        if (cur := rec.exception_requests.get(fingerprint_)) and cur.status == "pending":
            raise SecurityError("يوجد طلب استثناء قائم لهذه الثغرة")
        rec.exception_requests[fingerprint_] = ExceptionAsk(
            fingerprint=fingerprint_, requested_by=requested_by, requested_at=datetime.now(timezone.utc).isoformat())
        rec.log("exception_requested", by=requested_by, detail=fingerprint_)
        self.store.save(rec)
        return self._summary(rec)

    def reject_exception_request(self, release_id: str, fingerprint_: str, rejected_by: str) -> ScanSummary:
        rec = self.store.get(release_id)
        ask = rec.exception_requests.get(fingerprint_)
        if ask is None or ask.status != "pending":
            raise SecurityError("ما فيه طلب استثناء قائم لهذه الثغرة")
        ask.status, ask.decided_by = "rejected", rejected_by
        rec.log("exception_request_rejected", by=rejected_by, detail=fingerprint_)
        self.store.save(rec)
        return self._summary(rec)

    def grant_exception(self, release_id: str, fingerprint_: str, justification: str, approved_by: str) -> ScanSummary:
        """صاحب الأمن يوافق على طلب استثناء أرسله المطوّر. بدون طلب قائم ما يُمنح استثناء."""
        rec = self.store.get(release_id)
        if fingerprint_ not in {f.fingerprint for f in rec.findings}:
            raise SecurityError("الثغرة غير موجودة في آخر فحص")
        ask = rec.exception_requests.get(fingerprint_)
        if ask is None or ask.status != "pending":
            raise SecurityError("ما فيه طلب استثناء من المطوّر لهذه الثغرة")
        ask.status, ask.decided_by = "approved", approved_by
        rec.exceptions[fingerprint_] = ExceptionRecord(fingerprint=fingerprint_, justification=justification, approved_by=approved_by)
        rec.decision = None if rec.tools_not_run else evaluate(rec.findings, self.policy, rec.exceptions)
        rec.log("exception", by=approved_by, detail=f"{fingerprint_}: {justification}")
        self.store.save(rec)
        self.on_change(release_id)
        return self._summary(rec)

    # --- الإصلاح ---

    def propose_fix(self, release_id: str, project_dir: Path, fingerprints: list[str] | None = None) -> tuple[str, FixProposal]:
        """يقترح ويثبت إصلاح للثغرات الموقِفة (أو للمحددة). المكتبات أول، وبعدها الكود."""
        rec = self.store.get(release_id)
        if not rec.commit or rec.decision is None:
            raise SecurityError("يجب أن يكتمل فحص الأدوات بنجاح أولًا")
        blocking = set(rec.decision.blocking)
        targets = [f for f in rec.findings if f.fingerprint in (set(fingerprints) if fingerprints else blocking)]
        if not targets:
            raise SecurityError("لا توجد ثغرات موقِفة يمكن اقتراح إصلاح لها")
        libs = [f for f in targets if f.tool == "trivy" and f.package]
        code = [f for f in targets if f.tool == "semgrep"]
        lib_proposer = LibraryProposer()
        lib_proposer.extra_findings = [f for f in rec.findings if f.tool == "trivy" and f.package]
        group, proposer = (libs, lib_proposer) if libs else (code, self.code_proposer)
        if not group or proposer is None:
            raise SecurityError("لا يتوفر إصلاح تلقائي لهذا النوع من الثغرات حاليًا")
        if self.sandbox is None or self.rules_dir is None:
            raise SecurityError("النسخة المعزولة غير مهيّأة")
        if isinstance(self.code_proposer, CodeProposer):
            secrets: dict[str, set[int]] = {}
            for f in rec.findings:
                if f.tool == "trivy" and "RuleID" in f.raw_report and f.line:
                    secrets.setdefault(f.file, set()).add(f.line)
            self.code_proposer.secret_lines = secrets
        before = Before(rec.findings, dict(rec.versions), set(rec.components))
        prove = make_prove(self.sandbox, before, {f.fingerprint for f in group}, rec.commit, self.rules_dir)
        proposal = propose_and_prove(
            group, Path(project_dir), commit=rec.commit, proposer=proposer, prove=prove,
            check_diff=lambda d: [x.detail for x in check_diff(d)], max_attempts=self.max_attempts)
        commit, rec = rec.commit, self.store.get(release_id)  # التجربة تاخذ دقايق، وممكن انسجّل قرار أثناءها
        if rec.commit != commit:
            raise SecurityError("وصل commit جديد أثناء تجربة الإصلاح")
        fix_id = uuid.uuid4().hex[:8]
        rec.fixes[fix_id] = proposal
        rec.log("fix_proposed", detail=f"{fix_id}: {'ثبت' if proposal.proven else 'ما ثبت'} بعد {len(proposal.attempts)} محاولة")
        self.store.save(rec)
        return fix_id, proposal

    def fix_not_available(self, release_id: str, reason: str) -> None:
        rec = self.store.get(release_id)
        if not rec.history or (rec.history[-1].kind, rec.history[-1].detail) != ("fix_not_available", reason):
            rec.log("fix_not_available", detail=reason)
            self.store.save(rec)

    def developer_decision(self, release_id: str, fix_id: str, decision: Literal["approved", "rejected"], by: str) -> None:
        """قرار المطوّر على إصلاح مقترح. نقبل فقط إصلاح ثابت وعلى نفس الـ commit."""
        rec = self.store.get(release_id)
        fix = rec.fixes.get(fix_id)
        if fix is None:
            raise SecurityError("الإصلاح غير موجود")
        if fix.commit != rec.commit:
            raise SecurityError("الإصلاح لـ commit قديم")
        if decision == "approved" and not fix.proven:
            raise SecurityError("لم يثبت نجاح هذا الإصلاح، فلا يمكن الموافقة عليه")
        rec.fix_decisions[fix_id] = decision
        rec.log("fix_decision", by=by, detail=f"{fix_id}: {decision}")
        self.store.save(rec)

    # --- موافقة مراجع الأمن ---

    def approve(self, release_id: str, by: str) -> None:
        rec = self.store.get(release_id)
        if rec.decision is None or rec.decision.result != "pass":
            raise SecurityError("لا يمكن الموافقة: توجد ثغرة تمنع الإطلاق أو أن الفحص لم يكتمل")
        rec.approved_commit, rec.rejected_commit = rec.commit, ""
        rec.log("approval", by=by)
        self.store.save(rec)
        self.on_change(release_id)

    def reject(self, release_id: str, by: str, reason: str) -> None:
        if not reason.strip():
            raise SecurityError("سبب الرفض مطلوب")
        rec = self.store.get(release_id)
        rec.rejected_commit, rec.reject_reason, rec.approved_commit = rec.commit, reason, ""
        rec.log("rejection", by=by, detail=reason)
        self.store.save(rec)
        self.on_change(release_id)

    # --- البوابة ---

    def gate(self, release_id: str, head_commit: str, qa: QAStatus) -> GateResult:
        rec = self.store.get(release_id)
        pending_fix = any(p.proven and p.commit == head_commit and fid not in rec.fix_decisions for fid, p in rec.fixes.items())
        return check_gate(GateInput(
            commit=head_commit, head_commit=head_commit,
            qa_scanned_commit=qa.scanned_commit, qa_passed=qa.passed, qa_approved_commit=qa.approved_commit,
            security_scanned_commit=rec.scanned_commit,
            tools_not_run=rec.tools_not_run if rec.commit == head_commit else [],
            security_passed=None if rec.decision is None or rec.commit != head_commit else rec.decision.result == "pass",
            fix_awaiting_developer=pending_fix,
            security_approved_commit=rec.approved_commit,
            security_rejected_commit=rec.rejected_commit, security_reject_reason=rec.reject_reason,
        ))
