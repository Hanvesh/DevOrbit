from pathlib import Path

from app.ai.providers.base import AIProvider, ProviderResult
from app.ai.providers.cli import LoginCliError, run_cli, temporary_workspace
from app.core.config import settings


class CodexCliProvider(AIProvider):
    """Use a local Codex CLI session authenticated through ChatGPT login."""

    name = "codex-cli"
    unit = "requests"
    is_paid = True
    max_output_tokens = 0

    def __init__(
        self,
        command: str | None = None,
        model: str | None = None,
        timeout_seconds: int | None = None,
    ):
        self.command = command or settings.codex_cli_command
        self.model = model if model is not None else settings.codex_cli_model
        self.timeout_seconds = timeout_seconds or settings.codex_cli_timeout_seconds

    def estimate_units(self, prompt: str, system: str | None = None) -> int:
        """Codex CLI exposes no token telemetry, so reserve one request."""
        return 1

    async def health_check(self) -> bool:
        with temporary_workspace() as workspace:
            try:
                returncode, output = await run_cli(
                    [self.command, "login", "status"],
                    timeout_seconds=min(self.timeout_seconds, 10),
                    working_directory=Path(workspace),
                    capture_stderr=True,
                )
            except LoginCliError:
                return False
        return returncode == 0 and "logged in" in output.lower()

    async def generate(
        self, prompt: str, system: str | None = None
    ) -> ProviderResult:
        instruction = "\n\n".join(part for part in (system, prompt) if part)
        with temporary_workspace() as workspace:
            output_file = Path(workspace) / "response.txt"
            command = [
                self.command,
                "exec",
                "--skip-git-repo-check",
                "--sandbox",
                "read-only",
                "--ephemeral",
                "--output-last-message",
                str(output_file),
            ]
            if self.model:
                command.extend(["--model", self.model])
            command.append(instruction)
            returncode, _ = await run_cli(
                command,
                timeout_seconds=self.timeout_seconds,
                working_directory=Path(workspace),
            )
            if returncode != 0:
                raise LoginCliError(
                    "Codex CLI request failed. Verify the Codex login and local CLI configuration."
                )
            if not output_file.is_file():
                raise LoginCliError("Codex CLI returned no response")
            text = output_file.read_text(encoding="utf-8").strip()
        if not text:
            raise LoginCliError("Codex CLI returned an empty response")
        return ProviderResult(
            text=text,
            input_units=0,
            output_units=1,
            usage_source="LOCALLY_ESTIMATED",
        )
