import json
import subprocess
from pathlib import Path


class TestRunError(RuntimeError):
    pass


def detect_test_command(root: str) -> tuple[list[str] | None, str]:
    base=Path(root)
    if (base/"gradlew").is_file(): return ["bash","./gradlew","test"], "gradle"
    if (base/"mvnw").is_file(): return ["bash","./mvnw","test"], "maven"
    if (base/"pom.xml").is_file(): return ["mvn","test"], "maven"
    if (base/"build.gradle").is_file() or (base/"build.gradle.kts").is_file(): return ["gradle","test"], "gradle"
    if (base/"go.mod").is_file(): return ["go","test","./..."], "go"
    if (base/"pytest.ini").is_file() or (base/"pyproject.toml").is_file() or list(base.glob("test_*.py")):
        return ["python","-m","pytest","-q"], "pytest"
    package=base/"package.json"
    if package.is_file():
        try: scripts=json.loads(package.read_text(encoding="utf-8")).get("scripts",{})
        except (OSError,json.JSONDecodeError): scripts={}
        if "test" in scripts:
            command=["npm","test","--"]
            if "vitest" in scripts["test"].lower(): command.append("--run")
            return command,"npm"
    if list(base.glob("*.sln")) or list(base.glob("*.csproj")): return ["dotnet","test"],"dotnet"
    return None,"unknown"


def run_repository_tests(root: str, timeout_seconds: int = 300):
    base=Path(root).resolve(); command,framework=detect_test_command(str(base))
    if not command: return {"status":"not_detected","framework":framework,"message":"No supported test command was detected"}
    try:
        result=subprocess.run(command,cwd=base,capture_output=True,text=True,timeout=max(10,min(timeout_seconds,900)),check=False)
    except OSError as exc:
        return {"status":"tool_missing","framework":framework,"command":command,"message":str(exc)}
    except subprocess.TimeoutExpired as exc:
        return {"status":"timeout","framework":framework,"command":command,"timeout_seconds":timeout_seconds,
                "stdout":(exc.stdout or "")[-12000:] if isinstance(exc.stdout,str) else "",
                "stderr":(exc.stderr or "")[-12000:] if isinstance(exc.stderr,str) else ""}
    return {"status":"passed" if result.returncode==0 else "failed","framework":framework,"command":command,
            "exit_code":result.returncode,"stdout":result.stdout[-20000:],"stderr":result.stderr[-20000:]}
