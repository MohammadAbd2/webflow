import json
import os
import re
from urllib.error import HTTPError, URLError
from urllib.parse import urlparse
from urllib.request import Request, urlopen

from fastapi import HTTPException


def local_task_drafts(scope: str):
    """Split project scope into clearly labeled local draft suggestions."""
    chunks = [item.strip(" -*•\t") for item in re.split(r"[\n.;]", scope) if len(item.strip()) > 2]
    suggestions = [chunk[:235] for chunk in chunks if len(chunk.strip()) > 2][:12]
    return {
        "drafts": [
            {
                "title": suggestion,
                "description": "Local scope draft. Review and refine before delivery.",
                "status": "waiting",
                "ai_generated": False,
                "source": "local",
            }
            for suggestion in suggestions
        ],
        "provider": "local",
        "needs_review": True,
    }


def provider_task_drafts(scope: str, endpoint: str, api_key: str, model: str):
    """Request structured task suggestions from an explicitly configured provider."""
    parsed_url = urlparse(endpoint)
    if parsed_url.scheme not in {"http", "https"} or not parsed_url.netloc or parsed_url.username:
        raise HTTPException(503, "AI task drafting provider URL is not valid")
    payload = {
        "model": model,
        "temperature": 0.2,
        "messages": [
            {
                "role": "system",
                "content": (
                    "Convert project scope into at most 12 actionable task drafts. "
                    'Return only a JSON object with a "tasks" array. Each item must have a short '
                    '"title" and a concise "description". Do not claim that drafts are approved.'
                ),
            },
            {"role": "user", "content": scope},
        ],
    }
    request = Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers={
            "Authorization": f"Bearer {api_key}",
            "Content-Type": "application/json",
            "Accept": "application/json",
        },
        method="POST",
    )
    try:
        with urlopen(request, timeout=20) as response:
            raw = response.read(512 * 1024 + 1)
        if len(raw) > 512 * 1024:
            raise HTTPException(502, "AI task drafting provider returned an oversized response")
        result = json.loads(raw)
        content = result["choices"][0]["message"]["content"]
        if not isinstance(content, str):
            raise ValueError("Provider response content was not text")
        generated = json.loads(content)
    except HTTPException:
        raise
    except (HTTPError, URLError, TimeoutError, KeyError, IndexError, TypeError, ValueError, json.JSONDecodeError):
        raise HTTPException(502, "Configured AI task drafting provider could not complete the request") from None

    rows = generated.get("tasks") if isinstance(generated, dict) else None
    if not isinstance(rows, list):
        raise HTTPException(502, "Configured AI task drafting provider returned an invalid task list")
    drafts = []
    seen_titles = set()
    for row in rows:
        if not isinstance(row, dict):
            continue
        title = row.get("title")
        description = row.get("description", "")
        if not isinstance(title, str) or not isinstance(description, str):
            continue
        title = title.strip()[:235]
        if not title or title.casefold() in seen_titles:
            continue
        seen_titles.add(title.casefold())
        drafts.append(
            {
                "title": title,
                "description": description.strip()[:12000],
                "status": "waiting",
                "ai_generated": True,
                "source": "provider",
            }
        )
        if len(drafts) == 12:
            break
    if not drafts:
        raise HTTPException(502, "Configured AI task drafting provider returned no usable task suggestions")
    return {"drafts": drafts, "provider": model, "needs_review": True}


def draft_tasks(scope: str):
    """Use a configured AI service, or fall back to local scope suggestions."""
    endpoint = os.getenv("AI_TASKS_API_URL", "").strip()
    api_key = os.getenv("AI_TASKS_API_KEY", "").strip()
    model = os.getenv("AI_TASKS_MODEL", "").strip()
    if not endpoint and not api_key and not model:
        return local_task_drafts(scope)
    if not endpoint or not api_key or not model:
        raise HTTPException(503, "Configure AI_TASKS_API_URL, AI_TASKS_API_KEY, and AI_TASKS_MODEL together")
    return provider_task_drafts(scope, endpoint, api_key, model)