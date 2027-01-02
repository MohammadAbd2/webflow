from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Contract, ContractSignature, Project


def project_contract_readiness_error(db: Session, project: Project) -> str | None:
    """Explain why the latest project contract is not approved and signed by both parties."""
    contract = db.scalar(
        select(Contract)
        .where(Contract.project_id == project.id)
        .order_by(Contract.version.desc(), Contract.id.desc())
        .limit(1)
    )
    if not contract:
        return "A project contract must be uploaded, approved by an administrator, and signed by both parties before work can start."
    signed_user_ids = set(
        db.scalars(
            select(ContractSignature.user_id).where(ContractSignature.contract_id == contract.id)
        ).all()
    )
    if contract.status != "approved":
        if {project.client_id, project.owner_id}.issubset(signed_user_ids):
            return "The fully signed project contract must receive final approval from an administrator before work can start."
        if contract.status in {"approved_pending_signatures", "signed"}:
            return "Both the client and product owner must sign the contract before an administrator gives final approval."
        return "An administrator must approve the project contract for signatures before work can start."
    if not {project.client_id, project.owner_id}.issubset(signed_user_ids):
        return "Both the client and product owner must sign the approved project contract before work can start."
    return None


def project_contract_approved(db: Session, project: Project) -> bool:
    """Return whether the latest project contract has final approval and both signatures."""
    return project_contract_readiness_error(db, project) is None