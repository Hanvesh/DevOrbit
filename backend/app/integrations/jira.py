from urllib.parse import urlparse, urlunparse

import httpx

from app.integrations.session import JiraSessionConfig, integration_session


class IntegrationError(RuntimeError):
    pass


class IntegrationConfigurationError(IntegrationError):
    """A required local integration setting is missing."""


def configured_jira_board_url(config: JiraSessionConfig | None = None) -> str | None:
    """Return a safe, tenant-matched Jira board URL for display."""
    config = config if config is not None else integration_session.snapshot().jira
    if config is None or not config.board_url:
        return None
    board = urlparse(config.board_url)
    base = urlparse(config.base_url)
    if (
        board.scheme != "https"
        or not board.hostname
        or board.username
        or board.password
        or board.fragment
        or not board.path.startswith("/jira/")
        or board.hostname != base.hostname
    ):
        return None
    return urlunparse((board.scheme, board.netloc, board.path, "", board.query, ""))


class JiraClient:
    def __init__(self, base_url=None, email=None, token=None, transport=None, session_config: JiraSessionConfig | None = None):
        config = session_config if session_config is not None else integration_session.snapshot().jira
        self.base_url = (base_url if base_url is not None else (config.base_url if config else "")).rstrip("/")
        self.email = email if email is not None else (config.email if config else "")
        self.token = token if token is not None else (config.api_token if config else "")
        self.transport = transport

    @property
    def configured(self):
        return bool(self.base_url and self.email and self.token)

    async def get_issue(self, issue_key: str):
        if not self.configured:
            raise IntegrationConfigurationError("Configure Jira in the session-only Integrations settings")
        if not issue_key.replace("-", "").isalnum():
            raise IntegrationError("Invalid Jira issue key")
        async with httpx.AsyncClient(timeout=20, transport=self.transport, auth=(self.email, self.token)) as client:
            response = await client.get(f"{self.base_url}/rest/api/3/issue/{issue_key}", params={"fields": "summary,description,issuetype,status,priority,assignee,labels,components,issuelinks,acceptance criteria"})
        if response.status_code == 404:
            raise IntegrationError(f"Jira issue {issue_key} was not found or is not accessible")
        if not response.is_success:
            raise IntegrationError(f"Jira returned HTTP {response.status_code}")
        data = response.json()
        fields = data.get("fields", {})
        return {"key": data.get("key"), "id": data.get("id"), "url": f"{self.base_url}/browse/{data.get('key')}",
                "summary": fields.get("summary"), "description": fields.get("description"),
                "issue_type": (fields.get("issuetype") or {}).get("name"), "status": (fields.get("status") or {}).get("name"),
                "priority": (fields.get("priority") or {}).get("name"), "assignee": (fields.get("assignee") or {}).get("displayName"),
                "labels": fields.get("labels", []), "components": [x.get("name") for x in fields.get("components", [])]}
