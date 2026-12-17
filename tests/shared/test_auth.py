# اختبارات الدخول والأدوار.
import pytest
from fastapi import Depends, FastAPI
from fastapi.testclient import TestClient

from backend.shared.auth import Authenticator, Principal, parse_users, require_role


# --- الدخول ---

def test_users_are_parsed_and_bad_input_fails_loudly():
    users = parse_users("sara:security:t1, hana:developer:t2")
    assert users["t1"] == Principal("sara", "security")
    for bad in ["sara:boss:t1", "sara:security", "a:qa:t,b:qa:t", "::"]:
        with pytest.raises(ValueError):
            parse_users(bad)


def make_app():
    app = FastAPI()
    app.state.auth = Authenticator(parse_users("sara:security:t1,hana:developer:t2"), system_token="sys")

    @app.get("/sec")
    def sec(p: Principal = Depends(require_role("security"))):
        return {"who": p.name}

    @app.get("/dev")
    def dev(p: Principal = Depends(require_role("developer", "system"))):
        return {"who": p.name}

    return TestClient(app)


def test_role_is_decided_by_the_server_from_the_token():
    c = make_app()
    h = lambda t: {"Authorization": f"Bearer {t}"}
    assert c.get("/sec").status_code == 401
    assert c.get("/sec", headers=h("nope")).status_code == 401
    assert c.get("/sec", headers=h("t1")).json() == {"who": "sara"}
    assert c.get("/sec", headers=h("t2")).status_code == 403  # مطوّر ما يوافق أمنياً
    assert c.get("/dev", headers=h("sys")).json() == {"who": "system"}
    assert c.get("/dev", headers=h("t1")).status_code == 403


def test_empty_system_token_never_matches_an_empty_header():
    assert Authenticator({}, "").identify("") is None
