import subprocess


def test_register_git_project(client, tmp_path):
    repo = tmp_path / "sample"
    repo.mkdir()
    subprocess.run(["git", "init", str(repo)], check=True, capture_output=True)
    response = client.post("/api/v1/projects", json={"name": "sample", "path": str(repo)})
    assert response.status_code == 201
    data = response.json()
    assert data["name"] == "sample"
    assert data["path"] == str(repo.resolve())

    status = client.get(f"/api/v1/projects/{data['id']}/git-status")
    assert status.status_code == 200
    assert status.json()["branch"] in ("main", "master", "")


def test_reject_non_git_directory(client, tmp_path):
    response = client.post("/api/v1/projects", json={"name": "no-git", "path": str(tmp_path)})
    assert response.status_code == 400


def test_budget_policy_api_requires_confirmation_for_increase(client):
    initial = client.get("/api/v1/ai/budget/policy")
    assert initial.status_code == 200
    assert initial.json()["cap_percentage"] == 40

    rejected = client.put("/api/v1/ai/budget/policy", json={"cap_percentage": 65})
    assert rejected.status_code == 400

    updated = client.put("/api/v1/ai/budget/policy", json={
        "cap_percentage": 65, "confirm_increase": True
    })
    assert updated.status_code == 200
    assert updated.json()["cap_percentage"] == 65

    read_back = client.get("/api/v1/ai/budget/policy")
    assert read_back.json()["cap_percentage"] == 65


def test_global_budget_percentage_applies_to_new_provider_limit(client):
    configured = client.put("/api/v1/ai/budget/policy", json={
        "cap_percentage": 75, "confirm_increase": True
    })
    assert configured.status_code == 200
    response = client.post("/api/v1/providers/limits", json={
        "provider": "team-ai", "unit": "tokens", "monthly_allowance": 200000,
        "period_start": "2026-12-01T00:00:00Z",
        "period_end": "2027-01-01T00:00:00Z", "is_paid": True
    })
    assert response.status_code == 201
    assert response.json()["cap_percentage"] == 75
    assert response.json()["cap_units"] == 150000
