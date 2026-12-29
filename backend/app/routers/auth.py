import re

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..db import get_db
from ..models import Notification, User
from ..schemas import AccountUpdateIn, ClientProfileIn, LoginIn, RegisterIn
from ..security import current_user, hash_password, issue_token, require_roles, verify_password
from ..serializers import account_json

router = APIRouter()


@router.post("/auth/register", status_code=201)
def register(data: RegisterIn, db: Session = Depends(get_db)):
    """Create a public client or employee account and issue its access token."""
    if data.role not in ("client", "employee"):
        raise HTTPException(400, "Public registration is for clients and employees; admins are provisioned by the workspace.")
    if db.scalar(select(User).where(func.lower(User.email) == str(data.email).lower())):
        raise HTTPException(409, "An account with this email already exists")
    user = User(name=data.name, email=str(data.email).lower(), password_hash=hash_password(data.password), role=data.role)
    db.add(user)
    db.commit()
    db.refresh(user)
    return {"access_token": issue_token(user), "token_type": "bearer", "user": account_json(user)}


@router.post("/auth/login")
def login(data: LoginIn, db: Session = Depends(get_db)):
    """Validate login credentials and issue a token for an active account."""
    identity = data.email.strip().lower()
    field = User.email if "@" in identity else User.username
    user = db.scalar(select(User).where(func.lower(field) == identity))
    if not user or not verify_password(data.password, user.password_hash):
        if user:
            db.add(Notification(
                user_id=user.id,
                kind="security",
                title="Unsuccessful sign-in attempt",
                body="A login attempt with incorrect credentials was blocked.",
            ))
            db.commit()
        raise HTTPException(401, "Incorrect username, email, or password")
    if not user.active:
        raise HTTPException(403, "This account is suspended. Contact workspace support.")
    db.add(Notification(
        user_id=user.id,
        kind="security",
        title="New sign-in",
        body="A new sign-in to your Webflow account was successful.",
    ))
    db.commit()
    return {"access_token": issue_token(user), "token_type": "bearer", "user": account_json(user)}


@router.get("/auth/me")
def me(user: User = Depends(current_user)):
    """Return the signed-in account's public profile."""
    return account_json(user)


@router.patch("/auth/me")
def update_account(data: AccountUpdateIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Update account credentials after verifying the current password."""
    if not verify_password(data.current_password, user.password_hash):
        raise HTTPException(403, "Current password is incorrect")
    username = data.username.strip().lower() if data.username else user.username
    if username is not None and not re.fullmatch(r"[a-z0-9_.-]{2,160}", username):
        raise HTTPException(422, "Use 2–160 letters, numbers, periods, underscores, or hyphens for your username")
    email = str(data.email).lower()
    if db.scalar(select(User.id).where(User.id != user.id, func.lower(User.email) == email)):
        raise HTTPException(409, "An account with this email already exists")
    updates = {"username": username, "email": email}
    if data.new_password:
        updates["password_hash"] = hash_password(data.new_password)
    # Prevent a concurrent suspension or password change from authorizing a stale update.
    try:
        updated = db.query(User).filter(
            User.id == user.id, User.active.is_(True), User.password_hash == user.password_hash
        ).update(updates)
        if not updated:
            raise HTTPException(409, "Account access changed. Sign in again before updating your settings.")
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(409, "That username or email is already in use")
    return account_json(user)


@router.patch("/auth/client-profile")
def update_client_profile(
    data: ClientProfileIn,
    db: Session = Depends(get_db),
    client: User = Depends(require_roles("client")),
):
    """Save optional organization and phone details for a client account."""
    client.organization_name = data.organization_name.strip() or None
    client.phone_number = data.phone_number.strip() or None
    db.commit()
    return account_json(client)