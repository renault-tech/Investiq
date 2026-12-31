"""Tradução de erros de validação do Pydantic para português.

FastAPI devolve `RequestValidationError` com o texto cru dos validadores do
Pydantic/email-validator ("value is not a valid email address: The part
after the @-sign is..."), em inglês, direto na resposta — o front só
repassava isso pro usuário. O `type` de cada erro é estruturado e estável
entre versões (ver https://errors.pydantic.dev/2.13/v/<type>), então a
tradução funciona por esse campo, não por casar string em inglês — a
exceção é EmailStr, cujo validador devolve sempre `type="value_error"`
igual a qualquer outro `@field_validator` customizado, então esse caso
precisa olhar o prefixo do `msg` original para se distinguir dos demais.
"""
from typing import Any

# Nomes de campo comuns nos schemas do app, para a mensagem citar o campo em
# português em vez de "email" ou "new_password" cru.
_FIELD_LABELS_PT = {
    "email": "E-mail",
    "password": "Senha",
    "new_password": "Nova senha",
    "current_password": "Senha atual",
    "full_name": "Nome completo",
    "name": "Nome",
    "amount": "Valor",
    "quantity": "Quantidade",
    "unit_price": "Preço unitário",
    "ticker": "Ticker",
    "token": "Token",
}


def _field_label(loc: tuple) -> str:
    # Um índice de lista (item de um array no corpo) não é nome de campo.
    field = next((part for part in reversed(loc) if isinstance(part, str)), None)
    if field is None or field == "body":
        return "Dados"
    return _FIELD_LABELS_PT.get(str(field), str(field).replace("_", " ").capitalize())


def translate_pydantic_error(error: dict[str, Any]) -> str:
    """Uma linha de erro do Pydantic (`ValidationError.errors()[i]`) -> frase em pt-BR."""
    label = _field_label(tuple(error.get("loc") or ()))
    error_type = error.get("type", "")
    msg = error.get("msg", "")
    ctx = error.get("ctx") or {}

    # Frases que servem para qualquer campo: "Senha é obrigatório" e "Senha
    # muito curto" saíam com o gênero trocado.
    check = f"Confira o campo {label}."
    if error_type == "missing":
        return f"Preencha o campo {label}."
    if error_type == "value_error" and "valid email address" in msg:
        return "Esse e-mail não parece válido. Confira se está completo."
    if error_type.endswith("_too_short"):
        unit = "caracteres" if error_type.startswith("string") else "itens"
        return f"{label} precisa de pelo menos {ctx['min_length']} {unit}." if ctx.get("min_length") else check
    if error_type.endswith("_too_long"):
        unit = "caracteres" if error_type.startswith("string") else "itens"
        return f"{label} pode ter no máximo {ctx['max_length']} {unit}." if ctx.get("max_length") else check
    if error_type.startswith(("int_", "float_", "decimal_")):
        return f"{label} deve ser um número."
    if error_type == "string_type":
        return f"{label} deve ser texto."
    if error_type.startswith("date"):
        return f"{label} não tem uma data válida."
    for kind, key, words in (
        ("greater_than", "gt", "maior que"), ("greater_than_equal", "ge", "no mínimo"),
        ("less_than", "lt", "menor que"), ("less_than_equal", "le", "no máximo"),
    ):
        if error_type == kind and ctx.get(key) is not None:
            return f"{label} deve ser {words} {ctx[key]}."
    return check


def translate_validation_errors(errors: list[dict[str, Any]]) -> str:
    """Mensagem única a partir da lista de erros do Pydantic — o front só
    mostra uma linha de cada vez, então basta traduzir a primeira."""
    if not errors:
        return "Dados inválidos."
    return translate_pydantic_error(errors[0])
