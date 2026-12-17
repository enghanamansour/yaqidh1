# التعامل مع GitHub: تعليق على الـPR، وحالة الـcommit، وتنزيل الكود، ورفع الإصلاح على فرع الـPR.
# الواجهة (GitHub) هي اللي تعتمد عليها الخدمة، والتنفيذ الحقيقي (GitHubApi) يُبدّل بنسخة وهمية في الاختبارات.
from __future__ import annotations

import base64
import json
import os
import re
import subprocess
import tarfile
import tempfile
import urllib.error
import urllib.request
from collections.abc import Callable
from pathlib import Path
from typing import Protocol
from urllib.parse import quote

REPO = re.compile(r"^[A-Za-z0-9_.-]{1,100}/[A-Za-z0-9_.-]{1,100}$")
_BAD_BRANCH = re.compile(r"(^-|^/|/$|\.\.|//|@\{|\.lock$|[\s~^:?*\[\\\x00-\x1f\x7f])")
MAX_SOURCE_BYTES = 200 * 1024 * 1024
STATES = {"pending", "success", "failure", "error"}


class GitHubError(Exception):
    """فشل التعامل مع GitHub. الرسالة تنعرض أو تنسجّل، وما فيها توكن أبداً."""


def check_repo(repo: str) -> str:
    if not REPO.match(repo or "") or any(set(part) == {"."} for part in repo.split("/")):  # ".." و"." ممنوعة
        raise GitHubError("اسم المستودع غير صالح")
    return repo


def check_branch(branch: str) -> str:
    if not branch or len(branch) > 200 or _BAD_BRANCH.search(branch):
        raise GitHubError("اسم الفرع غير صالح")
    return branch


class GitHub(Protocol):
    def post_comment(self, repo: str, pull_request: int, body: str, comment_id: str = "") -> str:
        """ينشر تعليق على الـPR، أو يعدّل تعليقنا السابق (comment_id). يرجّع رقم التعليق."""

    def set_status(self, repo: str, sha: str, state: str, description: str, context: str) -> None:
        """حالة الـcommit (pending أو success أو failure أو error)."""

    def head_sha(self, repo: str, branch: str) -> str:
        """آخر commit على الفرع الآن."""

    def fetch_source(self, repo: str, sha: str, dest: Path) -> None:
        """ينزّل الكود على commit محدد إلى مجلد."""

    def push_fix(self, repo: str, branch: str, expected_head: str, diff: str, message: str) -> str:
        """يطبّق الـdiff ويرفعه commit جديد على الفرع، بشرط الفرع ما تحرّك. يرجّع رقم الـcommit الجديد."""


class _NoRedirect(urllib.request.HTTPRedirectHandler):
    def redirect_request(self, *args, **kwargs):  # نتبع التحويل بأنفسنا عشان التوكن ما يروح لموقع ثاني
        return None


class GitHubApi:
    def __init__(self, token: str, api_url: str = "https://api.github.com",
                 remote: Callable[[str], str] = lambda repo: f"https://github.com/{repo}.git", timeout: int = 30):
        self._token, self.api_url, self.remote, self.timeout = token, api_url.rstrip("/"), remote, timeout

    # --- طلبات API ---

    def _headers(self) -> dict[str, str]:
        return {"Authorization": f"Bearer {self._token}", "Accept": "application/vnd.github+json",
                "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "yaqidh"}

    def _call(self, method: str, path: str, body: dict | None = None):
        data = json.dumps(body).encode() if body is not None else None
        req = urllib.request.Request(self.api_url + path, data=data, method=method, headers=self._headers())
        try:
            with urllib.request.urlopen(req, timeout=self.timeout) as resp:  # noqa: S310 - الرابط من الإعدادات
                raw = resp.read()
        except urllib.error.HTTPError as e:
            raise GitHubError(f"GitHub رفض الطلب (HTTP {e.code})") from e
        except OSError as e:
            raise GitHubError("ما قدرنا نتصل بـ GitHub") from e
        return json.loads(raw) if raw else {}

    def post_comment(self, repo: str, pull_request: int, body: str, comment_id: str = "") -> str:
        check_repo(repo)
        if comment_id:
            if not comment_id.isdigit():
                raise GitHubError("رقم التعليق غير صالح")
            return str(self._call("PATCH", f"/repos/{repo}/issues/comments/{comment_id}", {"body": body})["id"])
        return str(self._call("POST", f"/repos/{repo}/issues/{int(pull_request)}/comments", {"body": body})["id"])

    def set_status(self, repo: str, sha: str, state: str, description: str, context: str) -> None:
        check_repo(repo)
        if state not in STATES or not re.fullmatch(r"[0-9a-f]{7,64}", sha):
            raise GitHubError("حالة أو commit غير صالح")
        self._call("POST", f"/repos/{repo}/statuses/{sha}",
                   {"state": state, "description": description[:140], "context": context})

    def head_sha(self, repo: str, branch: str) -> str:
        check_repo(repo), check_branch(branch)
        return self._call("GET", f"/repos/{repo}/branches/{quote(branch, safe='')}")["commit"]["sha"]

    # --- الكود ---

    def fetch_source(self, repo: str, sha: str, dest: Path) -> None:
        check_repo(repo)
        if not re.fullmatch(r"[0-9a-f]{7,64}", sha):
            raise GitHubError("commit غير صالح")
        opener = urllib.request.build_opener(_NoRedirect)
        req = urllib.request.Request(f"{self.api_url}/repos/{repo}/tarball/{sha}", headers=self._headers())
        try:
            try:
                resp = opener.open(req, timeout=self.timeout)
            except urllib.error.HTTPError as e:
                if e.code not in (301, 302, 307) or not e.headers.get("Location"):
                    raise
                # الرابط الموقّع نفسه يكفي: ما نرسل التوكن لأي موقع غير api.github.com
                resp = urllib.request.urlopen(urllib.request.Request(e.headers["Location"], headers={"User-Agent": "yaqidh"}),
                                              timeout=self.timeout)  # noqa: S310
            with resp, tempfile.TemporaryFile() as tmp:
                size = 0
                while chunk := resp.read(1024 * 1024):
                    size += len(chunk)
                    if size > MAX_SOURCE_BYTES:
                        raise GitHubError("حجم الكود أكبر من المسموح")
                    tmp.write(chunk)
                tmp.seek(0)
                _extract(tmp, Path(dest))
        except urllib.error.HTTPError as e:
            raise GitHubError(f"GitHub رفض تنزيل الكود (HTTP {e.code})") from e
        except (OSError, tarfile.TarError) as e:
            raise GitHubError("ما قدرنا ننزّل الكود") from e

    # --- رفع الإصلاح ---

    def push_fix(self, repo: str, branch: str, expected_head: str, diff: str, message: str) -> str:
        check_repo(repo), check_branch(branch)
        env = {**os.environ, "GIT_TERMINAL_PROMPT": "0"}
        url = self.remote(repo)
        if url.startswith("https://") and self._token:
            # التوكن في متغيرات البيئة (مو في رابط ولا في وسائط الأمر)، فما يظهر في قائمة العمليات ولا في ملفات git.
            basic = base64.b64encode(f"x-access-token:{self._token}".encode()).decode()
            env.update(GIT_CONFIG_COUNT="1", GIT_CONFIG_KEY_0="http.extraheader",
                       GIT_CONFIG_VALUE_0=f"Authorization: Basic {basic}")
        with tempfile.TemporaryDirectory(prefix="yaqidh-push-") as tmp:
            work = Path(tmp) / "repo"

            def git(*args: str, input: str | None = None) -> str:
                proc = subprocess.run(["git", *args], cwd=work if work.exists() else tmp, env=env, input=input,
                                      capture_output=True, text=True, timeout=300)
                if proc.returncode != 0:
                    raise GitHubError(f"git فشل: {args[0]}")  # ما نعرض stderr: ممكن يحمل رابط
                return proc.stdout.strip()

            git("clone", "--quiet", "--depth", "1", "--branch", branch, url, str(work))
            if git("rev-parse", "HEAD") != expected_head:
                raise GitHubError("الفرع تحرّك بعد الإثبات")
            if not diff.endswith("\n"):
                diff += "\n"
            git("apply", "-p1", "--whitespace=nowarn", "-", input=diff)
            git("add", "-A")
            git("-c", "user.name=Yaqidh", "-c", "user.email=yaqidh@users.noreply.github.com", "commit", "--quiet", "-m", message)
            git("push", "--quiet", "origin", f"HEAD:refs/heads/{branch}")  # بدون force: لو أحد سبقنا يفشل
            return git("rev-parse", "HEAD")


def _extract(fileobj, dest: Path) -> None:
    """يفك أرشيف GitHub (tar.gz) ويشيل المجلد الأول. يرفض المسارات الخارجة والروابط والملفات الخاصة."""
    dest = dest.resolve()
    dest.mkdir(parents=True, exist_ok=True)
    with tarfile.open(fileobj=fileobj, mode="r:gz") as tar:
        for member in tar:
            parts = Path(member.name).parts[1:]
            if not parts or member.name.startswith("/") or ".." in parts:
                continue
            target = dest.joinpath(*parts).resolve()
            if dest not in target.parents:
                continue
            if member.isdir():
                target.mkdir(parents=True, exist_ok=True)
            elif member.isfile():
                target.parent.mkdir(parents=True, exist_ok=True)
                with tar.extractfile(member) as src, open(target, "wb") as out:
                    out.write(src.read())
            # روابط وملفات خاصة: نتجاهلها


class NoGitHub:
    """لما GITHUB_TOKEN غير مضبوط: كل عملية تقول السبب بوضوح بدل ما تنهار."""

    def _fail(self, *_a, **_k):
        raise GitHubError("GITHUB_TOKEN غير مضبوط")

    post_comment = set_status = head_sha = fetch_source = push_fix = _fail
