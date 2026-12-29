from datetime import datetime, timedelta

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Project, ProjectStep, Task, Team, TeamMember, User
from ..notifications import add_notification
from ..permissions import can_manage_project_tasks, can_view_project, is_tagged
from ..schemas import AdminProjectStatusIn, ProjectCompletionIn, ProjectIn, ProjectStepIn
from ..security import current_user, require_roles
from ..serializers import project_json
from ..time_utils import utc_now_naive
from .project_requests import sync_request_status

router = APIRouter()


def notify_project_status(db: Session, project: Project, title: str, detail: str):
    """Notify active project participants about a lifecycle change."""
    member_ids = select(TeamMember.user_id).join(Team).where(
        Team.project_id == project.id, TeamMember.invitation_status == "accepted"
    )
    recipients = db.scalars(select(User.id).where(
        User.active.is_(True),
        or_(User.id.in_([project.client_id, project.owner_id]), User.id.in_(member_ids)),
    ))
    for user_id in recipients:
        add_notification(db, user_id, "project", title, f"{project.name}: {detail}", f"/projects/{project.id}")


def finalize_project(db: Session, project: Project, now: datetime, detail: str):
    """Mark a project complete and synchronize its requests and participants."""
    project.completed_at = now
    project.completion_due_at = None
    sync_request_status(db, project.id, "completed")
    notify_project_status(db, project, "Project completed", detail)


def step_json(step: ProjectStep):
    """Serialize delivery-step progress for project workspace clients."""
    status = "done" if step.progress == 100 else "in_progress" if step.progress > 0 else "todo"
    return {
        "id": step.id,
        "name": step.name,
        "description": step.description,
        "position": step.position,
        "progress": step.progress,
        "status": status,
    }


@router.patch("/projects/{project_id}/completion")
def update_project_completion(
    project_id: int,
    data: ProjectCompletionIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Let project participants submit, confirm, or reopen completion."""
    project = db.scalar(select(Project).where(Project.id == project_id).with_for_update())
    if not project:
        raise HTTPException(404, "Project not found")
    owner = user.role == "employee" and user.id == project.owner_id
    client = user.role == "client" and user.id == project.client_id
    admin = user.role == "admin"
    if not (owner or client or admin):
        raise HTTPException(403, "Only the project owner, client, or an admin can change completion")
    if project.cancellation_status == "approved":
        raise HTTPException(409, "This project has been cancelled")
    now = utc_now_naive()
    if data.action == "reopen":
        if project.completed_at or project.completion_due_at:
            if project.completed_at:
                sync_request_status(db, project.id, "approved", from_status="completed")
            project.completed_at = None
            project.completion_due_at = None
            notify_project_status(db, project, "Project reopened", f"{user.name} reopened this project.")
    elif client:
        if not project.completed_at:
            if not project.completion_due_at:
                raise HTTPException(409, "Wait for the project owner or an admin to submit the project for completion")
            finalize_project(db, project, now, f"{user.name} confirmed completion.")
    elif not project.completed_at and not project.completion_due_at:
        project.completion_due_at = now + timedelta(days=14)
        notify_project_status(
            db,
            project,
            "Project awaiting completion confirmation",
            f"{user.name} marked this project complete. The client has 14 days to review.",
        )
    db.commit()
    return project_json(project, db)


@router.patch("/admin/projects/{project_id}/status")
def update_admin_project_status(
    project_id: int,
    data: AdminProjectStatusIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Apply an administrator's completion, cancellation, or reopen decision."""
    project = db.scalar(select(Project).where(Project.id == project_id).with_for_update())
    if not project:
        raise HTTPException(404, "Project not found")
    now = utc_now_naive()
    if data.action == "complete":
        project.cancellation_status = "none"
        finalize_project(db, project, now, "An administrator marked this project complete.")
    elif data.action == "cancel":
        project.completed_at = None
        project.completion_due_at = None
        project.cancellation_status = "approved"
        notify_project_status(db, project, "Project cancelled", "An administrator cancelled this project.")
    else:
        project.completed_at = None
        project.completion_due_at = None
        project.cancellation_status = "none"
        sync_request_status(db, project.id, "approved", from_status="completed")
        notify_project_status(db, project, "Project reopened", "An administrator reopened this project.")
    db.commit()
    return project_json(project, db)


@router.get("/projects")
def list_projects(db: Session = Depends(get_db), user: User = Depends(current_user)):
    """List projects available to the signed-in account."""
    query = select(Project)
    if user.role == "client":
        query = query.where(Project.client_id == user.id)
    elif user.role == "employee":
        team_ids = select(TeamMember.team_id).where(
            TeamMember.user_id == user.id, TeamMember.invitation_status == "accepted"
        )
        query = query.where(
            (Project.owner_id == user.id)
            | (Project.id.in_(select(Team.project_id).where(Team.id.in_(team_ids))))
        )
    return [project_json(project, db) for project in db.scalars(query.order_by(Project.created_at.desc())).all()]


@router.post("/projects", status_code=201)
def create_project(
    data: ProjectIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "client", "employee")),
):
    """Create a project and its initial delivery plan."""
    if user.role == "client" and data.client_id != user.id:
        raise HTTPException(403, "Clients can create projects only for their own account")
    if user.role == "employee" and (data.owner_id != user.id or not is_tagged(user, "product_owner")):
        raise HTTPException(403, "Only a tagged product owner can create a project")
    client = db.get(User, data.client_id)
    owner = db.get(User, data.owner_id)
    if not client or not owner:
        raise HTTPException(404, "Client or project owner not found")
    if user.role == "client" and (owner.role != "employee" or "product_owner" not in (owner.tags or "").split(",")):
        raise HTTPException(400, "Choose an employee tagged as a product owner")
    if len(data.steps) > 20:
        raise HTTPException(400, "A project can have up to 20 delivery steps")
    project = Project(
        name=data.name,
        description=data.description,
        client_id=data.client_id,
        owner_id=data.owner_id,
        target_date=data.target_date,
        setup_status="draft",
    )
    db.add(project)
    db.flush()
    steps = data.steps or [
        ProjectStepIn(name="Design"),
        ProjectStepIn(name="Development"),
        ProjectStepIn(name="Optimisation & launch"),
    ]
    for position, step in enumerate(steps):
        db.add(ProjectStep(
            project_id=project.id,
            name=step.name.strip(),
            description=step.description,
            position=position,
        ))
    add_notification(
        db,
        project.owner_id,
        "project",
        "New project setup request",
        f"{project.name} needs a delivery plan and team proposal.",
        f"/projects/{project.id}",
    )
    db.commit()
    db.refresh(project)
    return project_json(project, db)


@router.get("/projects/{project_id}/steps")
def list_project_steps(
    project_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Return delivery steps to an authorized project participant."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if not can_view_project(db, project, user):
        raise HTTPException(403, "Not a member of this project")
    steps = db.scalars(
        select(ProjectStep).where(ProjectStep.project_id == project_id).order_by(ProjectStep.position)
    ).all()
    return [step_json(step) for step in steps]


@router.put("/projects/{project_id}/steps")
def update_project_steps(
    project_id: int,
    steps: list[ProjectStepIn],
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "employee")),
):
    """Replace delivery steps while preserving matched progress and task links."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if user.role == "employee" and (user.id != project.owner_id or not is_tagged(user, "product_owner")):
        raise HTTPException(403, "Only the tagged project owner can edit delivery steps")
    if not steps:
        raise HTTPException(400, "A project must keep at least one delivery step")
    if len(steps) > 20:
        raise HTTPException(400, "A project can have up to 20 delivery steps")
    names = [step.name.strip().casefold() for step in steps]
    if any(not name for name in names) or len(names) != len(set(names)):
        raise HTTPException(400, "Step names must be unique and non-empty")
    old_steps = db.scalars(
        select(ProjectStep).where(ProjectStep.project_id == project_id).order_by(ProjectStep.position)
    ).all()
    progress_by_name = {step.name.casefold(): step.progress for step in old_steps}
    tasks = db.scalars(select(Task).where(Task.project_id == project_id)).all()
    old_task_steps = {
        task.id: next((step.name.casefold() for step in old_steps if step.id == task.project_step_id), None)
        for task in tasks
    }
    for step in old_steps:
        db.delete(step)
    db.flush()
    steps_by_name = {}
    for position, step in enumerate(steps):
        name = step.name.strip()
        row = ProjectStep(
            project_id=project_id,
            name=name,
            description=step.description.strip(),
            position=position,
            progress=progress_by_name.get(name.casefold(), 0),
        )
        db.add(row)
        db.flush()
        steps_by_name[name.casefold()] = row.id
    for task_id, old_name in old_task_steps.items():
        db.get(Task, task_id).project_step_id = steps_by_name.get(old_name)
    project.stage = next(
        (step.name.strip() for step in steps if progress_by_name.get(step.name.strip().casefold(), 0) < 100),
        steps[-1].name.strip(),
    )
    db.commit()
    updated_steps = db.scalars(
        select(ProjectStep).where(ProjectStep.project_id == project_id).order_by(ProjectStep.position)
    ).all()
    return [step_json(step) for step in updated_steps]


@router.patch("/projects/{project_id}/steps/{step_id}")
def update_step_progress(
    project_id: int,
    step_id: int,
    progress: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "employee")),
):
    """Update a delivery step when the caller can manage project tasks."""
    project = db.get(Project, project_id)
    step = db.get(ProjectStep, step_id)
    if not project or not step or step.project_id != project_id:
        raise HTTPException(404, "Project step not found")
    if not can_manage_project_tasks(db, project, user):
        raise HTTPException(403, "Only an administrator, project owner, or project scrum master can update delivery steps")
    if not 0 <= progress <= 100:
        raise HTTPException(400, "Progress must be between 0 and 100")
    step.progress = progress
    rows = db.scalars(
        select(ProjectStep).where(ProjectStep.project_id == project_id).order_by(ProjectStep.position)
    ).all()
    project.stage = next((row.name for row in rows if row.progress < 100), rows[-1].name)
    db.commit()
    return step_json(step)