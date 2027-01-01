# النسخة المعزولة: ننسخ المشروع لمجلد مؤقت (بدون أسرار)، نطبّق الـ diff، ونشغّل الأوامر داخل حاوية Docker.
# الحاوية تنحذف بعد كل أمر. وبدون إنترنت إلا وقت تثبيت المكتبات.
from __future__ import annotations

import os
import shutil
import subprocess
import tempfile
from collections.abc import Callable, Iterator
from contextlib import contextmanager
from dataclasses import dataclass
from pathlib import Path

IMAGE = "yaqidh-sandbox"
# ما ننسخها للنسخة المعزولة: الأسرار، ومجلدات ما نحتاجها.
IGNORED = shutil.ignore_patterns(".git", ".venv", "venv", "node_modules", "__pycache__", ".pytest_cache",
                                 ".env", ".env.*", "*.pem", "*.key", "*.p12", "id_rsa*", ".DS_Store")


class SandboxError(Exception):
    pass


class SandboxUnavailable(SandboxError):
    """Docker غير متوفر. نوقف ونقول ذلك، ولا نشغّل الإصلاح بدونه."""


@dataclass(frozen=True)
class CommandResult:
    returncode: int
    stdout: str
    stderr: str


Runner = Callable[..., subprocess.CompletedProcess]


class Sandbox:
    def __init__(self, image: str = IMAGE, runner: Runner = subprocess.run, docker: str = "docker"):
        self.image = image
        self._run = runner
        self.docker = docker

    def check_available(self) -> None:
        try:
            proc = self._run([self.docker, "info", "--format", "{{.ServerVersion}}"], capture_output=True,
                             text=True, timeout=20)
        except (OSError, subprocess.TimeoutExpired) as e:
            raise SandboxUnavailable("Docker غير متوفر") from e
        if proc.returncode != 0:
            raise SandboxUnavailable("Docker غير متوفر")

    @contextmanager
    def workspace(self, project_dir: Path, diff: str = "") -> Iterator[Path]:
        """نسخة مؤقتة من المشروع مع الـ diff مطبّقاً. تنحذف في كل الحالات، نجح الإصلاح أو فشل."""
        tmp = Path(tempfile.mkdtemp(prefix="yaqidh-"))
        work = tmp / "work"
        try:
            shutil.copytree(project_dir, work, ignore=IGNORED)
            if diff.strip():
                apply_diff(work, diff)
            yield work
        finally:
            shutil.rmtree(tmp, ignore_errors=True)

    def command(self, workdir: Path, command: list[str], *, network: bool = False,
                mounts: dict[Path, str] | None = None, env: dict[str, str] | None = None) -> list[str]:
        """أمر docker run كامل. الحاوية بدون إنترنت وبصلاحيات أقل، وتنحذف بعد الانتهاء."""
        # Use an unprivileged Linux container identity on Windows hosts.
        # نستخدم مستخدم لينكس محدود الصلاحيات للحاوية على ويندوز.
        user = "1000:1000" if os.name == "nt" else f"{os.getuid()}:{os.getgid()}"
        cmd = [self.docker, "run", "--rm"]
        if not network:
            cmd += ["--network", "none"]
        cmd += ["--cap-drop", "ALL", "--security-opt", "no-new-privileges", "--pids-limit", "512",
                "--memory", "2g", "--cpus", "2", "--user", user,
                "-v", f"{Path(workdir).as_posix()}:/work", "-w", "/work"]
        for host, inside in (mounts or {}).items():
            cmd += ["-v", f"{Path(host).resolve().as_posix()}:{inside}:ro"]  # Docker يرفض المسار النسبي
        for key, value in (env or {}).items():
            cmd += ["-e", f"{key}={value}"]
        return [*cmd, self.image, *command]

    def run(self, workdir: Path, command: list[str], *, network: bool = False, timeout: int = 600,
            mounts: dict[Path, str] | None = None, env: dict[str, str] | None = None) -> CommandResult:
        cmd = self.command(workdir, command, network=network, mounts=mounts, env=env)
        try:
            proc = self._run(cmd, capture_output=True, text=True, encoding="utf-8", errors="replace",
                             stdin=subprocess.DEVNULL, timeout=timeout)
        except subprocess.TimeoutExpired as e:
            raise SandboxError(f"الأمر تجاوز المهلة ({timeout} ثانية)") from e
        except OSError as e:
            raise SandboxUnavailable("Docker غير متوفر") from e
        return CommandResult(proc.returncode, proc.stdout, proc.stderr)


def apply_diff(workdir: Path, diff: str) -> None:
    """يطبّق diff بصيغة unified. يرفضه كله لو أي جزء ما انطبق.

    نرسل الـ diff بايتات UTF-8: النص في ويندوز يتحوّل لنهايات CRLF وترميز الجهاز، فما ينطبق على كود LF ولا على سطر فيه عربي.
    """
    if not diff.endswith("\n"):
        diff += "\n"
    try:
        proc = subprocess.run(["git", "apply", "-p1", "--whitespace=nowarn", "-"], cwd=workdir,
                              input=diff.encode("utf-8"), capture_output=True, timeout=60)
    except (OSError, subprocess.TimeoutExpired) as e:
        raise SandboxError(f"ما قدرنا نطبّق التعديل: {e}") from e
    if proc.returncode != 0:
        raise SandboxError(f"التعديل ما انطبق على الكود: {proc.stderr.decode('utf-8', 'replace').strip()[:300]}")
