from fastapi import Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Project, Team, TeamMember, User
from .security import require_roles


def is_tagged(user: User | None, tag: str):
    """Return whether an active employee has the requested workspace tag."""
    return bool(user and user.active and user.role == "employee" and tag in (user.tags or "").split(","))


def can_view_project(db: Session, project: Project, user: User) -> bool:
    """Check whether an account may view a project's workspace data."""
    if user.role == "admin" or user.id in (project.client_id, project.owner_id):
        return True
    return db.scalar(
        select(TeamMember.id)
        .join(Team)
        .where(
            Team.project_id == project.id,
            TeamMember.user_id == user.id,
            TeamMember.invitation_status == "accepted",
        )
    ) is not None


def can_manage_project_tasks(db: Session, project: Project, user: User) -> bool:
    """Check whether an account may manage project planning and task workflows."""
    if user.role == "admin":
        return True
    if user.role != "employee":
        return False
    if project.owner_id == user.id and is_tagged(user, "product_owner"):
        return True
    if not is_tagged(user, "scrum_master"):
        return False
    return db.scalar(
        select(Team.id).where(Team.project_id == project.id, Team.scrum_master_id == user.id)
    ) is not None


def require_scrum_master(user: User = Depends(require_roles("employee"))):
    """Require an active employee with the scrum-master tag."""
    if not is_tagged(user, "scrum_master"):
        raise HTTPException(403, "The scrum master tag is required")
    return user


def active_employees(db: Session, ids: set[int]):
    """Resolve selected IDs and reject inactive or non-employee accounts."""
    employees = db.scalars(
        select(User).where(User.id.in_(ids), User.role == "employee", User.active.is_(True))
    ).all()
    if len(employees) != len(ids):
        raise HTTPException(400, "Select active employee accounts")
    return employees