from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Contract, ContractSignature, Project


def owner_contract_readiness_error(db: Session, project: Project) -> str | None:
    """Explain why the project has no finally approved, fully signed owner agreement."""
    contract = db.scalar(
        select(Contract)
        .where(Contract.project_id == project.id, Contract.uploaded_by == project.owner_id)
        .order_by(Contract.version.desc(), Contract.id.desc())
        .limit(1)
    )
    if not contract:
        return (
            "A product-owner agreement has not been uploaded for this project. A client proposal does not "
            "replace it; the owner must send an agreement, then an administrator approves it for signatures "
            "and both parties sign."
        )
    if contract.status not in {"approved_pending_signatures", "signed", "approved"}:
        return "The product-owner agreement must be approved by an administrator for signatures before work can start."
    signed_user_ids = set(
        db.scalars(
            select(ContractSignature.user_id).where(ContractSignature.contract_id == contract.id)
        ).all()
    )
    if not {project.client_id, project.owner_id}.issubset(signed_user_ids):
        return "Both the client and product owner must sign the approved product-owner agreement before final approval."
    if contract.status != "approved":
        return "The fully signed product-owner agreement must receive final approval from an administrator before work can start."
    return None


def owner_contract_approved(db: Session, project: Project) -> bool:
    """Return whether the latest owner-issued agreement has final approval and both signatures."""
    return owner_contract_readiness_error(db, project) is None