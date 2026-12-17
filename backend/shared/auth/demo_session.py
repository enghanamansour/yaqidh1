# جلسات الدخول لعرض اللوحة محلياً (كتبها محمد): دور واحد من developer أو qa أو security بكلمة سر تجريبية، والجلسة تنتهي بعد ساعة.
# الجلسات ومحاولات الدخول الفاشلة تنحفظ في ملف SQLite (مو في ذاكرة البرنامج)، فتصلح مع أكثر من عملية، وما نحتاج أقفال.
# للبيانات التجريبية فقط. دخول الـAPI الحقيقي يتم بالتوكن في auth.py، والاثنان يمرّون على نفس فحص الدور (current_principal).

"""Role sessions for the local demo only."""
from hashlib import pbkdf2_hmac
from secrets import compare_digest, token_urlsafe
import hashlib
import sqlite3
from pathlib import Path
from time import time

# Store salted hashes only. These shared accounts are for synthetic data only.
# نخزن بصمات مملحة فقط، وهذه الحسابات المشتركة للبيانات التجريبية فقط.
ACCOUNTS = {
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


def login(role, password, previous):
    # Limit failed attempts on this local instance and rotate the session on success.
    # نحد محاولات الدخول الفاشلة محليًا ونصدر جلسة جديدة عند النجاح.
    db = _connect()
    try:
        now = time()
        db.execute("DELETE FROM failures WHERE at <= ?", (now - 60,))
        if db.execute("SELECT COUNT(*) FROM failures").fetchone()[0] >= MAX_FAILURES_PER_MINUTE:
            raise PermissionError
        ok = False
        if isinstance(role, str) and role in ACCOUNTS and isinstance(password, str):
            salt, expected = ACCOUNTS[role]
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
