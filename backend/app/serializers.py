"""Convert database records into the stable shapes used by the API."""

import json
from datetime import datetime, timezone

from .models import Message, Notification, Project, Task, User


def utc_iso(value: datetime | None):
    """Return a JSON-friendly timestamp while preserving empty date values."""
    return value.replace(tzinfo=timezone.utc).isoformat() if value else None


def user_json(user: User):
    """Expose the public account fields shared by directory and auth responses."""
    return {
        "id": user.id,
        "name": user.name,
        "username": user.username,
        "organization_name": user.organization_name,
        "email": user.email,
        "role": user.role,
        "active": user.active,
        "tags": user.tags.split(",") if user.tags else [],
        "level": user.level,
        "experience_points": user.experience_points,
        "services": json.loads(user.services_json or "[]"),
        "portfolio": json.loads(user.portfolio_json or "[]"),
        "profile_photo_url": user.profile_photo_url,
    }


def account_json(user: User):
    """Add account-only contact information to the shared public account shape."""
    return {**user_json(user), "phone_number": user.phone_number}


def client_label(user: User | None):
    """Prefer the client's organization name in project summaries."""
    return (user.organization_name or user.name) if user else None


def project_json(project: Project, db=None):
    """Build the project response and resolve names when a database session exists."""
    client = db.get(User, project.client_id) if db else None
    owner = db.get(User, project.owner_id) if db else None
    return {
        "id": project.id,
        "name": project.name,
        "description": project.description,
        "client_id": project.client_id,
        "client_name": client_label(client),
        "owner_id": project.owner_id,
        "owner_name": owner.name if owner else None,
        "stage": project.stage,
        "progress": 100 if project.completed_at else project.progress,
        "target_date": project.target_date,
        "setup_status": project.setup_status,
        "cancellation_status": project.cancellation_status,
        "completion_due_at": utc_iso(project.completion_due_at),
        "completed_at": utc_iso(project.completed_at),
    }


def task_json(task: Task):
    """Return task fields and tolerate malformed legacy trigger data."""
    try:
        trigger_task_ids = json.loads(task.trigger_task_ids_json or "[]")
    except (TypeError, json.JSONDecodeError):
        trigger_task_ids = []
    return {
        "id": task.id,
        "project_id": task.project_id,
        "team_id": task.team_id,
        "title": task.title,
        "description": task.description,
        "status": task.status,
        "priority": task.priority,
        "complexity": task.complexity,
        "story_points": task.story_points,
        "estimated_hours": task.estimated_hours,
        "assignee_id": task.assignee_id,
        "sprint_id": task.sprint_id,
        "project_step_id": task.project_step_id,
        "position": task.position,
        "trigger_task_ids": trigger_task_ids,
        "ai_generated": task.ai_generated,
        "due_date": task.due_date,
        "completed_at": task.completed_at,
    }


def notification_json(notification: Notification):
    """Serialize an alert with a boolean read state for the notification center."""
    return {
        "id": notification.id,
        "kind": notification.kind,
        "title": notification.title,
        "body": notification.body,
        "target": notification.target,
        "read": notification.read_at is not None,
        "created_at": notification.created_at,
    }


def message_json(message: Message, user_id: int):
    """Expose delivery state to the sender without leaking recipient read state."""
    state = "read" if message.read_at else "delivered" if message.delivered_at else "sent"
    return {
        "id": message.id,
        "sender_id": message.sender_id,
        "body": message.body,
        "status": state if message.sender_id == user_id else None,
        "created_at": message.created_at,
    }
