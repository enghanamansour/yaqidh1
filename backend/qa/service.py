# خدمة مرحلة الجودة: توفر لمرحلة المطوّر الدالتين اللي تنتظرها (QaChecks في backend/developer/routes.py):
#   check_revision: يفحص نسخة طلب الدمج كما هي.
#   check_isolated_patch: يطبّق الـ diff على نسخة مؤقتة ويفحصها بصرامة (بدون إعادة: النجاح بالصدفة ما ينحسب).
# كل فحص ينزّل الكود بنفسه على نفس الـ commit، فما يعتمد على مجلد أحد ثاني، والنسخة المؤقتة تنحذف بعدها.
from __future__ import annotations

import subprocess
import tempfile
from collections.abc import Callable, Sequence
from dataclasses import replace
from pathlib import Path

from backend.developer import CheckRun, CheckStatus, Submission
from backend.developer.github import GitHubError
from backend.shared.fix import SandboxError
from backend.shared.models import Finding

from .checks import APP, CHECKS, LABELS, RETRIES, TEST, UNCLEAR, AppServer, Check, PlaywrightRunner, QaScan, QaToolError
from .fix import copy_project, heal_diff, mutate, replace_value
from .fix.choose import Choose
from .store import HealRegistry

# fetch_source(repo, sha, dest): نفس دالة GitHub حقت مرحلة المطوّر (GitHub.fetch_source).
FetchSource = Callable[[str, str, Path], None]


def apply_patch(workdir: Path, diff: str) -> None:
    """يطبّق diff بصيغة unified، ويرفضه كله لو أي جزء ما انطبق. نفس apply_diff المشترك (backend/shared/fix)،
    بس نرسل الـ diff بايتات UTF-8: النص في ويندوز يتحوّل لنهايات CRLF وترميز الجهاز، فما ينطبق على كود GitHub (LF)
    ولا على سطر فيه عربي."""
    data = (diff if diff.endswith("\n") else diff + "\n").encode("utf-8")
    try:
        proc = subprocess.run(["git", "apply", "-p1", "--whitespace=nowarn", "-"], cwd=workdir, input=data,
                              capture_output=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired) as e:
        raise SandboxError(f"ما قدرنا نطبّق التعديل: {type(e).__name__}") from e
    if proc.returncode != 0:
        raise SandboxError(f"التعديل ما انطبق على الكود: {proc.stderr.decode('utf-8', 'replace').strip()[:300]}")


def to_check_run(scan: QaScan) -> CheckRun:
    """نتيجة المشغّل بالشكل اللي تقرأه مرحلة المطوّر. الفحص المتذبذب ينذكر في التفاصيل وما يصير مشكلة."""
    details = tuple(f"فحص متذبذب (نجح بعد إعادة): {name}" for name in scan.flaky)
    if scan.findings:
        # The developer view shows details as they are, so the classification is visible without changing it.
        # واجهة المطوّر تعرض التفاصيل كما هي، فيظهر التصنيف بدون ما نعدّل كودها.
        details += tuple(f"تصنيف {f.name}: {LABELS.get(f.raw_report.get('kind'), LABELS[UNCLEAR])}" for f in scan.findings)
        return CheckRun(CheckStatus.FAILED, details=details, findings=tuple(scan.findings))
    return CheckRun(CheckStatus.PASSED, details=details)


class QaService:
    def __init__(self, fetch_source: FetchSource, *, app_module: str, checks: Sequence[Check] = CHECKS,
                 retries: int = RETRIES, startup_timeout: float = 30,
                 server: Callable[..., AppServer] = AppServer, runner: Callable[..., PlaywrightRunner] = PlaywrightRunner,
                 heals: HealRegistry | None = None, choose: Choose | None = None):
        self.fetch_source, self.app_module = fetch_source, app_module
        self.retries, self.startup_timeout = retries, startup_timeout
        self.heals = heals  # إصلاحات الاختبارات اللي وافق عليها مراجع QA: تنطبق على كل فحص
        self.choose = choose  # النموذج يختار بين أكثر من بديل. None = القواعد بس (الافتراضي)
        self._server = server
        self._runner = runner(checks)  # يتحقق من الفحوصات مرة وحدة: ما تكون فاضية ولا مكررة

    # Run the QA checks against the submitted revision.
    # فحص النسخة كما رفعها المطوّر: الفحص الفاشل ينعاد، والمتذبذب ينسجل بس.
    # heal=False for the QA recheck: it only confirms the approved heals, no new proposals.
    # إعادة فحص QA تمرر heal=False: تتأكد من الإصلاحات المعتمدة بس، وما تقترح جديد.
    def check_revision(self, submission: Submission, *, heal: bool = True) -> CheckRun:
        return self._check(submission, "", self.retries, heal=heal)

    # Verify a draft patch on a disposable copy. No retries: a fix that passes only by luck is not proven.
    # تجربة الإصلاح: بدون إعادة، لازم كل الفحوصات تنجح من أول محاولة عشان ينحسب الإصلاح ناجح.
    def check_isolated_patch(self, submission: Submission, diff: str) -> CheckRun:
        if not diff.strip():
            return CheckRun(CheckStatus.FAILED, details=("ما فيه تعديل نجرّبه",))
        return self._check(submission, diff, 0)

    def _check(self, submission: Submission, diff: str, retries: int, heal: bool = False) -> CheckRun:
        with tempfile.TemporaryDirectory(prefix="yaqidh-qa-", ignore_cleanup_errors=True) as tmp:
            work = Path(tmp)
            try:
                self.fetch_source(submission.repository, submission.revision, work)
            except GitHubError as e:
                return CheckRun(CheckStatus.ERROR, details=(str(e),))
            if diff:
                try:
                    apply_patch(work, diff)
                except SandboxError as e:
                    # A patch that does not apply is a bad draft, not a broken checker: the engine retries with this reason.
                    # التعديل اللي ما ينطبق اقتراح غلط، مو تعطّل فحص: محرّك الإصلاح يعيد المحاولة مع هذا السبب.
                    return CheckRun(CheckStatus.FAILED, details=(str(e),))
            notes: tuple[str, ...] = ()
            overrides = self._overrides()
            try:
                with self._server(self.app_module, cwd=work, startup_timeout=self.startup_timeout) as url:
                    scan = self._runner.scan(url, work, retries, selectors=overrides or None)
                if heal:
                    scan, notes = self._heal(work, scan, submission.revision, overrides)
            except QaToolError as e:
                return CheckRun(CheckStatus.ERROR, details=(str(e),))
        run = to_check_run(scan)
        return replace(run, details=run.details + notes) if notes else run

    def _overrides(self) -> dict[str, str]:
        """المحدِّدات البديلة الموافق عليها. ملف تالف ما يوقف الفحص: نفحص بالمحدِّدات اللي في الكود."""
        if self.heals is None:
            return {}
        try:
            return self.heals.selectors()
        except (OSError, ValueError):
            return {}

    # --- إصلاح الاختبار المكسور ---

    def _heal(self, work: Path, scan: QaScan, revision: str, overrides: dict[str, str]) -> tuple[QaScan, tuple[str, ...]]:
        """يقترح إصلاح للاختبارات المكسورة ويثبته. ما يغيّر نتيجة الفحص: المشكلة تبقى لين يوافق مراجع QA."""
        mapping: dict[str, str] = {}
        chosen_by = "rules"
        for f in scan.findings:
            r = f.raw_report
            value = self._pick(f) if r.get("kind") == TEST else None
            if value is None:
                continue
            if len(r["candidates"]) > 1:
                chosen_by = "llm"
            new = replace_value(r.get("selector", ""), value)
            if new and mapping.setdefault(r["selector"], new) != new:
                return scan, ("ما اقترحنا إصلاح اختبار: نفس العنصر له اسمين بديلين",)
        targets = sorted(f.name for f in scan.findings if f.raw_report.get("selector") in mapping
                         and f.raw_report.get("kind") == TEST)
        notes = tuple(f"ما اقترحنا إصلاح اختبار لـ {f.name}: " + self._unhealed(f)
                      for f in scan.findings if f.raw_report.get("kind") == TEST and f.name not in targets)
        if not targets:
            return scan, notes
        # A heal trial that cannot run never turns the revision result into an error: the scan above stands.
        # لو تجربة إصلاح الاختبار ما اشتغلت، نتيجة فحص النسخة تبقى مثل ما هي، ونسجّل السبب بس.
        diff, after = "", {}
        try:
            # The trial runs with the approved overrides too, exactly like the next real scan will.
            # التجربة تشتغل مع الإصلاحات الموافق عليها من قبل، بالضبط مثل الفحص الجاي.
            reason, after = self._prove_heal(work, scan, {**overrides, **mapping}, targets, set(mapping.values()))
            if not reason:
                diff = heal_diff([c.fn for c in self._runner.checks], mapping)
                reason = "" if diff else "ما لقينا المحدِّد في ملف الفحوصات"
        except QaToolError:
            reason = "تعذّر تشغيل تجربة إصلاح الاختبار"
        change = "، ".join(f"{old} ← {new}" for old, new in mapping.items())
        findings = []
        for f in scan.findings:
            if f.name not in targets:
                findings.append(f)
                continue
            if reason:
                update = {"heal_note": reason}
                notes += (f"ما ثبت إصلاح الاختبار لـ {f.name}: {reason}",)
            else:
                # after: what the healed check says about the app now. It may reveal an app defect the broken test hid.
                # after: نتيجة الفحص بعد الإصلاح. ممكن يكشف خطأ في التطبيق كان الاختبار المكسور مخبّيه.
                update = {"heal": {"selectors": mapping, "diff": diff, "commit": revision, "proven": True,
                                   "after": after[f.name], "chosen_by": chosen_by}}
                notes += (f"إصلاح اختبار مقترح لـ {f.name} ({change}): ثبت إنه يشتغل الحين ويفشل لو انكسر السلوك. "
                          f"بعد الإصلاح: {after[f.name]}. ينتظر موافقة مراجع QA.",)
            findings.append(f.model_copy(update={"raw_report": {**f.raw_report, **update}}))
        return QaScan(findings, scan.flaky), notes

    def _pick(self, f: Finding) -> str | None:
        """البديل الوحيد، أو اختيار النموذج لو فيه أكثر من واحد والنموذج مفعّل. غير كذا ما نخمّن."""
        r = f.raw_report
        found = r.get("candidates") or []
        if len(found) == 1:
            return found[0]
        if len(found) < 2 or self.choose is None:
            return None
        try:
            return self.choose(r.get("expected", ""), r.get("selector", ""), r.get("content", ""), found)
        except Exception:  # noqa: BLE001 - النموذج ما رد أو رد غلط: نرجع للقواعد، ما نوقف الفحص
            return None

    def _unhealed(self, f: Finding) -> str:
        found = f.raw_report.get("candidates") or []
        if len(found) < 2:
            return "ما لقينا العنصر باسم جديد"
        return "النموذج ما اختار بديل صالح" if self.choose else "أكثر من عنصر بديل، ما نخمّن"

    def _prove_heal(self, work: Path, scan: QaScan, mapping: dict[str, str], targets: list[str],
                    new_selectors: set[str]) -> tuple[str, dict[str, str]]:
        """الإثبات المزدوج. يرجّع (سبب الفشل أو نص فاضي لو ثبت، ونتيجة كل فحص بعد الإصلاح)."""
        # 1) Works now: every check with the new selectors, strict. A healed check no longer misses its element
        #    (it passes, or it fails on a real app defect), and nothing that passed breaks.
        # ١) يشتغل الحين: كل الفحوصات بالمحدِّد الجديد وبدون إعادة. الفحص المصلَّح ما عاد يفقد العنصر (ينجح، أو يفشل
        #    على خطأ حقيقي في التطبيق)، وولا فحص كان ناجح يفشل.
        # A fresh app and database: the first scan already changed data (a cart, a session), and a second run on it lies.
        # تطبيق وقاعدة بيانات جديدة: الفحص الأول غيّر بيانات (سلة، جلسة)، والتشغيل الثاني عليها يعطي نتيجة غلط.
        with self._server(self.app_module, cwd=work, startup_timeout=self.startup_timeout) as url:
            now = {f.name: f for f in self._runner.scan(url, work, 0, selectors=mapping).findings}
        after = {}
        for name in targets:
            f = now.get(name)
            if f is None:
                after[name] = "ينجح"
            elif f.raw_report.get("kind") == APP:
                after[name] = f"يكشف خطأ في التطبيق: {f.raw_report.get('actual', '')}"
            else:
                return "الفحص ما زال يفشل بالمحدِّد الجديد", {}
        # At least one healed check must pass, or the new selector may point at the wrong element and accuse the app.
        # لازم فحص واحد على الأقل ينجح بالمحدِّد الجديد، وإلا ممكن يكون عنصر غلط ونتهم التطبيق ظلم.
        if "ينجح" not in after.values():
            return "ولا فحص نجح بالمحدِّد الجديد، فما نقدر نتأكد إنه العنصر الصح", {}
        if set(now) - {f.name for f in scan.findings}:
            return "المحدِّد الجديد كسر فحص كان ناجح", {}
        # 2) Fails when broken: remove the new element from a copy of the app. The healed check must notice.
        # ٢) يفشل لو انكسر السلوك: نحذف العنصر الجديد من نسخة التطبيق، ولازم الفحص المعدّل ينتبه.
        with tempfile.TemporaryDirectory(prefix="yaqidh-qa-mut-", ignore_cleanup_errors=True) as tmp:
            broken = copy_project(work, Path(tmp) / "work")
            if not all(mutate(broken, new) for new in new_selectors):
                return "ما قدرنا نحذف العنصر الجديد من نسخة التطبيق عشان نجرّب", {}
            with self._server(self.app_module, cwd=broken, startup_timeout=self.startup_timeout) as broken_url:
                failed = {f.name for f in self._runner.scan(broken_url, broken, 0, selectors=mapping, only=targets).findings}
        if set(targets) - failed:
            return "الفحص المعدّل ينجح حتى لو العنصر انحذف، يعني صار ينجح دايماً", {}
        return "", after
