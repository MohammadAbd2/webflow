import io
import unittest
from contextlib import redirect_stdout
from tempfile import TemporaryDirectory
from unittest.mock import patch

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.contract_utils import project_contract_readiness_error
from app.models import Contract, ContractSignature, Project, Sprint, Task, TeamMember, User
from app.seed_demo import main


class DemoSeedTests(unittest.TestCase):
    """Verify role-based demo fixtures represent safe, repeatable delivery states."""

    def setUp(self):
        self.engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
        self.session_factory = sessionmaker(bind=self.engine, autoflush=False, expire_on_commit=False)
        self.uploads = TemporaryDirectory()
        self.addCleanup(self.uploads.cleanup)
        self.addCleanup(self.engine.dispose)

    def seed(self):
        """Run the real seeder against isolated in-memory storage."""
        with (
            patch("app.seed_demo.engine", self.engine),
            patch("app.seed_demo.SessionLocal", self.session_factory),
            patch("app.seed_demo.upload_directory", return_value=self.uploads.name),
            redirect_stdout(io.StringIO()),
        ):
            main()

    def test_seed_creates_ready_and_locked_projects_and_is_repeatable(self):
        """Provide valid sample contract data and keep seeded tasks behind lifecycle gates."""
        self.seed()

        with self.session_factory() as db:
            projects = {project.name: project for project in db.scalars(select(Project)).all()}
            northstar = projects["Northstar client portal"]
            lumen = projects["Lumen commerce site"]
            owner = db.scalar(select(User).where(User.email == "demo.owner@example.com"))
            client = db.scalar(select(User).where(User.email == "demo.client@example.com"))
            agreement = db.scalar(
                select(Contract).where(
                    Contract.project_id == northstar.id,
                    Contract.uploaded_by == owner.id,
                )
            )

            self.assertEqual(agreement.status, "approved")
            signatures = set(
                db.scalars(
                    select(ContractSignature.user_id).where(ContractSignature.contract_id == agreement.id)
                ).all()
            )
            self.assertEqual(signatures, {client.id, owner.id})
            self.assertTrue(agreement.storage_path.endswith(".pdf"))
            with open(agreement.storage_path, "rb") as contract_file:
                self.assertTrue(contract_file.read(8).startswith(b"%PDF-1.4"))

            self.assertIsNone(project_contract_readiness_error(db, northstar))
            self.assertIn("must be uploaded", project_contract_readiness_error(db, lumen))
            for project in projects.values():
                sprint = db.scalar(select(Sprint).where(Sprint.project_id == project.id))
                self.assertEqual(sprint.status, "planned")
                tasks = db.scalars(select(Task).where(Task.project_id == project.id)).all()
                self.assertEqual(len(tasks), 4)
                self.assertTrue(all(task.status == "waiting" for task in tasks))

            assigned_task = db.scalar(
                select(Task).where(
                    Task.project_id == northstar.id,
                    Task.assignee_id.is_not(None),
                    Task.sprint_id.is_not(None),
                )
            )
            self.assertIsNotNone(assigned_task)
            self.assertIsNotNone(
                db.scalar(
                    select(TeamMember).where(
                        TeamMember.team_id == assigned_task.team_id,
                        TeamMember.user_id == assigned_task.assignee_id,
                        TeamMember.invitation_status == "accepted",
                    )
                )
            )

            agreement.filename = "northstar-demo-agreement.pdf"
            agreement.status = "signed"
            for signature in db.scalars(
                select(ContractSignature).where(ContractSignature.contract_id == agreement.id)
            ).all():
                db.delete(signature)
            db.add(
                Contract(
                    project_id=lumen.id,
                    uploaded_by=owner.id,
                    filename="owner-uploaded-agreement.pdf",
                    storage_path="/tmp/owner-uploaded-agreement.pdf",
                    version=1,
                    status="pending_admin_review",
                )
            )
            legacy_task = db.scalar(
                select(Task).where(
                    Task.project_id == northstar.id,
                    Task.title == "Build responsive navigation · Northstar client portal",
                )
            )
            legacy_task.title = "Build responsive navigation"
            legacy_task.status = "in_progress"
            db.commit()

        self.seed()
        with self.session_factory() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(Project)), 3)
            self.assertEqual(db.scalar(select(func.count()).select_from(Task)), 12)
            self.assertEqual(db.scalar(select(func.count()).select_from(Contract)), 2)
            agreement = db.scalar(select(Contract).where(Contract.project_id == northstar.id))
            self.assertEqual(agreement.filename, "northstar-demo-agreement.pdf")
            self.assertEqual(agreement.status, "approved")
            signatures = db.scalars(
                select(ContractSignature).where(ContractSignature.contract_id == agreement.id)
            ).all()
            self.assertEqual({signature.user_id for signature in signatures}, {client.id, owner.id})
            existing_agreement = db.scalar(select(Contract).where(Contract.project_id == lumen.id))
            self.assertEqual(existing_agreement.status, "pending_admin_review")
            refreshed_task = db.scalar(
                select(Task).where(
                    Task.title == "Build responsive navigation · Northstar client portal"
                )
            )
            self.assertEqual(refreshed_task.status, "waiting")


if __name__ == "__main__":
    unittest.main()