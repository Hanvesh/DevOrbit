from datetime import datetime
from pydantic import BaseModel, Field
AI_PROVIDER_PATTERN = "^(local|paid|codex|cursor)$"


class ProviderLimitCreate(BaseModel):
    provider: str = Field(min_length=1, max_length=80)
    unit: str = Field(default="tokens", min_length=1, max_length=40)
    monthly_allowance: float = Field(gt=0)
    period_start: datetime
    period_end: datetime
    is_paid: bool = True


class ReservationCreate(BaseModel):
    provider: str
    module: str
    task_id: str
    estimated_units: float = Field(gt=0)


class ReconcileRequest(BaseModel):
    actual_units: float = Field(ge=0)
    usage_source: str = Field(pattern="^(PROVIDER_REPORTED|CLI_REPORTED|LOCALLY_ESTIMATED)$")
    input_units: float = Field(default=0, ge=0)
    output_units: float = Field(default=0, ge=0)


class ReservationRead(BaseModel):
    id: str
    provider: str
    reserved_units: float
    status: str
    cap_units: float
    used_units: float
    available_units: float


class BudgetPolicyUpdate(BaseModel):
    cap_percentage: float = Field(gt=0, le=100)
    confirm_increase: bool = False


class BudgetPolicyRead(BaseModel):
    cap_percentage: float
    updated_at: datetime | None = None


class LocalGenerateRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=100000)
    system: str | None = Field(default=None, max_length=20000)
    task_id: str = Field(min_length=1, max_length=120)
    module: str = Field(default="general", min_length=1, max_length=80)


class PaidGenerateRequest(BaseModel):
    prompt: str = Field(min_length=1, max_length=100000)
    system: str | None = Field(default=None, max_length=20000)
    task_id: str = Field(min_length=1, max_length=120)
    module: str = Field(default="general", min_length=1, max_length=80)

class JiraExplainRequest(BaseModel):
    issue_key: str = Field(min_length=3, max_length=40)
    task_id: str = Field(default="jira-issue", min_length=1, max_length=120)
    provider: str = Field(default="local", pattern=AI_PROVIDER_PATTERN)

class MergeRequestReviewRequest(BaseModel):
    provider_type: str = Field(pattern="^(github|gitlab)$")
    repository: str = Field(min_length=1, max_length=300)
    number: int = Field(gt=0)
    task_id: str = Field(default="merge-request-review", min_length=1, max_length=120)
    provider: str = Field(default="local", pattern=AI_PROVIDER_PATTERN)

class TestGenerationRequest(BaseModel):
    source_paths: list[str] | None = None
    provider: str = Field(default="local", pattern=AI_PROVIDER_PATTERN)
    write_files: bool = False
    task_id: str = Field(default="test-generation", min_length=1, max_length=120)

class DatabaseInspectRequest(BaseModel):
    database_path: str = Field(min_length=1, max_length=2000)

class DatabaseQueryRequest(BaseModel):
    database_path: str = Field(min_length=1, max_length=2000)
    question: str = Field(min_length=1, max_length=10000)
    provider: str = Field(default="local", pattern=AI_PROVIDER_PATTERN)
    task_id: str = Field(default="database-copilot", min_length=1, max_length=120)

class ReadonlySqlRequest(BaseModel):
    database_path: str = Field(min_length=1, max_length=2000)
    sql: str = Field(min_length=1, max_length=20000)
    limit: int = Field(default=100, ge=1, le=500)

class TestRunRequest(BaseModel):
    timeout_seconds: int = Field(default=300, ge=10, le=900)
