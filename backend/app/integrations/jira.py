from datetime import datetime, timezone
from urllib.parse import urlparse, urlunparse

import httpx

from app.integrations.session import JiraOAuthSession, integration_session


class IntegrationError(RuntimeError):
    pass


class IntegrationConfigurationError(IntegrationError):
    """A required local integration setting is missing."""


def configured_jira_board_url(config: JiraOAuthSession | None = None) -> str | None:
    """Return a safe, tenant-matched Jira board URL for display."""
    config = config if config is not None else integration_session.snapshot().jira
    if config is None or not config.board_url:
        return None
    board = urlparse(config.board_url)
    site = urlparse(config.site_url)
    if (
        board.scheme != "https"
        or not board.hostname
        or board.username
        or board.password
        or board.fragment
        or not board.path.startswith("/jira/")
        or board.hostname != site.hostname
    ):
        return None
    return urlunparse((board.scheme, board.netloc, board.path, "", board.query, ""))


class JiraClient:
    def __init__(self, session_config: JiraOAuthSession | None = None, transport=None):
        self.config = session_config if session_config is not None else integration_session.snapshot().jira
        self.transport = transport

    @property
    def configured(self) -> bool:
        return bool(self.config and self.config.access_token and self.config.expires_at > datetime.now(timezone.utc))

    async def get_issue(self, issue_key: str):
        if not self.configured or self.config is None:
            raise IntegrationConfigurationError("Connect Jira with Atlassian OAuth in Settings → Integrations")
        if not issue_key.replace("-", "").isalnum():
            raise IntegrationError("Invalid Jira issue key")
        issue_url = f"https://api.atlassian.com/ex/jira/{self.config.cloud_id}/rest/api/3/issue/{issue_key}"
        headers = {"Authorization": f"Bearer {self.config.access_token}", "Accept": "application/json"}
        async with httpx.AsyncClient(timeout=20, transport=self.transport, headers=headers) as client:
            response = await client.get(issue_url, params={"fields": "summary,description,issuetype,status,priority,assignee,labels,components,issuelinks,acceptance criteria"})
        if response.status_code == 404:
            raise IntegrationError(f"Jira issue {issue_key} was not found or is not accessible")
        if not response.is_success:
            raise IntegrationError(f"Jira returned HTTP {response.status_code}")
        data = response.json()
        fields = data.get("fields", {})
        return {"key": data.get("key"), "id": data.get("id"), "url": f"{self.config.site_url}/browse/{data.get('key')}",
                "summary": fields.get("summary"), "description": fields.get("description"),
                "issue_type": (fields.get("issuetype") or {}).get("name"), "status": (fields.get("status") or {}).get("name"),
                "priority": (fields.get("priority") or {}).get("name"), "assignee": (fields.get("assignee") or {}).get("displayName"),
                "labels": fields.get("labels", []), "components": [x.get("name") for x in fields.get("components", [])]}
