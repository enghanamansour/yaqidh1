# تشغيل التطبيق اللي ينفحص: نشغّله من مجلد النسخة على منفذ فاضي وقاعدة بيانات مؤقتة، وننتظره يرد، ونوقفه بعدها.
# نُقل من يقظ الأصلي (src/tools/qa/app_server.py). الفرق: التطبيق ما يستلم متغيرات البيئة حقت يقظ (فيها مفاتيح).
from __future__ import annotations

import os
import signal
import socket
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
from contextlib import AbstractContextManager
from pathlib import Path

# Only what Python needs to start. Tokens and LLM keys of Yaqidh never reach the app under test.
# نمرّر للتطبيق اللي ينفحص الأساسيات بس، وما يوصله أي مفتاح من مفاتيح يقظ.
_PASS_ENV = ("PATH", "SYSTEMROOT", "WINDIR", "COMSPEC", "PATHEXT", "TEMP", "TMP", "HOME", "USERPROFILE", "LANG", "LC_ALL")


class QaToolError(Exception):
    """الفحص ما قدر يشتغل (التطبيق ما اشتغل، أو المتصفح غير متوفر). ما نحسبها أبداً "ما فيه مشاكل"."""


def _free_port() -> int:
    with socket.socket() as s:
        s.bind(("127.0.0.1", 0))
        return s.getsockname()[1]


class AppServer(AbstractContextManager):
    """يشغّل `python -m <module>` مع PORT وقاعدة بيانات مؤقتة، وينتظر لين يرد."""

    def __init__(self, module: str, cwd: Path, startup_timeout: float = 30):
        self.module = module
        self.cwd = Path(cwd)
        self.startup_timeout = startup_timeout
        self._proc: subprocess.Popen | None = None
        self._tmp: tempfile.TemporaryDirectory | None = None
        self._log = None

    def __enter__(self) -> str:
        port = _free_port()
        self._tmp = tempfile.TemporaryDirectory(prefix="yaqidh-qa-db-", ignore_cleanup_errors=True)
        self._log = tempfile.TemporaryFile("w+", encoding="utf-8", errors="replace")
        env = {k: os.environ[k] for k in _PASS_ENV if k in os.environ}
        env.update({"PORT": str(port), "MAKTABTI_DB": str(Path(self._tmp.name) / "test.db"),
                    "PYTHONDONTWRITEBYTECODE": "1", "PYTHONIOENCODING": "utf-8"})
        try:
            self._proc = subprocess.Popen(
                [sys.executable, "-m", self.module], cwd=self.cwd, env=env, stdin=subprocess.DEVNULL,
                stdout=self._log, stderr=subprocess.STDOUT,
                start_new_session=True,  # مجموعة عمليات خاصة، عشان نوقف ابن الـ reloader حق debug بعد (لينكس وماك)
            )
        except OSError as e:
            self.__exit__()
            raise QaToolError(f"ما قدرنا نشغّل التطبيق ({self.module}): {e}") from e
        url = f"http://127.0.0.1:{port}"
        deadline = time.monotonic() + self.startup_timeout
        while time.monotonic() < deadline:
            if self._proc.poll() is not None:
                break
            try:
                urllib.request.urlopen(url, timeout=2).close()  # noqa: S310 - عنوان محلي نحن صنعناه
                return url
            except urllib.error.HTTPError:
                return url  # السيرفر رد، وهذا كل اللي نحتاجه هنا
            except (urllib.error.URLError, OSError):
                time.sleep(0.3)
        self._log.seek(0)
        tail = self._log.read()[-300:]
        self.__exit__()
        raise QaToolError(f"التطبيق ما اشتغل ({self.module}): {tail}")

    @staticmethod
    def _stop(proc: subprocess.Popen) -> None:
        """يوقف التطبيق وأبناءه (وضع debug يشغّل ابن). ويندوز ما فيه مجموعات عمليات، فنستخدم taskkill."""
        if os.name == "nt":
            subprocess.run(["taskkill", "/PID", str(proc.pid), "/T", "/F"], capture_output=True)
            try:
                proc.wait(timeout=10)
            except subprocess.TimeoutExpired:
                pass
            return
        try:
            os.killpg(proc.pid, signal.SIGTERM)
            proc.wait(timeout=10)
        except (ProcessLookupError, subprocess.TimeoutExpired):
            try:
                os.killpg(proc.pid, signal.SIGKILL)
            except ProcessLookupError:
                pass

    def __exit__(self, *exc):
        if self._proc and self._proc.poll() is None:
            self._stop(self._proc)
        if self._log is not None:
            self._log.close()
        if self._tmp is not None:
            self._tmp.cleanup()
        self._proc = self._tmp = self._log = None
        return False
