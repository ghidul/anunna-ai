"""Chat Replicator: conversation state, memory injection, document context, one tool."""

import re

import httpx

from . import document_engine, memory
from .llm_engine import LLMEngine

SYSTEM = """You are Anunna AI, the assistant inside a reverse-engineering workspace.
You replicate observable behaviour (layout, flows, interaction patterns, copy structure).
You never claim to copy proprietary code, weights, private endpoints, or to bypass logins or paywalls.
Only crawl public pages, respect robots.txt, and cite the URL you looked at.
Say "not observable from the public page" when something cannot be determined.
Answer in the language the user writes in."""

URL_RE = re.compile(r"https?://[^\s<>\"']+")


def fetch_public_page(url: str, limit: int = 6_000) -> str:
    from bs4 import BeautifulSoup

    try:
        with httpx.Client(timeout=20, follow_redirects=True) as client:
            response = client.get(url, headers={"user-agent": "AIREBot/0.1"})
        soup = BeautifulSoup(response.text, "lxml")
        for tag in soup(["script", "style", "noscript", "svg"]):
            tag.decompose()
        title = soup.title.string.strip() if soup.title and soup.title.string else ""
        body = re.sub(r"\s+", " ", soup.get_text(" ")).strip()
        return f"{url} — {title}\n{body[:limit]}"
    except Exception as exc:  # network failures are part of the contract here
        return f"fetch failed for {url}: {exc}"


class ChatEngine:
    def __init__(self, engine: LLMEngine | None = None, use_memory: bool = True):
        self.engine = engine or LLMEngine()
        self.use_memory = use_memory
        self.history: list[dict] = []

    def _context(self, query: str, doc_ids: list[str]) -> tuple[str, list[dict]]:
        parts = [SYSTEM]
        facts = memory.search(query) if self.use_memory else []
        block = memory.memory_block(facts)
        if block:
            parts.append(block)

        docs = [d for d in (document_engine.get(i) for i in doc_ids) if d]
        if docs:
            parts.append(f"Attached documents:\n\n{document_engine.summarize(docs)}")

        links = URL_RE.findall(query)
        if links:
            parts.append("Page content fetched for this turn:\n\n" + fetch_public_page(links[0]))
        return "\n\n".join(parts), facts

    @staticmethod
    def _fallback() -> str:
        return (
            "**No model is connected yet, so this chat runs local tooling only.**\n\n"
            "Set a provider key (for example `OPENAI_API_KEY` or `ANTHROPIC_API_KEY`) and restart the "
            "backend to stream real answers.\n\n"
            "Everything else already works:\n"
            "- `POST /replicate` crawls a public URL, extracts design tokens, sections and the AI "
            "surface, generates a standalone project and tests it in a real browser.\n"
            "- Memory extracts facts from your messages and injects them into later turns.\n"
            "- Documents are parsed from PDF, DOCX and text before being added to the prompt."
        )

    def reply(self, message: str, doc_ids: list[str] | None = None) -> dict:
        doc_ids = doc_ids or []
        if self.use_memory:
            memory.ingest(message)

        system, facts = self._context(message, doc_ids)
        self.history.append({"role": "user", "content": message})

        if not self.engine.available:
            text = self._fallback()
        else:
            try:
                text = self.engine.complete(self.history[-12:], system=system)
            except Exception as exc:
                text = (
                    f"I could not reach `{self.engine.label}`: {exc}.\n\n"
                    "Check the provider key and model name in the environment, then send the message again."
                )

        self.history.append({"role": "assistant", "content": text})
        return {"reply": text, "model": self.engine.label, "memory": [f["text"] for f in facts]}
