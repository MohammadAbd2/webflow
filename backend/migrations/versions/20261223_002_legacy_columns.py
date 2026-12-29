"""Bring older workspace volumes up to the application's current column set."""

import sqlalchemy as sa
from alembic import op

revision = "20261223_002"
down_revision = "20261223_001"
branch_labels = None
depends_on = None


def add_missing_columns(table_name, columns):
    """Add only columns absent from an older database table."""
    inspector = sa.inspect(op.get_bind())
    existing = {column["name"] for column in inspector.get_columns(table_name)}
    for column in columns:
        if column.name not in existing:
            op.add_column(table_name, column)
            existing.add(column.name)


def upgrade():
    """Apply schema additions previously performed ad hoc during API startup."""
    add_missing_columns(
        "users",
        [
            sa.Column("experience_points", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("username", sa.String(length=160), nullable=True),
            sa.Column("organization_name", sa.String(length=160), nullable=True),
            sa.Column("phone_number", sa.String(length=40), nullable=True),
            sa.Column("services_json", sa.Text(), nullable=True),
            sa.Column("portfolio_json", sa.Text(), nullable=True),
            sa.Column("profile_photo_url", sa.String(length=1000), nullable=True),
        ],
    )
    user_indexes = sa.inspect(op.get_bind()).get_indexes("users")
    if not any(index.get("unique") and index.get("column_names") == ["username"] for index in user_indexes):
        op.create_index("ix_users_username", "users", ["username"], unique=True)

    add_missing_columns(
        "employee_reviews",
        [sa.Column("service", sa.String(length=160), nullable=False, server_default="Overall")],
    )
    add_missing_columns("project_requests", [sa.Column("status_changed_at", sa.DateTime(), nullable=True)])
    add_missing_columns(
        "projects",
        [
            sa.Column("completion_due_at", sa.DateTime(), nullable=True),
            sa.Column("completed_at", sa.DateTime(), nullable=True),
        ],
    )
    add_missing_columns(
        "tasks",
        [
            sa.Column("sprint_id", sa.Integer(), nullable=True),
            sa.Column("completion_rewarded", sa.Boolean(), nullable=False, server_default=sa.text("0")),
            sa.Column("project_step_id", sa.Integer(), nullable=True),
            sa.Column("position", sa.Integer(), nullable=False, server_default="0"),
            sa.Column("trigger_task_ids_json", sa.Text(), nullable=True),
            sa.Column("completed_at", sa.DateTime(), nullable=True),
            sa.Column("estimated_hours", sa.Float(), nullable=False, server_default="4"),
        ],
    )
    add_missing_columns(
        "sprints",
        [
            sa.Column("what_went_well", sa.Text(), nullable=True),
            sa.Column("what_went_wrong", sa.Text(), nullable=True),
            sa.Column("next_actions", sa.Text(), nullable=True),
            sa.Column("reviewed_at", sa.DateTime(), nullable=True),
        ],
    )
    add_missing_columns(
        "teams",
        [sa.Column("review_status", sa.String(length=30), nullable=False, server_default="pending")],
    )
    connection = op.get_bind()
    connection.execute(
        sa.text("UPDATE tasks SET trigger_task_ids_json = '[]' WHERE trigger_task_ids_json IS NULL")
    )
    connection.execute(
        sa.text("UPDATE tasks SET completed_at = created_at WHERE status = 'done' AND completed_at IS NULL")
    )
    connection.execute(
        sa.text("UPDATE tasks SET completion_rewarded = 1 WHERE status = 'done' AND completion_rewarded = 0")
    )


def downgrade():
    """Retain compatibility columns so rolling back cannot erase workspace data."""
    pass