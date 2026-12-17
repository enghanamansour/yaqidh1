# اختبارات التطبيق التجريبي: تتأكد إن الصفحات الأساسية تشتغل، عشان يقظ يكشف أي إصلاح يكسر التطبيق.
import importlib
import os
import sys
import tempfile
from pathlib import Path

import pytest

# نحمّل التطبيق كحزمة سواء كان المجلد اسمه demo_app أو غيره (داخل النسخة المعزولة اسمه work).
PKG = Path(__file__).resolve().parents[1]


@pytest.fixture()
def client():
    os.environ["MAKTABTI_DB"] = str(Path(tempfile.mkdtemp()) / "test.db")
    sys.path.insert(0, str(PKG.parent))
    try:
        module = importlib.import_module(PKG.name + ".app")
    finally:
        sys.path.pop(0)
    return module.app.test_client()


@pytest.mark.parametrize("url", ["/", "/books", "/books?category=Fiction", "/books/1", "/search?q=sap", "/cover/1.svg", "/login"])
def test_public_pages_load(client, url):
    assert client.get(url).status_code == 200


def test_missing_book_is_404(client):
    assert client.get("/books/999").status_code == 404


def test_cart_needs_login_then_works(client):
    assert client.get("/cart").status_code == 302
    login = client.post("/login", data={"email": "sara@example.com", "password": "books2024"})
    assert login.status_code == 302
    assert client.post("/cart/add/1").status_code == 302
    assert b"The Alchemist" in client.get("/cart").data
    assert client.post("/cart/remove/1").status_code == 302
