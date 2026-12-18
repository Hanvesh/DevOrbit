import httpx

from app.ai.providers.base import AIProvider, ProviderResult
from app.core.config import settings


class OllamaProvider(AIProvider):
    name = "ollama"
    unit = "tokens"
    is_paid = False

    def __init__(self, base_url: str | None = None, model: str | None = None,
                 transport: httpx.AsyncBaseTransport | None = None):
        self.base_url = (base_url or settings.ollama_base_url).rstrip("/")
        self.model = model or settings.ollama_model
        self.transport = transport

    async def health_check(self) -> bool:
        try:
            async with httpx.AsyncClient(timeout=3, transport=self.transport) as client:
                response = await client.get(f"{self.base_url}/api/tags")
                response.raise_for_status()
                models = response.json().get("models") or []
        except (httpx.HTTPError, ValueError):
            return False
        return any(item.get("name") == self.model or item.get("model") == self.model for item in models if isinstance(item, dict))

    async def generate(self, prompt: str, system: str | None = None) -> ProviderResult:
        payload = {"model": self.model, "prompt": prompt, "stream": False}
        if system:
            payload["system"] = system
        try:
            async with httpx.AsyncClient(timeout=120, transport=self.transport) as client:
                response = await client.post(f"{self.base_url}/api/generate", json=payload)
                response.raise_for_status()
                data = response.json()
        except httpx.HTTPStatusError as exc:
            if exc.response.status_code == 404:
                raise RuntimeError(
                    "Ollama generation endpoint was not found. Verify DEVORBIT_OLLAMA_BASE_URL points to an Ollama server."
                ) from exc
            raise RuntimeError(f"Ollama generation failed with HTTP {exc.response.status_code}") from exc
        except httpx.HTTPError as exc:
            raise RuntimeError("Unable to reach Ollama for generation") from exc
        except ValueError as exc:
            raise RuntimeError("Ollama returned an invalid generation response") from exc
        return ProviderResult(
            text=data.get("response", ""),
            input_units=data.get("prompt_eval_count"),
            output_units=data.get("eval_count"),
            usage_source="PROVIDER_REPORTED" if data.get("prompt_eval_count") is not None else "LOCALLY_ESTIMATED",
        )
