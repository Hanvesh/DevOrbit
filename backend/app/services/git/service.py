import subprocess
from pathlib import Path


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
