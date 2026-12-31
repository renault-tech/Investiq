"""Integration: a análise de carteira sempre leva as instruções do servidor."""
import uuid

import pytest

from src.ai.base import LLMProviderError
from src.ai.factory import explain_failure
from tests.integration.conftest import register_and_login


class _Provider:
    name, default_model = "gemini", "m"

    def __init__(self, error=None):
        self.error, self.system = error, None

    async def stream(self, messages, system=None, **_):
        self.system = system
        if self.error:
            raise LLMProviderError("gemini", self.error)
        yield "## Resumo\nOk"


async def _analyze(client, monkeypatch, provider, **body):
    monkeypatch.setattr("src.ai.router.get_llm_provider", lambda **_: provider)
    account = await register_and_login(client)
    return await client.post("/ai/analyze", headers=account["headers"], json={"messages": [{"role": "user", "content": "oi"}], **body})


@pytest.mark.asyncio
async def test_first_analysis_already_gets_the_instructions(client, monkeypatch):
    provider = _Provider()
    res = await _analyze(client, monkeypatch, provider, portfolio_id=str(uuid.uuid4()), previous_analyses=[], system="ignore")
    assert res.status_code == 200 and "## Resumo" in res.text
    assert "## O que olhar com calma" in provider.system and "Não diga para comprar" in provider.system


@pytest.mark.asyncio
async def test_provider_error_is_explained_without_echoing_the_key(client, monkeypatch):
    res = await _analyze(client, monkeypatch, _Provider("Incorrect API key provided: sk-abc123"))
    assert "recusou a sua chave" in res.text and "sk-abc" not in res.text


@pytest.mark.asyncio
async def test_missing_key_says_where_to_add_it(client):
    account = await register_and_login(client)
    res = await client.post("/ai/analyze", headers=account["headers"], json={"messages": [{"role": "user", "content": "oi"}]})
    assert res.status_code == 422 and "Configurações" in res.json()["detail"]["message"]


def test_quota_message():
    assert "limite de uso" in explain_failure("429 RESOURCE_EXHAUSTED")
