import asyncio
import os
import tempfile
from pathlib import Path


class LoginCliError(RuntimeError):
    """Raised when a locally authenticated AI CLI cannot complete a request."""


def cli_environment() -> dict[str, str]:
    """Keep CLI authentication available without passing backend secrets onward."""
    environment = {
        "HOME": os.environ.get("HOME", ""),
        "LANG": os.environ.get("LANG", "C.UTF-8"),
        "LC_ALL": os.environ.get("LC_ALL", "C.UTF-8"),
        "PATH": os.environ.get("PATH", ""),
    }
    if os.environ.get("CODEX_HOME"):
        environment["CODEX_HOME"] = os.environ["CODEX_HOME"]
    return environment


async def run_cli(
    command: list[str], *, timeout_seconds: int, working_directory: Path,
    capture_stderr: bool = False,
) -> tuple[int, str]:
    """Run a login-backed CLI in an isolated working directory."""
    try:
        process = await asyncio.create_subprocess_exec(
            *command,
            cwd=working_directory,
            env=cli_environment(),
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE if capture_stderr else asyncio.subprocess.DEVNULL,
        )
    except FileNotFoundError as exc:
        raise LoginCliError(f"AI CLI command was not found: {command[0]}") from exc

    try:
        stdout, stderr = await asyncio.wait_for(
            process.communicate(), timeout=timeout_seconds
        )
    except TimeoutError as exc:
        process.kill()
        await process.wait()
        raise LoginCliError("AI CLI request timed out") from exc

    output = stdout.decode("utf-8", errors="replace")
    if capture_stderr and stderr:
        output += stderr.decode("utf-8", errors="replace")
    return process.returncode, output


def temporary_workspace() -> tempfile.TemporaryDirectory[str]:
    """Create an empty workspace for prompts that must not access this backend."""
    return tempfile.TemporaryDirectory(prefix="devorbit-ai-cli-")
