# اختبارات الإعدادات.
from backend.shared.settings import load_settings, read_env_file


def test_env_file_is_read_and_blank_values_are_ignored(tmp_path):
    f = tmp_path / ".env"
    f.write_text("# تعليق\nLLM_MODEL=abc\nLLM_API_KEY=\nAPI_TOKEN='tok'\n", encoding="utf-8")
    assert read_env_file(f) == {"LLM_MODEL": "abc", "API_TOKEN": "tok"}


def test_real_environment_beats_the_file(tmp_path):
    f = tmp_path / ".env"
    f.write_text("LLM_MODEL=from-file\n", encoding="utf-8")
    assert load_settings(f, {"LLM_MODEL": "from-env"}).llm_model == "from-env"


def test_defaults_and_secrets_are_never_printed(tmp_path):
    s = load_settings(tmp_path / "none", {"LLM_API_KEY": "sk-secret"})
    assert s.max_fix_attempts == 3 and s.sandbox_image == "yaqidh-sandbox"
    assert "sk-secret" not in repr(s)
