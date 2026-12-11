# DevOrbit AI Testing Guide

## Backend unit and integration tests

```bash
cd backend
python3 -m venv .venv
. .venv/bin/activate
python -m pip install -e ".[dev]"
python -m pytest -q --cov=app --cov-report=term-missing
```

The starter suite verifies:
- 40% provider allowance reservation enforcement.
- Reconciliation of estimated reservations against actual usage.
- Paid provider calls are blocked when the budget reservation is denied.
- Git repository registration and Git status retrieval.
- Non-Git directories are rejected.

## Manual API smoke test

Start the backend:

```bash
cd backend
. .venv/bin/activate
python -m uvicorn app.main:app --host 127.0.0.1 --port 8765 --reload
```

Then verify:

```bash
curl http://127.0.0.1:8765/api/v1/health
curl http://127.0.0.1:8765/api/v1/projects
curl http://127.0.0.1:8765/api/v1/ai/budget/summary
```

## Frontend smoke test

```bash
cd apps/desktop
npm install
npm run dev
```

Open the Vite URL shown in the terminal. Register a local Git repository and verify that it appears in the project list. The backend must be running separately for this starter build.

## Tauri desktop shell

Linux desktop packaging requires the Tauri 2 system prerequisites, Rust toolchain and Node.js. From `apps/desktop`:

```bash
npm install
npm run tauri dev
```

The current starter config launches the UI but does not yet supervise the FastAPI process as a Tauri sidecar. That lifecycle integration is a next implementation task.

## AI budget acceptance tests

Configure a provider allowance of 1,000 units. DevOrbit's cap is 400 units. Reserve 350 units; a further 51-unit reservation must fail. Reconcile the first reservation at 220 actual units; 180 units should then be reservable.

For an actual provider, compare the ledger against provider-reported usage. If telemetry is unavailable, the ledger must label usage as estimated and retain the configured uncertainty reserve. Do not claim that a CLI estimate is exact account usage.

## v0.3 workflow test coverage

The backend suite also covers repository test-gap detection, SQLite schema inspection, read-only query enforcement, Jira issue normalization, GitHub PR changed-file normalization, and test-runner detection. Run with `PYTHONPATH=. pytest -q` from `backend/`.
