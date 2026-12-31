"""Unit: tradução de erros de validação do Pydantic para pt-BR."""
import sys, os
sys.path.insert(0, os.path.join(os.path.dirname(__file__), "../.."))

from pydantic import BaseModel, EmailStr, Field
from typing import Optional

from src.shared.validation_messages import translate_pydantic_error, translate_validation_errors


class _Model(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    age: int
    name: Optional[str] = None


def _errors(**kwargs) -> list[dict]:
    try:
        _Model(**kwargs)
        raise AssertionError("esperava ValidationError")
    except Exception as exc:
        return exc.errors()


def test_missing_field_in_portuguese():
    errors = _errors()
    msg = translate_pydantic_error(next(e for e in errors if e["loc"] == ("email",)))
    assert msg == "Preencha o campo E-mail."


def test_invalid_email_does_not_leak_the_raw_english_validator_message():
    errors = _errors(email="a@localhost", password="12345678", age=1)
    msg = translate_pydantic_error(errors[0])
    assert "value is not a valid email address" not in msg
    assert msg == "Esse e-mail não parece válido. Confira se está completo."


def test_string_too_short_includes_the_minimum():
    errors = _errors(email="a@b.com", password="123", age=1)
    msg = translate_pydantic_error(next(e for e in errors if e["loc"] == ("password",)))
    assert msg == "Senha precisa de pelo menos 8 caracteres."


def test_int_parsing_in_portuguese():
    # "age" não está no dicionário de rótulos do app (nenhum schema real usa
    # esse nome) — cai no fallback genérico, que já é o comportamento certo
    # pra um campo desconhecido: mostra o nome, só sem tradução perfeita.
    errors = _errors(email="a@b.com", password="12345678", age="not-a-number")
    msg = translate_pydantic_error(next(e for e in errors if e["loc"] == ("age",)))
    assert msg == "Age deve ser um número."


def test_unknown_field_falls_back_to_capitalized_snake_case():
    error = {"loc": ("some_custom_field",), "type": "greater_than", "msg": "...", "ctx": {"gt": 0}}
    assert translate_pydantic_error(error) == "Some custom field deve ser maior que 0."


def test_translate_validation_errors_uses_only_the_first_error():
    errors = _errors()  # três campos faltando de uma vez
    assert len(errors) >= 2
    message = translate_validation_errors(errors)
    # Uma frase só — o front mostra uma linha, não uma lista.
    assert message.count(".") == 1


def test_translate_validation_errors_handles_empty_list():
    assert translate_validation_errors([]) == "Dados inválidos."


def test_error_pointing_at_a_list_index_names_the_list():
    # loc = ("body", "tags", 2): o índice não diz nada a quem lê.
    error = {"loc": ("body", "tags", 2), "type": "string_type", "msg": "..."}
    assert translate_pydantic_error(error) == "Tags deve ser texto."


def test_limits_say_whether_the_number_itself_is_allowed():
    at_least = {"loc": ("quantity",), "type": "greater_than_equal", "msg": "...", "ctx": {"ge": 1}}
    assert translate_pydantic_error(at_least) == "Quantidade deve ser no mínimo 1."


def test_unknown_error_still_points_at_the_field():
    assert translate_pydantic_error({"loc": ("amount",), "type": "enum", "msg": "..."}) == "Confira o campo Valor."
