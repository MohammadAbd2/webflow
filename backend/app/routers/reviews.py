from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import EmployeeReview, Project, Team, TeamMember, User
from ..notifications import add_notification
from ..permissions import can_view_project, is_tagged
from ..schemas import EmployeeReviewIn, EmployeeReviewUpdateIn
from ..security import current_user, require_roles

router = APIRouter()


def project_review_json(db: Session, row: EmployeeReview):
    """Serialize a review with reviewer and project context."""
    reviewer = db.get(User, row.client_id)
    project = db.get(Project, row.project_id)
    return {
        "id": row.id,
        "employee_id": row.employee_id,
        "rating": row.rating,
        "service": row.service,
        "comment": row.comment,
        "reviewer_id": row.client_id,
        "reviewer_name": reviewer.name,
        "reviewer_role": reviewer.role,
        "client_name": reviewer.name,
        "project_name": project.name,
        "project_id": row.project_id,
        "created_at": row.created_at,
    }


@router.post("/employees/{employee_id}/reviews", status_code=201)
def review_employee(
    employee_id: int,
    data: EmployeeReviewIn,
    db: Session = Depends(get_db),
    reviewer: User = Depends(current_user),
):
    """Create or update an eligible role-based review for a completed project."""
    employee = db.get(User, employee_id)
    if not employee or employee.role != "employee" or not employee.active:
        raise HTTPException(404, "Employee not found")
    project = db.get(Project, data.project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if not project.completed_at:
        raise HTTPException(409, "Service reviews open after the project is complete")
    eligible_targets = set()
    if reviewer.role == "client" and project.client_id == reviewer.id:
        eligible_targets.add(project.owner_id)
    if reviewer.role == "employee" and is_tagged(reviewer, "product_owner") and project.owner_id == reviewer.id:
        eligible_targets.update(db.scalars(select(Team.scrum_master_id).where(Team.project_id == project.id)).all())
    if reviewer.role == "employee" and is_tagged(reviewer, "scrum_master"):
        led_team_ids = select(Team.id).where(Team.project_id == project.id, Team.scrum_master_id == reviewer.id)
        eligible_targets.update(
            db.scalars(
                select(TeamMember.user_id).where(
                    TeamMember.team_id.in_(led_team_ids),
                    TeamMember.invitation_status == "accepted",
                    TeamMember.is_scrum_master.is_(False),
                )
            ).all()
        )
    eligible_targets.discard(reviewer.id)
    if employee_id not in eligible_targets:
        raise HTTPException(
            403,
            "You can only review the project owner, assigned scrum masters, or accepted members of teams you lead",
        )
    service_name = "Overall"
    review = db.scalar(
        select(EmployeeReview).where(
            EmployeeReview.employee_id == employee.id,
            EmployeeReview.client_id == reviewer.id,
            EmployeeReview.project_id == project.id,
            EmployeeReview.service == service_name,
        )
    )
    if review:
        review.rating = data.rating
        review.service = service_name
        review.comment = data.comment.strip()
    else:
        review = EmployeeReview(
            employee_id=employee.id,
            client_id=reviewer.id,
            project_id=project.id,
            rating=data.rating,
            service=service_name,
            comment=data.comment.strip(),
        )
        db.add(review)
    add_notification(
        db,
        employee.id,
        "project",
        "New project review",
        f"{reviewer.name} rated your work on {project.name}: {data.rating}/5.",
        f"/projects/{project.id}",
    )
    db.commit()
    db.refresh(review)
    return project_review_json(db, review)


@router.get("/employees/{employee_id}/reviews")
def employee_reviews(
    employee_id: int,
    db: Session = Depends(get_db),
    viewer: User = Depends(current_user),
):
    """List published project reviews for an employee account."""
    employee = db.get(User, employee_id)
    if not employee or employee.role != "employee":
        raise HTTPException(404, "Employee not found")
    rows = db.scalars(
        select(EmployeeReview).where(EmployeeReview.employee_id == employee_id).order_by(EmployeeReview.created_at.desc())
    ).all()
    return [project_review_json(db, row) for row in rows]


@router.get("/projects/{project_id}/reviews")
def project_reviews(
    project_id: int,
    db: Session = Depends(get_db),
    viewer: User = Depends(current_user),
):
    """List reviews visible to an authorized project participant."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if not can_view_project(db, project, viewer):
        raise HTTPException(403, "Not a member of this project")
    rows = db.scalars(
        select(EmployeeReview).where(EmployeeReview.project_id == project_id).order_by(EmployeeReview.created_at.desc())
    ).all()
    return [project_review_json(db, row) for row in rows]


@router.patch("/admin/reviews/{review_id}")
def update_employee_review(
    review_id: int,
    data: EmployeeReviewUpdateIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Update a moderated employee review and its rating details."""
    review = db.get(EmployeeReview, review_id)
    if not review:
        raise HTTPException(404, "Review not found")
    review.rating = data.rating
    review.service = data.service.strip()
    review.comment = data.comment.strip()
    db.commit()
    return {"id": review.id, "rating": review.rating, "service": review.service, "comment": review.comment}


@router.delete("/admin/reviews/{review_id}")
def delete_employee_review(
    review_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Delete a moderated employee review."""
    review = db.get(EmployeeReview, review_id)
    if not review:
        raise HTTPException(404, "Review not found")
    db.delete(review)
    db.commit()
    return {"deleted": True, "id": review_id}


@router.get("/admin/reviews")
def admin_employee_reviews(
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """List recent employee reviews for administrator moderation."""
    rows = db.scalars(select(EmployeeReview).order_by(EmployeeReview.created_at.desc()).limit(200)).all()
    return [
        {
            "id": row.id,
            "employee_id": row.employee_id,
            "employee_name": db.get(User, row.employee_id).name,
            "client_id": row.client_id,
            "client_name": db.get(User, row.client_id).name,
            "reviewer_id": row.client_id,
            "reviewer_name": db.get(User, row.client_id).name,
            "reviewer_role": db.get(User, row.client_id).role,
            "project_id": row.project_id,
            "project_name": db.get(Project, row.project_id).name,
            "service": row.service,
            "rating": row.rating,
            "comment": row.comment,
            "created_at": row.created_at,
        }
        for row in rows
    ]