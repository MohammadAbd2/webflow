import json
from datetime import datetime

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Project, ProjectRequest, ProjectRequestComment, ProjectStep, User
from ..notifications import add_notification
from ..schemas import AdminRequestChangeIn, ProjectRequestCommentIn, ProjectRequestIn
from ..security import current_user, require_roles
from ..serializers import client_label, project_json, utc_iso
from ..time_utils import utc_now_naive

router = APIRouter()


def request_json(db: Session, row: ProjectRequest):
    """Serialize a project request with its owner and discussion details."""
    client = db.get(User, row.client_id)
    owner = db.get(User, row.requested_owner_id) if row.requested_owner_id else None
    comments = db.scalars(
        select(ProjectRequestComment)
        .where(ProjectRequestComment.request_id == row.id)
        .order_by(ProjectRequestComment.created_at)
    ).all()
    return {
        "id": row.id,
        "client_id": row.client_id,
        "client_name": client_label(client) or "Client",
        "requested_owner_id": row.requested_owner_id,
        "requested_owner_name": owner.name if owner else None,
        "project_id": row.project_id,
        "name": row.name,
        "description": row.description,
        "steps": json.loads(row.steps_json or "[]"),
        "target_date": row.target_date,
        "status": "taken" if row.status == "owner_selected" else row.status,
        "status_changed_at": utc_iso(row.status_changed_at or row.created_at),
        "created_at": utc_iso(row.created_at),
        "comments": [
            {
                "id": comment.id,
                "sender_id": comment.sender_id,
                "sender_name": db.get(User, comment.sender_id).name,
                "body": comment.body,
                "created_at": comment.created_at,
            }
            for comment in comments
        ],
    }


def active_admin_ids(db: Session):
    """Return IDs for administrators who can receive request alerts."""
    return db.scalars(select(User.id).where(User.role == "admin", User.active.is_(True))).all()


def set_request_status(row: ProjectRequest, status: str):
    """Update a request status and timestamp only when its status changes."""
    if row.status != status:
        row.status = status
        row.status_changed_at = utc_now_naive()


def sync_request_status(db: Session, project_id: int, status: str, from_status: str | None = None):
    """Synchronize linked requests with a project's status transition."""
    query = select(ProjectRequest).where(ProjectRequest.project_id == project_id)
    if from_status:
        query = query.where(ProjectRequest.status == from_status)
    for row in db.scalars(query.with_for_update()):
        set_request_status(row, status)


@router.patch("/admin/project-requests")
def manage_project_requests(
    data: AdminRequestChangeIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Apply an administrator's single-request or date-filtered bulk action."""
    query = select(ProjectRequest)
    if data.request_id is not None:
        query = query.where(ProjectRequest.id == data.request_id)
    else:
        if not data.current_status or not data.from_date or not data.through_date:
            raise HTTPException(422, "Choose a current status and both dates for bulk changes")
        if data.through_date < data.from_date:
            raise HTTPException(422, "End date must be on or after start date")
        statuses = ["taken", "owner_selected"] if data.current_status == "taken" else [data.current_status]
        changed_at = func.coalesce(ProjectRequest.status_changed_at, ProjectRequest.created_at)
        query = query.where(
            ProjectRequest.status.in_(statuses),
            changed_at >= datetime.combine(data.from_date, datetime.min.time()),
            changed_at <= datetime.combine(data.through_date, datetime.max.time()),
        )
    rows = db.scalars(query.order_by(ProjectRequest.id).with_for_update()).all()
    if data.request_id is not None and not rows:
        raise HTTPException(404, "Project request not found")
    changed_ids = []
    for row in rows:
        if data.action == "delete":
            db.execute(delete(ProjectRequestComment).where(ProjectRequestComment.request_id == row.id))
            db.delete(row)
        elif row.status != data.action:
            set_request_status(row, data.action)
        else:
            continue
        changed_ids.append(row.id)
    db.commit()
    return {"affected": len(changed_ids), "ids": changed_ids}


@router.get("/project-requests")
def list_project_requests(db: Session = Depends(get_db), user: User = Depends(current_user)):
    """List requests visible to the signed-in client or product owner."""
    stmt = select(ProjectRequest).order_by(ProjectRequest.created_at.desc())
    if user.role == "client":
        stmt = stmt.where(ProjectRequest.client_id == user.id)
    elif user.role == "employee":
        if "product_owner" not in (user.tags or "").split(","):
            raise HTTPException(403, "Only tagged product owners can view client requests")
        stmt = stmt.where(
            (ProjectRequest.requested_owner_id.is_(None))
            | (ProjectRequest.requested_owner_id == user.id)
        )
    return [request_json(db, row) for row in db.scalars(stmt).all()]


@router.post("/project-requests", status_code=201)
def create_project_request(
    data: ProjectRequestIn,
    db: Session = Depends(get_db),
    client: User = Depends(require_roles("client")),
):
    """Create a client request and notify eligible product owners and admins."""
    if len(data.steps) > 20:
        raise HTTPException(400, "A request can have at most 20 delivery steps")
    names = [step.name.strip().casefold() for step in data.steps]
    if any(not name for name in names) or len(names) != len(set(names)):
        raise HTTPException(400, "Step names must be unique and non-empty")
    owner = None
    if data.requested_owner_id is not None:
        owner = db.get(User, data.requested_owner_id)
        if not owner or owner.role != "employee" or not owner.active or "product_owner" not in (owner.tags or "").split(","):
            raise HTTPException(400, "Choose an active employee tagged as a product owner")
    row = ProjectRequest(
        client_id=client.id,
        requested_owner_id=owner.id if owner else None,
        name=data.name.strip(),
        description=data.description.strip(),
        steps_json=json.dumps([step.model_dump() for step in data.steps]),
        target_date=data.target_date,
        status="open",
    )
    db.add(row)
    db.flush()
    if data.message.strip():
        db.add(ProjectRequestComment(request_id=row.id, sender_id=client.id, body=data.message.strip()))
    recipients = [owner] if owner else db.scalars(
        select(User).where(User.role == "employee", User.active.is_(True))
    ).all()
    for recipient in recipients:
        if "product_owner" in (recipient.tags or "").split(","):
            add_notification(db, recipient.id, "project", "New client project request", row.name, "/project-requests")
    for admin_id in active_admin_ids(db):
        add_notification(db, admin_id, "project", "New client project request", row.name, "/project-requests")
    db.commit()
    db.refresh(row)
    return request_json(db, row)


@router.post("/project-requests/{request_id}/comments", status_code=201)
def add_project_request_comment(
    request_id: int,
    data: ProjectRequestCommentIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Add a request discussion comment after checking participant permissions."""
    row = db.get(ProjectRequest, request_id)
    if not row:
        raise HTTPException(404, "Project request not found")
    if user.role == "client" and row.client_id != user.id:
        raise HTTPException(403, "This is not your request")
    if user.role == "employee":
        if "product_owner" not in (user.tags or "").split(","):
            raise HTTPException(403, "Only tagged product owners can reply to client requests")
        if row.requested_owner_id and row.requested_owner_id != user.id:
            raise HTTPException(403, "This request was assigned to another product owner")
    if user.role not in ("client", "employee", "admin"):
        raise HTTPException(403, "Not allowed to comment on this request")
    comment = ProjectRequestComment(request_id=row.id, sender_id=user.id, body=data.body.strip())
    db.add(comment)
    recipient = row.client_id if user.role == "employee" else row.requested_owner_id
    if recipient and recipient != user.id:
        add_notification(db, recipient, "project", "New project request comment", row.name, "/project-requests")
    db.commit()
    db.refresh(comment)
    return {
        "id": comment.id,
        "sender_id": user.id,
        "sender_name": user.name,
        "body": comment.body,
        "created_at": comment.created_at,
    }


@router.post("/project-requests/{request_id}/accept")
def accept_project_request(
    request_id: int,
    db: Session = Depends(get_db),
    owner: User = Depends(require_roles("employee")),
):
    """Create the initial project when a product owner accepts a request."""
    row = db.scalar(select(ProjectRequest).where(ProjectRequest.id == request_id).with_for_update())
    if not row:
        raise HTTPException(404, "Project request not found")
    if "product_owner" not in (owner.tags or "").split(","):
        raise HTTPException(403, "Only tagged product owners can accept client requests")
    if row.requested_owner_id and row.requested_owner_id != owner.id:
        raise HTTPException(403, "This request is assigned to another product owner")
    if row.status != "open" or row.project_id:
        raise HTTPException(409, "This request is not available for acceptance")
    project = Project(
        name=row.name,
        description=row.description,
        client_id=row.client_id,
        owner_id=owner.id,
        target_date=row.target_date,
        setup_status="draft",
    )
    db.add(project)
    db.flush()
    steps = json.loads(row.steps_json or "[]") or [
        {"name": "Design", "description": ""},
        {"name": "Development", "description": ""},
        {"name": "Optimisation & launch", "description": ""},
    ]
    for position, step in enumerate(steps):
        db.add(
            ProjectStep(
                project_id=project.id,
                name=step["name"].strip(),
                description=step.get("description", ""),
                position=position,
            )
        )
    row.requested_owner_id = owner.id
    row.project_id = project.id
    set_request_status(row, "taken")
    add_notification(
        db,
        row.client_id,
        "project",
        "Product owner accepted your request",
        f"{project.name} · {owner.name} will prepare the team plan.",
        f"/projects/{project.id}",
    )
    db.commit()
    db.refresh(row)
    return {"request": request_json(db, row), "project": project_json(project, db)}