import json
import re
from datetime import timedelta
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session

from ..config import upload_directory
from ..db import get_db
from ..models import EmployeeReview, Project, ProjectRequest, Task, Team, TeamMember, User, UserTag
from ..notifications import add_notification
from ..permissions import can_view_project
from ..schemas import (
    AdminExperiencePointsIn,
    AdminUserPasswordIn,
    EmployeeProfileIn,
    UserRoleIn,
    UserStatusIn,
    UserTagIn,
)
from ..security import current_user, hash_password, require_roles
from ..serializers import account_json, client_label, user_json
from ..storage import profile_photo_path
from ..time_utils import utc_now_naive

router = APIRouter()
UPLOAD_DIR = Path(upload_directory())


def tagged_user_query(tag: str):
    """Match one complete comma-separated account tag rather than a substring."""
    escaped = tag.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
    return or_(
        User.tags == tag,
        User.tags.like(f"{escaped},%", escape="\\"),
        User.tags.like(f"%,{escaped},%", escape="\\"),
        User.tags.like(f"%,{escaped}", escape="\\"),
    )


@router.post("/users/me/profile-photo")
async def upload_profile_photo(
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Validate and persist an account photo under the shared upload directory."""
    allowed = {
        "image/jpeg": (b"\xff\xd8\xff", ".jpg"),
        "image/png": (b"\x89PNG\r\n\x1a\n", ".png"),
        "image/gif": (b"GIF8", ".gif"),
        "image/webp": (b"RIFF", ".webp"),
    }
    image = allowed.get(file.content_type or "")
    if not image:
        raise HTTPException(415, "Choose a JPEG, PNG, GIF, or WebP profile photo")
    raw = await file.read(5 * 1024 * 1024 + 1)
    if len(raw) > 5 * 1024 * 1024:
        raise HTTPException(413, "Profile photos must be 5 MB or smaller")
    signature, extension = image
    valid_signature = raw.startswith(signature)
    if file.content_type == "image/webp":
        valid_signature = valid_signature and raw[8:12] == b"WEBP"
    if not valid_signature:
        raise HTTPException(415, "The uploaded file does not match its image format")
    target = profile_photo_path(UPLOAD_DIR, user.id).with_suffix(extension)
    target.parent.mkdir(parents=True, exist_ok=True)
    target.write_bytes(raw)
    for old_extension in (".jpg", ".png", ".gif", ".webp"):
        old_path = profile_photo_path(UPLOAD_DIR, user.id).with_suffix(old_extension)
        if old_path != target and old_path.exists():
            old_path.unlink()
    user.profile_photo_url = f"/api/profile-photos/{user.id}"
    db.commit()
    db.refresh(user)
    return account_json(user)


@router.get("/profile-photos/{user_id}")
def get_profile_photo(user_id: int, db: Session = Depends(get_db)):
    """Serve the stored profile photo referenced by an account's public profile."""
    user = db.get(User, user_id)
    if not user or not user.profile_photo_url:
        raise HTTPException(404, "Profile photo not found")
    photo = next(
        (
            profile_photo_path(UPLOAD_DIR, user_id).with_suffix(extension)
            for extension in (".jpg", ".png", ".gif", ".webp")
            if profile_photo_path(UPLOAD_DIR, user_id).with_suffix(extension).is_file()
        ),
        None,
    )
    if not photo:
        raise HTTPException(404, "Profile photo not found")
    media_type = {".jpg": "image/jpeg", ".png": "image/png", ".gif": "image/gif", ".webp": "image/webp"}[photo.suffix]
    return FileResponse(photo, media_type=media_type, headers={"Cache-Control": "no-cache"})


@router.get("/users")
def users(
    q: str = "",
    role: str = "",
    limit: int = 30,
    offset: int = 0,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Search active workspace accounts with optional role and pagination filters."""
    query = select(User).where(User.active.is_(True))
    if role in {"admin", "employee", "client"}:
        query = query.where(User.role == role)
    if q.strip():
        term = q.strip()
        query = query.where(
            or_(
                func.lower(User.name).contains(term.lower()),
                func.lower(User.email).contains(term.lower()),
                User.id == int(term) if term.isdigit() else text("0=1"),
            )
        )
    rows = db.scalars(query.order_by(User.name).offset(max(offset, 0)).limit(min(max(limit, 1), 50))).all()
    return [user_json(account) for account in rows]


@router.get("/employees")
def employee_directory(
    q: str = "",
    tag: str = "",
    team_id: int = 0,
    limit: int = 30,
    offset: int = 0,
    db: Session = Depends(get_db),
    viewer: User = Depends(current_user),
):
    """List active employees matching the requested role tag, team, and search text."""
    query = select(User).where(User.role == "employee", User.active.is_(True))
    if tag in {"product_owner", "scrum_master"}:
        query = query.where(tagged_user_query(tag))
    if team_id:
        team = db.get(Team, team_id)
        project = db.get(Project, team.project_id) if team else None
        if not team or not project or not can_view_project(db, project, viewer):
            raise HTTPException(404, "Project team not found")
        member_ids = select(TeamMember.user_id).where(
            TeamMember.team_id == team_id,
            TeamMember.invitation_status == "accepted",
        )
        query = query.where(User.id.in_(member_ids))
    if q.strip():
        term = q.strip()
        query = query.where(
            or_(
                func.lower(User.name).contains(term.lower()),
                User.id == int(term) if term.isdigit() else text("0=1"),
            )
        )
    employees = db.scalars(
        query.order_by(User.level.desc(), User.name).offset(max(offset, 0)).limit(min(max(limit, 1), 50))
    ).all()
    result = []
    for employee in employees:
        tags = employee.tags.split(",") if employee.tags else []
        if tag == "member" and "product_owner" in tags:
            continue
        if tag and tag != "member" and tag not in tags:
            continue
        average = db.scalar(select(func.avg(EmployeeReview.rating)).where(EmployeeReview.employee_id == employee.id))
        result.append(
            {
                "id": employee.id,
                "name": employee.name,
                "role": "employee",
                "primary_tag": tags[0].replace("_", " ").title() if tags else "Employee",
                "tags": tags,
                "level": employee.level,
                "rating": round(float(average), 1) if average is not None else None,
                "services": json.loads(employee.services_json or "[]"),
                "portfolio": json.loads(employee.portfolio_json or "[]"),
                "profile_photo_url": employee.profile_photo_url,
            }
        )
    return result


@router.patch("/employees/me/profile")
def update_employee_profile(
    data: EmployeeProfileIn,
    db: Session = Depends(get_db),
    employee: User = Depends(require_roles("employee")),
):
    """Save an employee's validated services, portfolio, and photo URL."""
    def clean(values):
        """Trim, deduplicate, and bound a list of profile text values."""
        result = list(dict.fromkeys(value.strip() for value in values if value.strip()))
        if any(len(value) > 160 for value in result):
            raise HTTPException(400, "Profile entries must be 160 characters or less")
        return result

    employee.services_json = json.dumps(clean(data.services))
    portfolio = []
    for item in data.portfolio:
        if isinstance(item, str):
            title = item.strip()
            if title:
                portfolio.append({"title": title, "service": "", "description": "", "image_urls": [], "external_urls": []})
        else:
            value = item.model_dump()
            value["title"] = value["title"].strip()
            value["service"] = value["service"].strip()
            value["description"] = value["description"].strip()
            value["image_urls"] = [url.strip() for url in value["image_urls"] if url.strip()]
            value["external_urls"] = [url.strip() for url in value["external_urls"] if url.strip()]
            if any(not url.startswith(("https://", "http://")) and not (url.startswith("/portfolio/") and ".." not in url) for url in value["image_urls"]):
                raise HTTPException(400, "Portfolio images must use http(s) or a /portfolio/ asset path")
            if any(not url.startswith(("https://", "http://")) for url in value["external_urls"]):
                raise HTTPException(400, "External project links must use http:// or https://")
            portfolio.append(value)
    employee.portfolio_json = json.dumps(portfolio)
    employee.profile_photo_url = data.profile_photo_url.strip() if data.profile_photo_url else None
    db.commit()
    db.refresh(employee)
    return user_json(employee)


@router.patch("/users/{user_id}/tags")
def set_tags(
    user_id: int,
    tags: list[str],
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Replace an account's tags with known workspace tags and notify on changes."""
    user = db.get(User, user_id)
    if not user:
        raise HTTPException(404, "User not found")
    selected = list(dict.fromkeys(tag.strip() for tag in tags if tag.strip()))
    known = set(db.scalars(select(UserTag.key)).all())
    if any(tag not in known for tag in selected):
        raise HTTPException(400, "Choose tags from the workspace tag list")
    previous = set((user.tags or "").split(",")) - {""}
    if previous != set(selected):
        user.tags = ",".join(selected)
        add_notification(
            db,
            user.id,
            "security",
            "Your role tags changed",
            "Current tags: " + (", ".join(selected).replace("_", " ") or "None"),
            "Settings",
        )
    db.commit()
    return user_json(user)


@router.patch("/admin/users/{user_id}/status")
def update_user_status(
    user_id: int,
    data: UserStatusIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Activate or suspend an account without locking out the final admin."""
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    if target.id == admin.id and not data.active:
        raise HTTPException(400, "You cannot suspend your own admin account")
    if target.role == "admin" and not data.active and db.scalar(
        select(func.count(User.id)).where(User.role == "admin", User.active.is_(True))
    ) <= 1:
        raise HTTPException(409, "Keep at least one active administrator")
    target.active = data.active
    add_notification(
        db,
        target.id,
        "security",
        "Account reactivated" if data.active else "Account suspended",
        "An administrator changed the status of your account.",
    )
    db.commit()
    return {"id": target.id, "active": target.active}


@router.patch("/admin/users/{user_id}/password")
def change_user_password(
    user_id: int,
    data: AdminUserPasswordIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Set an account password using the normal password hashing and notify its owner."""
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    target.password_hash = hash_password(data.new_password)
    add_notification(
        db,
        target.id,
        "security",
        "Your password was changed",
        "An administrator changed your account password. Contact workspace support if you did not expect this.",
    )
    db.commit()
    return {"id": target.id, "password_changed": True}


@router.patch("/admin/users/{user_id}/experience")
def update_user_experience(
    user_id: int,
    data: AdminExperiencePointsIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Apply an administrator's XP adjustment and notify the account owner."""
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    if data.delta == 0:
        raise HTTPException(400, "XP adjustment must be greater than zero or less than zero")
    previous = target.experience_points
    target.experience_points = max(0, target.experience_points + data.delta)
    target.level = 1 + target.experience_points // 100
    change = target.experience_points - previous
    if change:
        add_notification(
            db,
            target.id,
            "task",
            "Experience points updated",
            f"An administrator {'added' if change > 0 else 'removed'} {abs(change)} XP. Your total is now {target.experience_points} XP.",
        )
    db.commit()
    return {"id": target.id, "experience_points": target.experience_points, "level": target.level, "change": change}


@router.get("/admin/users")
def admin_users(
    q: str = "",
    role: str = "",
    limit: int = 25,
    offset: int = 0,
    include_total: bool = False,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Search paginated account records and optionally return role totals."""
    filters = []
    if q.strip():
        term = q.strip()
        filters.append(
            or_(
                func.lower(User.name).contains(term.lower()),
                func.lower(User.email).contains(term.lower()),
                User.id == int(term) if term.isdigit() else text("0=1"),
            )
        )
    query = select(User).where(*filters)
    if role in {"admin", "employee", "client"}:
        query = query.where(User.role == role)
    items = [
        account_json(row)
        for row in db.scalars(query.order_by(User.name, User.id).offset(max(offset, 0)).limit(min(max(limit, 1), 25))).all()
    ]
    if include_total:
        counts = {"all": db.scalar(select(func.count(User.id)).where(*filters)) or 0}
        for account_role in ("client", "employee", "admin"):
            counts[account_role] = db.scalar(
                select(func.count(User.id)).where(*filters, User.role == account_role)
            ) or 0
        total = db.scalar(select(func.count()).select_from(query.subquery()))
        return {"items": items, "total": total, "counts": counts}
    return items


@router.get("/admin/reports")
def admin_reports(
    days: int = 30,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Aggregate client, project, request, and task activity for an allowed time range."""
    if days not in {7, 30, 90}:
        raise HTTPException(422, "Report range must be 7, 30, or 90 days")
    now = utc_now_naive()
    start = (now - timedelta(days=days - 1)).replace(hour=0, minute=0, second=0, microsecond=0)
    clients = db.scalars(select(User).where(User.role == "client")).all()
    projects = db.scalars(select(Project).order_by(Project.created_at.desc())).all()
    requests = db.scalars(select(ProjectRequest).order_by(ProjectRequest.created_at.desc())).all()
    tasks = db.scalars(
        select(Task).where(
            Task.completed_at.is_not(None),
            Task.completed_at >= start,
            Task.status.in_(("done", "completed")),
        )
    ).all()
    daily = {
        (start + timedelta(days=index)).date().isoformat(): {
            "date": (start + timedelta(days=index)).date().isoformat(),
            "new_clients": 0,
            "new_projects": 0,
            "completed_tasks": 0,
        }
        for index in range(days)
    }
    for client in clients:
        if client.created_at and client.created_at >= start:
            key = client.created_at.date().isoformat()
            if key in daily:
                daily[key]["new_clients"] += 1
    for project in projects:
        if project.created_at and project.created_at >= start:
            key = project.created_at.date().isoformat()
            if key in daily:
                daily[key]["new_projects"] += 1
    for task in tasks:
        key = task.completed_at.date().isoformat()
        if key in daily:
            daily[key]["completed_tasks"] += 1
    project_status_counts = {}
    stage_counts = {}
    active_projects = completed_projects = 0
    for project in projects:
        if project.cancellation_status == "approved":
            status = "Cancelled"
        elif project.completed_at:
            status = "Completed"
            completed_projects += 1
        elif project.setup_status == "draft":
            status = "New project"
            active_projects += 1
        elif project.setup_status == "approved":
            status = "In delivery"
            active_projects += 1
        else:
            status = "Setup review"
            active_projects += 1
        project_status_counts[status] = project_status_counts.get(status, 0) + 1
        stage = project.stage or "Unassigned"
        stage_counts[stage] = stage_counts.get(stage, 0) + 1
    request_status_counts = {}
    for request in requests:
        label = "taken" if request.status == "owner_selected" else request.status
        request_status_counts[label] = request_status_counts.get(label, 0) + 1
    recent_projects = []
    for project in projects[:12]:
        client = db.get(User, project.client_id)
        if project.cancellation_status == "approved":
            status = "Cancelled"
        elif project.completed_at:
            status = "Completed"
        elif project.setup_status == "draft":
            status = "New project"
        elif project.setup_status == "approved":
            status = "In delivery"
        else:
            status = "Setup review"
        recent_projects.append(
            {
                "id": project.id,
                "name": project.name,
                "client": client_label(client) or "Unknown client",
                "status": status,
                "stage": project.stage or "Unassigned",
                "progress": 100 if project.completed_at else project.progress,
                "target_date": project.target_date.isoformat() if project.target_date else None,
                "created_at": project.created_at.isoformat() if project.created_at else None,
            }
        )
    open_requests = sum(
        1 for request in requests if request.status not in {"approved", "rejected", "declined", "completed", "cancelled"}
    )
    return {
        "range_days": days,
        "summary": {
            "clients": len(clients),
            "new_clients": sum(1 for client in clients if client.created_at and client.created_at >= start),
            "new_projects": sum(1 for project in projects if project.created_at and project.created_at >= start),
            "active_projects": active_projects,
            "completed_projects": completed_projects,
            "open_requests": open_requests,
            "completed_tasks": len(tasks),
        },
        "daily": list(daily.values()),
        "project_statuses": [{"label": label, "count": count} for label, count in sorted(project_status_counts.items())],
        "project_stages": [{"label": label, "count": count} for label, count in sorted(stage_counts.items())],
        "request_statuses": [
            {"label": label.replace("_", " ").title(), "count": count}
            for label, count in sorted(request_status_counts.items())
        ],
        "recent_projects": recent_projects,
    }


@router.patch("/admin/users/{user_id}/role")
def update_user_role(
    user_id: int,
    data: UserRoleIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Change an account role without allowing the last active admin to be demoted."""
    if data.role not in {"admin", "employee", "client"}:
        raise HTTPException(400, "Role must be admin, employee, or client")
    target = db.get(User, user_id)
    if not target:
        raise HTTPException(404, "User not found")
    if target.id == admin.id and data.role != "admin":
        raise HTTPException(400, "You cannot change your own administrator role")
    if target.role == "admin" and target.active and data.role != "admin" and db.scalar(
        select(func.count(User.id)).where(User.role == "admin", User.active.is_(True))
    ) <= 1:
        raise HTTPException(409, "Keep at least one active administrator")
    if target.role != data.role:
        target.role = data.role
        if data.role != "employee":
            target.tags = ""
        add_notification(db, target.id, "security", "Your account role changed", f"Your new account role is {data.role}.", "Settings")
    db.commit()
    return user_json(target)


@router.get("/admin/tags")
def list_workspace_tags(db: Session = Depends(get_db), admin: User = Depends(require_roles("admin"))):
    """List available account tags with their assignment counts."""
    tags = db.scalars(select(UserTag).order_by(UserTag.name)).all()
    assigned = {tag.key: 0 for tag in tags}
    for value in db.scalars(select(User.tags)).all():
        for key in set((value or "").split(",")):
            if key in assigned:
                assigned[key] += 1
    return [{"id": tag.id, "key": tag.key, "name": tag.name, "user_count": assigned[tag.key]} for tag in tags]


@router.post("/admin/tags", status_code=201)
def create_workspace_tag(
    data: UserTagIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Create a normalized workspace tag for account roles and searches."""
    key = re.sub(r"[^a-z0-9]+", "_", data.name.strip().lower()).strip("_")
    if not key:
        raise HTTPException(400, "Tag name needs letters or numbers")
    if len(key) > 80:
        raise HTTPException(400, "Tag key must be 80 characters or shorter")
    if db.scalar(select(UserTag).where(UserTag.key == key)):
        raise HTTPException(409, "That tag already exists")
    tag = UserTag(key=key, name=data.name.strip())
    db.add(tag)
    db.commit()
    db.refresh(tag)
    return {"id": tag.id, "key": tag.key, "name": tag.name, "user_count": 0}


@router.patch("/admin/tags/{tag_id}")
def rename_workspace_tag(
    tag_id: int,
    data: UserTagIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Rename an existing tag and update every account using its key."""
    tag = db.get(UserTag, tag_id)
    if not tag:
        raise HTTPException(404, "Tag not found")
    key = re.sub(r"[^a-z0-9]+", "_", data.name.strip().lower()).strip("_")
    if not key:
        raise HTTPException(400, "Tag name needs letters or numbers")
    if len(key) > 80:
        raise HTTPException(400, "Tag key must be 80 characters or shorter")
    if db.scalar(select(UserTag).where(UserTag.key == key, UserTag.id != tag_id)):
        raise HTTPException(409, "That tag already exists")
    previous_key = tag.key
    tag.key = key
    tag.name = data.name.strip()
    for user in db.scalars(select(User).where(tagged_user_query(previous_key))).all():
        values = [key if value == previous_key else value for value in user.tags.split(",") if value]
        user.tags = ",".join(dict.fromkeys(values))
        add_notification(db, user.id, "security", "A role tag was renamed", tag.name, "Settings")
    db.commit()
    return {"id": tag.id, "key": tag.key, "name": tag.name}


@router.delete("/admin/tags/{tag_id}")
def delete_workspace_tag(
    tag_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Remove a tag from accounts before deleting its workspace definition."""
    tag = db.get(UserTag, tag_id)
    if not tag:
        raise HTTPException(404, "Tag not found")
    for user in db.scalars(select(User).where(tagged_user_query(tag.key))).all():
        user.tags = ",".join(value for value in user.tags.split(",") if value and value != tag.key)
        add_notification(db, user.id, "security", "A role tag was removed", tag.name, "Settings")
    db.delete(tag)
    db.commit()
    return {"deleted": True, "id": tag_id}