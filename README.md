# DevOrbit AI

Local-first AI engineering workspace. This repository contains the v0.3 foundation and engineering workflow integrations.

## Screenshots

![DevOrbit dashboard](docs/images/dashboard.png)

![DevOrbit engineering workflows](docs/images/dashboard-full.png)

## Implemented
- FastAPI backend and SQLite persistence for application metadata and budget usage.
- Local project registration and Git status.
- Ollama, Codex CLI and Cursor Agent CLI adapters, with local login rather than storing provider API keys. An OpenAI-compatible adapter remains available for gateways that require it.
- Global paid-provider budget cap adjustable from 1–100%, with explicit confirmation for increases.
- Jira Cloud issue retrieval and AI-assisted issue explanation.
- GitHub pull request and GitLab merge request retrieval and AI-assisted diff review (read-only remote integration).
- Repository-wise missing-test candidate scans, AI test generation for one or all registered repositories, opt-in test-file writes, and test execution for supported build systems.
- SQLite Database Copilot for schema introspection, AI-assisted SQL drafting and read-only query execution.
- React + Vite desktop UI foundation and integrated workflow controls.

The current build is a functional local-first foundation, not a finished commercial release. See [implementation status](docs/IMPLEMENTATION_STATUS.md) for explicit boundaries, configuration requirements and pending production work.

## Requirements
- Python 3.12+
- Node.js 20+
- Git
- Optional: Ollama running locally

## Backend setup
```bash
cd backend
python3 -m venv .venv
. .venv/bin/activate
python -m pip install --upgrade pip
python -m pip install -e ".[dev]"
[ -f .env ] || cp .env.example .env
python -m uvicorn app.main:app --host 127.0.0.1 --port 8765 --reload
```

On Debian/Ubuntu, install the virtual-environment package first if `python3 -m venv` fails:

```bash
sudo apt install python3-venv
```

Do not use the system `pip` or `--break-system-packages`; the virtual environment keeps project dependencies separate from OS-managed Python. Open `http://127.0.0.1:8765/docs` for the API.

## Run tests
```bash
cd backend
.venv/bin/python -m pytest -q --cov=app --cov-report=term-missing
```

## Run the integrated desktop development environment
From the repository root, run `./scripts/dev-all.sh`. It creates/uses the backend virtual environment, starts FastAPI on localhost, installs frontend dependencies and launches Tauri. Stop the desktop process to stop the backend.

For frontend-only development, run:
```bash
cd apps/desktop
npm install
npm run dev
```
The desktop UI expects the backend at `http://127.0.0.1:8765`. Set `VITE_API_BASE_URL` to override.

## Adjust the global AI budget for all providers

The default is 40%. Increase or decrease the percentage for all configured paid providers through the API. An increase requires explicit confirmation. The percentage applies separately to each provider's own allowance and unit; unlike units are never summed.

```bash
curl -X PUT http://127.0.0.1:8765/api/v1/ai/budget/policy \
  -H 'Content-Type: application/json' \
  -d '{"cap_percentage":60,"confirm_increase":true}'
```

Read the active policy with `GET /api/v1/ai/budget/policy`.

## Configure an AI provider allowance
The provider's normal monthly allowance must be configured in the provider's own unit. For example, if the provider reports a 1,000,000-token monthly allowance, DevOrbit permits at most 400,000 tokens at the default 40% cap in that billing period (or the configured percentage if you change the global policy). Do not enter an assumed quota: verify the actual subscription/API allowance and reset date with the provider.

```bash
curl -X POST http://127.0.0.1:8765/api/v1/providers/limits \
  -H 'Content-Type: application/json' \
  -d '{"provider":"example-paid-provider","unit":"tokens","monthly_allowance":1000000,"period_start":"2026-12-01T00:00:00Z","period_end":"2027-01-01T00:00:00Z","is_paid":true}'
```
Use the verified provider allowance and its real billing period. Ollama is local inference and should use a separate local compute policy rather than a paid subscription-token allowance. OpenAI API usage is billed separately from ChatGPT subscriptions; configure only an API allowance you have verified in the provider billing console.

## AI providers

### Local-login providers (recommended)

DevOrbit can invoke the locally installed Codex CLI or Cursor Agent CLI without storing their login credentials in `backend/.env` or the database. The backend runs each request from an empty temporary workspace with a reduced environment. Codex runs with its read-only sandbox. Cursor runs in read-only Ask mode with its sandbox enabled. These modes are for analysis and text generation; they do not grant DevOrbit permission to edit a repository.

Authenticate once in a terminal:

```bash
codex login
cursor agent login
```

Choose **Codex CLI login** or **Cursor Agent CLI login** in the desktop application's Engineering workflows provider selector. The provider health endpoints report only whether the corresponding CLI is signed in; credentials are never returned. Codex CLI’s supported ChatGPT login and non-interactive `codex exec` mode are documented by [OpenAI](https://developers.openai.com/codex/auth) and [Codex CLI](https://developers.openai.com/codex/autofix-ci). Cursor documents its local agent CLI login and read-only Ask mode through `cursor agent --help` in the installed CLI.

Login-backed providers do not expose provider token telemetry. DevOrbit therefore reserves and records **one request** per generation. Before using either provider, create a verified provider allowance with `unit` set to `requests` and the matching provider name: `codex-cli` or `cursor-cli`.

- `GET /api/v1/providers/codex/health`
- `GET /api/v1/providers/cursor/health`
- `POST /api/v1/ai/generate/codex`
- `POST /api/v1/ai/generate/cursor`

### API-key provider (optional legacy integration)

The OpenAI-compatible adapter remains available for providers and gateways that expose the Chat Completions API. It uses `DEVORBIT_OPENAI_COMPATIBLE_BASE_URL`, `DEVORBIT_OPENAI_COMPATIBLE_API_KEY`, `DEVORBIT_OPENAI_COMPATIBLE_MODEL`, `DEVORBIT_OPENAI_COMPATIBLE_PROVIDER_NAME` and `DEVORBIT_OPENAI_COMPATIBLE_MAX_OUTPUT_TOKENS`. The base URL must be the API prefix immediately before `/chat/completions`, normally ending in `/v1`. Keep `backend/.env` private and never commit it. Environment values are read when the application starts, so restart the backend after changing them.

- `GET /api/v1/providers/openai-compatible/health`
- `POST /api/v1/ai/generate/paid`

The API-key adapter currently supports the OpenAI Chat Completions-compatible API shape. It is separate from the local-login Codex and Cursor CLI adapters above.

## Reserve and reconcile usage
The budget API is exposed for integration and testing. A feature module must reserve before calling a paid provider and reconcile after completion.

```bash
curl -X POST http://127.0.0.1:8765/api/v1/ai/budget/reservations \
  -H 'Content-Type: application/json' \
  -d '{"provider":"example-paid-provider","module":"code_review","task_id":"demo-1","estimated_units":1200}'
```

Use the returned reservation ID to reconcile actual usage:
```bash
curl -X POST http://127.0.0.1:8765/api/v1/ai/budget/reservations/RESERVATION_ID/reconcile \
  -H 'Content-Type: application/json' \
  -d '{"actual_units":950,"usage_source":"PROVIDER_REPORTED"}'
```

**Important:** the API currently treats `unit` as provider-specific. Do not aggregate tokens, requests, credits or subscription usage units across providers. The configured global percentage is enforced separately against each provider allowance. A future cross-provider aggregate budget must use normalized cost/credits or another common unit, never add unlike units.

## Engineering workflows (v0.3)

### Jira Cloud
Set these environment variables in `backend/.env` (copy from `.env.example`):

```env
DEVORBIT_JIRA_BASE_URL=https://your-domain.atlassian.net
# Optional board URL shown in the desktop Jira workspace. It must use the same tenant.
DEVORBIT_JIRA_BOARD_URL=https://your-domain.atlassian.net/jira/software/projects/PROJECT/boards/1
DEVORBIT_JIRA_EMAIL=you@example.com
DEVORBIT_JIRA_API_TOKEN=your-jira-api-token
```

- `GET /api/v1/integrations/jira/health`
- `POST /api/v1/integrations/jira/issues/explain` with `{"issue_key":"DEV-123","provider":"local"}`

Jira credentials remain in environment configuration and are not persisted to SQLite. `DEVORBIT_JIRA_BOARD_URL` is display-only metadata: the Jira workspace exposes it as an external link after validating that it is HTTPS, has no embedded credentials, and belongs to the configured Jira tenant.

### GitHub PR and GitLab MR review

```env
DEVORBIT_GITHUB_TOKEN=your-github-token
# GitLab instance root only; the backend adds /api/v4 itself.
DEVORBIT_GITLAB_BASE_URL=https://gitlab.com
DEVORBIT_GITLAB_TOKEN=your-gitlab-token
```

The GitLab integration authenticates with `DEVORBIT_GITLAB_TOKEN`; it does not use a Git `user.name` or password. The desktop app deliberately never displays the token. It only reports whether the backend loaded a non-empty token through `GET /api/v1/integrations/gitlab/health`. For a self-managed GitLab instance, set the base URL to the instance root, without `/api/v4`. Use a token with the minimum read access required for the target project and merge request. The launcher prints `GitLab token configured: yes` or `no` without exposing the value.

Use `POST /api/v1/integrations/merge-requests/review` with one of:

```json
{"provider_type":"github","repository":"owner/repo","number":42,"provider":"local"}
```

```json
{"provider_type":"gitlab","repository":"group/project","number":42,"provider":"local"}
```

The review fetches PR/MR metadata and changed-file patches, then asks the selected AI provider for actionable findings. It does not post comments, approve, merge, or modify the remote request.

### Test gap analysis, generation and execution

- `GET /api/v1/projects/{project_id}/testing/missing` scans a single repository.
- `GET /api/v1/testing/missing-repositories` scans all registered repositories and reports missing test coverage candidates.
- `POST /api/v1/projects/{project_id}/testing/generate` generates tests for missing source files by default; pass `source_paths` to select files. `write_files` defaults to `false` so the first result is a reviewable draft.
- `POST /api/v1/testing/generate-missing` generates test drafts for all registered repositories in batches of up to 20 source files. Set `write_files: true` to save generated tests. Existing files are never overwritten, and output paths must look like test files and remain inside the repository.
- `POST /api/v1/projects/{project_id}/testing/run` detects and runs a supported test command.
- `POST /api/v1/testing/run-all` runs the detected test suite for every registered repository.

Supported test runners: Gradle, Maven, pytest, npm test, Go and .NET. Test execution uses fixed, detected commands (not arbitrary shell input) and a configurable bounded timeout. Build tools execute repository-defined build scripts, so run this only against repositories you trust. A missing runner executable is reported as `tool_missing`.

The missing-test scan is heuristic: it recognizes common test naming and directory conventions. It is a useful candidate report, not a proof of line/branch coverage. Review generated test code before committing it.

### Database Copilot (SQLite, read-only)

- `POST /api/v1/projects/{project_id}/database/schema` with `{"database_path":"/absolute/path/inside/repository/app.db"}` introspects tables, columns and foreign keys.
- `POST /api/v1/projects/{project_id}/database/ask` with `database_path`, `question` and optional `provider` asks the AI to explain the schema or draft read-only SQL.
- `POST /api/v1/projects/{project_id}/database/query` runs a supplied `SELECT` / `WITH` query in SQLite read-only mode, with a maximum row limit and SQLite VM-step budget.

For safety, database files must be inside the selected registered repository. Mutating SQL and database writes are rejected. This release's Database Copilot adapter supports SQLite files; PostgreSQL/MySQL live connection adapters are not included yet.

All AI-generated explanations, reviews and tests use the existing AI execution service. Paid-provider calls reserve and reconcile usage through the global budget guard; local Ollama calls do not consume paid-provider quota.
