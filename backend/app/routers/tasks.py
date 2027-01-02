import json

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..contract_utils import project_contract_approved, project_contract_readiness_error
from ..db import get_db
from ..models import Project, ProjectStep, Sprint, Task, TaskComment, Team, TeamMember, User
from ..notifications import add_notification
from ..permissions import can_manage_project_tasks, can_view_project, is_tagged
from ..schemas import TaskCommentIn, TaskDraftIn, TaskIn, TaskSprintIn, TaskUpdateIn, TaskWorkflowIn
from ..security import current_user, require_roles
from ..serializers import task_json
from ..task_drafting import draft_tasks
from ..task_utils import assignment_candidate, has_active_task, reorder_task, sync_project_progress
from ..time_utils import utc_now_naive

router = APIRouter()


def task_comment_json(db: Session, comment: TaskComment):
    """Serialize a task discussion entry with its author name."""
    author = db.get(User, comment.user_id)
    return {
        "id": comment.id,
        "task_id": comment.task_id,
        "author_id": comment.user_id,
        "author_name": author.name if author else "Former member",
        "body": comment.body,
        "created_at": comment.created_at,
    }


def require_task_manager(db: Session, project: Project, user: User):
    """Reject task duplication or deletion by non-managers of the project."""
    if not can_manage_project_tasks(db, project, user):
        raise HTTPException(403, "Only an administrator, project owner, or project scrum master can manage tasks")


@router.get("/tasks/{task_id}/comments")
def list_task_comments(
    task_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """List task comments after checking project visibility."""
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    project = db.get(Project, task.project_id)
    if not can_view_project(db, project, user):
        raise HTTPException(403, "Not a member of this project")
    comments = db.scalars(
        select(TaskComment).where(TaskComment.task_id == task_id).order_by(TaskComment.created_at, TaskComment.id)
    ).all()
    return [task_comment_json(db, comment) for comment in comments]


@router.post("/tasks/{task_id}/comments", status_code=201)
def add_task_comment(
    task_id: int,
    data: TaskCommentIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Add a project-visible task comment and notify its participants."""
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    project = db.get(Project, task.project_id)
    if not can_view_project(db, project, user):
        raise HTTPException(403, "Not a member of this project")
    body = data.body.strip()
    if not body:
        raise HTTPException(422, "Enter a comment before sending")
    comment = TaskComment(task_id=task.id, user_id=user.id, body=body)
    db.add(comment)
    recipient_ids = {project.client_id, project.owner_id}
    if task.assignee_id:
        recipient_ids.add(task.assignee_id)
    if task.team_id:
        recipient_ids.update(
            db.scalars(
                select(TeamMember.user_id)
                .join(User, User.id == TeamMember.user_id)
                .where(
                    TeamMember.team_id == task.team_id,
                    TeamMember.invitation_status == "accepted",
                    User.active.is_(True),
                )
            )
        )
    for recipient_id in recipient_ids - {user.id}:
        add_notification(
            db,
            recipient_id,
            "task",
            "New task comment",
            f"{user.name} commented on {task.title}.",
            f"/projects/{project.id}",
        )
    db.commit()
    db.refresh(comment)
    return task_comment_json(db, comment)


@router.post("/tasks/{task_id}/duplicate", status_code=201)
def duplicate_task(
    task_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Create an unassigned backlog copy for a project manager."""
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    project = db.get(Project, task.project_id)
    require_task_manager(db, project, user)
    sprint = db.get(Sprint, task.sprint_id) if task.sprint_id else None
    sprint_id = sprint.id if sprint and sprint.status != "completed" else None
    position = db.scalar(
        select(func.count(Task.id)).where(Task.project_id == task.project_id, Task.status == "waiting")
    ) or 0
    duplicate = Task(
        project_id=task.project_id,
        team_id=task.team_id,
        title=f"Copy of {task.title}"[:240],
        description=task.description,
        status="waiting",
        priority=task.priority,
        complexity=task.complexity,
        story_points=task.story_points,
        estimated_hours=task.estimated_hours,
        due_date=task.due_date,
        sprint_id=sprint_id,
        project_step_id=task.project_step_id,
        trigger_task_ids_json=task.trigger_task_ids_json or "[]",
        position=position,
        ai_generated=task.ai_generated,
    )
    db.add(duplicate)
    db.flush()
    sync_project_progress(db, project.id)
    db.commit()
    db.refresh(duplicate)
    return task_json(duplicate)


@router.delete("/tasks/{task_id}")
def delete_task(
    task_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Delete a task, clear prerequisite references, and recalculate project progress."""
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    project_id = task.project_id
    project = db.get(Project, project_id)
    require_task_manager(db, project, user)
    for other in db.scalars(select(Task).where(Task.project_id == project_id, Task.id != task.id)).all():
        try:
            trigger_ids = json.loads(other.trigger_task_ids_json or "[]")
        except (TypeError, json.JSONDecodeError):
            trigger_ids = []
        if task.id in trigger_ids:
            other.trigger_task_ids_json = json.dumps([trigger_id for trigger_id in trigger_ids if trigger_id != task.id])
    db.execute(delete(TaskComment).where(TaskComment.task_id == task.id))
    db.delete(task)
    db.flush()
    remaining = db.scalars(
        select(Task).where(Task.project_id == project_id).order_by(Task.status, Task.position, Task.created_at, Task.id)
    ).all()
    positions = {}
    for row in remaining:
        position = positions.get(row.status, 0)
        row.position = position
        positions[row.status] = position + 1
    sync_project_progress(db, project_id)
    db.commit()
    return {"deleted": True, "id": task_id}


@router.patch("/tasks/{task_id}/sprint")
def assign_task_sprint(
    task_id: int,
    data: TaskSprintIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "employee")),
):
    """Assign a task to a sprint after verifying project-owner or team-lead access."""
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    project = db.get(Project, task.project_id)
    if user.role == "employee":
        is_owner = project.owner_id == user.id and "product_owner" in (user.tags or "").split(",")
        is_lead = (
            task.team_id is not None
            and db.scalar(select(Team.id).where(Team.id == task.team_id, Team.scrum_master_id == user.id)) is not None
            and "scrum_master" in (user.tags or "").split(",")
        )
        if not is_owner and not is_lead:
            raise HTTPException(403, "Only the project owner or team scrum master can plan this task")
    sprint = db.get(Sprint, data.sprint_id) if data.sprint_id is not None else None
    if data.sprint_id is not None and (not sprint or sprint.project_id != task.project_id):
        raise HTTPException(400, "Sprint must belong to this task's project")
    if sprint and sprint.status == "completed":
        raise HTTPException(409, "Tasks cannot be moved into a completed sprint")
    task.sprint_id = sprint.id if sprint else None
    db.commit()
    return task_json(task)


@router.post("/projects/{project_id}/tasks", status_code=201)
def create_task(
    project_id: int,
    data: TaskIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "employee")),
):
    """Create an authorized project task and optionally assign it to an available member."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    can_plan_during_setup = user.role == "admin" or (
        user.role == "employee" and user.id == project.owner_id and is_tagged(user, "product_owner")
    )
    if project.setup_status != "approved" and not can_plan_during_setup:
        raise HTTPException(409, "Admin must approve the project setup before tasks can be assigned")
    contract_cleared = project_contract_approved(db, project)
    sprint = db.get(Sprint, data.sprint_id) if data.sprint_id is not None else None
    if data.sprint_id is not None and (not sprint or sprint.project_id != project_id):
        raise HTTPException(400, "Sprint must belong to this project")
    if sprint and sprint.status == "completed":
        raise HTTPException(409, "Tasks cannot be added to a completed sprint")
    work_unlocked = contract_cleared and (sprint is None or sprint.status == "active")
    contract_error = project_contract_readiness_error(db, project) if data.project_step_id is not None else None
    if contract_error:
        raise HTTPException(
            409,
            contract_error,
        )
    if user.role == "employee":
        is_owner = project.owner_id == user.id
        is_member = db.scalar(
            select(TeamMember.id)
            .join(Team)
            .where(
                Team.project_id == project_id,
                TeamMember.user_id == user.id,
                TeamMember.invitation_status == "accepted",
            )
        ) is not None
        if not is_owner and not is_member:
            raise HTTPException(403, "Only project employees can add tasks to this project")
    assignee_id = data.assignee_id
    status = "waiting"
    if data.team_id:
        team = db.get(Team, data.team_id)
        if not team or team.project_id != project_id:
            raise HTTPException(404, "Team is not part of this project")
    if assignee_id:
        if not data.team_id:
            raise HTTPException(400, "Choose a team before assigning a member")
        membership = db.scalar(
            select(TeamMember).where(
                TeamMember.team_id == data.team_id,
                TeamMember.user_id == assignee_id,
                TeamMember.invitation_status == "accepted",
            )
        )
        if not membership:
            raise HTTPException(400, "Assignee must accept an invitation to this team")
        if has_active_task(db, assignee_id):
            raise HTTPException(409, "This teammate already has an active task")
        status = "in_progress" if work_unlocked else "waiting"
    elif data.team_id and work_unlocked:
        candidate = assignment_candidate(db, data.team_id, data.complexity)
        if candidate:
            assignee_id = candidate.id
            status = "in_progress"
    steps = db.scalars(select(ProjectStep).where(ProjectStep.project_id == project_id).order_by(ProjectStep.position)).all()
    if data.project_step_id is not None and not any(step.id == data.project_step_id for step in steps):
        raise HTTPException(400, "Delivery step must belong to this project")
    position = db.scalar(select(func.count(Task.id)).where(Task.project_id == project_id, Task.status == status)) or 0
    task = Task(
        project_id=project_id,
        team_id=data.team_id,
        title=data.title,
        description=data.description,
        priority=data.priority,
        complexity=data.complexity,
        story_points=data.story_points,
        estimated_hours=data.estimated_hours,
        assignee_id=assignee_id,
        status=status,
        due_date=data.due_date,
        sprint_id=data.sprint_id,
        project_step_id=data.project_step_id,
        position=position,
        ai_generated=data.ai_generated,
    )
    db.add(task)
    db.flush()
    sync_project_progress(db, project_id)
    db.commit()
    db.refresh(task)
    return task_json(task)


@router.get("/projects/{project_id}/tasks")
def list_tasks(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """List project tasks, omitting internal fields from the client view."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if not can_view_project(db, project, user):
        raise HTTPException(403, "Not a member of this project")
    rows = db.scalars(
        select(Task)
        .where(Task.project_id == project_id)
        .order_by(Task.status, Task.position, Task.created_at, Task.id)
    ).all()
    if user.role == "client":
        client_tasks = []
        for task in rows:
            assignee = db.get(User, task.assignee_id) if task.assignee_id else None
            client_tasks.append(
                {
                    "id": task.id,
                    "project_id": task.project_id,
                    "title": task.title,
                    "status": task.status,
                    "story_points": task.story_points,
                    "estimated_hours": task.estimated_hours,
                    "assignee_id": task.assignee_id,
                    "assignee_name": assignee.name if assignee else None,
                    "sprint_id": task.sprint_id,
                    "project_step_id": task.project_step_id,
                    "due_date": task.due_date,
                    "completed_at": task.completed_at,
                }
            )
        return client_tasks
    return [task_json(task) for task in rows]


@router.patch("/tasks/{task_id}")
def update_task(
    task_id: int,
    data: TaskUpdateIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Update task details or assignment for an authorized project manager/assignee."""
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    project = db.get(Project, task.project_id)
    if not project or not (can_manage_project_tasks(db, project, user) or user.role == "employee" and task.assignee_id == user.id):
        raise HTTPException(403, "Only an administrator, project owner, scrum master, or task assignee can edit this task")
    updates = data.model_dump(exclude_unset=True)
    if "priority" in updates and updates["priority"] not in {"low", "medium", "high"}:
        raise HTTPException(400, "Priority must be low, medium, or high")
    if "complexity" in updates and updates["complexity"] not in {"simple", "standard", "complex"}:
        raise HTTPException(400, "Complexity must be simple, standard, or complex")
    target_team_id = updates.get("team_id", task.team_id)
    if "team_id" in updates and target_team_id is not None:
        target_team = db.get(Team, target_team_id)
        if not target_team or target_team.project_id != task.project_id:
            raise HTTPException(400, "Team must belong to this task's project")
    target_assignee_id = updates.get("assignee_id", task.assignee_id)
    if ("assignee_id" in updates or "team_id" in updates) and target_assignee_id is not None:
        target_assignee = db.get(User, target_assignee_id)
        if not target_assignee or target_assignee.role != "employee" or not target_assignee.active:
            raise HTTPException(400, "Choose an active employee as the assignee")
        if target_team_id is None:
            raise HTTPException(400, "Choose a project team before assigning this task")
        membership = db.scalar(
            select(TeamMember).where(
                TeamMember.team_id == target_team_id,
                TeamMember.user_id == target_assignee.id,
                TeamMember.invitation_status == "accepted",
            )
        )
        if not membership:
            raise HTTPException(400, "Assignee must have accepted an invitation to the selected team")
        if task.status == "in_progress" and has_active_task(db, target_assignee.id, task.id):
            raise HTTPException(409, "This teammate already has an active task")
    elif "assignee_id" in updates and updates["assignee_id"] is None:
        if task.status == "in_progress":
            task.status = "waiting"
            task.completed_at = None
            reorder_task(db, task, "waiting", None)
    for field, value in updates.items():
        setattr(task, field, value)
    db.flush()
    sync_project_progress(db, task.project_id)
    db.commit()
    db.refresh(task)
    return task_json(task)


@router.patch("/tasks/{task_id}/status")
def update_task_status(
    task_id: int,
    status: str,
    position: int | None = None,
    assign_to_user: bool = False,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Move a task through its workflow and apply completion rewards once."""
    task = db.scalar(select(Task).where(Task.id == task_id).with_for_update())
    if not task:
        raise HTTPException(404, "Task not found")
    if user.role == "client":
        raise HTTPException(403, "Clients cannot change task status")
    project = db.get(Project, task.project_id)
    if user.role == "employee" and task.assignee_id != user.id and not can_manage_project_tasks(db, project, user):
        project_member = assign_to_user and db.scalar(
            select(TeamMember.id)
            .join(Team, Team.id == TeamMember.team_id)
            .where(
                Team.project_id == task.project_id,
                TeamMember.user_id == user.id,
                TeamMember.invitation_status == "accepted",
            )
        )
        if not project_member:
            raise HTTPException(403, "Only the assignee, a project team member, project owner, or project scrum master can update this task")
    if status == "in_progress" and not assign_to_user and task.assignee_id and has_active_task(db, task.assignee_id, task.id):
        raise HTTPException(409, "One active task per teammate")
    if status not in {"waiting", "in_progress", "in_review", "done"}:
        raise HTTPException(400, "Status must be waiting, in_progress, in_review, or done")
    if task.sprint_id:
        sprint = db.get(Sprint, task.sprint_id)
        if not sprint or sprint.status != "active":
            raise HTTPException(409, "Start this sprint before changing task status")
    if assign_to_user:
        if status == "waiting":
            task.assignee_id = None
        else:
            membership = db.scalar(
                select(TeamMember)
                .join(Team, Team.id == TeamMember.team_id)
                .where(
                    Team.project_id == task.project_id,
                    TeamMember.user_id == user.id,
                    TeamMember.invitation_status == "accepted",
                )
                .order_by(Team.id)
            )
            if not membership:
                raise HTTPException(409, "Join a project team before assigning tasks to yourself")
            if task.team_id != membership.team_id and not db.scalar(
                select(TeamMember.id).where(
                    TeamMember.team_id == task.team_id,
                    TeamMember.user_id == user.id,
                    TeamMember.invitation_status == "accepted",
                )
            ):
                task.team_id = membership.team_id
            if status == "in_progress" and has_active_task(db, user.id, task.id):
                raise HTTPException(409, "You already have an active task")
            task.assignee_id = user.id
    if status in {"in_progress", "in_review", "done"}:
        contract_error = project_contract_readiness_error(db, project)
        if contract_error:
            raise HTTPException(409, contract_error)
    if status == "done" and not task.completion_rewarded and task.assignee_id:
        assignee = db.get(User, task.assignee_id)
        if assignee:
            task.completion_rewarded = True
            reward = {"simple": 10, "standard": 20, "complex": 35}.get(task.complexity, 15)
            assignee.experience_points += reward
            assignee.level = 1 + assignee.experience_points // 100
    if status == "done":
        if task.status != "done" or task.completed_at is None:
            task.completed_at = utc_now_naive()
    else:
        task.completed_at = None
    reorder_task(db, task, status, position)
    db.flush()
    sync_project_progress(db, task.project_id)
    db.commit()
    return task_json(task)


@router.patch("/tasks/{task_id}/workflow")
def update_task_workflow(
    task_id: int,
    data: TaskWorkflowIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Update roadmap-stage and prerequisite links for an authorized task."""
    task = db.get(Task, task_id)
    if not task:
        raise HTTPException(404, "Task not found")
    project = db.get(Project, task.project_id)
    can_manage = bool(project and can_manage_project_tasks(db, project, user))
    is_assignee = user.role == "employee" and task.assignee_id == user.id
    if not project or not (can_manage or is_assignee):
        raise HTTPException(403, "Only an administrator, project owner, project scrum master, or task assignee can edit this workflow")
    if is_assignee and not can_manage and data.project_step_id != task.project_step_id:
        raise HTTPException(403, "Only an administrator, project owner, or project scrum master can change roadmap stages")
    if task.sprint_id and data.project_step_id != task.project_step_id:
        contract_error = project_contract_readiness_error(db, project)
        if contract_error:
            raise HTTPException(409, contract_error)
    if data.project_step_id is not None:
        step = db.get(ProjectStep, data.project_step_id)
        if not step or step.project_id != task.project_id:
            raise HTTPException(400, "Delivery step must belong to this project")
    if task.id in data.trigger_task_ids or len(set(data.trigger_task_ids)) != len(data.trigger_task_ids):
        raise HTTPException(400, "Choose unique trigger tasks other than this task")
    triggers = db.scalars(
        select(Task).where(Task.id.in_(data.trigger_task_ids), Task.project_id == task.project_id)
    ).all() if data.trigger_task_ids else []
    if len(triggers) != len(data.trigger_task_ids):
        raise HTTPException(400, "Every trigger task must belong to this project")
    task.project_step_id = data.project_step_id
    task.trigger_task_ids_json = json.dumps(data.trigger_task_ids)
    db.commit()
    return task_json(task)


@router.post("/projects/{project_id}/tasks/generate")
def generate_tasks(
    project_id: int,
    data: TaskDraftIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("admin", "employee")),
):
    """Return review-required local task drafts from a bounded project scope."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if project.setup_status != "approved":
        raise HTTPException(409, "Project setup must be approved first")
    scope = data.scope.strip()
    if not scope:
        raise HTTPException(422, "Enter project scope before drafting tasks")
    if len(scope) > 12000:
        raise HTTPException(413, "Task generation scope must be 12,000 characters or less")
    return draft_tasks(scope)