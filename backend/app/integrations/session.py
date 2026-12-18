from dataclasses import dataclass
from threading import RLock


@dataclass(frozen=True)
class JiraSessionConfig:
    base_url: str
    board_url: str | None
    email: str
    api_token: str


@dataclass(frozen=True)
class GitHubSessionConfig:
    token: str


@dataclass(frozen=True)
class GitLabSessionConfig:
    base_url: str
    token: str


@dataclass(frozen=True)
class IntegrationSession:
    jira: JiraSessionConfig | None = None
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

    def set_jira(self, config: JiraSessionConfig) -> IntegrationSession:
        with self._lock:
            self._state = IntegrationSession(jira=config, github=self._state.github, gitlab=self._state.gitlab)
            return self._state

    def clear_jira(self) -> IntegrationSession:
        with self._lock:
            self._state = IntegrationSession(github=self._state.github, gitlab=self._state.gitlab)
            return self._state

    def set_github(self, config: GitHubSessionConfig) -> IntegrationSession:
        with self._lock:
            self._state = IntegrationSession(jira=self._state.jira, github=config, gitlab=self._state.gitlab)
            return self._state

    def clear_github(self) -> IntegrationSession:
        with self._lock:
            self._state = IntegrationSession(jira=self._state.jira, gitlab=self._state.gitlab)
            return self._state

    def set_gitlab(self, config: GitLabSessionConfig) -> IntegrationSession:
        with self._lock:
            self._state = IntegrationSession(jira=self._state.jira, github=self._state.github, gitlab=config)
            return self._state

    def clear_gitlab(self) -> IntegrationSession:
        with self._lock:
            self._state = IntegrationSession(jira=self._state.jira, github=self._state.github)
            return self._state


integration_session = IntegrationSessionStore()
