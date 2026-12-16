# زر التشغيل: يشغّل الـ API ويجمع مسارات المراحل الثلاث.

"""Run the local demo with python backend/app.py."""
import json
from http.cookies import SimpleCookie, CookieError
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from threading import Lock
from pathlib import Path
from urllib.parse import urlsplit, parse_qs

if __package__:
    from .shared import auth
else:
    from shared import auth

# Serve only the dashboard assets from loopback. Never expose the project directory.
# نعرض ملفات الواجهة المحددة على الجهاز نفسه دون إتاحة مجلد المشروع.
ROOT = Path(__file__).resolve().parents[1] / "frontend"
HOST = "127.0.0.1:8766"
ASSETS = {"index.html": "text/html", "developer.js": "text/javascript",
          "developer.css": "text/css", "developer-data.js": "text/javascript",
          "yaqidh-round-loop-dark.png": "image/png", "yaqidh-round-loop-light.png": "image/png"}


session_lock = Lock()


class DemoHandler(BaseHTTPRequestHandler):
    def reply(self, status, body=b"", mime="application/json", cookie=None):
        self.send_response(status)
        self.send_header("Content-Type", mime)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("X-Frame-Options", "DENY")
        if cookie is not None:
            age = auth.LIFETIME if cookie else 0
            self.send_header("Set-Cookie", f"yaqidh_demo={cookie}; Path=/; HttpOnly; SameSite=Strict; Max-Age={age}")
        self.end_headers()
        self.wfile.write(body)

    def token(self):
        try:
            item = SimpleCookie(self.headers.get("Cookie", "")).get("yaqidh_demo")
            return item.value if item else ""
        except CookieError:
            return ""

    def do_GET(self):
        # Role selection in a URL never authorizes access to report data.
        # اختيار الدور في الرابط لا يمنح صلاحية قراءة التقارير.
        if self.headers.get("Host") != HOST:
            return self.reply(403)
        url = urlsplit(self.path)
        with session_lock:
            role = auth.session_role(self.token())
        if url.path == "/api/session":
            return self.reply(200, json.dumps({"role": role}).encode())
        name = url.path.removeprefix("/") or "index.html"
        if name not in ASSETS:
            return self.reply(404)
        if name == "developer-data.js":
            requested = parse_qs(url.query).get("role", [""])[0]
            if not role or requested != role:
                return self.reply(403)
        self.reply(200, (ROOT / name).read_bytes(), ASSETS[name])

    def do_POST(self):
        # Reject cross-site requests and bound the size of the login payload.
        # نرفض الطلبات من مواقع أخرى ونحدد حجم بيانات الدخول.
        if self.headers.get("Host") != HOST or self.headers.get("Origin") != "http://" + HOST:
            return self.reply(403)
        if self.path == "/api/logout":
            with session_lock:
                auth.logout(self.token())
            return self.reply(204, cookie="")
        if self.path != "/api/login":
            return self.reply(404)
        try:
            size = int(self.headers.get("Content-Length", "0"))
            if not 0 < size <= 1024 or self.headers.get_content_type() != "application/json":
                return self.reply(400)
            payload = json.loads(self.rfile.read(size))
            if not isinstance(payload, dict):
                return self.reply(400)
            with session_lock:
                token = auth.login(payload.get("role"), payload.get("password"), self.token())
        except (ValueError, RecursionError):
            return self.reply(400)
        except PermissionError:
            return self.reply(429)
        if not token:
            return self.reply(401)
        self.reply(204, cookie=token)


if __name__ == "__main__":
    # Allow concurrent asset requests and limit idle connections.
    # نسمح بتحميل ملفات الواجهة بالتوازي ونحدد مهلة للاتصالات غير المستخدمة.
    DemoHandler.timeout = 3
    ThreadingHTTPServer(("127.0.0.1", 8766), DemoHandler).serve_forever()
