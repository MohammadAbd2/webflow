from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Project, Task, Team, TeamMember, User


def has_active_task(db: Session, assignee_id: int, exclude_id: int | None = None):
    """Return whether an employee already has an in-progress task."""
    statement = select(Task).where(Task.assignee_id == assignee_id, Task.status == "in_progress")
    if exclude_id:
        statement = statement.where(Task.id != exclude_id)
    return db.scalar(statement) is not None


def reorder_task(db: Session, task: Task, status: str, position: int | None):
    """Move a task into a status column and normalize sibling positions."""
    siblings = db.scalars(
        select(Task)
        .where(Task.project_id == task.project_id, Task.status == status, Task.id != task.id)
        .order_by(Task.position, Task.created_at, Task.id)
        .with_for_update()
    ).all()
    insertion = max(0, min(position if position is not None else len(siblings), len(siblings)))
    siblings.insert(insertion, task)
    for index, row in enumerate(siblings):
        row.status = status
        row.position = index


def sync_project_progress(db: Session, project_id: int):
    """Recalculate project completion percentage and delivery stage from tasks."""
    project = db.get(Project, project_id)
    tasks = db.scalars(select(Task).where(Task.project_id == project_id)).all()
    if not project:
        return
    if not tasks:
        project.progress = 0
        return
    total = len(tasks)
    complete = sum(1 for task in tasks if task.status == "done")
    project.progress = round(100 * complete / total)
    phase_for = {
        "design": "Design",
        "product design": "Design",
        "frontend": "Development",
        "backend": "Development",
        "development": "Development",
        "content": "Optimisation & launch",
        "seo": "Optimisation & launch",
        "optimisation": "Optimisation & launch",
        "optimization": "Optimisation & launch",
    }
    phase_order = ["Design", "Development", "Optimisation & launch"]
    pending_phases = []
    for task in tasks:
        if task.status == "done" or not task.team_id:
            continue
        team = db.get(Team, task.team_id)
        if team:
            for key, phase in phase_for.items():
                if key in team.discipline.lower():
                    pending_phases.append(phase)
                    break
    project.stage = next(
        (phase for phase in phase_order if phase in pending_phases),
        "Optimisation & launch" if complete == total else "Development",
    )


def assignment_candidate(db: Session, team_id: int, complexity: str):
    """Choose an available accepted team member according to task complexity."""
    memberships = db.scalars(
        select(TeamMember).where(
            TeamMember.team_id == team_id,
            TeamMember.invitation_status == "accepted",
        )
    ).all()
    candidates = [db.get(User, member.user_id) for member in memberships]
    candidates = [user for user in candidates if user and not has_active_task(db, user.id)]
    if not candidates:
        return None
    candidates.sort(key=lambda user: user.level, reverse=True)
    return candidates[0] if complexity == "complex" else candidates[-1]