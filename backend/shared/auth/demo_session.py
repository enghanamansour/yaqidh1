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
    "developer": ("5bb37aa9be587b24a6c64d79312d0230", "b716b9b67a6ecb71806037eaf850e8e5edc0d098793457115046359e4638f6e7"),
    "qa": ("22303d7910fc0b3ea1be1dc6fcb85f80", "1bf4d4a2a11c7f31c8671199ac6603d1161376fe946251a3865c662f5a9243e5"),
    "security": ("aeb18bc1d3d49cfeb9052ab4e7936aa6", "050b9552d38866815842c5d242bd434fe0576a1f34e81ca3ddbb5a1833250e46"),
}
LIFETIME = 3600
MAX_FAILURES_PER_MINUTE = 10
_db_path = Path("data") / "sessions.db"


def configure(path) -> None:
    """مكان ملف الجلسات. التطبيق يحدده من مجلد البيانات."""
    global _db_path
    _db_path = Path(path)


# العرض العام بدون ملفات: التوكن هو اسم الدور نفسه، وكل ما وراه بيانات وهمية خاصة بالزائر.
_stateless = False
_PUBLIC_ROLES = ("developer", "qa", "security")


def stateless(on: bool) -> None:
    global _stateless
    _stateless = on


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
    # Associate preview sessions with their owner for targeted revocation.
    # نربط جلسات المعاينة بأصحابها لإنهاء جلسات الحساب المعدل فقط.
    db.execute("PRAGMA foreign_keys=ON")
    db.execute("CREATE TABLE IF NOT EXISTS owners (token TEXT PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE, username TEXT NOT NULL)")
    # Migrate once under a write lock, preserving previous account history.
    # نرحّل الحسابات والسجل مرة واحدة داخل معاملة تمنع تداخل الكتابات.
    if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='identities'").fetchone():
        db.execute("BEGIN IMMEDIATE")
        if not db.execute("SELECT 1 FROM sqlite_master WHERE type='table' AND name='identities'").fetchone():
            db.execute("""CREATE TABLE identities (id INTEGER PRIMARY KEY AUTOINCREMENT,
                       username TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'active')""")
            db.execute("CREATE UNIQUE INDEX current_name ON identities(username) WHERE state!='removed'")
            db.execute("""CREATE TABLE account_log (user_id INTEGER REFERENCES identities(id),
                       action TEXT, workspace TEXT, at REAL)""")
            db.execute("CREATE TABLE IF NOT EXISTS workspace_changes (username TEXT, workspace TEXT, at REAL)")
            db.execute("CREATE TABLE IF NOT EXISTS removed_users (username TEXT PRIMARY KEY, workspace TEXT, at REAL)")
            db.execute("INSERT INTO identities(username) SELECT username FROM members")
            db.executemany("INSERT INTO identities(username) VALUES (?)", [(key,) for key in ACCOUNTS])
            db.execute("INSERT OR IGNORE INTO identities(username) SELECT username FROM removed_users")
            db.execute("UPDATE identities SET state='removed' WHERE username IN (SELECT username FROM removed_users)")
            db.execute("""INSERT INTO account_log SELECT id,'workspace',workspace,at
                          FROM workspace_changes JOIN identities USING(username)""")
            db.execute("""INSERT INTO account_log SELECT id,'remove',workspace,at
                          FROM removed_users JOIN identities USING(username)""")
        db.commit()
    # Profile and notification preferences belong to one permanent identity.
    # نربط بيانات الملف وقراءة الإشعارات بالهوية الدائمة.
    db.execute("""CREATE TABLE IF NOT EXISTS developer_profiles
                  (uid INTEGER PRIMARY KEY REFERENCES identities(id), display TEXT DEFAULT '')""")
    db.execute("""CREATE TABLE IF NOT EXISTS seen_reports
                  (uid INTEGER REFERENCES identities(id), report TEXT, version TEXT, PRIMARY KEY(uid,report))""")
    return db


# Match the permanent ID as well as the name, so stale pages cannot affect a replacement account.
# نطابق المعرّف الثابت مع الاسم حتى لا تؤثر صفحة قديمة في حساب جديد يحمل الاسم نفسه.
def manage_user(uid, name, role, action, new=None):
    spaces = ("developer", "qa", "security")
    if name == "admin" or role not in spaces or action not in ("workspace", "remove", "disable", "enable"):
        return False
    fixed = name in ACCOUNTS
    if action == "workspace" and (fixed or new not in spaces or new == role):
        return False
    db = _connect()
    try:
        db.execute("BEGIN IMMEDIATE")
        row = db.execute("SELECT state FROM identities WHERE id=? AND username=? AND state!='removed'",
                         (uid, name)).fetchone()
        if not row or (action != "remove" and (row[0] == "disabled") != (action == "enable")):
            return False
        if fixed:
            if name != role:
                return False
        elif not db.execute("SELECT 1 FROM members WHERE username=? AND workspace=?", (name, role)).fetchone():
            return False

        # Retain the audit identity, but erase personal credentials on permanent removal.
        # نحتفظ بهوية السجل ونزيل بيانات دخول الحساب الشخصي عند الحذف النهائي.
        if action == "workspace":
            db.execute("UPDATE members SET workspace=? WHERE username=?", (new, name))
        else:
            state = {"enable": "active", "disable": "disabled", "remove": "removed"}[action]
            db.execute("UPDATE identities SET state=? WHERE id=?", (state, uid))
            if action == "remove":
                db.execute("DELETE FROM developer_profiles WHERE uid=?", (uid,))
                db.execute("DELETE FROM seen_reports WHERE uid=?", (uid,))
                db.execute("DELETE FROM members WHERE username=?", (name,))
        if action != "enable":
            if fixed:
                db.execute("DELETE FROM sessions WHERE role=?", (name,))
            else:
                db.execute("""DELETE FROM sessions WHERE token_hash IN (SELECT token FROM owners WHERE username=?)
                              OR (role LIKE 'member%' AND token_hash NOT IN (SELECT token FROM owners))""", (name,))
        db.execute("INSERT INTO account_log VALUES (?,?,?,?)", (uid, action, new or role, time()))
        db.commit()
        return True
    finally:
        db.close()


# Resolve history by ID, never by a reusable username.
# نربط السجل بالمعرّف بدلًا من الاسم القابل لإعادة الاستخدام.
def admin_snapshot():
    db = _connect()
    try:
        db.execute("BEGIN")
        users = [dict(uid=uid, name=name, role=space or name, fixed=space is None, disabled=state=="disabled")
                 for uid, name, space, state in db.execute("""SELECT id,username,workspace,state FROM identities
                    LEFT JOIN members USING(username) WHERE state!='removed' AND username!='admin'
                    ORDER BY workspace IS NULL,id DESC""")]
        changes = [dict(uid=uid, name=name, role=role, at=at, action=action)
                   for uid, name, role, at, action in db.execute("""SELECT id,username,workspace,at,action
                   FROM account_log JOIN identities ON user_id=id ORDER BY at DESC LIMIT 100""")]
        return dict(users=users, changes=changes, sessions=db.execute(
            "SELECT count(*) FROM sessions WHERE role != 'admin' AND expires>?", (time(),)).fetchone()[0])
    finally:
        db.close()


def _hash(token: str) -> str:
    # نحفظ بصمة البطاقة فقط، فلو تسرّب الملف ما تنسرق جلسات شغالة.
    return hashlib.sha256(token.encode()).hexdigest()


def enter(role, previous):
    """جلسة لحساب العرض بدون كلمة مرور. المستدعي يتأكد أن وضع التجربة مفعّل والطلب من نفس الجهاز."""
    if _stateless:
        return role if role in _PUBLIC_ROLES else None
    if role not in ("developer", "qa", "security") or role not in ACCOUNTS:
        return None
    db = _connect()
    try:
        # A demo account the admin disabled stays closed.
        # حساب العرض اللي عطّله المشرف يبقى مقفول.
        if not db.execute("SELECT 1 FROM identities WHERE username=? AND state='active'", (role,)).fetchone():
            return None
        token = token_urlsafe(32)
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash(previous or ""),))
        db.execute("INSERT INTO sessions (token_hash, role, expires) VALUES (?, ?, ?)", (_hash(token), role, time() + LIFETIME))
        return token
    finally:
        db.close()


def session_role(token):
    if _stateless:
        return token if token in _PUBLIC_ROLES else ""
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
    if _stateless:
        return None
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
    _validate_password(password)
    username = username.lower()
    if username in {*ACCOUNTS, "system", "member", "admin", "developer", "security", "qa"}:
        return False

    # Use a unique salt and rely on SQLite uniqueness for simultaneous signups.
    # لكل حساب ملح مستقل وتمنع قاعدة البيانات تكرار الاسم حتى عند التسجيل المتزامن.
    salt = token_urlsafe(24)
    digest = pbkdf2_hmac("sha256", password.encode(), salt.encode(), 600000).hex()
    db = _connect()
    try:
        # Every registration gets a new identity even when the old name is reused.
        # يحصل كل تسجيل على معرّف جديد حتى عند إعادة استخدام اسم محذوف.
        db.execute("BEGIN IMMEDIATE")
        if not db.execute("INSERT OR IGNORE INTO identities(username) VALUES (?)", (username,)).rowcount:
            return False
        db.execute("INSERT INTO members VALUES (?,?,?,?)", (username, salt, digest, workspace))
        db.commit()
        return True
    finally:
        db.close()


def login(role, password, previous, username=None, *, admin_only=False):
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
                    row = db.execute("SELECT salt,digest,workspace,id FROM members JOIN identities USING(username) WHERE username=? AND state='active'", (name,)).fetchone()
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
        # Reject other identities before issuing or replacing a session.
        # نرفض الحسابات الأخرى قبل إصدار جلسة أو استبدال الجلسة الحالية.
        if not ok or (admin_only and role != "admin"):
            db.execute("INSERT INTO failures (at) VALUES (?)", (now,))
            return None
        token = token_urlsafe(32)
        db.execute("BEGIN IMMEDIATE")  # الحذف والإضافة تصير كلها أو ما تصير
        # Recheck status and the verified ID after password hashing.
        # نتحقق من حالة الحساب ومعرّفه مجددًا بعد فحص كلمة المرور.
        identity = db.execute("SELECT id FROM identities WHERE username=? AND state='active'",
                              (role if role in ACCOUNTS else name,)).fetchone()
        if not identity or (role.startswith("member:") and identity[0] != row[3]):
            return None
        db.execute("DELETE FROM sessions WHERE token_hash = ?", (_hash(previous or ""),))
        db.execute("INSERT INTO sessions (token_hash, role, expires) VALUES (?, ?, ?)", (_hash(token), role, now + LIFETIME))
        # Recheck the workspace under lock after password verification.
        # نعيد التحقق من المساحة داخل المعاملة بعد التحقق من كلمة المرور.
        if role.startswith("member:"):
            if not db.execute("SELECT 1 FROM members WHERE username=? AND workspace=?", (name, role[7:])).fetchone():
                return None
            db.execute("INSERT INTO owners VALUES (?,?)", (_hash(token), name))
        db.execute("COMMIT")
        return token
    finally:
        db.close()


# Apply the registration policy to password changes as well.
# نطبق سياسة التسجيل نفسها عند تغيير كلمة المرور.
def _validate_password(password):
    # Enforce signup rules independently of the browser. Spaces are not symbols.
    # نتحقق من شروط التسجيل على الخادم ولا نعد المسافات رموزًا خاصة.
    if (not isinstance(password, str) or not 8 <= len(password) <= 128
            or not all(re.search(pattern, password) for pattern in ("[A-Z]", "[a-z]", "[0-9]"))
            or not any(unicodedata.category(c)[0] in "PS" for c in password)):
        raise ValueError


def account_id(username):
    db = _connect()
    try:
        row = db.execute("SELECT id FROM identities WHERE username=? AND state='active'", (username.lower(),)).fetchone()
        return row[0] if row else None
    finally:
        db.close()


# Only a live developer session can resolve its own profile.
# نستخرج الهوية من جلسة مطوّر سارية دون قبول رقم حساب من المتصفح.
def developer_identity(token):
    if _stateless:  # نفس رد حساب العرض في النسخة المحلية
        return dict(uid=1, name="developer", personal=False, display="") if token == "developer" else None
    db = _connect()
    try:
        row = db.execute("""SELECT i.id,i.username,s.role,coalesce(p.display,'')
            FROM sessions s LEFT JOIN owners o ON o.token=s.token_hash
            JOIN identities i ON i.username=CASE WHEN s.role='developer' THEN 'developer' ELSE o.username END
            LEFT JOIN developer_profiles p ON p.uid=i.id
            WHERE s.token_hash=? AND s.expires>? AND i.state='active'
            AND s.role IN ('developer','member:developer')""", (_hash(token or ""), time())).fetchone()
        if row:
            return dict(uid=row[0], name=row[1], personal=row[2]=='member:developer', display=row[3])
    finally:
        db.close()


# Verify the previous password and revoke all sessions on rotation.
# نتحقق من كلمة المرور الحالية وننهي جميع جلسات الحساب عند تغييرها.
def edit_profile(token, display, current="", password=""):
    profile = developer_identity(token)
    if not profile or not profile["personal"] or not isinstance(display, str) or len(display)>60 or not display.isprintable():
        raise ValueError
    db = _connect()
    try:
        uid, name = profile["uid"], profile["name"]
        if password or current:
            _validate_password(password)
            if not isinstance(current, str) or not current or len(current)>128 or current == password:
                raise ValueError
            if db.execute("SELECT COUNT(*) FROM failures WHERE at>?", (time()-60,)).fetchone()[0] >= MAX_FAILURES_PER_MINUTE:
                raise PermissionError
            old = db.execute("SELECT salt,digest FROM members WHERE username=?", (name,)).fetchone()
            if not old or not compare_digest(pbkdf2_hmac("sha256", current.encode(), old[0].encode(), 600000).hex(), old[1]):
                db.execute("INSERT INTO failures VALUES (?)", (time(),))
                raise ValueError
            salt = token_urlsafe(24)
            digest = pbkdf2_hmac("sha256", password.encode(), salt.encode(), 600000).hex()
        db.execute("BEGIN IMMEDIATE")
        if developer_identity(token) != profile:
            raise ValueError
        if password:
            db.execute("UPDATE members SET salt=?,digest=? WHERE username=?", (salt,digest,name))
            db.execute("DELETE FROM sessions WHERE token_hash IN (SELECT token FROM owners WHERE username=?)", (name,))
        db.execute("INSERT OR REPLACE INTO developer_profiles VALUES (?,?)", (uid,display.strip()))
        db.commit()
    finally:
        db.close()


# Record only versions actually returned to this developer.
# نحفظ حالة القراءة لنسخ التقارير التي ظهرت لهذا المطوّر فقط.
def report_reads(uid, updates=()):
    db = _connect()
    try:
        db.executemany("INSERT OR REPLACE INTO seen_reports VALUES (?,?,?)", [(uid,k,v) for k,v in updates])
        return dict(db.execute("SELECT report,version FROM seen_reports WHERE uid=?", (uid,)))
    finally:
        db.close()
