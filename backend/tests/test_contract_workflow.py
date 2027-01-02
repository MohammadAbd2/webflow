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
    ProjectStep,
    Sprint,
    Team,
    TeamMember,
    User,
)
from app.routers.contracts import list_contracts, review_contract, sign_contract, upload_contract
from app.routers.projects import update_step_progress
from app.routers.sprints import start_sprint
from app.routers.tasks import create_task, update_task_status
from app.schemas import ContractReviewIn, TaskIn


class ContractWorkflowTests(unittest.TestCase):
    """Verify delivery is locked until the latest project contract is signed and approved."""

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

    def test_approved_and_fully_signed_owner_contract_unlocks_work(self):
        """Unlock delivery once an approved owner agreement has both party signatures."""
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
        scrum_master = User(
            name="Scrum Master",
            email="scrum@example.test",
            password_hash="hash",
            role="employee",
            tags="scrum_master",
        )
        team_member = User(
            name="Team Member",
            email="member@example.test",
            password_hash="hash",
            role="employee",
        )
        admin = User(name="Admin", email="admin@example.test", password_hash="hash", role="admin")
        self.db.add_all([scrum_master, team_member, admin])
        self.db.flush()
        self.team.scrum_master_id = scrum_master.id
        self.db.add(
            TeamMember(team_id=self.team.id, user_id=scrum_master.id, invitation_status="accepted")
        )
        self.db.add(
            TeamMember(team_id=self.team.id, user_id=team_member.id, invitation_status="accepted")
        )
        self.db.commit()

        task = create_task(
            self.project.id,
            TaskIn(
                title="Start delivery",
                team_id=self.team.id,
                assignee_id=team_member.id,
                sprint_id=sprint.id,
            ),
            self.db,
            self.owner,
        )
        backlog_task = create_task(
            self.project.id,
            TaskIn(title="Start backlog task", team_id=self.team.id, assignee_id=team_member.id),
            self.db,
            self.owner,
        )
        self.assertEqual(task["status"], "waiting")
        self.assertEqual(backlog_task["status"], "waiting")
        with self.assertRaises(HTTPException) as error:
            update_task_status(backlog_task["id"], "in_progress", db=self.db, user=team_member)
        self.assertEqual(error.exception.status_code, 409)
        with self.assertRaises(HTTPException) as error:
            start_sprint(self.project.id, sprint.id, self.db, scrum_master)
        self.assertEqual(error.exception.status_code, 409)

        sign_contract(owner_contract.id, self.db, self.owner)
        self.assertEqual(owner_contract.status, "approved_pending_signatures")
        sign_contract(owner_contract.id, self.db, self.client)
        self.assertEqual(owner_contract.status, "signed")

        with self.assertRaises(HTTPException) as error:
            update_task_status(backlog_task["id"], "in_progress", db=self.db, user=team_member)
        self.assertEqual(error.exception.status_code, 409)
        self.assertIn("final approval", error.exception.detail)
        with self.assertRaises(HTTPException) as error:
            start_sprint(self.project.id, sprint.id, self.db, scrum_master)
        self.assertEqual(error.exception.status_code, 409)
        self.assertIn("final approval", error.exception.detail)

        approved = review_contract(
            owner_contract.id,
            ContractReviewIn(approved=True),
            self.db,
            admin,
        )
        self.assertEqual(approved["status"], "approved")
        self.assertEqual(owner_contract.status, "approved")
        self.assertEqual(
            len(self.db.scalars(
                select(ContractSignature).where(ContractSignature.contract_id == owner_contract.id)
            ).all()),
            2,
        )

        started_sprint = start_sprint(self.project.id, sprint.id, self.db, scrum_master)
        self.assertEqual(started_sprint["status"], "active")
        started_task = update_task_status(task["id"], "in_progress", db=self.db, user=team_member)
        self.assertEqual(started_task["status"], "in_progress")

    def test_admin_can_approve_signed_client_contract_and_unlock_delivery(self):
        """Admin final approval makes a fully signed client-uploaded contract sufficient."""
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
        self.db.flush()
        self.db.add_all(
            [
                ContractSignature(contract_id=client_proposal.id, user_id=self.client.id),
                ContractSignature(contract_id=client_proposal.id, user_id=self.owner.id),
            ]
        )
        self.db.commit()
        task = create_task(
            self.project.id,
            TaskIn(title="Start delivery", team_id=self.team.id),
            self.db,
            self.owner,
        )

        admin = User(name="Admin", email="admin@example.test", password_hash="hash", role="admin")
        self.db.add(admin)
        self.db.commit()

        approved = review_contract(
            client_proposal.id,
            ContractReviewIn(approved=True),
            self.db,
            admin,
        )
        self.assertEqual(approved["status"], "approved")
        self.assertEqual(start_sprint(self.project.id, sprint.id, self.db, admin)["status"], "active")
        self.assertEqual(
            update_task_status(task["id"], "in_progress", db=self.db, user=admin)["status"],
            "in_progress",
        )

    def test_owner_and_admin_can_create_tasks_before_team_setup_approval(self):
        """Allow project owners and administrators to plan tasks during team review."""
        self.project.setup_status = "pending_team_review"
        approved_contract = Contract(
            project_id=self.project.id,
            uploaded_by=self.client.id,
            filename="admin-approved-client-contract.pdf",
            storage_path="/tmp/admin-approved-client-contract.pdf",
            version=1,
            status="approved",
        )
        admin = User(name="Admin", email="admin@example.test", password_hash="hash", role="admin")
        team_member = User(
            name="Team Member",
            email="member@example.test",
            password_hash="hash",
            role="employee",
        )
        self.db.add_all([admin, team_member, approved_contract])
        self.db.flush()
        self.db.add(
            TeamMember(team_id=self.team.id, user_id=team_member.id, invitation_status="accepted")
        )
        self.db.add_all(
            [
                ContractSignature(contract_id=approved_contract.id, user_id=self.client.id),
                ContractSignature(contract_id=approved_contract.id, user_id=self.owner.id),
            ]
        )
        self.db.commit()

        owner_task = create_task(
            self.project.id,
            TaskIn(title="Owner planning task", team_id=self.team.id),
            self.db,
            self.owner,
        )
        admin_task = create_task(
            self.project.id,
            TaskIn(title="Admin planning task", team_id=self.team.id),
            self.db,
            admin,
        )
        self.assertEqual(owner_task["title"], "Owner planning task")
        self.assertEqual(admin_task["title"], "Admin planning task")
        self.assertEqual(
            update_task_status(owner_task["id"], "in_progress", db=self.db, user=self.owner)["status"],
            "in_progress",
        )
        self.assertEqual(
            update_task_status(admin_task["id"], "in_progress", db=self.db, user=admin)["status"],
            "in_progress",
        )

        with self.assertRaises(HTTPException) as error:
            create_task(
                self.project.id,
                TaskIn(title="Member task", team_id=self.team.id),
                self.db,
                team_member,
            )
        self.assertEqual(error.exception.status_code, 409)

    def test_product_owner_can_start_sprint_after_admin_final_approval(self):
        """Let the project owner start a sprint after an admin approves the signed contract."""
        contract = Contract(
            project_id=self.project.id,
            uploaded_by=self.client.id,
            filename="approved-client-contract.pdf",
            storage_path="/tmp/approved-client-contract.pdf",
            version=1,
            status="approved",
        )
        sprint = Sprint(
            project_id=self.project.id,
            name="Owner sprint",
            start_date=date.today(),
            end_date=date.today() + timedelta(days=13),
        )
        self.db.add_all([contract, sprint])
        self.db.flush()
        self.db.add_all(
            [
                ContractSignature(contract_id=contract.id, user_id=self.client.id),
                ContractSignature(contract_id=contract.id, user_id=self.owner.id),
            ]
        )
        self.db.commit()

        result = start_sprint(self.project.id, sprint.id, self.db, self.owner)

        self.assertEqual(result["status"], "active")

    def test_admin_can_update_project_stages_during_team_setup(self):
        """Keep roadmap controls available to project administrators during setup."""
        self.project.setup_status = "pending_team_review"
        step = ProjectStep(project_id=self.project.id, name="Planning", position=0)
        admin = User(name="Admin", email="admin@example.test", password_hash="hash", role="admin")
        self.db.add_all([step, admin])
        self.db.commit()

        result = update_step_progress(self.project.id, step.id, 50, self.db, admin)

        self.assertEqual(result["progress"], 50)
        self.assertEqual(self.project.stage, "Planning")
        owner_result = update_step_progress(self.project.id, step.id, 100, self.db, self.owner)
        self.assertEqual(owner_result["progress"], 100)

    def test_both_signatures_do_not_unlock_sprint_before_final_admin_approval(self):
        """Require final admin approval even when both signatures are already recorded."""
        agreement = Contract(
            project_id=self.project.id,
            uploaded_by=self.owner.id,
            filename="owner-agreement.pdf",
            storage_path="/tmp/owner-agreement.pdf",
            version=1,
            status="approved_pending_signatures",
        )
        sprint = Sprint(
            project_id=self.project.id,
            name="Sprint 1",
            start_date=date.today(),
            end_date=date.today() + timedelta(days=13),
        )
        self.db.add_all([agreement, sprint])
        self.db.flush()
        self.db.add_all(
            [
                ContractSignature(contract_id=agreement.id, user_id=self.client.id),
                ContractSignature(contract_id=agreement.id, user_id=self.owner.id),
            ]
        )
        self.db.commit()

        with self.assertRaises(HTTPException) as error:
            start_sprint(self.project.id, sprint.id, self.db, self.owner)

        self.assertEqual(error.exception.status_code, 409)
        self.assertIn("final approval", error.exception.detail)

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

    def test_legacy_unsigned_owner_agreement_can_be_approved_for_signatures(self):
        """Move legacy unsigned owner contracts into the ordinary signature workflow."""
        admin = User(name="Admin", email="admin@example.test", password_hash="hash", role="admin")
        agreement = Contract(
            project_id=self.project.id,
            uploaded_by=self.owner.id,
            filename="owner-agreement.pdf",
            storage_path="/tmp/owner-agreement.pdf",
            version=1,
            status="unsigned",
        )
        self.db.add_all([admin, agreement])
        self.db.commit()

        approved = review_contract(
            agreement.id,
            ContractReviewIn(approved=True),
            self.db,
            admin,
        )

        self.assertEqual(approved["status"], "approved_pending_signatures")
        self.assertEqual(agreement.status, "approved_pending_signatures")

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