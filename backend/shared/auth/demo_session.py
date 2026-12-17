# جلسات الدخول لعرض اللوحة محلياً (كتبها محمد): دور واحد من developer أو qa أو security بكلمة سر تجريبية، والجلسة تنتهي بعد ساعة.
# للبيانات التجريبية فقط. دخول الـAPI الحقيقي يتم بالتوكن في auth.py، والاثنان يمرّون على نفس فحص الدور (current_principal).

"""Role sessions for the local demo only."""
from hashlib import pbkdf2_hmac
from secrets import compare_digest, token_urlsafe
from threading import Lock
from time import monotonic

# Store salted hashes only. These shared accounts are for synthetic data only.
# نخزن بصمات مملحة فقط، وهذه الحسابات المشتركة للبيانات التجريبية فقط.
ACCOUNTS = {
    "developer": ("7df073f902cdc0c3c6d20a3c19ce5aac", "69e2a6c1eaeb0c7ec10131770bda007b0784a45ef97cafb804514c0a53f5ab08"),
    "qa": ("c7262c8208e85b0776ba13da297e9bf8", "9895533b3fb92ed7f39b576cd20eb74f3b1a2eae911b140b304df4e19c2dad12"),
    "security": ("e87225fb9787d89610067129cbc1ea52", "fd1701af3c929926b3a85f0e5bf3ee32a137b538f68c9d9d85de99ce8f37f1bd"),
}
LIFETIME = 3600
LOCK = Lock()  # الطلبات تشتغل بالتوازي. القفل للحظة قصيرة فقط حول قائمة الجلسات، والحساب الثقيل (البصمة) خارجه
_sessions = {}
_failures = []


def session_role(token):
    # Expire server-side sessions even if a browser retains a cookie.
    # ننهي الجلسات على الخادم حتى لو احتفظ المتصفح بملف الارتباط.
    now = monotonic()
    with LOCK:
        for key, (_, expiry) in list(_sessions.items()):
            if expiry <= now:
                del _sessions[key]
        return _sessions.get(token, (None, 0))[0]


def logout(token):
    with LOCK:
        _sessions.pop(token, None)


def login(role, password, previous):
    # Limit failed attempts on this local instance and rotate the session on success.
    # نحد محاولات الدخول الفاشلة محليًا ونصدر جلسة جديدة عند النجاح.
    now = monotonic()
    with LOCK:
        _failures[:] = [stamp for stamp in _failures if now - stamp < 60]
        if len(_failures) >= 10:
            raise PermissionError
    ok = False
    if isinstance(role, str) and role in ACCOUNTS and isinstance(password, str):
        salt, expected = ACCOUNTS[role]
        # الحساب الثقيل (حوالي ثلث ثانية عمداً) خارج القفل، عشان تسجيل دخول واحد ما يوقف بقية المستخدمين.
        actual = pbkdf2_hmac("sha256", password.encode(), salt.encode(), 600000)
        ok = compare_digest(actual, bytes.fromhex(expected))
    with LOCK:
        if ok:
            _sessions.pop(previous, None)
            token = token_urlsafe(32)
            _sessions[token] = (role, now + LIFETIME)
            return token
        _failures.append(now)
    return None
