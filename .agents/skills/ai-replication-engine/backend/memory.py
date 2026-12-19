"""Long-term memory: deterministic fact extraction plus keyword retrieval."""

import re
import time
import uuid
from typing import Iterable

from .store import MEMORY_FILE, read_json, write_json

STOP = set(
    "the a an and or of to in on for with is are was were be been it this that my i you your we our".split()
)

PATTERNS: list[tuple[str, list[str]]] = [
    (r"\b(remember|keep in mind|note that|reține|ține minte)\b", ["explicit"]),
    (r"\bmy name is\b|\bnum[eă]sc\b|\bmă numesc\b", ["identity"]),
    (r"\bi (prefer|like|want|need)\b|\bprefer\b|\bvrea[u]?\b", ["preference"]),
    (r"\bi('| a)?m (building|working on)\b|\blucrez la\b|\bproiectul\b", ["project"]),
    (r"\b(always|never|don't|do not)\b|\bîntotdeauna\b|\bniciodată\b", ["instruction"]),
    (r"\bstack\b|\bframework\b|\btypescript\b|\bpython\b", ["stack"]),
    (r"\bmy (stack|team|company|goal)\b|\bstack(ul)? (meu|nostru)\b", ["context"]),
]


def tokens(text: str) -> list[str]:
    cleaned = re.sub(r"[^\w\s]", " ", text.lower(), flags=re.UNICODE)
    return [t for t in cleaned.split() if len(t) > 2 and t not in STOP]


def load() -> list[dict]:
    return read_json(MEMORY_FILE, [])


def add(text: str, tags: Iterable[str] = (), source: str = "chat") -> dict | None:
    clean = text.strip()
    if not clean:
        return None
    facts = load()
    if any(f["text"].lower() == clean.lower() for f in facts):
        return None
    fact = {
        "id": f"mem_{uuid.uuid4().hex[:8]}",
        "text": clean[:500],
        "tags": list(tags),
        "source": source,
        "createdAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
    }
    write_json(MEMORY_FILE, [fact, *facts])
    return fact


def remove(fact_id: str) -> bool:
    facts = load()
    kept = [f for f in facts if f["id"] != fact_id]
    write_json(MEMORY_FILE, kept)
    return len(kept) != len(facts)


def search(query: str, limit: int = 6) -> list[dict]:
    wanted = set(tokens(query))
    if not wanted:
        return []
    scored = []
    for fact in load():
        hits = sum(1 for t in tokens(fact["text"]) if t in wanted)
        hits += 2 * sum(1 for tag in fact["tags"] if tag.lower() in wanted)
        if hits:
            scored.append((hits, fact))
    scored.sort(key=lambda pair: pair[0], reverse=True)
    return [fact for _, fact in scored[:limit]]


def extract_facts(text: str) -> list[dict]:
    sentences = [
        s.strip()
        for s in re.split(r"(?<=[.!?])\s+|\n+", text)
        if 8 <= len(s.strip()) <= 240
    ]
    found = []
    for sentence in sentences:
        for pattern, tags in PATTERNS:
            if re.search(pattern, sentence, re.I):
                found.append({"text": sentence, "tags": tags})
                break
    return found[:3]


def ingest(text: str) -> list[dict]:
    stored = []
    for fact in extract_facts(text):
        record = add(fact["text"], tags=fact["tags"], source="auto")
        if record:
            stored.append(record)
    return stored


def memory_block(facts: list[dict]) -> str:
    if not facts:
        return ""
    lines = "\n".join(f"- {f['text']}" for f in facts)
    return f"Known facts about the user (long-term memory):\n{lines}"
