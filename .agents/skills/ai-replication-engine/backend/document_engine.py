"""Document Engine: turn an uploaded PDF, DOCX or text file into prompt-ready text."""

import io
import json
import re
import time
import uuid
import zipfile
from pathlib import Path

from .store import DOCUMENTS_DIR, write_json

MAX_CHARS = 200_000


def _pdf_text(data: bytes) -> str:
    from pypdf import PdfReader

    reader = PdfReader(io.BytesIO(data))
    return "\n".join((page.extract_text() or "") for page in reader.pages)


def _docx_text(data: bytes) -> str:
    with zipfile.ZipFile(io.BytesIO(data)) as archive:
        xml = archive.read("word/document.xml").decode("utf-8", errors="ignore")
    xml = re.sub(r"</w:p>", "\n", xml)
    return re.sub(r"<[^>]+>", "", xml)


def _html_text(data: bytes) -> str:
    from bs4 import BeautifulSoup

    return BeautifulSoup(data, "lxml").get_text("\n")


def extract_text(data: bytes, name: str, mime: str = "") -> str:
    suffix = Path(name).suffix.lower()
    if suffix == ".pdf" or "pdf" in mime:
        text = _pdf_text(data)
    elif suffix == ".docx" or "wordprocessingml" in mime:
        text = _docx_text(data)
    elif suffix in {".html", ".htm"} or "html" in mime:
        text = _html_text(data)
    else:
        text = data.decode("utf-8", errors="replace")

    text = re.sub(r"[ \t]+", " ", text)
    text = re.sub(r"\n{3,}", "\n\n", text).strip()
    return text[:MAX_CHARS]


def store(data: bytes, name: str, mime: str = "") -> dict:
    safe_name = re.sub(r"[^\w.\- ]+", "_", name)[:120] or "upload"
    doc_id = f"doc_{uuid.uuid4().hex[:8]}"
    target = DOCUMENTS_DIR / f"{doc_id}-{safe_name}"
    target.write_bytes(data)

    text = extract_text(data, safe_name, mime)
    record = {
        "id": doc_id,
        "name": safe_name,
        "mime": mime or "application/octet-stream",
        "size": len(data),
        "chars": len(text),
        "text": text,
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    write_json(DOCUMENTS_DIR / f"{doc_id}.json", record)
    return record


def get(doc_id: str) -> dict | None:
    path = DOCUMENTS_DIR / f"{doc_id}.json"
    if not path.exists():
        return None
    return json.loads(path.read_text(encoding="utf-8"))


def summarize(records: list[dict], per_doc: int = 6_000) -> str:
    chunks = []
    for record in records:
        body = record["text"][:per_doc]
        chunks.append(f"### {record['name']}\n{body}")
    return "\n\n".join(chunks)
