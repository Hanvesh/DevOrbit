import httpx
from app.core.config import settings
from app.integrations.jira import IntegrationError


class MergeRequestClient:
    def __init__(self, github_token=None, gitlab_token=None, gitlab_base_url=None, transport=None):
        self.github_token = github_token or settings.github_token
        self.gitlab_token = gitlab_token or settings.gitlab_token
        self.gitlab_base_url = (gitlab_base_url or settings.gitlab_base_url).rstrip("/")
        self.transport = transport

    async def github_pr(self, repo: str, number: int):
        if not self.github_token: raise IntegrationError("Set DEVORBIT_GITHUB_TOKEN to enable GitHub PR integration")
        import re
        if len(repo.split("/")) != 2 or not all(re.fullmatch(r"[A-Za-z0-9_.-]+", part) for part in repo.split("/")):
            raise IntegrationError("Repository must be a valid owner/name")
        headers = {"Authorization": f"Bearer {self.github_token}", "Accept": "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28"}
        try:
            async with httpx.AsyncClient(timeout=30, transport=self.transport, headers=headers) as client:
                pr = await client.get(f"https://api.github.com/repos/{repo}/pulls/{number}")
                files = await client.get(f"https://api.github.com/repos/{repo}/pulls/{number}/files", params={"per_page": 100})
        except httpx.HTTPError as exc:
            raise IntegrationError(f"Unable to reach GitHub: {exc}") from exc
        if not pr.is_success: raise IntegrationError(f"GitHub PR lookup failed: HTTP {pr.status_code}")
        if not files.is_success: raise IntegrationError(f"GitHub PR files lookup failed: HTTP {files.status_code}")
        p = pr.json()
        return {"provider":"github", "repository":repo, "number":number, "title":p.get("title"), "body":p.get("body"), "state":p.get("state"),
                "url":p.get("html_url"), "base":p.get("base",{}).get("ref"), "head":p.get("head",{}).get("ref"),
                "files":[{"path":f.get("filename"),"status":f.get("status"),"additions":f.get("additions"),"deletions":f.get("deletions"),"patch":f.get("patch","")[:12000]} for f in files.json()]}

    async def gitlab_mr(self, project_id: str, iid: int):
        if not self.gitlab_token: raise IntegrationError("Set DEVORBIT_GITLAB_TOKEN to enable GitLab MR integration")
        headers = {"PRIVATE-TOKEN": self.gitlab_token}
        import urllib.parse
        project = urllib.parse.quote(project_id, safe="")
        try:
            async with httpx.AsyncClient(timeout=30, transport=self.transport, headers=headers) as client:
                mr = await client.get(f"{self.gitlab_base_url}/api/v4/projects/{project}/merge_requests/{iid}")
                changes = await client.get(f"{self.gitlab_base_url}/api/v4/projects/{project}/merge_requests/{iid}/changes")
        except httpx.HTTPError as exc:
            raise IntegrationError(f"Unable to reach GitLab: {exc}") from exc
        if not mr.is_success: raise IntegrationError(f"GitLab MR lookup failed: HTTP {mr.status_code}")
        if not changes.is_success: raise IntegrationError(f"GitLab MR changes lookup failed: HTTP {changes.status_code}")
        m = mr.json()
        return {"provider":"gitlab", "repository":project_id, "number":iid, "title":m.get("title"), "body":m.get("description"), "state":m.get("state"),
                "url":m.get("web_url"), "base":m.get("target_branch"), "head":m.get("source_branch"),
                "files":[{"path":f.get("new_path"),"status":"modified","patch":f.get("diff","")[:12000]} for f in changes.json().get("changes",[])]}
