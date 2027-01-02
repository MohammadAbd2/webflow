import os
import re
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from ..config import upload_directory
from ..db import get_db
from ..models import Contract, ContractSignature, Project, Team, TeamMember, User
from ..notifications import add_notification
from ..schemas import ContractAdminSignaturesIn, ContractReviewIn
from ..security import current_user, require_roles
from ..serializers import client_label

router = APIRouter()
UPLOAD_DIR = Path(upload_directory())


def contract_json(db: Session, contract: Contract, project: Project, *, include_signatures: bool):
    """Serialize a contract with its project parties and optional signatures."""
    client = db.get(User, project.client_id)
    owner = db.get(User, project.owner_id)
    result = {
        "id": contract.id,
        "filename": contract.filename,
        "version": contract.version,
        "status": contract.status,
        "uploaded_by": contract.uploaded_by,
        "created_at": contract.created_at,
        "project_client_id": project.client_id,
        "project_client_name": client_label(client),
        "project_owner_id": project.owner_id,
        "project_owner_name": owner.name if owner else None,
    }
    if include_signatures:
        result["signatures"] = [
            {"user_id": signature.user_id, "signed_at": signature.signed_at}
            for signature in db.scalars(
                select(ContractSignature).where(ContractSignature.contract_id == contract.id)
            ).all()
        ]
    return result


@router.post("/projects/{project_id}/contracts", status_code=201)
async def upload_contract(
    project_id: int,
    file: UploadFile = File(...),
    db: Session = Depends(get_db),
    user: User = Depends(current_user),
):
    """Store a project-scoped PDF proposal or owner-issued agreement."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if user.role == "client" and project.client_id != user.id:
        raise HTTPException(403, "Not your project")
    if user.role == "employee" and user.id != project.owner_id:
        raise HTTPException(403, "Only the product owner can send the project agreement")
    if file.content_type != "application/pdf" and not (file.filename or "").lower().endswith(".pdf"):
        raise HTTPException(415, "Upload a PDF contract")
    raw = await file.read(20 * 1024 * 1024 + 1)
    if len(raw) > 20 * 1024 * 1024:
        raise HTTPException(413, "PDF exceeds 20 MB")
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    safe_name = re.sub(r"[^a-zA-Z0-9._-]", "_", file.filename or "contract.pdf")
    path = UPLOAD_DIR / f"p{project_id}_{os.urandom(6).hex()}_{safe_name}"
    path.write_bytes(raw)
    latest = db.scalar(
        select(Contract).where(Contract.project_id == project_id).order_by(Contract.version.desc())
    )
    contract = Contract(
        project_id=project_id,
        uploaded_by=user.id,
        filename=safe_name,
        storage_path=str(path),
        version=latest.version + 1 if latest else 1,
        status="pending_admin_review",
    )
    db.add(contract)
    recipient_ids = {project.client_id, project.owner_id} - {user.id}
    admins = db.scalars(select(User.id).where(User.role == "admin", User.active.is_(True))).all()
    recipient_ids.update(set(admins) - {user.id})
    for recipient_id in recipient_ids:
        add_notification(
            db,
            recipient_id,
            "contract",
            "Project contract submitted for review",
            f"{user.name} submitted {safe_name} for {project.name}. The project owner and client must both sign before work starts.",
            f"/projects/{project.id}/contracts",
        )
    db.commit()
    db.refresh(contract)
    return {
        **contract_json(db, contract, project, include_signatures=False),
        "project_id": project.id,
        "project_name": project.name,
        "signatures": [],
    }


@router.get("/projects/{project_id}/contracts")
def list_contracts(project_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """List contract versions for an authorized project participant."""
    project = db.get(Project, project_id)
    if not project:
        raise HTTPException(404, "Project not found")
    if user.role == "client" and project.client_id != user.id:
        raise HTTPException(403, "Not your project")
    member = user.role == "employee" and db.scalar(
        select(TeamMember.id)
        .join(Team)
        .where(
            Team.project_id == project_id,
            TeamMember.user_id == user.id,
            TeamMember.invitation_status == "accepted",
        )
    ) is not None
    if user.role == "employee" and user.id != project.owner_id and not member:
        raise HTTPException(403, "You are not a member of this project")
    contracts = db.scalars(
        select(Contract).where(Contract.project_id == project_id).order_by(Contract.version.desc())
    ).all()
    return [contract_json(db, contract, project, include_signatures=True) for contract in contracts]


@router.get("/contracts/{contract_id}/file")
def contract_file(contract_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Serve a contract PDF only to project parties and accepted members."""
    contract = db.get(Contract, contract_id)
    if not contract:
        raise HTTPException(404, "Contract not found")
    project = db.get(Project, contract.project_id)
    member = db.scalar(
        select(TeamMember)
        .join(Team)
        .where(
            Team.project_id == project.id,
            TeamMember.user_id == user.id,
            TeamMember.invitation_status == "accepted",
        )
    )
    if user.role != "admin" and user.id not in (project.client_id, project.owner_id) and not member:
        raise HTTPException(403, "You are not a member of this project")
    path = Path(contract.storage_path)
    if not path.is_file():
        raise HTTPException(404, "Contract file not available")
    return FileResponse(path, media_type="application/pdf", filename=contract.filename)


@router.post("/contracts/{contract_id}/sign")
def sign_contract(
    contract_id: int,
    db: Session = Depends(get_db),
    user: User = Depends(require_roles("client", "employee")),
):
    """Record an authorized party's signature and activate the contract when complete."""
    contract = db.get(Contract, contract_id)
    if not contract:
        raise HTTPException(404, "Contract not found")
    if contract.status != "approved_pending_signatures":
        raise HTTPException(409, "This contract is not approved and ready for signatures")
    project = db.get(Project, contract.project_id)
    is_party = (user.role == "client" and user.id == project.client_id) or (
        user.role == "employee" and user.id == project.owner_id
    )
    if not is_party:
        raise HTTPException(403, "Only the project client and owner can sign")
    signature = db.scalar(
        select(ContractSignature).where(
            ContractSignature.contract_id == contract.id,
            ContractSignature.user_id == user.id,
        )
    )
    if not signature:
        db.add(ContractSignature(contract_id=contract.id, user_id=user.id))
        db.flush()
    signed_users = set(
        db.scalars(select(ContractSignature.user_id).where(ContractSignature.contract_id == contract.id)).all()
    )
    if {project.client_id, project.owner_id}.issubset(signed_users):
        contract.status = "signed"
    admin_ids = db.scalars(select(User.id).where(User.role == "admin", User.active.is_(True))).all()
    recipients = {project.client_id, project.owner_id, *admin_ids} - {user.id}
    title = "Project contract signed" if contract.status == "signed" else "Project contract signature recorded"
    body = (
        f"Both parties signed the agreement for {project.name}."
        if contract.status == "signed"
        else f"A signature was recorded for {project.name}, contract version {contract.version}."
    )
    for recipient_id in recipients:
        add_notification(db, recipient_id, "contract", title, body, f"/projects/{project.id}/contracts")
    db.commit()
    signatures = db.scalars(
        select(ContractSignature).where(ContractSignature.contract_id == contract.id)
    ).all()
    return {
        "contract_id": contract.id,
        "status": contract.status,
        "signed_by": sorted(signed_users),
        "signatures": [
            {"user_id": signature.user_id, "signed_at": signature.signed_at}
            for signature in signatures
        ],
    }


@router.post("/contracts/{contract_id}/request-amendment")
def request_amendment(contract_id: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Record a project party's amendment request and notify active admins."""
    contract = db.get(Contract, contract_id)
    if not contract:
        raise HTTPException(404, "Contract not found")
    project = db.get(Project, contract.project_id)
    if user.id not in (project.client_id, project.owner_id):
        raise HTTPException(403, "Only the project client or owner may request an amendment")
    contract.status = "amendment_requested"
    contract.amendment_requested_by = user.id
    admins = db.scalars(select(User).where(User.role == "admin", User.active.is_(True))).all()
    for admin in admins:
        add_notification(
            db,
            admin.id,
            "contract",
            "Contract amendment requested",
            f"{project.name}: a project party requested a contract amendment.",
            f"/admin/contracts/{contract.id}",
        )
    db.commit()
    return {"id": contract.id, "status": contract.status}


@router.patch("/admin/contracts/{contract_id}/review")
def review_contract(
    contract_id: int,
    data: ContractReviewIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Approve a contract for signatures or finalize an already signed owner agreement."""
    contract = db.get(Contract, contract_id)
    if not contract:
        raise HTTPException(404, "Contract not found")
    project = db.get(Project, contract.project_id)
    if data.approved:
        if contract.status == "approved":
            return {"id": contract.id, "status": contract.status}
        if contract.status in {"signed", "approved_pending_signatures"}:
            if contract.uploaded_by != project.owner_id:
                raise HTTPException(409, "Only the product owner's agreement can be approved for delivery")
            signed_user_ids = set(
                db.scalars(
                    select(ContractSignature.user_id).where(ContractSignature.contract_id == contract.id)
                ).all()
            )
            if not {project.client_id, project.owner_id}.issubset(signed_user_ids):
                if contract.status == "approved_pending_signatures":
                    return {"id": contract.id, "status": contract.status}
                raise HTTPException(409, "Both the client and product owner must sign before final approval")
            contract.status = "approved"
            title = "Signed project contract approved"
            body = f"The fully signed product owner agreement for {project.name} is approved for delivery."
        elif contract.status in {"pending_admin_review", "amendment_requested", "changes_requested"} or (
            contract.status == "unsigned" and contract.uploaded_by == project.owner_id
        ):
            for signature in db.scalars(
                select(ContractSignature).where(ContractSignature.contract_id == contract.id)
            ).all():
                db.delete(signature)
            contract.status = "approved_pending_signatures"
            title = "Contract approved for signatures"
            body = f"{project.name}: contract version {contract.version} is ready for signatures."
        else:
            raise HTTPException(409, "This contract is not ready for admin approval")
    else:
        if contract.status == "approved":
            raise HTTPException(409, "Final-approved contract cannot be changed")
        contract.status = "changes_requested"
        title = "Contract changes requested"
        body = f"{project.name}: contract version {contract.version} needs updates."
    add_notification(db, project.client_id, "contract", title, body, f"/projects/{project.id}/contracts")
    add_notification(db, project.owner_id, "contract", title, body, f"/projects/{project.id}/contracts")
    db.commit()
    return {"id": contract.id, "status": contract.status}


@router.patch("/admin/contracts/{contract_id}/signatures")
def admin_update_contract_signatures(
    contract_id: int,
    data: ContractAdminSignaturesIn,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Set or clear recorded client and owner signatures as an administrator."""
    contract = db.get(Contract, contract_id)
    if not contract:
        raise HTTPException(404, "Contract not found")
    if contract.status == "approved":
        raise HTTPException(409, "Final-approved contract signatures cannot be changed")
    project = db.get(Project, contract.project_id)
    parties = {"client": project.client_id, "owner": project.owner_id}
    signed_ids = {parties[party] for party in data.signed_by}
    signatures = db.scalars(
        select(ContractSignature).where(ContractSignature.contract_id == contract.id)
    ).all()
    existing = {signature.user_id: signature for signature in signatures}
    for user_id, signature in existing.items():
        if user_id not in signed_ids:
            db.delete(signature)
    for user_id in signed_ids - existing.keys():
        db.add(ContractSignature(contract_id=contract.id, user_id=user_id))
    if {project.client_id, project.owner_id}.issubset(signed_ids):
        contract.status = "signed"
    else:
        contract.status = "approved_pending_signatures"
    for user_id in {project.client_id, project.owner_id}:
        add_notification(
            db,
            user_id,
            "contract",
            "Contract signature updated",
            f"An administrator updated the recorded signatures for {project.name}, version {contract.version}.",
            f"/projects/{project.id}/contracts",
        )
    db.commit()
    db.refresh(contract)
    return {
        "id": contract.id,
        "status": contract.status,
        "signatures": [
            {"user_id": signature.user_id, "signed_at": signature.signed_at}
            for signature in db.scalars(
                select(ContractSignature).where(ContractSignature.contract_id == contract.id)
            ).all()
        ],
    }


@router.delete("/admin/contracts/{contract_id}")
def admin_delete_contract(
    contract_id: int,
    db: Session = Depends(get_db),
    admin: User = Depends(require_roles("admin")),
):
    """Delete an admin-selected contract file and its signature records."""
    contract = db.get(Contract, contract_id)
    if not contract:
        raise HTTPException(404, "Contract not found")
    path = Path(contract.storage_path)
    if path.is_file():
        path.unlink()
    db.execute(delete(ContractSignature).where(ContractSignature.contract_id == contract.id))
    db.delete(contract)
    db.commit()
    return {"id": contract_id, "deleted": True}