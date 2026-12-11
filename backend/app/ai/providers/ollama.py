import httpx

from app.ai.providers.base import AIProvider, ProviderResult
from app.core.config import settings


class OllamaProvider(AIProvider):
    name = "ollama"
    unit = "tokens"
    is_paid = False

    def __init__(self, base_url: str | None = None, model: str | None = None):
        self.base_url = (base_url or settings.ollama_base_url).rstrip("/")
        self.model = model or settings.ollama_model

    async def health_check(self) -> bool:
        try:
            async with httpx.AsyncClient(timeout=3) as client:
                response = await client.get(f"{self.base_url}/api/tags")
                return response.is_success
        except httpx.HTTPError:
            return False

    async def generate(self, prompt: str, system: str | None = None) -> ProviderResult:
        payload = {"model": self.model, "prompt": prompt, "stream": False}
        if system:
            payload["system"] = system
        async with httpx.AsyncClient(timeout=120) as client:
            response = await client.post(f"{self.base_url}/api/generate", json=payload)
            response.raise_for_status()
            data = response.json()
        return ProviderResult(
            text=data.get("response", ""),
            input_units=data.get("prompt_eval_count"),
            output_units=data.get("eval_count"),
            usage_source="PROVIDER_REPORTED" if data.get("prompt_eval_count") is not None else "LOCALLY_ESTIMATED",
        )
