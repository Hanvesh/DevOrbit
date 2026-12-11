import httpx

from app.ai.providers.base import AIProvider, ProviderResult
from app.core.config import settings


class OpenAICompatibleProvider(AIProvider):
    """Adapter for OpenAI Chat Completions-compatible APIs.

    Configure credentials through environment variables; never persist API keys
    in SQLite or return them from the API.
    """
    is_paid = True
    unit = "tokens"

    def __init__(self, base_url: str | None = None, api_key: str | None = None,
                 model: str | None = None, name: str | None = None,
                 transport: httpx.AsyncBaseTransport | None = None):
        self.base_url = (base_url or settings.openai_compatible_base_url).rstrip("/")
        self.api_key = api_key if api_key is not None else settings.openai_compatible_api_key
        self.model = model or settings.openai_compatible_model
        self.name = name or settings.openai_compatible_provider_name
        self.max_output_tokens = settings.openai_compatible_max_output_tokens
        self.transport = transport

    async def health_check(self) -> bool:
        return bool(self.api_key and self.model and self.base_url)

    async def generate(self, prompt: str, system: str | None = None) -> ProviderResult:
        if not self.api_key:
            raise RuntimeError("AI API key is not configured. Set DEVORBIT_OPENAI_COMPATIBLE_API_KEY.")
        messages = []
        if system:
            messages.append({"role": "system", "content": system})
        messages.append({"role": "user", "content": prompt})
        payload = {"model": self.model, "messages": messages,
                   "max_tokens": self.max_output_tokens, "stream": False}
        async with httpx.AsyncClient(timeout=120, transport=self.transport) as client:
            response = await client.post(
                f"{self.base_url}/chat/completions", json=payload,
                headers={"Authorization": f"Bearer {self.api_key}"},
            )
            response.raise_for_status()
            data = response.json()
        choices = data.get("choices") or []
        text = choices[0].get("message", {}).get("content", "") if choices else ""
        usage = data.get("usage") or {}
        input_tokens = usage.get("prompt_tokens")
        output_tokens = usage.get("completion_tokens")
        reported = input_tokens is not None and output_tokens is not None
        return ProviderResult(
            text=text, input_units=input_tokens, output_units=output_tokens,
            usage_source="PROVIDER_REPORTED" if reported else "LOCALLY_ESTIMATED",
        )
