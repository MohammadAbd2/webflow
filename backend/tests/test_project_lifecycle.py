import unittest
from datetime import date

from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db import Base
from app.models import Project, ProjectRequest, Team, TeamMember, User
from app.routers.projects import update_project_completion
from app.routers.project_requests import accept_project_request, create_project_request
from app.routers.reviews import review_employee
from app.routers.tasks import create_task
from app.routers.teams import add_project_teams, approve_setup, respond_invitation, review_team
from app.schemas import (
    DecisionIn,
    EmployeeReviewIn,
    ProjectCompletionIn,
    ProjectRequestIn,
    TaskIn,
    TeamBatchIn,
    TeamIn,
    TeamReviewIn,
)


class ProjectLifecycleTests(unittest.TestCase):
    """Exercise the persisted client-to-owner-to-team-to-admin project handoff."""

    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine, expire_on_commit=False)
        self.admin = self.user("Admin", "admin", "admin")
        self.client = self.user("Client", "client", "client")
        self.owner = self.user("Owner", "owner", "employee", "product_owner")
        self.scrum = self.user("Scrum Master", "scrum", "employee", "scrum_master")
        self.employee = self.user("Team Member", "member", "employee", "developer")
        self.db.add_all([self.admin, self.client, self.owner, self.scrum, self.employee])
        self.db.commit()

    def user(self, name, username, role, tags=""):
        return User(
            name=name,
            email=f"{username}@example.test",
            password_hash="hash",
            role=role,
            tags=tags,
        )

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_client_request_reaches_admin_only_after_team_review(self):
        request = create_project_request(
            ProjectRequestIn(
                name="Lifecycle project",
                description="A complete demo workflow",
                requested_owner_id=self.owner.id,
                target_date=date(2027, 1, 15),
                message="Please review this project.",
            ),
            self.db,
            self.client,
        )
        accepted = accept_project_request(request["id"], self.db, self.owner)
        project_id = accepted["project"]["id"]
        team_rows = add_project_teams(
            project_id,
            TeamBatchIn(
                teams=[
                    TeamIn(
                        name="Product design",
                        discipline="design",
                        scrum_master_id=self.scrum.id,
                        member_ids=[self.employee.id],
                    )
                ]
            ),
            self.db,
            self.owner,
        )
        team_id = team_rows[0]["id"]
        project = self.db.get(Project, project_id)
        self.assertEqual(project.setup_status, "pending_team_review")

        with self.assertRaises(HTTPException) as error:
            approve_setup(project_id, self.db, self.admin)
        self.assertEqual(error.exception.status_code, 409)

        review_team(team_id, TeamReviewIn(accept=True), self.db, self.scrum)
        self.assertEqual(self.db.get(Project, project_id).setup_status, "pending_admin_review")
        approve_setup(project_id, self.db, self.admin)
        self.assertEqual(self.db.get(Project, project_id).setup_status, "approved")

        memberships = self.db.scalars(
            select(TeamMember).where(TeamMember.team_id == team_id)
        ).all()
        for membership in memberships:
            member = self.db.get(User, membership.user_id)
            respond_invitation(membership.id, DecisionIn(accept=True), self.db, member)
        self.assertTrue(
            all(membership.invitation_status == "accepted" for membership in self.db.scalars(
                select(TeamMember).where(TeamMember.team_id == team_id)
            ).all())
        )

        task = create_task(
            project_id,
            TaskIn(title="Build the first screen", team_id=team_id, assignee_id=self.employee.id),
            self.db,
            self.owner,
        )
        self.assertEqual(task["status"], "waiting")
        self.assertEqual(task["assignee_id"], self.employee.id)

        update_project_completion(project_id, ProjectCompletionIn(action="complete"), self.db, self.owner)
        update_project_completion(project_id, ProjectCompletionIn(action="complete"), self.db, self.client)
        project = self.db.get(Project, project_id)
        self.assertIsNotNone(project.completed_at)
        linked_request = self.db.scalar(select(ProjectRequest).where(ProjectRequest.project_id == project_id))
        self.assertEqual(linked_request.status, "completed")

        review = review_employee(
            self.owner.id,
            EmployeeReviewIn(rating=5, project_id=project_id, comment="Great collaboration."),
            self.db,
            self.client,
        )
        self.assertEqual(review["rating"], 5)
        self.assertEqual(review["project_id"], project_id)


if __name__ == "__main__":
    unittest.main()