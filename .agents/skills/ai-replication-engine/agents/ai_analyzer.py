"""AI Architecture Analyzer: infer the observable AI surface of a page."""

MODULES = {
    "chat": "chat-replicator",
    "fileUpload": "file-engine",
    "memory": "memory-engine",
    "agents": "agent-builder",
    "modelPicker": "llm-connector",
}


def analyze(analysis: dict) -> dict:
    ai = analysis.get("ai", {})
    signals: list[str] = []

    if ai.get("composer"):
        signals.append(f'composer ("{ai["composer"]}")')
    if ai.get("messageNodes"):
        signals.append(f'{ai["messageNodes"]} message-like nodes')
    if ai.get("modelPicker"):
        signals.append("model picker")
    if ai.get("fileUpload"):
        signals.append("file upload control")
    if ai.get("memory"):
        signals.append("memory wording")
    if ai.get("agents"):
        signals.append("agent/MCP wording")
    if ai.get("codeBlocks"):
        signals.append(f'{ai["codeBlocks"]} code blocks')
    if ai.get("entry"):
        signals.append(f'AI entry point ("{ai["entry"]}")')

    chat_surface = bool(ai.get("composer")) and (ai.get("messageNodes", 0) > 2 or ai.get("entry"))
    detected = chat_surface or bool(ai.get("entry"))

    capabilities = {
        "chat": chat_surface or detected,
        "streaming": detected,
        "modelPicker": bool(ai.get("modelPicker")),
        "fileUpload": bool(ai.get("fileUpload")),
        "memory": bool(ai.get("memory")),
        "agents": bool(ai.get("agents")),
        "codeRendering": ai.get("codeBlocks", 0) > 0,
    }

    return {
        "detected": detected,
        "signals": signals,
        "composer": ai.get("composer", ""),
        "entry": ai.get("entry", ""),
        "capabilities": capabilities,
        "modules": [module for cap, module in MODULES.items() if capabilities.get(cap)],
        "summary": (
            f"AI surface detected: {', '.join(signals)}"
            if detected
            else "No conversational AI surface observed on this page"
        ),
    }
