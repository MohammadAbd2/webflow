import asyncio
import unittest
from datetime import date, timedelta
from io import BytesIO
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool
from starlette.datastructures import Headers, UploadFile

from app.db import Base
from app.models import (
    Contract,
    ContractSignature,
    Notification,
    Project,
    Sprint,
    Team,
    TeamMember,
    User,
)
from app.routers.contracts import list_contracts, sign_contract, upload_contract
from app.routers.sprints import start_sprint
from app.routers.tasks import create_task, update_task_status
from app.schemas import TaskIn


class ContractWorkflowTests(unittest.TestCase):
    """Verify that delivery remains locked until the owner-issued agreement is signed."""

    def setUp(self):
        """Create isolated users, a project, and a delivery team for each test."""
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine, expire_on_commit=False)
        self.client = User(name="Client", email="client@example.test", password_hash="hash", role="client")
        self.owner = User(
            name="Owner",
            email="owner@example.test",
            password_hash="hash",
            role="employee",
            tags="product_owner",
        )
        self.db.add_all([self.client, self.owner])
        self.db.flush()
        self.project = Project(
            name="Contracted project",
            description="",
            client_id=self.client.id,
            owner_id=self.owner.id,
            setup_status="approved",
        )
        self.db.add(self.project)
        self.db.flush()
        self.team = Team(
            project_id=self.project.id,
            name="Delivery",
            discipline="development",
            scrum_master_id=self.owner.id,
            review_status="approved",
        )
        self.db.add(self.team)
        self.db.flush()
        self.db.add(
            TeamMember(
                team_id=self.team.id,
                user_id=self.owner.id,
                invitation_status="accepted",
            )
        )
        self.db.commit()

    def tearDown(self):
        """Close and remove the isolated test database."""
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_only_fully_signed_owner_contract_unlocks_work(self):
        """Ignore client proposals and require both signatures on the owner's agreement."""
        client_upload = Contract(
            project_id=self.project.id,
            uploaded_by=self.client.id,
            filename="client-proposal.pdf",
            storage_path="/tmp/client-proposal.pdf",
            version=1,
            status="signed",
        )
        self.db.add(client_upload)
        self.db.flush()
        self.db.add_all(
            [
                ContractSignature(contract_id=client_upload.id, user_id=self.client.id),
                ContractSignature(contract_id=client_upload.id, user_id=self.owner.id),
            ]
        )
        owner_contract = Contract(
            project_id=self.project.id,
            uploaded_by=self.owner.id,
            filename="owner-agreement.pdf",
            storage_path="/tmp/owner-agreement.pdf",
            version=2,
            status="approved_pending_signatures",
        )
        sprint = Sprint(
            project_id=self.project.id,
            name="Sprint 1",
            start_date=date.today(),
            end_date=date.today() + timedelta(days=13),
        )
        self.db.add(owner_contract)
        self.db.add(sprint)
        self.db.commit()

        task = create_task(
            self.project.id,
            TaskIn(title="Start delivery", team_id=self.team.id, assignee_id=self.owner.id),
            self.db,
            self.owner,
        )
        self.assertEqual(task["status"], "waiting")
        with self.assertRaises(HTTPException) as error:
            update_task_status(task["id"], "in_progress", db=self.db, user=self.owner)
        self.assertEqual(error.exception.status_code, 409)
        with self.assertRaises(HTTPException) as error:
            start_sprint(self.project.id, sprint.id, self.db, self.owner)
        self.assertEqual(error.exception.status_code, 409)

        sign_contract(owner_contract.id, self.db, self.owner)
        self.assertEqual(owner_contract.status, "approved_pending_signatures")
        sign_contract(owner_contract.id, self.db, self.client)
        self.assertEqual(owner_contract.status, "signed")

        started_sprint = start_sprint(self.project.id, sprint.id, self.db, self.owner)
        self.assertEqual(started_sprint["status"], "active")
        started = update_task_status(task["id"], "in_progress", db=self.db, user=self.owner)
        self.assertEqual(started["status"], "in_progress")

    def test_delivery_stays_locked_when_owner_has_not_uploaded_an_agreement(self):
        """A client proposal alone cannot authorize task or sprint starts."""
        client_proposal = Contract(
            project_id=self.project.id,
            uploaded_by=self.client.id,
            filename="client-proposal.pdf",
            storage_path="/tmp/client-proposal.pdf",
            version=1,
            status="signed",
        )
        sprint = Sprint(
            project_id=self.project.id,
            name="Sprint 1",
            start_date=date.today(),
            end_date=date.today() + timedelta(days=13),
        )
        self.db.add_all([client_proposal, sprint])
        self.db.commit()
        task = create_task(
            self.project.id,
            TaskIn(title="Locked until agreement", team_id=self.team.id, assignee_id=self.owner.id),
            self.db,
            self.owner,
        )

        with self.assertRaises(HTTPException) as error:
            update_task_status(task["id"], "in_progress", db=self.db, user=self.owner)
        self.assertEqual(error.exception.status_code, 409)
        with self.assertRaises(HTTPException) as error:
            start_sprint(self.project.id, sprint.id, self.db, self.owner)
        self.assertEqual(error.exception.status_code, 409)

    def test_signing_notifies_the_other_party_and_active_administrators(self):
        """Notify project parties and admins as signatures are recorded and finalized."""
        admin = User(name="Admin", email="admin@example.test", password_hash="hash", role="admin")
        agreement = Contract(
            project_id=self.project.id,
            uploaded_by=self.owner.id,
            filename="owner-agreement.pdf",
            storage_path="/tmp/owner-agreement.pdf",
            version=1,
            status="approved_pending_signatures",
        )
        self.db.add_all([admin, agreement])
        self.db.commit()

        sign_contract(agreement.id, self.db, self.owner)
        first_party_notice = self.db.scalar(
            select(Notification).where(Notification.user_id == self.client.id)
        )
        self.assertEqual(first_party_notice.title, "Project contract signature recorded")
        admin_first_notice = self.db.scalar(select(Notification).where(Notification.user_id == admin.id))
        self.assertEqual(admin_first_notice.target, f"/projects/{self.project.id}/contracts")

        sign_contract(agreement.id, self.db, self.client)
        self.assertEqual(agreement.status, "signed")
        owner_final_notice = self.db.scalar(
            select(Notification).where(
                Notification.user_id == self.owner.id,
                Notification.title == "Project contract signed",
            )
        )
        self.assertIsNotNone(owner_final_notice)
        admin_final_notice = self.db.scalar(
            select(Notification).where(
                Notification.user_id == admin.id,
                Notification.title == "Project contract signed",
            )
        )
        self.assertIsNotNone(admin_final_notice)

    def test_client_proposal_is_optional_and_uploads_are_project_scoped(self):
        """Allow client proposals while associating each uploaded PDF with its project."""
        with TemporaryDirectory() as upload_dir, patch("app.routers.contracts.UPLOAD_DIR", Path(upload_dir)):
            async def submit_upload(user, filename):
                """Submit one test PDF through the same contract upload handler."""
                return await upload_contract(
                    self.project.id,
                    UploadFile(
                        filename=filename,
                        file=BytesIO(b"%PDF-1.4 test document"),
                        headers=Headers({"content-type": "application/pdf"}),
                    ),
                    self.db,
                    user,
                )

            proposal = asyncio.run(submit_upload(self.client, "client-proposal.pdf"))
            agreement = asyncio.run(submit_upload(self.owner, "owner-agreement.pdf"))

            self.assertEqual(proposal["project_id"], self.project.id)
            self.assertEqual(proposal["uploaded_by"], self.client.id)
            self.assertEqual(proposal["status"], "pending_admin_review")
            self.assertEqual(agreement["project_id"], self.project.id)
            self.assertEqual(agreement["uploaded_by"], self.owner.id)
            self.assertEqual(agreement["version"], proposal["version"] + 1)
            self.assertNotEqual(proposal["filename"], agreement["filename"])

    def test_contract_listing_never_returns_another_projects_agreement(self):
        """Keep a project's contract list isolated from agreements on sibling projects."""
        other_project = Project(
            name="Separate project",
            description="",
            client_id=self.client.id,
            owner_id=self.owner.id,
            setup_status="approved",
        )
        self.db.add(other_project)
        self.db.flush()
        other_contract = Contract(
            project_id=other_project.id,
            uploaded_by=self.owner.id,
            filename="other-project.pdf",
            storage_path="/tmp/other-project.pdf",
            version=1,
            status="pending_admin_review",
        )
        current_contract = Contract(
            project_id=self.project.id,
            uploaded_by=self.owner.id,
            filename="current-project.pdf",
            storage_path="/tmp/current-project.pdf",
            version=1,
            status="pending_admin_review",
        )
        self.db.add_all([other_contract, current_contract])
        self.db.commit()

        rows = list_contracts(self.project.id, self.db, self.client)

        self.assertEqual([row["filename"] for row in rows], ["current-project.pdf"])


if __name__ == "__main__":
    unittest.main()