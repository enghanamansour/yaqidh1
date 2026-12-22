# اختبارات وضع النموذج الاختياري: مطفي افتراضياً، يختار من البدائل بس، وما يرسل كود ولا محتوى صفحة.
import json

import pytest

from backend.qa import QaSettings, load_qa_settings
from backend.qa.fix.choose import chooser, llm_chooser

ITEMS = ["book-item", "book-tile"]


def model(reply):
    sent = []

    def complete(system, user):
        sent.append(json.loads(user))
        return reply
    return complete, sent


def test_rules_mode_never_builds_a_model_client():
    assert chooser(QaSettings()) is None


@pytest.mark.parametrize("reply, picked", [("book-tile", "book-tile"), (" `book-item`\n", "book-item"),
                                           ("NONE", None), ("book-card", None), ("book-item, book-tile", None)])
def test_the_model_can_only_pick_one_of_the_candidates(reply, picked):
    complete, _ = model(reply)
    assert llm_chooser(complete)("البحث يلقى الكتب", "[data-testid=book-card]", "Paulo Coelho", ITEMS) == picked


def test_only_the_requirement_the_selector_the_expected_text_and_the_candidates_are_sent():
    complete, sent = model("book-item")
    llm_chooser(complete)("البحث يلقى الكتب", "[data-testid=book-card]", "Paulo Coelho", ITEMS)
    assert sent == [{"requirement": "البحث يلقى الكتب", "old_selector": "[data-testid=book-card]",
                     "element_shows": "Paulo Coelho", "candidates": ITEMS}]


@pytest.mark.parametrize("url", ["http://localhost:11434/v1", "http://127.0.0.1:8000/v1", "https://llm.example.com/v1"])
def test_llm_mode_accepts_a_local_model_or_https(url):
    s = load_qa_settings(None, {"QA_HEAL_MODE": "llm", "QA_LLM_BASE_URL": url, "QA_LLM_MODEL": "m"})
    assert s.heal_mode == "llm" and chooser(s) is not None


@pytest.mark.parametrize("env", [
    {"QA_HEAL_MODE": "auto"},
    {"QA_HEAL_MODE": "llm"},
    {"QA_HEAL_MODE": "llm", "QA_LLM_BASE_URL": "https://llm.example.com/v1"},
    {"QA_HEAL_MODE": "llm", "QA_LLM_BASE_URL": "http://llm.example.com/v1", "QA_LLM_MODEL": "m"},
])
def test_bad_llm_settings_are_refused(env):
    with pytest.raises(ValueError):
        load_qa_settings(None, env)


def test_the_api_key_is_not_printed():
    s = load_qa_settings(None, {"QA_HEAL_MODE": "llm", "QA_LLM_BASE_URL": "https://x.example/v1",
                                "QA_LLM_MODEL": "m", "QA_LLM_API_KEY": "secret-key"})
    assert "secret-key" not in repr(s)
