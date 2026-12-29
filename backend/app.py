# زر التشغيل: يشغّل الـ API ويجمع مسارات المراحل.
# تشغيل:  python -m backend.app   (يشغّل اللوحة والـAPI على http://127.0.0.1:8766)
# أو:  uvicorn backend.app:create_app --factory   (يقرأ الإعدادات من .env)
# مسارات QA تنضاف هنا بنفس الطريقة (app.include_router) لما تجهز.
from __future__ import annotations

from pathlib import Path

from fastapi import FastAPI

from backend import web
from backend.developer import api as developer_api
from backend.developer.fix import DEFAULT_RULES, RuleBasedFixProposer
from backend.developer.fix.blocks import BlockFixProposer
from backend.developer.github import GitHubApi, NoGitHub
from backend.developer.service import DeveloperService
from backend.developer.store import DeveloperStore
from backend.qa import QaService, QaSettings, load_qa_settings
from backend.qa import routes as qa_routes
from backend.qa.fix.choose import chooser
from backend.qa.fix.maktabti import RULES as STORE_RULES
from backend.qa.review import QaReview
from backend.qa.store import HealRegistry, QaStore
from backend.release import ReleaseFlow
from backend.security import routes as security_routes
from backend.security.fix import CodeProposer, openai_compatible
from backend.security.policy import load_policy
from backend.security.scanners import SemgrepTool, TrivyTool
from backend.security.service import SecurityService
from backend.security import demo as security_demo
from backend.security.store import SecurityStore
from backend.shared.auth import Authenticator, demo_session, parse_users
from backend.shared.fix import Sandbox
from backend.shared.settings import Settings, load_settings


def create_app(settings: Settings | None = None, data_dir: Path | None = None,
               qa_settings: QaSettings | None = None) -> FastAPI:
    settings = settings or load_settings()
    data = Path(data_dir or settings.data_dir)
    app = FastAPI(title="يَقِــــظ")
    rules = Path(settings.semgrep_rules_dir or "config/semgrep-rules")
    complete = None
    if settings.llm_api_key and settings.llm_model:
        complete = openai_compatible(settings.llm_base_url, settings.llm_api_key, settings.llm_model)

    app.state.settings = settings
    demo_session.configure(data / "sessions.db")  # جلسات اللوحة في ملف، مو في الذاكرة
    # الدور يُعرف من التوكن في السيرفر. هذا مكان مؤقت للدخول حتى تجهز مرحلة المطوّر (shared/auth).
    app.state.auth = Authenticator(parse_users(settings.users), settings.api_token)
    sandbox = Sandbox(settings.sandbox_image)
    app.state.security_service = SecurityService(
        SecurityStore(data / "security"), load_policy(Path(settings.policy_path)),
        trivy=TrivyTool(), semgrep=SemgrepTool(rules, sandbox=sandbox), sandbox=sandbox, rules_dir=rules,
        code_proposer=CodeProposer(complete) if complete else None, max_attempts=settings.max_fix_attempts)
    if security_demo.enabled() and not app.state.security_service.store.all():
        security_demo.seed(app.state.security_service.store)  # وضع التجربة: طلبات جاهزة للزائر
    # مرحلة المطوّر: فحص الجودة (qa) توصله صاحبة مرحلة QA: app.state.developer_service.qa = ...
    # QA supplies check_revision and check_isolated_patch. Match its check IDs in DEFAULT_RULES.
    # يربط مسؤول الجودة فحص النسخة وفحص التعديل المعزول وتُطابق معرّفات الفحوص بالقواعد.
    github = GitHubApi(settings.github_token, settings.github_api_url) if settings.github_token else NoGitHub()
    # مرحلة الجودة توصل فقط لو QA_APP_MODULE مضبوط (تشغّل كود الطلب على هذا الجهاز). فاضي = غير موصولة مثل قبل.
    qa_settings = qa_settings or load_qa_settings()
    heals = HealRegistry(data / "qa" / "heals.json")  # إصلاحات الاختبارات اللي وافق عليها مراجع QA
    qa = None
    if qa_settings.app_module:
        qa = QaService(github.fetch_source, app_module=qa_settings.app_module, startup_timeout=qa_settings.startup_timeout,
                       heals=heals, choose=chooser(qa_settings))
    # Future provider hook: pass GeneratedFixProposer(generate) as fixer after configuring isolated QA.
    # عند تجهيز الفحص المعزول يمكن تمرير مولّد الاقتراحات عبر fixer دون تغيير مسار التحقق.
    accounts = dict(pair.strip().lower().split(":", 1) for pair in settings.github_users.split(",") if ":" in pair)
    app.state.developer_service = DeveloperService(
        DeveloperStore(data / "developer"), github, qa=qa,
        fixer=BlockFixProposer(STORE_RULES, RuleBasedFixProposer(DEFAULT_RULES)), dashboard_url=settings.dashboard_url,
        owner_of=lambda author: demo_session.account_id(accounts[author.lower()]) if author.lower() in accounts else None,
        security=app.state.security_service.store)
    # مراجعة QA البشرية وحالة QA للبوابة. تشتغل حتى لو الفحص غير موصول (تقرأ السجلات بس).
    app.state.qa_review = QaReview(QaStore(data / "qa" / "records"), app.state.developer_service.store, github, heals,
                                   qa=qa)
    app.state.release_flow = ReleaseFlow(app.state.developer_service, app.state.qa_review, app.state.security_service)
    app.state.security_service.on_change = app.state.release_flow.security_changed
    app.include_router(security_routes.router)
    app.include_router(developer_api.router)
    app.include_router(qa_routes.router)
    app.state.demo_story = {"step": 0}  # قصة العرض ترجع للبداية مع كل تشغيل
    app.include_router(web.router)  # آخر شي، لأن مساره /{name} يلتقط أي رابط من مقطع واحد
    return app


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(create_app(), host="127.0.0.1", port=8766)
