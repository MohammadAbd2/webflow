import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db import Base
from app.models import Notification, Project, Task, TaskComment, Team, TeamMember, User
from app.routers.tasks import add_task_comment, delete_task, duplicate_task, list_task_comments
from app.routers.teams import (
    admin_edit_project_team,
    invite_project_members,
    remove_project_team_member,
)
from app.schemas import AdminProjectTeamIn, InviteEmployeesIn, TaskCommentIn


class TaskWorkflowTests(unittest.TestCase):
    """Verify comment, duplicate, delete, and project-role behavior on an isolated schema."""

    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine, expire_on_commit=False)
        self.client = User(
            name="Project Client",
            email="client@example.test",
            password_hash="hash",
            role="client",
        )
        self.owner = User(
            name="Product Owner",
            email="owner@example.test",
            password_hash="hash",
            role="employee",
            tags="product_owner",
        )
        self.db.add_all([self.client, self.owner])
        self.db.flush()
        self.project = Project(
            name="Isolated Test Project",
            description="",
            client_id=self.client.id,
            owner_id=self.owner.id,
        )
        self.db.add(self.project)
        self.db.flush()
        self.task = Task(
            project_id=self.project.id,
            title="Test task",
            description="Original task description",
            status="waiting",
        )
        self.db.add(self.task)
        self.db.commit()

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_project_participants_can_comment_and_managers_can_duplicate_or_delete(self):
        comment = add_task_comment(
            self.task.id,
            TaskCommentIn(body="  Please check the design  "),
            self.db,
            self.client,
        )
        self.assertEqual(comment["body"], "Please check the design")
        self.assertEqual(len(list_task_comments(self.task.id, self.db, self.client)), 1)
        notification = self.db.scalar(select(Notification).where(Notification.user_id == self.owner.id))
        self.assertEqual(notification.title, "New task comment")

        duplicate = duplicate_task(self.task.id, self.db, self.owner)
        self.assertEqual(duplicate["title"], "Copy of Test task")
        self.assertIsNone(duplicate["assignee_id"])
        self.assertEqual(duplicate["status"], "waiting")

        with self.assertRaises(HTTPException) as error:
            duplicate_task(self.task.id, self.db, self.client)
        self.assertEqual(error.exception.status_code, 403)

        delete_task(duplicate["id"], self.db, self.owner)
        self.assertIsNotNone(self.db.get(Task, self.task.id))
        delete_task(self.task.id, self.db, self.owner)
        self.assertEqual(self.db.scalars(select(TaskComment)).all(), [])

    def test_removing_a_member_returns_their_unfinished_task_to_the_queue(self):
        admin = User(
            name="Workspace Admin",
            email="admin@example.test",
            password_hash="hash",
            role="admin",
        )
        scrum = User(
            name="Scrum Master",
            email="scrum@example.test",
            password_hash="hash",
            role="employee",
            tags="scrum_master",
        )
        self.db.add_all([admin, scrum])
        self.db.flush()
        team = Team(
            project_id=self.project.id,
            name="Delivery team",
            discipline="development",
            scrum_master_id=scrum.id,
            review_status="pending_admin_review",
        )
        self.db.add(team)
        self.db.flush()
        self.db.add_all(
            [
                TeamMember(team_id=team.id, user_id=scrum.id, invitation_status="accepted", is_scrum_master=True),
                TeamMember(team_id=team.id, user_id=self.owner.id, invitation_status="accepted"),
            ]
        )
        self.project.setup_status = "pending_admin_review"
        self.task.team_id = team.id
        self.task.assignee_id = self.owner.id
        self.task.status = "in_progress"
        self.db.commit()

        admin_edit_project_team(
            self.project.id,
            team.id,
            AdminProjectTeamIn(scrum_master_id=scrum.id, member_ids=[]),
            self.db,
            admin,
        )

        self.assertIsNone(self.task.assignee_id)
        self.assertEqual(self.task.status, "waiting")
        remaining_members = self.db.scalars(
            select(TeamMember).where(TeamMember.team_id == team.id)
        ).all()
        self.assertEqual([member.user_id for member in remaining_members], [scrum.id])

    def test_project_owner_scrum_master_and_admin_can_edit_team_members(self):
        """Allow the project owner, assigned Scrum master, and admin to invite and remove members."""
        scrum = User(
            name="Scrum Master",
            email="scrum@example.test",
            password_hash="hash",
            role="employee",
            tags="scrum_master",
        )
        admin = User(
            name="Workspace Admin",
            email="admin@example.test",
            password_hash="hash",
            role="admin",
        )
        employees = [
            User(name=f"Employee {index}", email=f"employee{index}@example.test", password_hash="hash", role="employee")
            for index in range(1, 5)
        ]
        outsider = User(
            name="Other Employee",
            email="outsider@example.test",
            password_hash="hash",
            role="employee",
        )
        self.db.add_all([scrum, admin, *employees, outsider])
        self.db.flush()
        team = Team(
            project_id=self.project.id,
            name="Delivery team",
            discipline="development",
            scrum_master_id=scrum.id,
            review_status="approved",
        )
        self.project.setup_status = "approved"
        self.db.add(team)
        self.db.flush()
        self.db.add(TeamMember(team_id=team.id, user_id=scrum.id, invitation_status="accepted", is_scrum_master=True))
        self.db.commit()

        owner_result = invite_project_members(
            team.id,
            InviteEmployeesIn(user_ids=[employees[0].id]),
            self.db,
            self.owner,
        )
        scrum_result = invite_project_members(
            team.id,
            InviteEmployeesIn(user_ids=[employees[1].id]),
            self.db,
            scrum,
        )
        admin_result = invite_project_members(
            team.id,
            InviteEmployeesIn(user_ids=[employees[2].id]),
            self.db,
            admin,
        )
        self.assertEqual(owner_result["invited"], 1)
        self.assertEqual(scrum_result["invited"], 1)
        self.assertEqual(admin_result["invited"], 1)

        with self.assertRaises(HTTPException) as error:
            invite_project_members(
                team.id,
                InviteEmployeesIn(user_ids=[employees[3].id]),
                self.db,
                outsider,
            )
        self.assertEqual(error.exception.status_code, 403)

        removed = remove_project_team_member(team.id, employees[0].id, self.db, self.owner)
        self.assertEqual(removed["removed"], employees[0].id)
        self.assertIsNone(
            self.db.scalar(
                select(TeamMember).where(
                    TeamMember.team_id == team.id,
                    TeamMember.user_id == employees[0].id,
                )
            )
        )


if __name__ == "__main__":
    unittest.main()