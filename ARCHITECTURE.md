# DevOrbit AI — Product Architecture

**Status:** Architecture baseline / v0.3 implementation
**Product:** DevOrbit AI
**Primary goal:** A local-first engineering workspace that moves a developer from Jira requirement to implementation, testing, code review and delivery while enforcing a strict AI-usage budget.

## 1. Product scope

### Included modules
1. **Developer Dashboard** — registered repositories, branches, working-tree status, builds/tests, Jira work and review queues, provider health and AI budget.
2. **Jira Intelligence & Implementation** — explain tickets, extract acceptance criteria, identify impacted repositories, create implementation plans, generate/modify code under approval, and coordinate tests.
3. **AI Code Reviewer** — quick diff review and deep review with relevant code context.
4. **MR / PR Reviewer** — review GitLab Merge Requests and GitHub Pull Requests, assess diffs, linked tickets, tests and API compatibility; draft findings/comments. Never auto-approve or merge.
5. **Database Copilot** — SQLite schema exploration, natural-language SQL drafting and bounded read-only SELECT/WITH execution. PostgreSQL/MySQL adapters and query history remain future work. **Explicitly excluded:** migration generation, rollback generation and schema modification.
6. **Test Case Generator & Testing Assistant** — repository-wise missing-test candidate detection, AI test generation, opt-in file writes and detected test execution for supported build systems. Coverage analysis and report parsing remain future work.
7. **AI Budget Guard & Provider Management** — provider adapters, monthly allowance configuration, usage ledger, reservations, reconciliation and hard limits.

### Explicitly out of scope
- Separate Developer Daily Assistant / Developer Insights module.
- Database migration or rollback generation.
- Automatic database writes or schema changes.
- Automatic MR/PR approval or merge.
- Unapproved code changes or shell execution.

## 2. Product principles
- Local-first desktop application; no mandatory hosted service.
- Modular monolith initially; do not split into microservices prematurely.
- Provider-independent AI abstraction.
- Every paid AI request must pass through `AIExecutionService`, which reserves budget before dispatch and reconciles usage after completion.
- Source code is not sent to external providers without user/provider policy consent.
- Deterministic analysis should run without an AI provider.
- Generated changes, SQL and review comments require explicit approval before consequential actions.
- Show evidence and distinguish provider-reported usage from estimates.

## 3. Technology decisions
| Layer | Choice |
|---|---|
| Desktop shell | Tauri 2 |
| UI | React + TypeScript + Vite |
| Backend | Python 3.12+ / FastAPI |
| Persistence | SQLite + SQLAlchemy 2 |
| Validation | Pydantic 2 |
| Git | Git CLI via subprocess with argument arrays |
| Java analysis | Tree-sitter / JavaParser integration (planned) |
| Local AI | Ollama HTTP API |
| External AI | OpenAI-compatible API adapter initially; provider-specific APIs and supported coding-agent CLIs via future adapters |
| Backend tests | Pytest, pytest-asyncio, HTTPX |
| UI tests | Vitest, React Testing Library, Playwright (planned) |

## 4. Logical architecture

```mermaid
flowchart TB
  Dev[Developer] --> Desktop[Tauri + React Desktop]
  Desktop --> API[FastAPI Local API]
  API --> Modules[Product Modules]
  Modules --> Repo[Repository Manager]
  Modules --> Context[Engineering Context Engine]
  Modules --> Budget[AI Budget Guard]
  Budget --> Router[AI Provider Router]
  Router --> Ollama[Ollama Adapter]
  Router --> APIProvider[Official API Adapters]
  Router --> CLI[Supported Coding CLI Adapters]
  Modules --> Jira[Jira Adapter]
  Modules --> GitHosts[GitLab / GitHub Adapters]
  Modules --> DB[Read-only DB Adapters]
  Modules --> Test[Gradle / Maven Runner]
  API --> SQLite[(SQLite)]
  Repo --> Git[Local Git Repositories]
```

## 5. AI Budget Guard — non-negotiable design

### Policy
For each provider and billing period, define a user-configured normal monthly allowance. DevOrbit defaults to a **40% global cap**, adjustable by the user from 1% to 100%. Increasing the cap requires explicit confirmation. The selected percentage applies to every configured paid provider, separately against that provider's own allowance. Never assume that unlike provider units (tokens, requests, credits, usage windows or money) can be added together.

- For token-metered providers: account separately for input, output and cached tokens when supplied.
- For credit/request-metered subscriptions: use the provider's supported usage unit and conservative user-configured allowance.
- For CLIs without reliable usage telemetry: estimate conservatively, maintain an uncertainty reserve, and label usage as estimated. Do not claim exact account consumption.
- Ollama has no subscription token allowance by default; track local compute separately and do not silently treat it as free/unlimited.
- Every request has an estimated reservation before dispatch. Actual provider-reported usage replaces the estimate on completion. If usage cannot be verified, retain the conservative reservation/estimate.
- No paid provider fallback without a new budget check and user policy permission.
- Failed, timed-out and cancelled requests must be reconciled; uncertain usage is not automatically refunded.
- Concurrent requests must reserve atomically to prevent overspend.

### Enforcement formula
`available = (monthly_allowance * global_cap_fraction) - confirmed_usage - active_reservations`

Reject a request if its conservative estimate exceeds available capacity. The implementation uses SQLite `BEGIN IMMEDIATE` transactions for serialized reservation decisions. Paid requests reserve estimated prompt tokens plus the configured maximum output tokens before dispatch. A production multi-process deployment should use a transactional database with equivalent row-level locking.

### Suggested policy thresholds
- 25% of DevOrbit cap: informational warning.
- 75% of DevOrbit cap: optimization mode.
- 87.5% of DevOrbit cap: restrict low-priority tasks.
- 100% of DevOrbit cap: block paid AI calls.

These thresholds are percentages of DevOrbit's configured cap. At the default 40% cap, they correspond to 10%, 30%, 35% and 40% of the provider's normal allowance respectively.

## 6. Core data model

Initial tables:
- `projects`
- `provider_configs`
- `provider_usage_limits`
- `ai_budget_reservations`
- `ai_usage_ledger`
- `ai_tasks`

Planned tables:
- `jira_connections`, `jira_issues`, `implementation_sessions`
- `repository_files`, `repository_symbols`, `dependency_edges`
- `code_reviews`, `review_findings`
- `merge_requests`, `merge_request_reviews`
- `generated_test_cases`, `test_runs`, `test_results`
- `database_connections`, `query_history`

Secrets belong in the OS keychain, not SQLite. SQLite stores only non-secret connection metadata and keychain references.

## 7. Module boundaries

- `projects`: register and manage approved local repository roots.
- `git`: read-only Git status, branch and diff operations initially.
- `ai/budget`: estimates, allowance policies, reservations, reconciliation and usage reporting.
- `ai/providers`: provider contracts and adapters. Feature modules must not call provider SDKs directly.
- `jira`: ticket retrieval and requirement normalization (planned).
- `implementation`: plan, approval, workspace changes and verification (planned).
- `code_review`: normalized findings from local diffs (planned).
- `merge_request`: GitLab/GitHub review adapters (planned).
- `database_copilot`: schema introspection, SQL generation/validation and read-only execution only (planned).
- `testing`: test-case generation and build/test orchestration (planned).

## 8. Security boundaries
- Bind the local API to `127.0.0.1` only.
- Restrict file operations to explicitly registered project roots.
- Use subprocess argument arrays; never pass AI-generated commands to `shell=True`.
- Apply command allowlists, timeouts, output limits and explicit approval for write operations.
- Database connections default to read-only transactions and least-privilege accounts.
- Redact credentials and sensitive values from logs and AI context.
- Ask before sending source code to an external provider.
- Treat repository files, Jira content, MR descriptions and logs as untrusted input (prompt-injection defense).
- Never store provider secrets in plaintext configuration or SQLite.

## 9. API conventions
Prefix: `/api/v1`.
- `GET /health`
- `POST /projects`, `GET /projects`, `GET /projects/{id}`, `GET /projects/{id}/git-status`
- `POST /providers/limits`, `GET /providers/limits`
- `POST /ai/budget/reservations`, `POST /ai/budget/reservations/{id}/reconcile`, `GET /ai/budget/summary`, `GET /ai/budget/policy`, `PUT /ai/budget/policy`, `POST /ai/generate/local`, `POST /ai/generate/paid`
- Future feature APIs are added under their module routers.

Long-running tasks will use task IDs and status/progress endpoints. Do not block UI requests while Gradle, scans or AI tasks run.

## 10. Delivery roadmap
1. **Foundation:** desktop shell, FastAPI, SQLite, project registration and Git status.
2. **AI governance:** provider adapters, budget guard, usage ledger and dashboard.
3. **Jira:** connection, issue retrieval, explanation and implementation planning.
4. **Review:** local code review, GitLab MR and GitHub PR review.
5. **Testing:** manual test case generation, JUnit generation, Gradle/Maven execution and report parsing.
6. **Database Copilot:** schema explorer, SQL generation/explanation/optimization and safe read-only execution.
7. **Hardening:** security, packaging, E2E, performance and recovery testing.

## 11. Definition of done for v0.2
- API starts locally and persists data in SQLite.
- A developer can register a local Git repository and inspect status.
- Ollama adapter is isolated behind the provider interface.
- A budget reservation cannot exceed the configured global cap, including concurrent reservations.
- Usage records identify provider-reported versus estimated usage.
- Tests cover cap enforcement, reconciliation and project registration.
- No feature can call a paid provider without the budget guard.

## v0.3 engineering integrations

- Jira Cloud adapter reads issue metadata through Atlassian OAuth 2.0 (3LO) session authorization. Client credentials, access tokens, and cloud IDs are session-only.
- GitHub PR and GitLab MR adapters read request metadata and changed-file patches. AI review is advisory and remote write actions are intentionally absent.
- Repository test inventory scans supported source extensions and conventional test paths. Test generation runs through the shared AI execution/budget service; writes are opt-in and no-overwrite.
- Test runner detects a supported project test command (Gradle, Maven, pytest, npm, Go, .NET) and enforces a timeout.
- Database Copilot introspects SQLite schemas and permits read-only SELECT/WITH query execution against a database file contained inside a registered repository. It is not yet a Postgres/MySQL adapter.
