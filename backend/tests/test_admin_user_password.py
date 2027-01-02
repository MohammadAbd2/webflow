import unittest

from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db import Base
from app.models import Notification, User
from app.routers.users import change_user_password, router as users_router
from app.schemas import AdminUserPasswordIn
from app.security import hash_password, verify_password


class AdminUserPasswordTests(unittest.TestCase):
    """Verify administrator password changes are hashed, scoped, and notified."""

    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine, expire_on_commit=False)
        self.admin = User(
            name="Admin",
            email="admin@example.test",
            password_hash="old-admin-hash",
            role="admin",
        )
        self.target = User(
            name="Member",
            email="member@example.test",
            password_hash=hash_password("OldMemberPassword123"),
            role="employee",
        )
        self.db.add_all([self.admin, self.target])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_admin_changes_password_and_notifies_the_account_owner(self):
        result = change_user_password(
            self.target.id,
            AdminUserPasswordIn(new_password="NewSecurePassword123"),
            self.db,
            self.admin,
        )

        self.assertEqual(result, {"id": self.target.id, "password_changed": True})
        self.assertNotEqual(self.target.password_hash, "NewSecurePassword123")
        self.assertTrue(verify_password("NewSecurePassword123", self.target.password_hash))
        self.assertFalse(verify_password("OldMemberPassword123", self.target.password_hash))
        notification = self.db.scalar(
            select(Notification).where(Notification.user_id == self.target.id)
        )
        self.assertEqual(notification.kind, "security")
        self.assertIn("password was changed", notification.title.lower())

    def test_missing_user_returns_not_found(self):
        with self.assertRaises(HTTPException) as error:
            change_user_password(
                999,
                AdminUserPasswordIn(new_password="NewSecurePassword123"),
                self.db,
                self.admin,
            )

        self.assertEqual(error.exception.status_code, 404)

    def test_password_route_rejects_non_admin_accounts(self):
        route = next(
            route
            for route in users_router.routes
            if route.path == "/admin/users/{user_id}/password" and "PATCH" in route.methods
        )
        admin_dependency = next(
            dependency for dependency in route.dependant.dependencies if dependency.name == "admin"
        )

        with self.assertRaises(HTTPException) as error:
            admin_dependency.call(self.target)

        self.assertEqual(error.exception.status_code, 403)
        self.assertIs(admin_dependency.call(self.admin), self.admin)

    def test_password_validation_requires_eight_characters(self):
        with self.assertRaises(ValueError):
            AdminUserPasswordIn(new_password="short")


if __name__ == "__main__":
    unittest.main()