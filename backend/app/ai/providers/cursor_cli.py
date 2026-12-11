from pathlib import Path

from app.ai.providers.base import AIProvider, ProviderResult
from app.ai.providers.cli import LoginCliError, run_cli, temporary_workspace
from app.core.config import settings


class CursorCliProvider(AIProvider):
    """Use the locally logged-in Cursor Agent CLI in read-only ask mode."""

    name = "cursor-cli"
    unit = "requests"
    is_paid = True
    max_output_tokens = 0

    def __init__(
        self,
        command: str | None = None,
        model: str | None = None,
        timeout_seconds: int | None = None,
    ):
        self.command = command or settings.cursor_cli_command
        self.model = model if model is not None else settings.cursor_cli_model
        self.timeout_seconds = timeout_seconds or settings.cursor_cli_timeout_seconds

    def estimate_units(self, prompt: str, system: str | None = None) -> int:
        """Cursor CLI does not return request usage, so reserve one request."""
        return 1

    async def health_check(self) -> bool:
        with temporary_workspace() as workspace:
            try:
                returncode, output = await run_cli(
                    [self.command, "agent", "status"],
                    timeout_seconds=min(self.timeout_seconds, 10),
                    working_directory=Path(workspace),
                    capture_stderr=True,
                )
            except LoginCliError:
                return False
        normalized = output.lower()
        return returncode == 0 and "logged in" in normalized and "not logged in" not in normalized

    async def generate(
        self, prompt: str, system: str | None = None
    ) -> ProviderResult:
        instruction = "\n\n".join(part for part in (system, prompt) if part)
        with temporary_workspace() as workspace:
            command = [
                self.command,
                "agent",
                "--print",
                "--output-format",
                "text",
                "--mode",
                "ask",
                "--sandbox",
                "enabled",
                "--workspace",
                workspace,
            ]
            if self.model:
                command.extend(["--model", self.model])
            command.append(instruction)
            returncode, output = await run_cli(
                command,
                timeout_seconds=self.timeout_seconds,
                working_directory=Path(workspace),
            )
        if returncode != 0:
            raise LoginCliError(
                "Cursor Agent request failed. Sign in with `cursor agent login` and verify the local CLI configuration."
            )
        text = output.strip()
        if not text:
            raise LoginCliError("Cursor Agent returned an empty response")
        return ProviderResult(
            text=text,
            input_units=0,
            output_units=1,
            usage_source="LOCALLY_ESTIMATED",
        )
