"""Filesystem layout and JSON persistence for the Python engine."""

import json
import os
import tempfile
import time
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
OUTPUT = Path(os.environ.get("AIRE_OUTPUT_DIR", ROOT / "output"))
ANALYSIS_DIR = OUTPUT / "analysis"
SCREENSHOT_DIR = OUTPUT / "screenshots"
PROJECTS_DIR = OUTPUT / "generated_projects"
DOCUMENTS_DIR = OUTPUT / "documents"
MEMORY_FILE = OUTPUT / "memory.json"
RUNS_FILE = OUTPUT / "runs.json"

for directory in (ANALYSIS_DIR, SCREENSHOT_DIR, PROJECTS_DIR, DOCUMENTS_DIR):
    directory.mkdir(parents=True, exist_ok=True)


def read_json(path: Path, default: Any) -> Any:
    try:
        return json.loads(path.read_text(encoding="utf-8"))
    except (FileNotFoundError, json.JSONDecodeError):
        return default


def write_json(path: Path, data: Any) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    handle, temp_name = tempfile.mkstemp(dir=path.parent, suffix=".tmp")
    with os.fdopen(handle, "w", encoding="utf-8") as stream:
        json.dump(data, stream, indent=2, ensure_ascii=False)
    os.replace(temp_name, path)


def load_runs() -> list[dict]:
    return read_json(RUNS_FILE, [])


def save_run(record: dict) -> dict:
    runs = [r for r in load_runs() if r.get("id") != record["id"]]
    runs.append(record)
    runs.sort(key=lambda r: r.get("createdAt", ""), reverse=True)
    write_json(RUNS_FILE, runs[:100])
    return record


def new_run_id() -> str:
    return f"run_{int(time.time() * 1000):x}{os.urandom(2).hex()}"


def now_iso() -> str:
    return time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime())
