from pathlib import Path
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.project import Project
from app.core.config import settings


class ProjectError(ValueError):
    pass


def validate_project_path(raw_path: str) -> Path:
    path = Path(raw_path).expanduser().resolve()
    if not path.exists() or not path.is_dir():
        raise ProjectError("Project path must exist and be a directory")
    if not (path / ".git").exists():
        raise ProjectError("Selected directory is not a Git repository")
    roots = settings.project_roots
    if roots and not any(path == Path(root).expanduser().resolve() or Path(root).expanduser().resolve() in path.parents for root in roots):
        raise ProjectError("Repository is outside configured allowed project roots")
    return path


def create_project(db: Session, name: str, raw_path: str) -> Project:
    path = validate_project_path(raw_path)
    existing = db.scalar(select(Project).where(Project.path == str(path)))
    if existing:
        raise ProjectError("Repository is already registered")
    project = Project(name=name.strip(), path=str(path))
    db.add(project)
    db.commit()
    db.refresh(project)
    return project


def list_projects(db: Session) -> list[Project]:
    return list(db.scalars(select(Project).order_by(Project.created_at.desc())).all())


def get_project(db: Session, project_id: str) -> Project | None:
    return db.get(Project, project_id)
