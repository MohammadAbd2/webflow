import unittest
from datetime import datetime

from fastapi import HTTPException
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.db import Base
from app.models import ConversationMember, Message, User
from app.routers.messaging import (
    create_conversation,
    get_conversation,
    list_conversations,
    send_message,
)
from app.schemas import ConversationIn, MessageIn


class MessagingTests(unittest.TestCase):
    """Verify direct-message delivery, equal-timestamp ordering, and read permissions."""

    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.db = Session(self.engine, expire_on_commit=False)
        self.sender = User(
            name="Sender",
            email="sender@example.test",
            password_hash="hash",
            role="employee",
        )
        self.recipient = User(
            name="Recipient",
            email="recipient@example.test",
            password_hash="hash",
            role="client",
        )
        self.outsider = User(
            name="Outsider",
            email="outsider@example.test",
            password_hash="hash",
            role="employee",
        )
        self.db.add_all([self.sender, self.recipient, self.outsider])
        self.db.commit()

    def tearDown(self):
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def test_latest_message_and_read_state_are_authoritative(self):
        result = create_conversation(
            ConversationIn(
                recipient_id=self.recipient.id,
                subject="Project discussion",
                first_message="First message",
            ),
            self.db,
            self.sender,
        )
        conversation_id = result["id"]
        send_message(
            conversation_id,
            MessageIn(body="Latest message"),
            self.db,
            self.sender,
        )
        timestamp = datetime(2026, 1, 1, 12, 0, 0)
        messages = self.db.scalars(
            select(Message).where(Message.conversation_id == conversation_id)
        ).all()
        for message in messages:
            message.created_at = timestamp
        self.db.commit()

        sender_list = list_conversations(db=self.db, user=self.sender)
        self.assertEqual(sender_list[0]["last_message"], "Latest message")
        recipient_before_read = list_conversations(db=self.db, user=self.recipient)
        self.assertEqual(recipient_before_read[0]["unread_count"], 2)

        thread = get_conversation(conversation_id, self.db, self.recipient)
        self.assertEqual([message["body"] for message in thread["messages"]], ["First message", "Latest message"])
        self.assertTrue(all(message["status"] is None for message in thread["messages"]))
        self.assertTrue(
            all(message.read_at is not None for message in self.db.scalars(
                select(Message).where(Message.conversation_id == conversation_id)
            ).all())
        )
        sender_after_read = list_conversations(db=self.db, user=self.sender)
        self.assertEqual(sender_after_read[0]["last_message_status"], "read")
        recipient_after_read = list_conversations(db=self.db, user=self.recipient)
        self.assertEqual(recipient_after_read[0]["unread_count"], 0)

        with self.assertRaises(HTTPException) as error:
            get_conversation(conversation_id, self.db, self.outsider)
        self.assertEqual(error.exception.status_code, 404)

    def test_direct_conversation_is_reused_for_the_same_participants(self):
        first = create_conversation(
            ConversationIn(recipient_id=self.recipient.id, subject="Initial"),
            self.db,
            self.sender,
        )
        second = create_conversation(
            ConversationIn(recipient_id=self.recipient.id, subject="Another subject"),
            self.db,
            self.sender,
        )
        self.assertEqual(first["id"], second["id"])
        self.assertEqual(
            len(self.db.scalars(
                select(ConversationMember).where(ConversationMember.conversation_id == first["id"])
            ).all()),
            2,
        )


if __name__ == "__main__":
    unittest.main()