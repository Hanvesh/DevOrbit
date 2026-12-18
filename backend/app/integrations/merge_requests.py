import re
from urllib.parse import quote, urlparse

import httpx

from app.integrations.jira import IntegrationError
from app.integrations.session import GitHubSessionConfig, GitLabSessionConfig, integration_session


class ReviewRequestError(IntegrationError):
    """A client-supplied repository reference cannot be reviewed."""


class ReviewConfigurationError(ReviewRequestError):
    """A required remote-integration setting is absent."""


_PATH_PART = re.compile(r"[A-Za-z0-9_.-]+")


def _url_repository(provider_type: str, raw: str, gitlab_base_url: str) -> str:
    parsed = urlparse(raw)
    if parsed.username or parsed.password or parsed.query or parsed.fragment:
        raise ReviewRequestError("Repository URLs cannot contain credentials, query parameters, or fragments")
    host = (parsed.hostname or "").lower()
    path = parsed.path.strip("/").removesuffix(".git")
    configured_gitlab_host = (urlparse(gitlab_base_url).hostname or "").lower()
    if host == "github.com":
        if provider_type != "github":
            raise ReviewRequestError("This URL is hosted by GitHub. Select GitHub PR before reviewing it")
        if len(path.split("/")) != 2:
            raise ReviewRequestError("GitHub URLs must identify an owner/repository, not a pull-request page")
        return path
    if host:
        if provider_type != "gitlab":
            raise ReviewRequestError("This URL is hosted by GitLab. Select GitLab MR before reviewing it")
        if host != configured_gitlab_host:
            raise ReviewRequestError(
                f"GitLab URL host {host} does not match the configured GitLab instance {configured_gitlab_host}"
            )
        if "/-/" in path:
            raise ReviewRequestError("GitLab URLs must identify a project path, not a merge-request page")
        return path
    raise ReviewRequestError("Repository URL must include a supported host")


def normalize_repository_reference(provider_type: str, raw_repository: str, gitlab_base_url: str) -> str:
    """Accept a canonical project slug or a safe provider URL and return a slug."""
    raw = raw_repository.strip()
    if not raw:
        raise ReviewRequestError("Repository is required")
    if raw.startswith(("http://", "https://")):
        if not raw.startswith("https://"):
            raise ReviewRequestError("Repository URLs must use HTTPS")
        candidate = _url_repository(provider_type, raw, gitlab_base_url)
    elif raw.startswith("git@"):
        match = re.fullmatch(r"git@([^:]+):/?(.+?)(?:\.git)?", raw)
        if not match:
            raise ReviewRequestError("Repository SSH URL is invalid")
        host, candidate = match.groups()
        if host.lower() == "github.com" and provider_type != "github":
            raise ReviewRequestError("This URL is hosted by GitHub. Select GitHub PR before reviewing it")
        if host.lower() != "github.com" and provider_type != "gitlab":
            raise ReviewRequestError("This URL is hosted by GitLab. Select GitLab MR before reviewing it")
        configured_gitlab_host = (urlparse(gitlab_base_url).hostname or "").lower()
        if provider_type == "gitlab" and host.lower() != configured_gitlab_host:
            raise ReviewRequestError(
                f"GitLab URL host {host.lower()} does not match the configured GitLab instance {configured_gitlab_host}"
            )
    else:
        candidate = raw.strip("/").removesuffix(".git")
    candidate = candidate.removesuffix(".git")
    parts = candidate.split("/")
    if provider_type == "github" and len(parts) != 2:
        raise ReviewRequestError("GitHub repository must be owner/repository")
    if provider_type == "gitlab" and len(parts) < 2:
        raise ReviewRequestError("GitLab repository must be group/project or a subgroup/project path")
    if not all(_PATH_PART.fullmatch(part) for part in parts):
        raise ReviewRequestError("Repository path contains unsupported characters")
    return "/".join(parts)


class MergeRequestClient:
    def __init__(self, github_token=None, gitlab_token=None, gitlab_base_url=None, transport=None,
                 github_session: GitHubSessionConfig | None = None,
                 gitlab_session: GitLabSessionConfig | None = None):
        session = integration_session.snapshot()
        github = github_session if github_session is not None else session.github
        gitlab = gitlab_session if gitlab_session is not None else session.gitlab
        self.github_token = github_token if github_token is not None else (github.token if github else "")
        self.gitlab_token = gitlab_token if gitlab_token is not None else (gitlab.token if gitlab else "")
        self.gitlab_base_url = (gitlab_base_url if gitlab_base_url is not None else (gitlab.base_url if gitlab else "")).rstrip("/")
        self.transport = transport

    async def github_pr(self, repo: str, number: int):
        repository = normalize_repository_reference("github", repo, self.gitlab_base_url)
        if not self.github_token:
            raise ReviewConfigurationError("GitHub is not configured. Set DEVORBIT_GITHUB_TOKEN with repository pull-request read access")
        headers = {"Authorization": f"Bearer {self.github_token}", "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
        try:
            async with httpx.AsyncClient(timeout=30, transport=self.transport, headers=headers) as client:
                pr = await client.get(f"https://api.github.com/repos/{repository}/pulls/{number}")
                files = await client.get(f"https://api.github.com/repos/{repository}/pulls/{number}/files", params={"per_page": 100})
        except httpx.HTTPError as exc:
            raise IntegrationError(f"Unable to reach GitHub: {exc}") from exc
        if not pr.is_success:
            raise IntegrationError(f"GitHub PR lookup failed: HTTP {pr.status_code}")
        if not files.is_success:
            raise IntegrationError(f"GitHub PR files lookup failed: HTTP {files.status_code}")
        pull_request = pr.json()
        return {"provider": "github", "repository": repository, "number": number, "title": pull_request.get("title"), "body": pull_request.get("body"), "state": pull_request.get("state"),
                "url": pull_request.get("html_url"), "base": pull_request.get("base", {}).get("ref"), "head": pull_request.get("head", {}).get("ref"),
                "files": [{"path": file.get("filename"), "status": file.get("status"), "additions": file.get("additions"), "deletions": file.get("deletions"), "patch": file.get("patch", "")[:12000]} for file in files.json()]}

    async def gitlab_mr(self, project_id: str, iid: int):
        repository = normalize_repository_reference("gitlab", project_id, self.gitlab_base_url)
        if not self.gitlab_token:
            raise ReviewConfigurationError("GitLab is not configured. Set DEVORBIT_GITLAB_TOKEN with project merge-request read access")
        headers = {"PRIVATE-TOKEN": self.gitlab_token}
        project = quote(repository, safe="")
        try:
            async with httpx.AsyncClient(timeout=30, transport=self.transport, headers=headers) as client:
                mr = await client.get(f"{self.gitlab_base_url}/api/v4/projects/{project}/merge_requests/{iid}")
                changes = await client.get(f"{self.gitlab_base_url}/api/v4/projects/{project}/merge_requests/{iid}/changes")
        except httpx.HTTPError as exc:
            raise IntegrationError(f"Unable to reach GitLab: {exc}") from exc
        if not mr.is_success:
            raise IntegrationError(f"GitLab MR lookup failed: HTTP {mr.status_code}")
        if not changes.is_success:
            raise IntegrationError(f"GitLab MR changes lookup failed: HTTP {changes.status_code}")
        merge_request = mr.json()
        return {"provider": "gitlab", "repository": repository, "number": iid, "title": merge_request.get("title"), "body": merge_request.get("description"), "state": merge_request.get("state"),
                "url": merge_request.get("web_url"), "base": merge_request.get("target_branch"), "head": merge_request.get("source_branch"),
                "files": [{"path": file.get("new_path"), "status": "modified", "patch": file.get("diff", "")[:12000]} for file in changes.json().get("changes", [])]}
