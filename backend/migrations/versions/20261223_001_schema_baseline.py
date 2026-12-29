"""Create missing tables from the application's current SQLAlchemy metadata."""

from alembic import op

from app.db import Base
from app import models

revision = "20261223_001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    """Create tables that are not present, preserving any existing workspace data."""
    Base.metadata.create_all(bind=op.get_bind())


def downgrade():
    """Keep the shared schema intact because a baseline downgrade could destroy user data."""
    pass