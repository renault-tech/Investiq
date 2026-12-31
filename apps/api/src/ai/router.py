"""AI analysis endpoint — SSE streaming backed by user-configured LLM provider."""
import logging
import uuid
from typing import Literal, Optional

from fastapi import APIRouter, Depends, Request
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from src.database import get_db
from src.auth.dependencies import get_current_user
from src.auth.models import User
from src.ai.factory import get_llm_provider, make_sse_response
from src.ai.base import LLMProviderError
from src.settings import service as settings_service
from src.settings.service import get_decrypted_api_keys
from src.shared.limiter import limiter
from src.shared.exceptions import ValidationError

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/ai", tags=["ai"])

PROVIDER_NAMES = {"claude": "Claude", "openai": "OpenAI", "gemini": "Gemini"}

# Descreve, não recomenda: indicar compra ou venda de um ativo específico é
# atividade regulada pela CVM.
ANALYSIS_PROMPT = """Você comenta carteiras de investimento para a própria pessoa que é dona dela.
Escreva em português do Brasil, em frases curtas e linguagem comum. Quando um termo técnico for
necessário, explique em poucas palavras. Use os números recebidos e não invente dados que não estão ali.
Não diga para comprar, vender, manter ou trocar nenhum ativo, e não faça previsão de preço.

Use exatamente estes títulos, nesta ordem:
## Resumo
## Composição
## Riscos
## O que olhar com calma

Em "O que olhar com calma", faça de três a cinco perguntas que a pessoa pode responder para decidir
por conta própria. Não acrescente aviso legal: a tela já mostra um."""


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=60_000)


class AnalyzeRequest(BaseModel):
    messages: list[ChatMessage] = Field(min_length=1, max_length=60)
    system: Optional[str] = Field(default=None, max_length=60_000)
    # Presente quando é a análise de uma carteira, e não uma conversa.
    portfolio_id: Optional[uuid.UUID] = None
    previous_analyses: Optional[list[str]] = Field(default=None, max_length=5)


@router.post("/analyze")
@limiter.limit("20/hour")
async def analyze(
    request: Request,
    body: AnalyzeRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> StreamingResponse:
    """Stream an AI analysis response via Server-Sent Events.

    Rate limited to 20 requests/hour per IP to control LLM costs.
    Uses the LLM provider configured in the user's settings.
    """
    # Ensures a UserSettings row exists with defaults (req 4)
    user_settings = await settings_service.get_or_create(current_user.id, db)
    await db.commit()

    preferred = user_settings.preferred_llm
    keys = get_decrypted_api_keys(user_settings)

    try:
        provider = get_llm_provider(
            preferred=preferred,
            claude_api_key=keys.get("claude_api_key"),
            openai_api_key=keys.get("openai_api_key"),
            gemini_api_key=keys.get("gemini_api_key"),
        )
    except LLMProviderError as exc:
        raise ValidationError(
            f"Falta a chave de {PROVIDER_NAMES.get(preferred, preferred)}. Cadastre em Configurações, Inteligência artificial."
        ) from exc

    system_prompt = body.system
    if body.portfolio_id:
        system_prompt = ANALYSIS_PROMPT
        if body.previous_analyses:
            previous = "\n---\n".join(body.previous_analyses)
            system_prompt += f"\n\nAnálises anteriores desta carteira, da mais nova para a mais antiga. Aponte o que mudou:\n{previous}"

    return make_sse_response(
        provider=provider,
        messages=[m.model_dump() for m in body.messages],
        system=system_prompt,
        model=user_settings.llm_model or None,
    )
