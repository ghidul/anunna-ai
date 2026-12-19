"""LLM Connector: one interface over OpenAI-compatible APIs and Anthropic."""

import os

import httpx

DEFAULTS = {
    "openai": ("OPENAI_API_KEY", "https://api.openai.com/v1", "gpt-4.1-mini"),
    "openrouter": ("OPENROUTER_API_KEY", "https://openrouter.ai/api/v1", "openai/gpt-4.1-mini"),
    "groq": ("GROQ_API_KEY", "https://api.groq.com/openai/v1", "llama-3.3-70b-versatile"),
    "deepseek": ("DEEPSEEK_API_KEY", "https://api.deepseek.com/v1", "deepseek-chat"),
    "mistral": ("MISTRAL_API_KEY", "https://api.mistral.ai/v1", "mistral-small-latest"),
    "together": ("TOGETHER_API_KEY", "https://api.together.xyz/v1", "meta-llama/Llama-3.3-70B-Instruct-Turbo"),
    "ollama": ("OLLAMA_API_KEY", "http://localhost:11434/v1", "llama3.2"),
    "anthropic": ("ANTHROPIC_API_KEY", "https://api.anthropic.com", "claude-sonnet-4-5"),
}


class LLMEngine:
    """Thin wrapper so every stage can run with or without a provider."""

    def __init__(self, provider: str | None = None, model: str | None = None, api_key: str | None = None):
        self.provider = (provider or os.environ.get("AIRE_PROVIDER") or self._detect()).lower()
        env_key, base_url, default_model = DEFAULTS.get(self.provider, DEFAULTS["openai"])
        self.api_key = api_key or os.environ.get(env_key, "") or ("ollama" if self.provider == "ollama" else "")
        self.base_url = os.environ.get("AIRE_BASE_URL", base_url).rstrip("/")
        self.model = model or os.environ.get("AIRE_MODEL") or default_model

    @staticmethod
    def _detect() -> str:
        for provider, (env_key, *_rest) in DEFAULTS.items():
            if os.environ.get(env_key):
                return provider
        return "openai"

    @property
    def available(self) -> bool:
        return bool(self.api_key)

    @property
    def label(self) -> str:
        return f"{self.provider}/{self.model}" if self.available else "none"

    def complete(self, messages: list[dict], system: str = "", max_tokens: int = 900) -> str:
        if not self.available:
            raise RuntimeError("no model configured")

        if self.provider == "anthropic":
            payload = {
                "model": self.model,
                "max_tokens": max_tokens,
                "system": system,
                "messages": [m for m in messages if m["role"] != "system"],
            }
            headers = {
                "x-api-key": self.api_key,
                "anthropic-version": "2023-06-01",
                "content-type": "application/json",
            }
            with httpx.Client(timeout=90) as client:
                response = client.post(f"{self.base_url}/v1/messages", json=payload, headers=headers)
                response.raise_for_status()
                blocks = response.json().get("content", [])
            return "".join(block.get("text", "") for block in blocks if block.get("type") == "text")

        payload = {
            "model": self.model,
            "max_tokens": max_tokens,
            "messages": ([{"role": "system", "content": system}] if system else []) + messages,
        }
        headers = {"authorization": f"Bearer {self.api_key}", "content-type": "application/json"}
        with httpx.Client(timeout=90) as client:
            response = client.post(f"{self.base_url}/chat/completions", json=payload, headers=headers)
            response.raise_for_status()
            choices = response.json().get("choices", [])
        return choices[0]["message"]["content"] if choices else ""

    def refine_heading(self, heading: str, context: str) -> str:
        """Optional copy pass: keep the meaning, drop marketing noise."""
        if not self.available or not heading:
            return heading
        try:
            return self.complete(
                [{"role": "user", "content": f"Heading: {heading}\nPage context: {context[:600]}\n\nRewrite the heading in under 12 words, keeping its meaning. Reply with the heading only."}],
                system="You clean up headings extracted from public web pages. Never invent features.",
                max_tokens=80,
            ).strip().strip('"')
        except Exception:
            return heading
