import sqlite3
import pytest
from app.services.testing.repository_tests import scan_repository
from app.services.database.sqlite_copilot import inspect_sqlite, execute_readonly_sql


def test_scan_finds_missing_repo_tests(tmp_path):
    (tmp_path/"src").mkdir(); (tmp_path/"tests").mkdir()
    (tmp_path/"src"/"billing.py").write_text("def charge(): return True")
    (tmp_path/"src"/"invoice.py").write_text("def issue(): return True")
    (tmp_path/"tests"/"test_billing.py").write_text("def test_charge(): pass")
    result=scan_repository(str(tmp_path))
    assert result["source_count"] == 2
    assert result["test_file_count"] == 1
    assert result["missing_sources"] == ["src/invoice.py"]


def test_sqlite_schema_and_readonly_query(tmp_path):
    db=tmp_path/"app.db"; con=sqlite3.connect(db)
    con.execute("CREATE TABLE users (id INTEGER PRIMARY KEY, name TEXT)")
    con.execute("INSERT INTO users(name) VALUES ('Ada')"); con.commit(); con.close()
    schema=inspect_sqlite(str(db))
    assert schema["table_count"] == 1
    result=execute_readonly_sql(str(db),"SELECT name FROM users")
    assert result["rows"] == [{"name":"Ada"}]


def test_sqlite_copilot_rejects_mutation(tmp_path):
    db=tmp_path/"app.db"; con=sqlite3.connect(db); con.execute("CREATE TABLE users (id INTEGER)"); con.close()
    with pytest.raises(ValueError): execute_readonly_sql(str(db),"DELETE FROM users")
    with pytest.raises(ValueError): execute_readonly_sql(str(db),"SELECT 1; DROP TABLE users")

@pytest.mark.asyncio
async def test_jira_client_normalizes_issue():
    import httpx
    from datetime import datetime, timedelta, timezone
    from app.integrations.jira import JiraClient
    from app.integrations.session import JiraOAuthSession
    def handler(request):
        assert request.url.path.endswith('/ex/jira/cloud-7/rest/api/3/issue/DEV-7')
        assert request.headers['Authorization'] == 'Bearer test-token'
        return httpx.Response(200,json={"key":"DEV-7","id":"7","fields":{"summary":"Fix billing","issuetype":{"name":"Bug"},"status":{"name":"Open"},"priority":{"name":"High"},"labels":["payments"],"components":[{"name":"billing"}]}})
    session=JiraOAuthSession(site_url="https://example.atlassian.net",cloud_id="cloud-7",board_url=None,access_token="test-token",expires_at=datetime.now(timezone.utc)+timedelta(minutes=5))
    client=JiraClient(session_config=session,transport=httpx.MockTransport(handler))
    issue=await client.get_issue("DEV-7")
    assert issue["summary"] == "Fix billing"
    assert issue["components"] == ["billing"]


@pytest.mark.asyncio
async def test_github_pr_client_collects_files():
    import httpx
    from app.integrations.merge_requests import MergeRequestClient
    def handler(request):
        if request.url.path.endswith('/pulls/5'):
            return httpx.Response(200,json={"title":"Add invoice","state":"open","html_url":"https://github.com/acme/app/pull/5","base":{"ref":"main"},"head":{"ref":"feature"}})
        return httpx.Response(200,json=[{"filename":"src/invoice.py","status":"modified","additions":2,"deletions":1,"patch":"@@"}])
    client=MergeRequestClient(github_token="token",transport=httpx.MockTransport(handler))
    result=await client.github_pr("acme/app",5)
    assert result["title"] == "Add invoice"
    assert result["files"][0]["path"] == "src/invoice.py"


def test_test_runner_detects_gradle_and_unknown(tmp_path):
    from app.services.testing.test_runner import detect_test_command
    (tmp_path/"build.gradle").write_text("plugins { id 'java' }")
    assert detect_test_command(str(tmp_path)) == (["gradle", "test"], "gradle")
    empty=tmp_path/"empty"; empty.mkdir()
    assert detect_test_command(str(empty)) == (None, "unknown")
