import json
import os
import unittest
from io import BytesIO
from unittest.mock import patch

from fastapi import HTTPException

from app.task_drafting import draft_tasks


class ProviderResponse(BytesIO):
    """Provide a context-managed provider response for drafting tests."""

    def __enter__(self):
        return self

    def __exit__(self, *args):
        self.close()


class TaskDraftingTests(unittest.TestCase):
    """Cover local fallback, configured-provider parsing, and invalid responses."""

    def test_local_fallback_is_not_marked_as_ai_generated(self):
        with patch.dict(
            os.environ,
            {"AI_TASKS_API_URL": "", "AI_TASKS_API_KEY": "", "AI_TASKS_MODEL": ""},
        ):
            result = draft_tasks("Design a landing page\nAdd responsive navigation")

        self.assertEqual(result["provider"], "local")
        self.assertEqual(len(result["drafts"]), 2)
        self.assertFalse(result["drafts"][0]["ai_generated"])
        self.assertEqual(result["drafts"][0]["source"], "local")

    def test_configured_provider_returns_validated_reviewable_drafts(self):
        response_body = json.dumps(
            {
                "choices": [
                    {
                        "message": {
                            "content": json.dumps(
                                {
                                    "tasks": [
                                        {"title": "Build the landing page", "description": "Use the approved design."},
                                        {"title": "build the landing page", "description": "Duplicate should be removed."},
                                        {"title": "Add navigation", "description": ""},
                                    ]
                                }
                            )
                        }
                    }
                ]
            }
        ).encode()
        environment = {
            "AI_TASKS_API_URL": "https://example.test/v1/chat/completions",
            "AI_TASKS_API_KEY": "test-secret",
            "AI_TASKS_MODEL": "test-model",
        }
        with patch.dict(os.environ, environment), patch(
            "app.task_drafting.urlopen", return_value=ProviderResponse(response_body)
        ) as request:
            result = draft_tasks("Build a new company website")

        self.assertEqual(result["provider"], "test-model")
        self.assertEqual([draft["title"] for draft in result["drafts"]], ["Build the landing page", "Add navigation"])
        self.assertTrue(result["drafts"][0]["ai_generated"])
        self.assertEqual(result["drafts"][0]["source"], "provider")
        self.assertEqual(request.call_args.args[0].get_header("Authorization"), "Bearer test-secret")

    def test_partial_provider_configuration_is_rejected(self):
        with patch.dict(
            os.environ,
            {"AI_TASKS_API_URL": "https://example.test", "AI_TASKS_API_KEY": "", "AI_TASKS_MODEL": ""},
        ):
            with self.assertRaises(HTTPException) as error:
                draft_tasks("Add a checkout flow")

        self.assertEqual(error.exception.status_code, 503)

    def test_invalid_provider_payload_is_not_silently_returned_as_local_drafts(self):
        response_body = json.dumps({"choices": [{"message": {"content": "not JSON"}}]}).encode()
        environment = {
            "AI_TASKS_API_URL": "https://example.test/v1/chat/completions",
            "AI_TASKS_API_KEY": "test-secret",
            "AI_TASKS_MODEL": "test-model",
        }
        with patch.dict(os.environ, environment), patch(
            "app.task_drafting.urlopen", return_value=ProviderResponse(response_body)
        ):
            with self.assertRaises(HTTPException) as error:
                draft_tasks("Add a checkout flow")

        self.assertEqual(error.exception.status_code, 502)


if __name__ == "__main__":
    unittest.main()