from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

from .config import database_url

engine = create_engine(database_url(), pool_pre_ping=True)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)

class Base(DeclarativeBase):
    """Base class used by all SQLAlchemy table definitions."""
    pass

def get_db():
    """Yield one database session per request and close it after the response."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
