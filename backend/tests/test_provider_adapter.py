import json

import httpx
import pytest

from app.ai.providers.openai_compatible import OpenAICompatibleProvider


@pytest.mark.asyncio
async def test_openai_compatible_adapter_reports_actual_token_usage():
    async def handler(request: httpx.Request):
        assert request.url.path.endswith("/chat/completions")
        assert request.headers["Authorization"] == "Bearer test-key"
        body = json.loads(request.content)
        assert body["max_tokens"] > 0
        return httpx.Response(200, json={
            "choices": [{"message": {"content": "review complete"}}],
            "usage": {"prompt_tokens": 120, "completion_tokens": 45},
        })

    provider = OpenAICompatibleProvider(
        base_url="https://provider.test/v1", api_key="test-key",
        model="test-model", name="test-provider",
        transport=httpx.MockTransport(handler),
    )
    result = await provider.generate("review code")
    assert result.text == "review complete"
    assert result.input_units == 120
    assert result.output_units == 45
    assert result.usage_source == "PROVIDER_REPORTED"


@pytest.mark.asyncio
async def test_openai_compatible_adapter_rejects_missing_api_key():
    provider = OpenAICompatibleProvider(api_key="")
    with pytest.raises(RuntimeError, match="API key is not configured"):
        await provider.generate("hello")
