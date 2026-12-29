from sqlalchemy import select
from sqlalchemy.orm import Session

from .models import Contract, ContractSignature, Project


def owner_contract_signed(db: Session, project: Project) -> bool:
    """Return whether the latest owner-issued agreement has both project-party signatures."""
    contract = db.scalar(
        select(Contract)
        .where(Contract.project_id == project.id, Contract.uploaded_by == project.owner_id)
        .order_by(Contract.version.desc(), Contract.id.desc())
        .limit(1)
    )
    if not contract or contract.status != "signed":
        return False
    signed_user_ids = set(
        db.scalars(
            select(ContractSignature.user_id).where(ContractSignature.contract_id == contract.id)
        ).all()
    )
    return {project.client_id, project.owner_id}.issubset(signed_user_ids)