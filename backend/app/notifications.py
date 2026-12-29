from sqlalchemy.orm import Session

from .models import Notification


def add_notification(
    db: Session,
    user_id: int,
    kind: str,
    title: str,
    body: str = "",
    target: str = "",
):
    """Queue a notification for the user in the current transaction."""
    db.add(Notification(user_id=user_id, kind=kind, title=title, body=body, target=target))