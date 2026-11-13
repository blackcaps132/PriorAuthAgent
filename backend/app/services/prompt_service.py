import json
import logging
from pathlib import Path
from typing import Any, Dict

logger = logging.getLogger(__name__)

PROMPT_REGISTRY_PATH = Path(__file__).resolve().parents[2] / "data" / "agent_prompts.json"


def _load_registry() -> Dict[str, Any]:
    """Read the centralized JSON prompt registry from disk so edits take effect immediately."""
    try:
        with open(PROMPT_REGISTRY_PATH, "r", encoding="utf-8") as f:
            return json.load(f)
    except Exception as exc:
        logger.error("Failed to load prompt registry from %s: %s", PROMPT_REGISTRY_PATH, exc)
        return {"prompts": {}}


def get_prompt(prompt_key: str) -> str:
    """Return the raw prompt template string for the given prompt key."""
    registry = _load_registry()
    entry = registry.get("prompts", {}).get(prompt_key)
    if isinstance(entry, dict) and "template" in entry:
        return entry["template"]
    if isinstance(entry, str):
        return entry
    raise KeyError(f"Prompt '{prompt_key}' not found in {PROMPT_REGISTRY_PATH}")


def format_prompt(prompt_key: str, **kwargs: Any) -> str:
    """Load the prompt template from the JSON registry and format it with the given variables."""
    template = get_prompt(prompt_key)
    return template.format(**kwargs)
