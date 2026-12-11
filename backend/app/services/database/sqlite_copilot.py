import re, sqlite3
from pathlib import Path

FORBIDDEN = re.compile(r"\b(insert|update|delete|drop|alter|create|replace|attach|detach|vacuum|pragma|reindex|analyze)\b", re.I)

def inspect_sqlite(db_path: str):
    p=Path(db_path).resolve()
    if not p.is_file(): raise ValueError("SQLite database file not found")
    uri=f"file:{p.as_posix()}?mode=ro"
    con=sqlite3.connect(uri, uri=True); con.row_factory=sqlite3.Row
    try:
        tables=[r[0] for r in con.execute("SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name")]
        result=[]
        for table in tables:
            cols=[dict(x) for x in con.execute(f'PRAGMA table_info("{table.replace(chr(34), chr(34)*2)}")')]
            fks=[dict(x) for x in con.execute(f'PRAGMA foreign_key_list("{table.replace(chr(34), chr(34)*2)}")')]
            result.append({"table":table,"columns":cols,"foreign_keys":fks})
        return {"database":str(p),"tables":result,"table_count":len(result)}
    except sqlite3.Error as exc:
        raise ValueError(f"Unable to inspect SQLite database: {exc}") from exc
    finally: con.close()

def execute_readonly_sql(db_path: str, sql: str, limit=200):
    statement=sql.strip().rstrip(";")
    if not statement.lower().startswith(("select", "with")) or FORBIDDEN.search(statement):
        raise ValueError("Only read-only SELECT / WITH queries are allowed")
    p=Path(db_path).resolve(); con=sqlite3.connect(f"file:{p.as_posix()}?mode=ro",uri=True); con.row_factory=sqlite3.Row
    try:
        steps = {"remaining": 100000}
        def progress():
            steps["remaining"] -= 1000
            return 1 if steps["remaining"] <= 0 else 0
        con.set_progress_handler(progress, 1000)
        cur=con.execute(f"SELECT * FROM ({statement}) AS devorbit_readonly_result LIMIT {max(1,min(limit,500))}")
        return {"columns":[x[0] for x in cur.description or []],"rows":[dict(r) for r in cur.fetchall()],"row_count":cur.rowcount}
    except sqlite3.Error as exc:
        raise ValueError(f"Read-only query failed or exceeded its execution budget: {exc}") from exc
    finally: con.close()
