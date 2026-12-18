from dataclasses import dataclass
from datetime import datetime, timezone
from threading import RLock


@dataclass(frozen=True)
class JiraOAuthSession:
    site_url: str
    cloud_id: str
    board_url: str | None
    access_token: str
    expires_at: datetime


@dataclass(frozen=True)
class JiraOAuthResource:
    cloud_id: str
    name: str
    site_url: str


@dataclass(frozen=True)
class JiraOAuthAttempt:
    attempt_id: str
    state: str
    client_id: str
    client_secret: str
    board_url: str | None
    redirect_uri: str
    created_at: datetime
    expires_at: datetime
    status: str = "pending"
    access_token: str | None = None
    token_expires_at: datetime | None = None
    resources: tuple[JiraOAuthResource, ...] = ()
    error: str | None = None


@dataclass(frozen=True)
class GitHubSessionConfig:
    token: str


@dataclass(frozen=True)
class GitLabSessionConfig:
    base_url: str
    token: str


@dataclass(frozen=True)
class IntegrationSession:
    jira: JiraOAuthSession | None = None
    jira_attempt: JiraOAuthAttempt | None = None
    github: GitHubSessionConfig | None = None
    gitlab: GitLabSessionConfig | None = None


class IntegrationSessionStore:
    """Process-local integration credentials. Never persist or serialize this state."""

    def __init__(self) -> None:
        self._lock = RLock()
        self._state = IntegrationSession()

    def snapshot(self) -> IntegrationSession:
        with self._lock:
            return self._state

    def set_jira_attempt(self, attempt: JiraOAuthAttempt) -> IntegrationSession:
        with self._lock:
            self._state = IntegrationSession(jira=self._state.jira, jira_attempt=attempt, github=self._state.github, gitlab=self._state.gitlab)
            return self._state

    def update_jira_attempt(self, attempt: JiraOAuthAttempt) -> IntegrationSession:
        with self._lock:
            if self._state.jira_attempt is None or self._state.jira_attempt.attempt_id != attempt.attempt_id:
                return self._state
            self._state = IntegrationSession(jira=self._state.jira, jira_attempt=attempt, github=self._state.github, gitlab=self._state.gitlab)
            return self._state

    def set_jira(self, config: JiraOAuthSession) -> IntegrationSession:
        with self._lock:
            self._state = IntegrationSession(jira=config, github=self._state.github, gitlab=self._state.gitlab)
            return self._state

    def clear_jira(self) -> IntegrationSession:
        with self._lock:
            self._state = IntegrationSession(github=self._state.github, gitlab=self._state.gitlab)
            return self._state

    def set_github(self, config: GitHubSessionConfig) -> IntegrationSession:
        with self._lock:
            self._state = IntegrationSession(jira=self._state.jira, jira_attempt=self._state.jira_attempt, github=config, gitlab=self._state.gitlab)
            return self._state

    def clear_github(self) -> IntegrationSession:
        with self._lock:
            self._state = IntegrationSession(jira=self._state.jira, jira_attempt=self._state.jira_attempt, gitlab=self._state.gitlab)
            return self._state

    def set_gitlab(self, config: GitLabSessionConfig) -> IntegrationSession:
        with self._lock:
            self._state = IntegrationSession(jira=self._state.jira, jira_attempt=self._state.jira_attempt, github=self._state.github, gitlab=config)
            return self._state

    def clear_gitlab(self) -> IntegrationSession:
        with self._lock:
            self._state = IntegrationSession(jira=self._state.jira, jira_attempt=self._state.jira_attempt, github=self._state.github)
            return self._state


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


integration_session = IntegrationSessionStore()
