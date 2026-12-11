from pathlib import Path

SOURCE_SUFFIXES = {".py", ".java", ".kt", ".js", ".jsx", ".ts", ".tsx", ".go", ".rb", ".cs"}
IGNORED = {".git", "node_modules", "venv", ".venv", "build", "dist", "target", "__pycache__", ".next", "coverage"}
TEST_HINTS = ("test", "spec")


def scan_repository(root: str):
    base = Path(root).resolve()
    if not base.is_dir(): raise ValueError("Repository directory does not exist")
    sources=[]; tests=[]
    for p in base.rglob("*"):
        if not p.is_file() or any(part in IGNORED for part in p.relative_to(base).parts): continue
        if p.suffix.lower() not in SOURCE_SUFFIXES: continue
        rel=p.relative_to(base).as_posix()
        relative_parts = Path(rel).parts
        if any(h in p.name.lower() for h in TEST_HINTS) or any(part.lower() in {"test", "tests", "spec", "specs", "__tests__"} for part in relative_parts[:-1]): tests.append(rel)
        elif not p.name.lower().startswith(("index.", "main.")) or p.suffix.lower() in {".java", ".py"}: sources.append(rel)
    def covered(src):
        stem=Path(src).stem.lower()
        for test_path in tests:
            candidate=Path(test_path).stem.lower()
            for suffix in (".test", ".spec"):
                if candidate.endswith(suffix): candidate=candidate[:-len(suffix)]
            if candidate.startswith("test_"): candidate=candidate[5:]
            if candidate.startswith("test-"): candidate=candidate[5:]
            if candidate.endswith("_test"): candidate=candidate[:-5]
            if candidate.endswith("test") and candidate != "test": candidate=candidate[:-4]
            if candidate == stem: return True
        return False
    missing=[s for s in sources if not covered(s)]
    return {"repository":str(base),"source_count":len(sources),"test_file_count":len(tests),"missing_test_count":len(missing),"missing_sources":missing,"existing_test_files":tests}


def read_sources(root: str, paths: list[str], max_chars=50000):
    base=Path(root).resolve(); chunks=[]; total=0
    for rel in paths:
        target=(base/rel).resolve()
        if base not in target.parents or not target.is_file(): continue
        content=target.read_text(encoding="utf-8",errors="replace")[:12000]
        block=f"\n--- FILE: {rel} ---\n{content}\n"
        if total+len(block)>max_chars: break
        chunks.append(block); total+=len(block)
    return "".join(chunks)


def repository_test_context(root: str, max_chars: int = 16000) -> str:
    base=Path(root).resolve(); names=("pyproject.toml","pytest.ini","tox.ini","pom.xml","build.gradle","build.gradle.kts","settings.gradle","package.json","tsconfig.json","go.mod","*.csproj")
    chunks=[]; total=0
    for name in names:
        matches=list(base.glob(name)) if "*" in name else ([base/name] if (base/name).is_file() else [])
        for path in matches[:3]:
            if not path.is_file(): continue
            content=path.read_text(encoding="utf-8",errors="replace")[:5000]
            block=f"\n--- PROJECT CONFIG: {path.name} ---\n{content}\n"
            if total+len(block)>max_chars: return "".join(chunks)
            chunks.append(block); total+=len(block)
    return "".join(chunks)
