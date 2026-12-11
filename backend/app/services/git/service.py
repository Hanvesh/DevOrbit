import re
import subprocess
from pathlib import Path
from urllib.parse import urlparse


class GitError(RuntimeError):
    pass


def _git(path: str, *args: str) -> str:
    repo = Path(path).resolve()
    try:
        result = subprocess.run(
            ["git", "-C", str(repo), *args],
            capture_output=True, text=True, timeout=10, check=False,
        )
    except (OSError, subprocess.TimeoutExpired) as exc:
        raise GitError(str(exc)) from exc
    if result.returncode != 0:
        raise GitError(result.stderr.strip() or "Git command failed")
    return result.stdout.strip()


def git_status(path: str) -> dict:
    branch = _git(path, "branch", "--show-current")
    porcelain = _git(path, "status", "--porcelain=v1")
    changed = []
    for line in porcelain.splitlines():
        if len(line) >= 4:
            changed.append({"status": line[:2].strip(), "path": line[3:]})
    return {"branch": branch, "clean": not changed, "changed_files": changed, "changed_count": len(changed)}


def _remote_reference(remote_url: str) -> tuple[str | None, str | None]:
    """Extract a supported hosting provider and project path without exposing URLs."""
    raw = remote_url.strip()
    ssh_match = re.fullmatch(r"git@([^:]+):/?(.+)", raw)
    if ssh_match:
        hostname, path = ssh_match.groups()
    else:
        parsed = urlparse(raw)
        if parsed.scheme not in {"http", "https", "ssh"} or not parsed.hostname:
            return None, None
        hostname, path = parsed.hostname, parsed.path.lstrip("/")
    if not hostname or not path:
        return None, None
    repository = path.removesuffix(".git").strip("/")
    if not repository or any(part in {"", ".", ".."} for part in repository.split("/")):
        return None, None
    host = hostname.lower()
    if host == "github.com" and len(repository.split("/")) == 2:
        return "github", repository
    if host == "gitlab.com" or "gitlab" in host:
        return "gitlab", repository
    return None, None


def git_remote_metadata(path: str) -> dict[str, str | None]:
    """Return an optional, sanitized origin hint for registered repositories."""
    try:
        remote_url = _git(path, "remote", "get-url", "origin")
    except GitError:
        return {"provider_type": None, "repository": None}
    provider_type, repository = _remote_reference(remote_url)
    return {"provider_type": provider_type, "repository": repository}
