from urllib.parse import urlparse, urlunparse

import httpx

from app.core.config import settings


class IntegrationError(RuntimeError):
    pass


class IntegrationConfigurationError(IntegrationError):
    """A required local integration setting is missing."""


def configured_jira_board_url() -> str | None:
    """Return a safe, tenant-matched Jira board URL for display."""
    if not settings.jira_board_url:
        return None
    board = urlparse(settings.jira_board_url)
    base = urlparse(settings.jira_base_url)
    if (
        board.scheme != "https"
        or not board.hostname
        or board.username
        or board.password
        or board.fragment
        or not board.path.startswith("/jira/")
        or (base.hostname and board.hostname != base.hostname)
    ):
        return None
    return urlunparse((board.scheme, board.netloc, board.path, "", board.query, ""))


class JiraClient:
    def __init__(self, base_url=None, email=None, token=None, transport=None):
        self.base_url = (base_url or settings.jira_base_url).rstrip("/")
        self.email = email or settings.jira_email
        self.token = token or settings.jira_api_token
        self.transport = transport

    @property
    def configured(self):
        return bool(self.base_url and self.email and self.token)

    async def get_issue(self, issue_key: str):
        if not self.configured:
            raise IntegrationConfigurationError("Configure DEVORBIT_JIRA_BASE_URL, DEVORBIT_JIRA_EMAIL and DEVORBIT_JIRA_API_TOKEN")
        if not issue_key.replace("-", "").isalnum():
            raise IntegrationError("Invalid Jira issue key")
        async with httpx.AsyncClient(timeout=20, transport=self.transport, auth=(self.email, self.token)) as client:
            response = await client.get(f"{self.base_url}/rest/api/3/issue/{issue_key}", params={"fields": "summary,description,issuetype,status,priority,assignee,labels,components,issuelinks,acceptance criteria"})
        if response.status_code == 404:
            raise IntegrationError(f"Jira issue {issue_key} was not found or is not accessible")
        if not response.is_success:
            raise IntegrationError(f"Jira returned HTTP {response.status_code}: {response.text[:300]}")
        data = response.json(); fields = data.get("fields", {})
        return {"key": data.get("key"), "id": data.get("id"), "url": f"{self.base_url}/browse/{data.get('key')}",
                "summary": fields.get("summary"), "description": fields.get("description"),
                "issue_type": (fields.get("issuetype") or {}).get("name"), "status": (fields.get("status") or {}).get("name"),
                "priority": (fields.get("priority") or {}).get("name"), "assignee": (fields.get("assignee") or {}).get("displayName"),
                "labels": fields.get("labels", []), "components": [x.get("name") for x in fields.get("components", [])]}
