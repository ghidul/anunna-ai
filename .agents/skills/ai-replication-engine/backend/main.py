"""FastAPI service: analysis, replication, chat, memory and documents."""

import sys
import threading
import time
from pathlib import Path
from typing import Any

from fastapi import FastAPI, File, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from agents import ai_analyzer, replication_agent, testing_agent, website_agent  # noqa: E402
from crawler.crawler import check_target  # noqa: E402
from backend import document_engine, memory  # noqa: E402
from backend.chat_engine import ChatEngine  # noqa: E402
from backend.llm_engine import LLMEngine  # noqa: E402
from backend.store import (  # noqa: E402
    DOCUMENTS_DIR,
    OUTPUT,
    load_runs,
    new_run_id,
    now_iso,
    save_run,
)

app = FastAPI(title="AIRE Python engine", version="0.1.0")
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)
app.mount("/output", StaticFiles(directory=str(OUTPUT)), name="output")

chat = ChatEngine(LLMEngine())


class AnalyzeRequest(BaseModel):
    url: str = Field(min_length=3)


class ChatRequest(BaseModel):
    message: str = Field(min_length=1)
    docIds: list[str] = []
    useMemory: bool = True


class MemoryRequest(BaseModel):
    text: str = Field(min_length=2)
    tags: list[str] = []


def _stage(name: str, status: str, detail: str = "", ms: int = 0) -> dict:
    return {"name": name, "status": status, "detail": detail, "ms": ms}


def _pipeline(run_id: str, url: str) -> None:
    record = next((r for r in load_runs() if r["id"] == run_id), None)
    if not record:
        return

    started = time.time()
    record["stages"] = []

    def step(name: str, fn):
        begin = time.time()
        record["stages"].append(_stage(name, "running"))
        save_run(record)
        try:
            result = fn()
        except Exception as exc:
            record["stages"][-1].update(status="failed", detail=str(exc), ms=int((time.time() - begin) * 1000))
            raise
        record["stages"][-1].update(status="done", ms=int((time.time() - begin) * 1000))
        save_run(record)
        return result

    try:
        analysis = step("Website Analyzer", lambda: website_agent.run(url))
        record["stages"][-1]["detail"] = (
            f"{len(analysis['sections'])} blocks · {len(analysis['headings'])} headings · "
            f"{analysis['htmlBytes']} bytes"
        )

        source = step("Source Inspector", lambda: analysis["source"])
        record["stages"][-1]["detail"] = ", ".join(source["tech"]) or "no fingerprints"

        ai = step("AI Architecture Analyzer", lambda: ai_analyzer.analyze(analysis))
        record["stages"][-1]["detail"] = ai["summary"]

        engine = LLMEngine()
        refiner = engine.refine_heading if engine.available else None
        spec = step(
            "Replication Engine",
            lambda: replication_agent.build_spec(analysis, ai, source["tech"], refiner),
        )
        project_dir = replication_agent.write_project(spec)
        record["stages"][-1]["detail"] = f"{len(spec['sections'])} sections · {project_dir.name}"

        report = step("Testing Engine", lambda: testing_agent.run(project_dir, spec))
        record["stages"][-1]["detail"] = f"{report['passed']} passed · {report['failed']} failed"

        record.update(
            status="done",
            durationMs=int((time.time() - started) * 1000),
            analysis=analysis,
            spec=spec,
            report=report,
            project=str(project_dir),
            updatedAt=now_iso(),
        )
    except Exception as exc:
        record.update(status="failed", error=str(exc), updatedAt=now_iso())
        record["durationMs"] = int((time.time() - started) * 1000)
    save_run(record)


@app.get("/health")
def health() -> dict:
    engine = LLMEngine()
    return {"status": "ok", "model": engine.label, "chromium": Path("/usr/bin/chromium").exists()}


@app.post("/analyze")
def analyze(request: AnalyzeRequest) -> dict:
    try:
        check_target(request.url)
        analysis = website_agent.run(request.url)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    return {"analysis": analysis, "ai": ai_analyzer.analyze(analysis)}


@app.post("/replicate")
def replicate(request: AnalyzeRequest) -> dict:
    try:
        check_target(request.url)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    run_id = new_run_id()
    record: dict[str, Any] = {
        "id": run_id,
        "url": request.url,
        "status": "running",
        "createdAt": now_iso(),
        "updatedAt": now_iso(),
        "stages": [],
        "error": "",
    }
    save_run(record)
    threading.Thread(target=_pipeline, args=(run_id, request.url), daemon=True).start()
    return {"run": record}


@app.get("/runs")
def runs() -> dict:
    return {"runs": load_runs()}


@app.get("/runs/{run_id}")
def run_detail(run_id: str) -> dict:
    record = next((r for r in load_runs() if r["id"] == run_id), None)
    if not record:
        raise HTTPException(status_code=404, detail="run not found")
    return {"run": record}


@app.post("/chat")
def chat_endpoint(request: ChatRequest) -> dict:
    chat.use_memory = request.useMemory
    return chat.reply(request.message, request.docIds)


@app.get("/memory")
def memory_list() -> dict:
    return {"facts": memory.load()}


@app.post("/memory")
def memory_add(request: MemoryRequest) -> dict:
    fact = memory.add(request.text, tags=request.tags, source="manual")
    if not fact:
        raise HTTPException(status_code=409, detail="fact already stored")
    return {"fact": fact}


@app.delete("/memory/{fact_id}")
def memory_remove(fact_id: str) -> dict:
    return {"removed": memory.remove(fact_id)}


@app.get("/documents")
def documents_list() -> dict:
    items = []
    for path in sorted(DOCUMENTS_DIR.glob("*.json")):
        record = document_engine.get(path.stem)
        if record:
            items.append({k: v for k, v in record.items() if k != "text"} | {"chars": record["chars"]})
    return {"documents": items}


@app.post("/documents")
async def documents_upload(file: UploadFile = File(...)) -> dict:
    data = await file.read()
    if len(data) > 20 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="file too large (max 20 MB)")
    record = document_engine.store(data, file.filename or "upload", file.content_type or "")
    return {"document": {k: v for k, v in record.items() if k != "text"}, "preview": record["text"][:400]}
