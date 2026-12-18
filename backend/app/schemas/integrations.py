from urllib.parse import urlparse, urlunparse

from pydantic import BaseModel, ConfigDict, SecretStr, field_validator, model_validator


def _https_url(value: str, *, allow_query: bool = False) -> str:
    parsed = urlparse(value.strip())
    if (
        parsed.scheme != "https"
        or not parsed.hostname
        or parsed.username
        or parsed.password
        or parsed.fragment
        or (parsed.query and not allow_query)
    ):
        raise ValueError("invalid URL")
    return urlunparse((parsed.scheme, parsed.netloc, parsed.path.rstrip("/"), "", parsed.query, ""))


class _SessionInput(BaseModel):
    model_config = ConfigDict(extra="forbid")


class JiraSessionUpdate(_SessionInput):
    base_url: str
    board_url: str | None = None
    email: str
    api_token: SecretStr

    @field_validator("base_url")
    @classmethod
    def validate_base_url(cls, value: str) -> str:
        return _https_url(value)

    @field_validator("board_url")
    @classmethod
    def validate_board_url(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        board_url = _https_url(value, allow_query=True)
        if not urlparse(board_url).path.startswith("/jira/"):
            raise ValueError("invalid Jira board URL")
        return board_url

    @field_validator("email")
    @classmethod
    def validate_email(cls, value: str) -> str:
        if not value.strip() or len(value) > 320:
            raise ValueError("invalid email")
        return value.strip()

    @field_validator("api_token")
    @classmethod
    def validate_api_token(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().strip() or len(value.get_secret_value()) > 2000:
            raise ValueError("invalid token")
        return value

    @model_validator(mode="after")
    def validate_board_tenant(self) -> "JiraSessionUpdate":
        if self.board_url and urlparse(self.board_url).hostname != urlparse(self.base_url).hostname:
            raise ValueError("invalid Jira board URL")
        return self


class GitHubSessionUpdate(_SessionInput):
    token: SecretStr

    @field_validator("token")
    @classmethod
    def validate_token(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().strip() or len(value.get_secret_value()) > 2000:
            raise ValueError("invalid token")
        return value


class GitLabSessionUpdate(_SessionInput):
    base_url: str
    token: SecretStr

    @field_validator("base_url")
    @classmethod
    def validate_base_url(cls, value: str) -> str:
        return _https_url(value)

    @field_validator("token")
    @classmethod
    def validate_token(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().strip() or len(value.get_secret_value()) > 2000:
            raise ValueError("invalid token")
        return value
