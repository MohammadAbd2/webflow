import os
import unittest
import uuid
from pathlib import Path
from unittest.mock import patch

import sqlalchemy as sa
from alembic import command
from alembic.config import Config


PROJECT_ROOT = Path(__file__).resolve().parents[2]
ALEMBIC_CONFIG = PROJECT_ROOT / "backend" / "alembic.ini"


class MigrationTests(unittest.TestCase):
    """Verify fresh installs and legacy-schema upgrades without creating database files."""

    def setUp(self):
        database_name = f"migration_{uuid.uuid4().hex}"
        self.database_url = f"sqlite:///file:{database_name}?mode=memory&cache=shared&uri=true"
        self.engine = sa.create_engine(self.database_url)
        self.connection = self.engine.connect()

    def tearDown(self):
        self.connection.close()
        self.engine.dispose()

    def upgrade(self, revision="head"):
        with patch.dict(os.environ, {"DATABASE_URL": self.database_url, "APP_ENV": "development"}):
            command.upgrade(Config(str(ALEMBIC_CONFIG)), revision)

    def test_fresh_database_creates_current_schema_and_version(self):
        self.upgrade()
        inspector = sa.inspect(self.connection)

        self.assertIn("task_comments", inspector.get_table_names())
        self.assertEqual(
            self.connection.execute(sa.text("SELECT version_num FROM alembic_version")).scalar_one(),
            "20261223_003",
        )

    def test_legacy_columns_and_done_task_safety_are_migrated(self):
        self.connection.exec_driver_sql(
            "CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT, email TEXT, password_hash TEXT, "
            "role TEXT, tags TEXT, level INTEGER, created_at DATETIME)"
        )
        self.connection.exec_driver_sql(
            "CREATE TABLE projects (id INTEGER PRIMARY KEY, name TEXT, description TEXT, client_id INTEGER, "
            "owner_id INTEGER, setup_status TEXT, stage TEXT, progress INTEGER, target_date DATE, "
            "cancellation_status TEXT, created_at DATETIME)"
        )
        self.connection.exec_driver_sql(
            "CREATE TABLE tasks (id INTEGER PRIMARY KEY, project_id INTEGER, title TEXT, description TEXT, "
            "status TEXT, priority TEXT, complexity TEXT, story_points INTEGER, assignee_id INTEGER, "
            "due_date DATE, created_at DATETIME)"
        )
        self.connection.exec_driver_sql(
            "CREATE TABLE employee_reviews (id INTEGER PRIMARY KEY, employee_id INTEGER, client_id INTEGER, "
            "project_id INTEGER, rating INTEGER, comment TEXT, created_at DATETIME)"
        )
        self.connection.exec_driver_sql(
            "CREATE TABLE project_requests (id INTEGER PRIMARY KEY, client_id INTEGER, name TEXT, "
            "status TEXT, created_at DATETIME)"
        )
        self.connection.exec_driver_sql(
            "CREATE TABLE sprints (id INTEGER PRIMARY KEY, project_id INTEGER, name TEXT, start_date DATE, "
            "end_date DATE, status TEXT)"
        )
        self.connection.exec_driver_sql(
            "CREATE TABLE teams (id INTEGER PRIMARY KEY, project_id INTEGER, name TEXT, discipline TEXT, "
            "scrum_master_id INTEGER)"
        )
        self.connection.exec_driver_sql(
            "INSERT INTO projects (id, name, description, client_id, owner_id, setup_status, stage, progress, "
            "cancellation_status, created_at) VALUES (1, 'Legacy project', '', 1, 2, 'approved', 'Development', 0, 'none', '2025-01-01 00:00:00')"
        )
        self.connection.exec_driver_sql(
            "INSERT INTO tasks (id, project_id, title, description, status, priority, complexity, "
            "story_points, created_at) VALUES (1, 1, 'Legacy done task', '', 'done', 'medium', 'standard', 1, '2025-01-01 00:00:00')"
        )
        self.connection.commit()

        self.upgrade()
        inspector = sa.inspect(self.connection)
        columns = {table: {column["name"] for column in inspector.get_columns(table)} for table in (
            "users", "projects", "tasks", "employee_reviews", "project_requests", "sprints", "teams"
        )}
        self.assertIn("experience_points", columns["users"])
        self.assertIn("completion_due_at", columns["projects"])
        self.assertIn("completion_rewarded", columns["tasks"])
        self.assertIn("service", columns["employee_reviews"])
        self.assertIn("status_changed_at", columns["project_requests"])
        self.assertIn("reviewed_at", columns["sprints"])
        self.assertIn("review_status", columns["teams"])
        task = self.connection.execute(
            sa.text("SELECT completed_at, completion_rewarded, trigger_task_ids_json FROM tasks WHERE id = 1")
        ).one()
        self.assertEqual(str(task.completed_at), "2025-01-01 00:00:00")
        self.assertTrue(task.completion_rewarded)
        self.assertEqual(task.trigger_task_ids_json, "[]")
        self.assertIn("task_comments", inspector.get_table_names())


if __name__ == "__main__":
    unittest.main()