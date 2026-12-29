from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import CancellationRequest, Project, User
from ..notifications import add_notification
from ..schemas import CancelIn
from ..security import require_roles

router = APIRouter()


@router.post("/projects/{project_id}/cancellation-requests", status_code=201)
def request_cancellation(
    project_id: int,
    data: CancelIn,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("client")),
):
    """Submit a client cancellation request and notify active administrators."""
    project = db.get(Project, project_id)
    if not project or project.client_id != user.id:
        raise HTTPException(404, "Project not found")
    if project.cancellation_status == "pending_admin_review":
        raise HTTPException(409, "A cancellation request is already pending")
    project.cancellation_status = "pending_admin_review"
    request = CancellationRequest(project_id=project_id, requested_by=user.id, reason=data.reason)
    db.add(request)
    for admin in db.scalars(select(User).where(User.role == "admin", User.active.is_(True))).all():
        add_notification(
            db,
            admin.id,
            "project",
            "Project cancellation requested",
            f"{project.name}: {data.reason[:180]}",
            "/admin/cancellation-requests",
        )
    db.commit()
    db.refresh(request)
    return {
        "id": request.id,
        "status": request.status,
        "message": "The project remains active until an admin reviews this request.",
    }


@router.get("/admin/cancellation-requests")
def pending_cancellations(
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """List project cancellation requests awaiting an administrator decision."""
    rows = db.scalars(
        select(CancellationRequest).where(CancellationRequest.status == "pending_admin_review")
    ).all()
    return [
        {
            "id": request.id,
            "project_id": request.project_id,
            "reason": request.reason,
            "requested_by": request.requested_by,
            "created_at": request.created_at,
        }
        for request in rows
    ]


@router.patch("/admin/cancellation-requests/{request_id}")
def review_cancellation(
    request_id: int,
    approved: bool,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Approve or decline a cancellation request and notify its client."""
    request = db.get(CancellationRequest, request_id)
    if not request:
        raise HTTPException(404, "Request not found")
    request.status = "approved" if approved else "declined"
    project = db.get(Project, request.project_id)
    project.cancellation_status = request.status
    add_notification(
        db,
        request.requested_by,
        "project",
        "Cancellation request reviewed",
        f"Your request for {project.name} was {'approved' if approved else 'declined'} by an administrator.",
        f"/projects/{project.id}",
    )
    db.commit()
    return {"id": request.id, "status": request.status}