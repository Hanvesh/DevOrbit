from urllib.parse import urlparse, urlunparse

from pydantic import BaseModel, ConfigDict, SecretStr, field_validator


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


class JiraOAuthStart(_SessionInput):
    client_id: str
    client_secret: SecretStr
    board_url: str | None = None

    @field_validator("client_id")
    @classmethod
    def validate_client_id(cls, value: str) -> str:
        if not value.strip() or len(value) > 1000:
            raise ValueError("invalid client id")
        return value.strip()

    @field_validator("client_secret")
    @classmethod
    def validate_client_secret(cls, value: SecretStr) -> SecretStr:
        if not value.get_secret_value().strip() or len(value.get_secret_value()) > 2000:
            raise ValueError("invalid client secret")
        return value

    @field_validator("board_url")
    @classmethod
    def validate_board_url(cls, value: str | None) -> str | None:
        if value is None or not value.strip():
            return None
        board_url = _https_url(value, allow_query=True)
        if not urlparse(board_url).path.startswith("/jira/"):
            raise ValueError("invalid Jira board URL")
        return board_url


class JiraOAuthSiteSelection(_SessionInput):
    cloud_id: str

    @field_validator("cloud_id")
    @classmethod
    def validate_cloud_id(cls, value: str) -> str:
        if not value.strip() or len(value) > 200:
            raise ValueError("invalid cloud id")
        return value.strip()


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
