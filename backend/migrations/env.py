from alembic import context
from sqlalchemy import create_engine
from sqlalchemy.pool import NullPool

from app.config import database_url
from app.db import Base
from app import models

config = context.config
target_metadata = Base.metadata


def run_migrations_offline():
    """Generate migration SQL without opening a database connection."""
    context.configure(
        url=database_url(),
        target_metadata=target_metadata,
        literal_binds=True,
        dialect_opts={"paramstyle": "named"},
    )
    with context.begin_transaction():
        context.run_migrations()


def run_migrations_online():
    """Apply versioned migrations using the configured database connection."""
    engine = create_engine(database_url(), poolclass=NullPool)
    with engine.connect() as connection:
        context.configure(connection=connection, target_metadata=target_metadata, compare_type=True)
        with context.begin_transaction():
            context.run_migrations()


if context.is_offline_mode():
    run_migrations_offline()
else:
    run_migrations_online()