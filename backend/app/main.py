import asyncio
import logging
import os
from pathlib import Path

from alembic import command
from alembic.config import Config
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from sqlalchemy import select

from .config import cors_origins, validate_production_config
from .db import SessionLocal
from .models import Project, User, UserTag
from .routers.auth import router as auth_router
from .routers.cancellations import router as cancellations_router
from .routers.contracts import router as contracts_router
from .routers.messaging import router as messaging_router
from .routers.notifications import router as notifications_router
from .routers.project_requests import router as project_requests_router
from .routers.projects import finalize_project
from .routers.projects import router as projects_router
from .routers.reviews import router as reviews_router
from .routers.sprints import router as sprints_router
from .routers.tasks import router as tasks_router
from .routers.teams import router as teams_router
from .routers.users import router as users_router
from .security import hash_password
from .time_utils import utc_now_naive

validate_production_config()
app = FastAPI(title="Webflow Project Hub API", version="1.0.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins(),
    allow_credentials=True,
    allow_methods=["GET", "POST", "PUT", "PATCH", "DELETE"],
    allow_headers=["Authorization", "Content-Type"],
)
for router in (
    auth_router,
    cancellations_router,
    contracts_router,
    messaging_router,
    notifications_router,
    project_requests_router,
    projects_router,
    reviews_router,
    teams_router,
    sprints_router,
    tasks_router,
    users_router,
):
    app.include_router(router)


def run_schema_migrations():
    """Apply pending Alembic revisions before the API serves workspace requests."""
    config_path = Path(__file__).resolve().parent.parent / "alembic.ini"
    command.upgrade(Config(str(config_path)), "head")


@app.on_event("startup")
def startup():
    """Apply migrations, then provision configured admin accounts and default tags."""
    run_schema_migrations()
    admin_email = os.getenv("BOOTSTRAP_ADMIN_EMAIL")
    admin_password = os.getenv("BOOTSTRAP_ADMIN_PASSWORD")
    if admin_email and admin_password:
        with SessionLocal() as db:
            if not db.scalar(select(User).where(User.email == admin_email)):
                db.add(
                    User(
                        name="Workspace Admin",
                        email=admin_email,
                        password_hash=hash_password(admin_password),
                        role="admin",
                    )
                )
                db.commit()
    with SessionLocal() as db:
        if not db.scalar(select(UserTag.id).limit(1)):
            db.add_all(
                [
                    UserTag(key="product_owner", name="Product owner"),
                    UserTag(key="scrum_master", name="Scrum master"),
                    UserTag(key="developer", name="Developer"),
                    UserTag(key="designer", name="Designer"),
                    UserTag(key="content", name="Content specialist"),
                    UserTag(key="qa", name="Quality assurance"),
                ]
            )
            db.commit()

@app.get("/health")
def health():
    """Return the API liveness status without touching the database."""
    return {"status": "ok"}


def finalize_expired_projects():
    """Finalize projects whose client confirmation window has elapsed."""
    now = utc_now_naive()
    with SessionLocal() as db:
        due_projects = db.scalars(
            select(Project)
            .where(
                Project.completion_due_at <= now,
                Project.completed_at.is_(None),
                Project.cancellation_status != "approved",
            )
            .order_by(Project.id)
            .with_for_update()
        ).all()
        for project in due_projects:
            finalize_project(
                db,
                project,
                now,
                "Completed automatically after 14 days awaiting client confirmation.",
            )
        db.commit()


async def project_completion_worker():
    """Periodically finalize overdue projects without blocking the event loop."""
    while True:
        try:
            await asyncio.to_thread(finalize_expired_projects)
        except Exception:
            logging.getLogger(__name__).exception("Could not finalize overdue projects")
        await asyncio.sleep(60)


@app.on_event("startup")
async def start_completion_worker():
    """Start the background worker that completes overdue projects."""
    app.state.completion_worker = asyncio.create_task(project_completion_worker())


@app.on_event("shutdown")
async def stop_completion_worker():
    """Cancel and await the project completion worker during shutdown."""
    app.state.completion_worker.cancel()
    await asyncio.gather(app.state.completion_worker, return_exceptions=True)
# The routers above own API endpoints; this module handles app lifecycle only.



# Export the ASGI application as the public module entry point.
__all__ = ["app"]