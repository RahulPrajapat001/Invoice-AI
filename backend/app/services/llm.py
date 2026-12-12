"""One small helper to ask the configured AI for a JSON answer in a given shape.

Used by "Ask your books". (Invoice extraction has its own, more specialised
code in extractor.py.)
"""
import json

from ..config import get_settings


class LLMUnavailable(Exception):
    """No real AI provider is configured (demo mode) or the key is missing."""


def provider() -> str:
    return get_settings().llm_provider.lower()


def complete_json(system: str, user: str, schema: dict, name: str = "answer", max_tokens: int = 1500) -> dict:
    s = get_settings()
    p = provider()
    if p == "anthropic":
        if not s.anthropic_api_key:
            raise LLMUnavailable("ANTHROPIC_API_KEY is not set")
        import anthropic

        client = anthropic.Anthropic(api_key=s.anthropic_api_key)
        msg = client.messages.create(
            model=s.anthropic_model,
            max_tokens=max_tokens,
            system=system,
            tools=[{"name": name, "description": "Return the answer.", "input_schema": schema}],
            tool_choice={"type": "tool", "name": name},
            messages=[{"role": "user", "content": user}],
        )
        for block in msg.content:
            if block.type == "tool_use":
                return dict(block.input)
        raise ValueError("The model did not return an answer")
    if p == "openai":
        if not s.openai_api_key:
            raise LLMUnavailable("OPENAI_API_KEY is not set")
        import openai

        client = openai.OpenAI(api_key=s.openai_api_key)
        resp = client.chat.completions.create(
            model=s.openai_model,
            messages=[{"role": "system", "content": system}, {"role": "user", "content": user}],
            response_format={"type": "json_schema", "json_schema": {"name": name, "schema": schema, "strict": False}},
        )
        return json.loads(resp.choices[0].message.content or "{}")
    raise LLMUnavailable("Demo mode: no AI provider configured")
