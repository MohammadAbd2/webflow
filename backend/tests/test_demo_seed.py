import io
import unittest
from contextlib import redirect_stdout
from pathlib import Path
from tempfile import TemporaryDirectory
from unittest.mock import patch

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.contract_utils import project_contract_readiness_error
from app.models import (
    CancellationRequest,
    Contract,
    ContractSignature,
    EmployeeReview,
    Notification,
    Project,
    ProjectRequest,
    ProjectStep,
    Sprint,
    Task,
    TaskComment,
    Team,
    TeamMember,
    User,
)
from app.routers.users import admin_reports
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
            main(reset_project_data=True)

    def test_reset_seeds_diverse_projects_and_preserves_accounts(self):
        """Reset prior workspace data and seed four detailed projects for each demo client."""
        self.seed()

        with self.session_factory() as db:
            projects = {project.name: project for project in db.scalars(select(Project)).all()}
            self.assertEqual(len(projects), 8)
            self.assertEqual(db.scalar(select(func.count()).select_from(Task)), 72)
            self.assertEqual(db.scalar(select(func.count()).select_from(Sprint)), 24)
            self.assertEqual(db.scalar(select(func.count()).select_from(Contract)), 8)
            self.assertEqual(db.scalar(select(func.count()).select_from(ProjectStep)), 32)
            self.assertEqual(db.scalar(select(func.count()).select_from(Team)), 24)
            self.assertEqual(db.scalar(select(func.count()).select_from(EmployeeReview)), 3)
            self.assertEqual(db.scalar(select(func.count()).select_from(ProjectRequest)), 4)
            self.assertEqual(db.scalar(select(func.count()).select_from(CancellationRequest)), 1)
            self.assertEqual(db.scalar(select(func.count()).select_from(TaskComment)), 3)

            client_one = db.scalar(select(User).where(User.email == "demo.client@example.com"))
            client_two = db.scalar(select(User).where(User.email == "demo.client2@example.com"))
            owner = db.scalar(select(User).where(User.email == "demo.owner@example.com"))
            self.assertEqual(sum(project.client_id == client_one.id for project in projects.values()), 4)
            self.assertEqual(sum(project.client_id == client_two.id for project in projects.values()), 4)
            self.assertTrue(all(project.owner_id == owner.id for project in projects.values()))

            statuses = set()
            task_statuses = set()
            sprint_statuses = set()
            for project in projects.values():
                contract = db.scalar(select(Contract).where(Contract.project_id == project.id))
                self.assertIsNotNone(contract)
                statuses.add(contract.status)
                self.assertTrue(contract.filename.endswith("-product-owner-agreement.pdf"))
                with open(contract.storage_path, "rb") as contract_file:
                    pdf = contract_file.read()
                self.assertTrue(pdf.startswith(b"%PDF-1.4"))
                self.assertIn(b"LOCAL DEMO ONLY", pdf)
                self.assertIn(project.name.encode("ascii"), pdf)
                self.assertIn(project.description[:60].encode("ascii"), pdf)

                signed_user_ids = set(db.scalars(
                    select(ContractSignature.user_id).where(ContractSignature.contract_id == contract.id)
                ).all())
                if contract.status == "approved":
                    self.assertEqual(signed_user_ids, {project.client_id, project.owner_id})
                    self.assertIsNone(project_contract_readiness_error(db, project))
                elif contract.status == "approved_pending_signatures":
                    self.assertEqual(signed_user_ids, {project.owner_id})
                    self.assertIsNotNone(project_contract_readiness_error(db, project))
                else:
                    self.assertIsNotNone(project_contract_readiness_error(db, project))

                tasks = db.scalars(select(Task).where(Task.project_id == project.id)).all()
                sprints = db.scalars(select(Sprint).where(Sprint.project_id == project.id)).all()
                self.assertEqual(len(tasks), 9)
                self.assertEqual(len(sprints), 3)
                task_statuses.update(task.status for task in tasks)
                sprint_statuses.update(sprint.status for sprint in sprints)
                for task in tasks:
                    self.assertIsNotNone(task.assignee_id)
                    self.assertIsNotNone(db.scalar(select(TeamMember.id).where(
                        TeamMember.team_id == task.team_id,
                        TeamMember.user_id == task.assignee_id,
                        TeamMember.invitation_status == "accepted",
                    )))

            self.assertEqual(statuses, {"approved", "signed", "approved_pending_signatures", "pending_admin_review"})
            self.assertTrue({"waiting", "done", "in_progress", "in_review"}.issubset(task_statuses))
            self.assertTrue({"planned", "active", "completed"}.issubset(sprint_statuses))
            self.assertGreater(db.scalar(select(func.count()).select_from(Task).where(Task.completed_at.is_not(None))), 0)
            report = admin_reports(
                days=30,
                db=db,
                admin=db.scalar(select(User).where(User.email == "demo.admin@example.com")),
            )
            self.assertGreater(report["summary"]["completed_tasks"], 0)
            self.assertGreater(len(report["project_stages"]), 1)

            old_contract_paths = [contract.storage_path for contract in db.scalars(select(Contract)).all()]
            owner_id = owner.id
            extra_user = User(
                name="Preserved External Client",
                email="keep-me@example.test",
                password_hash="preserve-this-account",
                role="client",
            )
            db.add(extra_user)
            db.flush()
            db.add(Project(
                name="Old customer project",
                description="Must be removed by the explicit workspace reset.",
                client_id=extra_user.id,
                owner_id=owner.id,
            ))
            db.add(Notification(user_id=extra_user.id, kind="activity", title="Old activity"))
            db.commit()

        self.seed()
        with self.session_factory() as db:
            self.assertEqual(db.scalar(select(func.count()).select_from(Project)), 8)
            self.assertEqual(db.scalar(select(func.count()).select_from(Task)), 72)
            self.assertIsNone(db.scalar(select(Project).where(Project.name == "Old customer project")))
            self.assertEqual(db.scalar(select(func.count()).select_from(Notification)), 8)
            self.assertEqual(db.scalar(select(User.id).where(User.email == "keep-me@example.test")), extra_user.id)
            self.assertEqual(db.scalar(select(User.id).where(User.email == "demo.owner@example.com")), owner_id)
            self.assertTrue(all(not Path(path).exists() for path in old_contract_paths))

    def test_reset_requires_explicit_opt_in_and_refuses_production(self):
        """Protect persistent workspace data from default and production seeder invocation."""
        with patch("app.seed_demo.is_production", return_value=False):
            with self.assertRaisesRegex(SystemExit, "--reset-project-data"):
                main()
        with patch("app.seed_demo.is_production", return_value=True):
            with self.assertRaisesRegex(SystemExit, "APP_ENV is production"):
                main(reset_project_data=True)


if __name__ == "__main__":
    unittest.main()