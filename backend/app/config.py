"""Environment-backed settings shared by the API and database layer."""

import os

from sqlalchemy.engine import make_url


def is_production() -> bool:
    """Tell startup code whether deployment-only safeguards should be enforced."""
    return os.getenv("APP_ENV", "development").strip().lower() == "production"


def jwt_secret() -> str:
    """Return the signing secret and refuse the development fallback in production."""
    configured = os.getenv("JWT_SECRET")
    if is_production() and (
        not configured or len(configured) < 32
        or "replace" in configured.lower() or "development" in configured.lower()
    ):
        raise RuntimeError("Production requires JWT_SECRET with at least 32 characters")
    return configured or "local-development-secret-change-before-deploy"


def database_url() -> str:
    """Return the database connection string with a local-only development default."""
    configured = os.getenv("DATABASE_URL")
    if is_production() and not configured:
        raise RuntimeError("Production requires DATABASE_URL")
    if is_production() and configured:
        parsed = make_url(configured)
        password = parsed.password or ""
        if parsed.host in {"localhost", "127.0.0.1"} or len(password) < 16 or "local" in password.lower():
            raise RuntimeError("Production DATABASE_URL must use a remote database and a strong password")
    return configured or "mysql+pymysql://stride:stride@localhost:3306/stride"


def cors_origins() -> list[str]:
    """Read the allowed browser origins from a comma-separated environment value."""
    configured = os.getenv("CORS_ORIGINS")
    if is_production() and not configured:
        raise RuntimeError("Production requires an explicit CORS_ORIGINS allowlist")
    origins = [origin.strip() for origin in (configured or "http://localhost:5173").split(",") if origin.strip()]
    if is_production() and any("localhost" in origin or "127.0.0.1" in origin for origin in origins):
        raise RuntimeError("Production CORS_ORIGINS must not include local development origins")
    return origins


def upload_directory() -> str:
    """Return the persistent upload location configured for this deployment."""
    return os.getenv("UPLOAD_DIR", "/data/contracts")


def validate_production_config() -> None:
    """Reject local credentials and unsafe defaults before the API accepts traffic."""
    if not is_production():
        return
    jwt_secret()
    database_url()
    cors_origins()
    root_password = os.getenv("MYSQL_ROOT_PASSWORD", "")
    admin_password = os.getenv("BOOTSTRAP_ADMIN_PASSWORD", "")
    if len(root_password) < 16 or "local" in root_password.lower() or "change-this" in root_password.lower():
        raise RuntimeError("Production requires a unique MYSQL_ROOT_PASSWORD of at least 16 characters")
    if admin_password and (len(admin_password) < 12 or "replace" in admin_password.lower()):
        raise RuntimeError("Production BOOTSTRAP_ADMIN_PASSWORD must be at least 12 characters")
