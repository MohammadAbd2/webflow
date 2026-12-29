"""Create persisted task discussions for existing workspaces."""

import sqlalchemy as sa
from alembic import op

revision = "20261223_003"
down_revision = "20261223_002"
branch_labels = None
depends_on = None


def upgrade():
    """Add the task-comment table when it was not present in the baseline schema."""
    inspector = sa.inspect(op.get_bind())
    if "task_comments" not in inspector.get_table_names():
        op.create_table(
            "task_comments",
            sa.Column("id", sa.Integer(), primary_key=True),
            sa.Column(
                "task_id",
                sa.Integer(),
                sa.ForeignKey("tasks.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column(
                "user_id",
                sa.Integer(),
                sa.ForeignKey("users.id", ondelete="CASCADE"),
                nullable=False,
            ),
            sa.Column("body", sa.Text(), nullable=False),
            sa.Column("created_at", sa.DateTime(), nullable=False),
        )
    indexes = {index["name"] for index in sa.inspect(op.get_bind()).get_indexes("task_comments")}
    for column in ("task_id", "user_id"):
        index_name = f"ix_task_comments_{column}"
        if index_name not in indexes:
            op.create_index(index_name, "task_comments", [column])


def downgrade():
    """Retain discussion data when rolling the application back."""
    pass