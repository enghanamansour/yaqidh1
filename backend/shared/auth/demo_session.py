# جلسات الدخول لعرض اللوحة محلياً (كتبها محمد): دور واحد من developer أو qa أو security بكلمة سر تجريبية، والجلسة تنتهي بعد ساعة.
# الجلسات ومحاولات الدخول الفاشلة تنحفظ في ملف SQLite (مو في ذاكرة البرنامج)، فتصلح مع أكثر من عملية، وما نحتاج أقفال.
# للبيانات التجريبية فقط. دخول الـAPI الحقيقي يتم بالتوكن في auth.py، والاثنان يمرّون على نفس فحص الدور (current_principal).

"""Role sessions for the local demo only."""
from hashlib import pbkdf2_hmac
from secrets import compare_digest, token_urlsafe
import hashlib
import re
import sqlite3
import unicodedata
from pathlib import Path
from time import time

# Store salted hashes only. These shared accounts are for synthetic data only.
# نخزن بصمات مملحة فقط، وهذه الحسابات المشتركة للبيانات التجريبية فقط.
ACCOUNTS = {
    # Demo administrator can preview all workspaces.
    # المشرف التجريبي يستطيع معاينة مساحات العمل الثلاث.
    "admin": ("4079960f9b8216d3081a67bc42eef53d", "7b70056748e9c347cd5c04b8c9973f0310c05231b889db69a1e3753b75dd6615"),
    "developer": ("7df073f902cdc0c3c6d20a3c19ce5aac", "69e2a6c1eaeb0c7ec10131770bda007b0784a45ef97cafb804514c0a53f5ab08"),
    "qa": ("c7262c8208e85b0776ba13da297e9bf8", "9895533b3fb92ed7f39b576cd20eb74f3b1a2eae911b140b304df4e19c2dad12"),
    "security": ("e87225fb9787d89610067129cbc1ea52", "fd1701af3c929926b3a85f0e5bf3ee32a137b538f68c9d9d85de99ce8f37f1bd"),
}
LIFETIME = 3600
MAX_FAILURES_PER_MINUTE = 10
_db_path = Path("data") / "sessions.db"


def configure(path) -> None:
    """مكان ملف الجلسات. التطبيق يحدده من مجلد البيانات."""
    global _db_path
    _db_path = Path(path)


def _connect() -> sqlite3.Connection:
    _db_path.parent.mkdir(parents=True, exist_ok=True)
    db = sqlite3.connect(_db_path, timeout=10, isolation_level=None)  # isolation_level=None: نتحكم بالمعاملات بأنفسنا
    db.execute("CREATE TABLE IF NOT EXISTS sessions (token_hash TEXT PRIMARY KEY, role TEXT NOT NULL, expires REAL NOT NULL)")
    db.execute("CREATE TABLE IF NOT EXISTS failures (at REAL NOT NULL)")
    # Keep registered users separate from the four reserved demo identities.
    # نفصل حسابات التسجيل عن أسماء العرض الأربعة المحجوزة.
    db.execute("CREATE TABLE IF NOT EXISTS members (username TEXT PRIMARY KEY, salt TEXT NOT NULL, digest TEXT NOT NULL)")
    # Preserve existing accounts as developer previews during the one-time migration.
    # نحتفظ بالحسابات القديمة ونبقيها على لوحة المطوّر عند ترقية الجدول.
    if "workspace" not in {row[1] for row in db.execute("PRAGMA table_info(members)")}:
        db.execute("BEGIN IMMEDIATE")
        if "workspace" not in {row[1] for row in db.execute("PRAGMA table_info(members)")}:
            db.execute("ALTER TABLE members ADD COLUMN workspace TEXT NOT NULL DEFAULT 'developer'")
        db.execute("COMMIT")
    return db


def _hash(token: str) -> str:
    # نحفظ بصمة البطاقة فقط، فلو تسرّب الملف ما تنسرق جلسات شغالة.
    return hashlib.sha256(token.encode()).hexdigest()


def session_role(token):
    # Expire server-side sessions even if a browser retains a cookie.
    # ننهي الجلسات على الخادم حتى لو احتفظ المتصفح بملف الارتباط.
    if not token:
        return None
    db = _connect()
    try:
        db.execute("DELETE FROM sessions WHERE expires <= ?", (time(),))
        row = db.execute("SELECT role FROM sessions WHERE token_hash = ?", (_hash(token),)).fetchone()
        return row[0] if row else None
    finally:
        db.close()


def logout(token):
    db = _connect()
    try:
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash(token or ""),))
    finally:
        db.close()


# Only allow local preview access. Registration never accepts a privileged role.
# التسجيل يعطي معاينة المطور فقط ولا يقبل تحديد صلاحيات إدارية.
def dashboard_role(role):
    # Expose the workspace, keeping the preview marker internal.
    # نعرض اسم اللوحة فقط ونحتفظ بتمييز حسابات المعاينة داخل الخادم.
    if role == "member":
        return "developer"
    return role.removeprefix("member:") if role else None


def can_view(role, workspace):
    if workspace not in ("developer", "qa", "security"):
        return False
    return dashboard_role(role) in ("admin", workspace)


def register(username, password, workspace):
    if workspace not in ("developer", "qa", "security"):
        raise ValueError
    if not isinstance(username, str) or not re.fullmatch(r"[a-zA-Z0-9_]{3,32}", username):
        raise ValueError
    # Enforce signup rules independently of the browser. Spaces are not symbols.
    # نتحقق من شروط التسجيل على الخادم ولا نعد المسافات رموزًا خاصة.
    if (not isinstance(password, str) or not 8 <= len(password) <= 128
            or not all(re.search(pattern, password) for pattern in ("[A-Z]", "[a-z]", "[0-9]"))
            or not any(unicodedata.category(c)[0] in "PS" for c in password)):
        raise ValueError
    username = username.lower()
    if username in {*ACCOUNTS, "system", "member", "admin", "developer", "security", "qa"}:
        return False

    # Use a unique salt and rely on SQLite uniqueness for simultaneous signups.
    # لكل حساب ملح مستقل وتمنع قاعدة البيانات تكرار الاسم حتى عند التسجيل المتزامن.
    salt = token_urlsafe(24)
    digest = pbkdf2_hmac("sha256", password.encode(), salt.encode(), 600000).hex()
    db = _connect()
    try:
        return db.execute("INSERT OR IGNORE INTO members (username,salt,digest,workspace) VALUES (?,?,?,?)", (username, salt, digest, workspace)).rowcount == 1
    finally:
        db.close()


def login(role, password, previous, username=None):
    # Limit failed attempts on this local instance and rotate the session on success.
    # نحد محاولات الدخول الفاشلة محليًا ونصدر جلسة جديدة عند النجاح.
    db = _connect()
    try:
        now = time()
        db.execute("DELETE FROM failures WHERE at <= ?", (now - 60,))
        if db.execute("SELECT COUNT(*) FROM failures").fetchone()[0] >= MAX_FAILURES_PER_MINUTE:
            raise PermissionError
        ok = False
        # Derive membership from stored credentials, never a client-supplied role.
        # الحساب الشخصي يستمد صلاحياته من بيانات الخادم فقط.
        credentials = None
        if username is not None:
            if isinstance(username, str):
                name = username.strip().lower()
                if name in ACCOUNTS:
                    role, credentials = name, ACCOUNTS[name]
                else:
                    row = db.execute("SELECT salt,digest,workspace FROM members WHERE username=?", (name,)).fetchone()
                    if row:
                        credentials = row[:2]
                        role = "member:" + row[2]
        elif isinstance(role, str):
            credentials = ACCOUNTS.get(role)
        if credentials and isinstance(password, str):
            salt, expected = credentials
            # الحساب الثقيل (حوالي ثلث ثانية عمداً) ما يمسك أي قفل، فبقية المستخدمين ما ينتظرون.
            actual = pbkdf2_hmac("sha256", password.encode(), salt.encode(), 600000)
            ok = compare_digest(actual, bytes.fromhex(expected))
        if not ok:
            db.execute("INSERT INTO failures (at) VALUES (?)", (now,))
            return None
        token = token_urlsafe(32)
        db.execute("BEGIN IMMEDIATE")  # الحذف والإضافة تصير كلها أو ما تصير
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash(previous or ""),))
        db.execute("INSERT INTO sessions (token_hash, role, expires) VALUES (?, ?, ?)", (_hash(token), role, now + LIFETIME))
        db.execute("COMMIT")
        return token
    finally:
        db.close()
