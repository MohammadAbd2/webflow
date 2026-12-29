from fastapi import APIRouter, Depends
from sqlalchemy import select
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Notification, User
from ..schemas import NotificationReadIn
from ..security import current_user
from ..serializers import notification_json
from ..time_utils import utc_now_naive

router = APIRouter()


@router.get("/notifications")
def list_notifications(limit: int = 30, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """List the caller's newest notifications with a bounded page size."""
    rows = db.scalars(
        select(Notification)
        .where(Notification.user_id == user.id)
        .order_by(Notification.created_at.desc())
        .limit(min(max(limit, 1), 100))
    ).all()
    return [notification_json(row) for row in rows]


@router.patch("/notifications/read")
def mark_notifications_read(
    data: NotificationReadIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Mark selected unread notifications, or all caller notifications, as read."""
    statement = select(Notification).where(
        Notification.user_id == user.id,
        Notification.read_at.is_(None),
    )
    if not data.all:
        if not data.ids:
            return {"marked_read": 0}
        statement = statement.where(Notification.id.in_(data.ids))
    rows = db.scalars(statement).all()
    now = utc_now_naive()
    for row in rows:
        row.read_at = now
    db.commit()
    return {"marked_read": len(rows)}