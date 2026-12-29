from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..contract_utils import owner_contract_signed
from ..models import Project, Sprint, User
from ..permissions import can_manage_project_tasks, can_view_project
from ..schemas import SprintIn, SprintReviewIn
from ..security import current_user, require_roles
from ..time_utils import utc_now_naive

router = APIRouter()


def sprint_json(sprint: Sprint):
    """Serialize sprint dates, progress state, and retrospective notes."""
    return {
        "id": sprint.id,
        "project_id": sprint.project_id,
        "name": sprint.name,
        "start_date": sprint.start_date,
        "end_date": sprint.end_date,
        "status": sprint.status,
        "what_went_well": sprint.what_went_well or "",
        "what_went_wrong": sprint.what_went_wrong or "",
        "next_actions": sprint.next_actions or "",
        "reviewed_at": sprint.reviewed_at,
    }


@router.get("/projects/{project_id}/sprints")
def list_sprints(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """List sprints after confirming that the caller can view the project."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if not can_view_project(db, project, user):
        raise HTTPException(403, "Not a member of this project")
    rows = db.scalars(select(Sprint).where(Sprint.project_id == project_id).order_by(Sprint.start_date)).all()
    return [sprint_json(sprint) for sprint in rows]


@router.post("/projects/{project_id}/sprints", status_code=201)
def create_sprint(
    project_id: int,
    data: SprintIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "employee")),
):
    """Create a uniquely named planned sprint for a project manager."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if not can_manage_project_tasks(db, project, user):
        raise HTTPException(403, "Only an administrator, project owner, or project scrum master can plan sprints")
    if data.end_date < data.start_date:
        raise HTTPException(400, "Sprint end date must be on or after its start date")
    if db.scalar(select(Sprint).where(Sprint.project_id == project_id, Sprint.name == data.name.strip())):
        raise HTTPException(409, "A sprint with this name already exists")
    sprint = Sprint(
        project_id=project_id,
        name=data.name.strip(),
        start_date=data.start_date,
        end_date=data.end_date,
    )
    db.add(sprint)
    db.commit()
    db.refresh(sprint)
    return sprint_json(sprint)


@router.post("/projects/{project_id}/sprints/{sprint_id}/start")
def start_sprint(
    project_id: int,
    sprint_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "employee")),
):
    """Start the next planned sprint after contract and ordering checks."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    sprint = db.scalar(
        select(Sprint)
        .where(Sprint.id == sprint_id, Sprint.project_id == project_id)
        .with_for_update()
    )
    if not sprint:
        raise HTTPException(404, "Sprint not found in this project")
    if not can_manage_project_tasks(db, project, user):
        raise HTTPException(403, "Only an administrator, project owner, or project scrum master can start sprints")
    if sprint.status != "planned":
        raise HTTPException(409, "Only a planned sprint can be started")
    if db.scalar(select(Sprint.id).where(Sprint.project_id == project_id, Sprint.status == "active")):
        raise HTTPException(409, "Finish the active sprint before starting another sprint")
    earlier = db.scalar(
        select(Sprint.id).where(
            Sprint.project_id == project_id,
            Sprint.status != "completed",
            Sprint.id != sprint_id,
            or_(
                Sprint.start_date < sprint.start_date,
                (Sprint.start_date == sprint.start_date) & (Sprint.id < sprint_id),
            ),
        )
    )
    if earlier:
        raise HTTPException(409, "Complete earlier sprints before starting this sprint")
    if not owner_contract_signed(db, project):
        raise HTTPException(409, "Both parties must sign the product owner’s agreement before starting a sprint")
    sprint.status = "active"
    db.commit()
    db.refresh(sprint)
    return sprint_json(sprint)


@router.post("/projects/{project_id}/sprints/{sprint_id}/reopen")
def reopen_sprint(
    project_id: int,
    sprint_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "employee")),
):
    """Reopen a completed sprint when no other sprint is active."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    sprint = db.scalar(
        select(Sprint)
        .where(Sprint.id == sprint_id, Sprint.project_id == project_id)
        .with_for_update()
    )
    if not sprint:
        raise HTTPException(404, "Sprint not found in this project")
    if not can_manage_project_tasks(db, project, user):
        raise HTTPException(403, "Only an administrator, project owner, or project scrum master can reopen sprints")
    if sprint.status != "completed":
        raise HTTPException(409, "Only a closed sprint can be reopened")
    if db.scalar(select(Sprint.id).where(Sprint.project_id == project_id, Sprint.status == "active")):
        raise HTTPException(409, "Close the active sprint before reopening another sprint")
    if not owner_contract_signed(db, project):
        raise HTTPException(409, "Both parties must sign the product owner’s agreement before reopening a sprint")
    sprint.status = "active"
    db.commit()
    db.refresh(sprint)
    return sprint_json(sprint)


@router.patch("/projects/{project_id}/sprints/{sprint_id}/review")
def review_sprint(
    project_id: int,
    sprint_id: int,
    data: SprintReviewIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "employee")),
):
    """Complete a sprint review and shift later sprint dates when delivery extends."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    sprint = db.scalar(
        select(Sprint)
        .where(Sprint.id == sprint_id, Sprint.project_id == project_id)
        .with_for_update()
    )
    if not sprint:
        raise HTTPException(404, "Sprint not found in this project")
    if not can_manage_project_tasks(db, project, user):
        raise HTTPException(403, "Only an administrator, project owner, or project scrum master can review sprints")
    if sprint.status not in {"active", "completed"}:
        raise HTTPException(409, "Start this sprint before completing its review")
    if data.delivery_date < sprint.start_date:
        raise HTTPException(400, "Sprint delivery date must be on or after its start date")
    previous_end = sprint.end_date
    extension = data.delivery_date - previous_end
    sprint.what_went_well = data.what_went_well.strip()
    sprint.what_went_wrong = data.what_went_wrong.strip()
    sprint.next_actions = data.next_actions.strip()
    sprint.end_date = data.delivery_date
    sprint.status = "completed"
    sprint.reviewed_at = utc_now_naive()
    if extension.days > 0:
        upcoming = db.scalars(
            select(Sprint)
            .where(
                Sprint.project_id == project_id,
                Sprint.id != sprint_id,
                Sprint.start_date > previous_end,
                Sprint.status != "completed",
            )
            .order_by(Sprint.start_date, Sprint.id)
        ).all()
        for later in upcoming:
            later.start_date += extension
            later.end_date += extension
    db.commit()
    all_sprints = db.scalars(
        select(Sprint).where(Sprint.project_id == project_id).order_by(Sprint.start_date, Sprint.id)
    ).all()
    return {**sprint_json(sprint), "sprints": [sprint_json(row) for row in all_sprints]}