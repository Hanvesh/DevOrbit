from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


BACKEND_DIRECTORY = Path(__file__).resolve().parents[2]


class Settings(BaseSettings):
    app_name: str = "DevOrbit AI"
    api_v1_prefix: str = "/api/v1"
    database_url: str = "sqlite:///./devorbit.db"
    ollama_base_url: str = "http://127.0.0.1:11434"
    ollama_model: str = "qwen2.5-coder:7b"
    openai_compatible_base_url: str = "https://api.openai.com/v1"
    openai_compatible_api_key: str = ""
    openai_compatible_model: str = "gpt-4.1-mini"
    openai_compatible_provider_name: str = "openai"
    openai_compatible_max_output_tokens: int = 2048
    codex_cli_command: str = "codex"
    codex_cli_model: str = ""
    codex_cli_timeout_seconds: int = 180
    cursor_cli_command: str = "cursor"
    cursor_cli_model: str = ""
    cursor_cli_timeout_seconds: int = 180
    allowed_project_roots: str = ""
    jira_base_url: str = ""
    jira_board_url: str = ""
    jira_email: str = ""
    jira_api_token: str = ""
    github_token: str = ""
    gitlab_base_url: str = "https://gitlab.com"
    gitlab_token: str = ""
    model_config = SettingsConfigDict(
        env_prefix="DEVORBIT_",
        env_file=BACKEND_DIRECTORY / ".env",
        extra="ignore",
    )

    @property
    def project_roots(self) -> list[str]:
        return [p.strip() for p in self.allowed_project_roots.split(":") if p.strip()]


settings = Settings()
