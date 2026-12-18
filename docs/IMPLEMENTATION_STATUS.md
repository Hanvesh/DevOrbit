# DevOrbit AI implementation status — v0.3.0

## Implemented in this release

- Local-first FastAPI backend, SQLite metadata store, React/Tauri desktop shell.
- Local Ollama, Codex CLI and Cursor Agent CLI adapters. The CLI adapters use the developer's local login instead of storing AI-provider API keys.
- OpenAI-compatible paid provider adapter remains available for API-based gateways.
- Global paid-provider budget percentage (1–100%) with explicit confirmation for increases. The percentage is applied separately to each provider's verified allowance and unit.
- Jira Cloud issue retrieval and AI-assisted engineering explanation.
- GitHub pull request and GitLab merge request retrieval, changed-file patch collection and AI review findings.
- Repository-wise source/test inventory and missing-test candidate reports.
- AI test generation for one repository or all registered repositories, batched by 20 source files.
- Optional generated test file writes, disabled by default; path validation and no-overwrite behavior.
- Test runner detection/execution for Gradle, Maven, pytest, npm, Go and .NET with bounded timeout.
- SQLite Database Copilot schema introspection, AI question answering and read-only query execution.
- Backend automated tests: 18 passing in the current validation run.

## Configuration needed

- Jira: configure the Atlassian OAuth 3LO client ID/client secret and optional board URL in Settings → Integrations, then complete browser consent for the active session.
- GitHub PR review: configure a GitHub token with repository pull-request read access in Settings → Integrations.
- GitLab MR review: configure the GitLab instance root and a token with project merge-request read access in Settings → Integrations.
- Login-backed AI: Codex CLI or Cursor Agent CLI installed and authenticated locally. DevOrbit records one request per generation because these CLIs do not expose provider token telemetry.
- Paid AI gateway (optional): OpenAI-compatible API key and a separately configured provider allowance. A ChatGPT subscription is not an OpenAI API allowance.
- Local AI (optional): Ollama running with the configured model pulled.

Integration credentials use a session-only backend store and are not persisted to `.env`, SQLite, logs, or API responses. They clear when the backend process stops. An OS keychain integration remains the recommended path before distributing a production build.

## Boundaries / not yet implemented

- No Jira write-back, issue transitions, ticket assignment or automatic branch creation.
- No GitHub/GitLab review comments, approvals, merge actions or remote writes.
- Test gap analysis uses conventional filename/directory matching; it is not a language-server-based coverage analysis. Generated tests still require developer review and execution.
- Test runner commands are detected from project markers. Projects with custom test commands need explicit runner configuration in a future release. Test execution runs project-defined build scripts; only execute against trusted repositories.
- Database Copilot currently supports SQLite files only. PostgreSQL/MySQL adapters, migration generation and schema write operations are not included. Query execution is read-only.
- No automatic code implementation/commit/push.
- Login-backed Codex and Cursor execution is read-only: Codex runs in an empty temporary workspace with its read-only sandbox, and Cursor runs in read-only Ask mode with its sandbox enabled. These adapters do not edit repositories.
- Production Tauri backend bundling, OS keychain integration, signed installers, update channel and release packaging remain deployment milestones.

## Safety defaults

- Test generation returns drafts by default; writing generated test files requires `write_files: true`.
- Generated test files cannot overwrite existing files and must resolve inside the registered repository using test-like paths.
- Database Copilot is restricted to a SQLite file inside the registered repository and read-only SELECT/WITH queries.
- PR/MR integrations read remote data only.
- Paid AI calls must reserve budget before execution and reconcile provider-reported usage when available.
