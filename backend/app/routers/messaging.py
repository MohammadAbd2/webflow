from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select, text
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Conversation, ConversationMember, Message, User
from ..notifications import add_notification
from ..schemas import ConversationIn, MessageIn
from ..security import current_user
from ..serializers import message_json, user_json
from ..time_utils import utc_now_naive

router = APIRouter()


def conversation_member(db: Session, conversation_id: int, user_id: int):
    """Return the caller's membership record for a conversation, if present."""
    return db.scalar(
        select(ConversationMember).where(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == user_id,
        )
    )


@router.get("/messages/people")
def message_people(
    q: str = "",
    limit: int = 30,
    offset: int = 0,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Search active workspace accounts available for direct messages."""
    query = select(User).where(User.active.is_(True), User.id != user.id)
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
    return [
        {
            "id": account.id,
            "name": account.name,
            "email": account.email,
            "role": account.role,
            "tags": account.tags.split(",") if account.tags else [],
            "level": account.level,
            "profile_photo_url": account.profile_photo_url,
        }
        for account in rows
    ]


@router.get("/messages/conversations")
def list_conversations(q: str = "", db: Session = Depends(get_db), user: User = Depends(current_user)):
    """List the caller's conversations with last-message and unread summaries."""
    memberships = db.scalars(select(ConversationMember).where(ConversationMember.user_id == user.id)).all()
    result = []
    for membership in memberships:
        conversation = db.get(Conversation, membership.conversation_id)
        participants = db.scalars(
            select(ConversationMember).where(ConversationMember.conversation_id == conversation.id)
        ).all()
        others = [db.get(User, member.user_id) for member in participants if member.user_id != user.id]
        other = others[0] if others else None
        last = db.scalar(
            select(Message)
            .where(Message.conversation_id == conversation.id)
            .order_by(Message.created_at.desc(), Message.id.desc())
            .limit(1)
        )
        if q and q.casefold() not in (conversation.subject + " " + (other.name if other else "")).casefold():
            continue
        unread = db.scalar(
            select(func.count(Message.id)).where(
                Message.conversation_id == conversation.id,
                Message.sender_id != user.id,
                Message.read_at.is_(None),
            )
        ) or 0
        result.append(
            {
                "id": conversation.id,
                "kind": conversation.kind,
                "subject": conversation.subject,
                "person": {
                    "id": other.id,
                    "name": other.name,
                    "role": other.role,
                    "profile_photo_url": other.profile_photo_url,
                }
                if other
                else None,
                "last_message": last.body if last else "",
                "last_message_at": last.created_at if last else conversation.created_at,
                "unread_count": unread,
                "last_message_status": message_json(last, user.id)["status"]
                if last and last.sender_id == user.id
                else None,
            }
        )
    return sorted(result, key=lambda row: row["last_message_at"], reverse=True)


@router.post("/messages/conversations", status_code=201)
def create_conversation(
    data: ConversationIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Create or reuse a direct/support conversation and optionally send its first message."""
    if data.support:
        recipient = db.scalar(
            select(User)
            .where(User.role == "admin", User.active.is_(True), User.id != user.id)
            .order_by(User.id)
            .limit(1)
        )
        if not recipient:
            raise HTTPException(503, "Support is unavailable right now")
        kind = "support"
        subject = data.subject.strip() or "Webflow Support"
    else:
        if not data.recipient_id or data.recipient_id == user.id:
            raise HTTPException(400, "Choose another person to message")
        recipient = db.get(User, data.recipient_id)
        if not recipient or not recipient.active:
            raise HTTPException(404, "Recipient not found")
        kind = "direct"
        subject = data.subject.strip()
    existing = None
    if kind in {"direct", "support"}:
        memberships = db.scalars(select(ConversationMember).where(ConversationMember.user_id == user.id)).all()
        for membership in memberships:
            candidate = db.get(Conversation, membership.conversation_id)
            if candidate.kind != kind:
                continue
            ids = set(
                db.scalars(
                    select(ConversationMember.user_id).where(ConversationMember.conversation_id == candidate.id)
                ).all()
            )
            if ids == {user.id, recipient.id}:
                existing = candidate
                break
    conversation = existing or Conversation(kind=kind, subject=subject, created_by=user.id)
    if not existing:
        db.add(conversation)
        db.flush()
        db.add_all(
            [
                ConversationMember(conversation_id=conversation.id, user_id=user.id),
                ConversationMember(conversation_id=conversation.id, user_id=recipient.id),
            ]
        )
    if data.first_message.strip():
        db.add(Message(conversation_id=conversation.id, sender_id=user.id, body=data.first_message.strip()))
        add_notification(
            db,
            recipient.id,
            "message",
            f"New message from {user.name}",
            data.first_message[:200],
            f"/messages/{conversation.id}",
        )
    db.commit()
    return {"id": conversation.id, "kind": conversation.kind, "subject": conversation.subject, "messages": []}


@router.get("/messages/conversations/{conversation_id}")
def get_conversation(
    conversation_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Load a conversation and update delivery/read timestamps for incoming messages."""
    conversation = db.get(Conversation, conversation_id)
    member = conversation_member(db, conversation_id, user.id)
    if not conversation or not member:
        raise HTTPException(404, "Conversation not found")
    now = utc_now_naive()
    rows = db.scalars(
        select(Message)
        .where(Message.conversation_id == conversation_id)
        .order_by(Message.created_at, Message.id)
    ).all()
    for message in rows:
        if message.sender_id != user.id:
            message.delivered_at = message.delivered_at or now
            message.read_at = message.read_at or now
    member.last_read_at = now
    db.commit()
    participants = db.scalars(
        select(ConversationMember).where(ConversationMember.conversation_id == conversation_id)
    ).all()
    people = [user_json(db.get(User, participant.user_id)) for participant in participants]
    return {
        "id": conversation.id,
        "kind": conversation.kind,
        "subject": conversation.subject,
        "participants": people,
        "messages": [message_json(message, user.id) for message in rows],
    }


@router.post("/messages/conversations/{conversation_id}/messages", status_code=201)
def send_message(
    conversation_id: int,
    data: MessageIn,
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Send a message to an authorized conversation and notify its recipients."""
    conversation = db.get(Conversation, conversation_id)
    if not conversation or not conversation_member(db, conversation_id, user.id):
        raise HTTPException(404, "Conversation not found")
    if not data.body.strip():
        raise HTTPException(422, "Enter a message before sending")
    message = Message(conversation_id=conversation_id, sender_id=user.id, body=data.body.strip())
    db.add(message)
    recipients = db.scalars(
        select(ConversationMember).where(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id != user.id,
        )
    ).all()
    for recipient in recipients:
        add_notification(
            db,
            recipient.user_id,
            "message",
            f"New message from {user.name}",
            data.body[:200],
            f"/messages/{conversation_id}",
        )
    db.commit()
    db.refresh(message)
    return message_json(message, user.id)