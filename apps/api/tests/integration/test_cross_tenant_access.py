"""Isolamento entre usuários, rota por rota.

Percorre TODA rota da API que recebe um id no caminho: o usuário A cria os
recursos, o usuário B tenta ler/alterar/apagar cada um pelo id. Nenhuma
chamada pode dar certo (2xx) nem estourar (5xx). A lista de rotas vem do
próprio OpenAPI — uma rota nova com id entra no teste sozinha, e se ela usar
um parâmetro que este teste não sabe preencher, o teste falha pedindo para
ser atualizado (em vez de deixar a rota passar sem cobertura).
"""
import re
from datetime import datetime, timezone

import pytest

from .conftest import register_and_login


class _FakeLLMProvider:
    name = "fake"
    default_model = "fake-1"

    async def complete(self, **kwargs):
        return (
            '{"items":[{"description":"MERCADO","amount":10.0,"date":"2026-06-10",'
            '"installment_no":null,"installment_total":null,"suggested_category":"Alimentação"}],'
            '"total":10.0,"due_date":"2026-07-10"}'
        )


# Query obrigatória: sem ela a rota responde 422 antes de checar o dono.
_QUERIES = {
    "/cards/{card_id}/preview": {"purchase_date": "2027-01-05"},
    "/finance/accounts/{account_id}/statement": {"month": "2027-01"},
}

# Rotas cujo "id" não é de um recurso de usuário.
_PUBLIC_PARAMS = {"ticker"}
# Corpos válidos para as escritas: sem eles a rota responderia 422 antes de
# chegar na checagem de dono, e o teste não provaria nada.
_BODIES = {
    ("POST", "/cards/{card_id}/bills/{month}/pay"): {},
    ("POST", "/finance/accounts/{account_id}/adjust"): {"balance": 1},
    ("PATCH", "/alerts/{alert_id}"): {"is_active": False},
    ("PATCH", "/cards/{card_id}"): {"name": "x"},
    ("PATCH", "/cards/invoices/{invoice_id}/items/{item_id}"): {"is_ignored": True},
    ("PATCH", "/finance/accounts/{account_id}"): {"name": "x"},
    ("PATCH", "/finance/categories/{category_id}"): {"name": "x"},
    ("PUT", "/finance/goals/{goal_id}"): {"name": "x", "target_amount": 10},
    ("POST", "/finance/goals/{goal_id}/contributions"): {"amount": 10},
    ("PATCH", "/finance/import/rows/{row_id}"): {"is_selected": False},
    ("PATCH", "/finance/transactions/{txn_id}"): {"description": "x"},
    ("PATCH", "/notifications/{notification_id}"): {"is_read": True},
    ("PATCH", "/portfolios/positions/{position_id}"): {"broker": "x"},
    ("PATCH", "/portfolios/transactions/{transaction_id}"): {"notes": "x"},
    ("PUT", "/portfolios/{portfolio_id}"): {"name": "x"},
    ("POST", "/portfolios/{portfolio_id}/positions"): {"ticker": "ITUB4"},
    ("POST", "/analyses/{id}/messages"): {"content": "oi"},
}


async def _seed_owner(client, headers) -> dict[str, str]:
    async def post(path, body):
        res = await client.post(path, json=body, headers=headers)
        assert res.status_code in (200, 201), (path, res.text)
        return res.json()

    ids: dict[str, str] = {}
    ids["portfolio_id"] = (await post("/portfolios/", {"name": "P", "currency": "BRL"}))["id"]
    ids["position_id"] = (await post(f"/portfolios/{ids['portfolio_id']}/positions", {"ticker": "PETR4"}))["id"]
    ids["transaction_id"] = (await post("/portfolios/transactions", {
        "position_id": ids["position_id"], "transaction_type": "buy", "quantity": 1, "unit_price": 10,
        "fees": 0, "fx_rate": 1, "transaction_date": "2026-01-02T12:00:00Z",
    }))["id"]
    ids["account_id"] = (await post("/finance/accounts", {"name": "Conta", "account_type": "checking"}))["id"]
    ids["category_id"] = (await post("/finance/categories", {"name": "Cat A", "category_type": "expense"}))["id"]
    ids["txn_id"] = (await post("/finance/transactions", {
        "transaction_type": "expense", "amount": 10, "description": "x",
        "transaction_date": "2026-01-02T12:00:00Z", "category_id": ids["category_id"],
    }))["id"]
    ids["goal_id"] = (await post("/finance/goals", {"name": "Meta", "target_amount": 100}))["id"]
    ids["card_id"] = (await post("/cards", {"name": "Cartão"}))["id"]
    await post("/finance/transactions", {
        "transaction_type": "expense", "amount": 30, "description": "compra", "credit_card_id": ids["card_id"],
        "transaction_date": datetime.now(timezone.utc).isoformat(),
    })
    listing = (await client.get(f"/finance/transactions?credit_card_id={ids['card_id']}", headers=headers)).json()
    ids["month"] = listing["items"][0]["invoice_month"][:7]
    paid = await client.post(f"/cards/{ids['card_id']}/bills/{ids['month']}/pay", json={}, headers=headers)
    assert paid.status_code == 200, paid.text
    ids["payment_id"] = paid.json()["payments"][0]["id"]
    ids["alert_id"] = (await post("/alerts", {"ticker": "PETR4", "alert_type": "price_above", "threshold": 50}))["id"]
    ids["watch_item_id"] = (await post("/watchlist", {"ticker": "VALE3"}))["id"]

    upload = await client.post(
        f"/cards/{ids['card_id']}/invoices", data={"reference_month": "2026-06-01"},
        files={"file": ("f.csv", b"data;descricao;valor\n10/06;MERCADO;10.00\n", "text/csv")}, headers=headers,
    )
    assert upload.status_code == 201, upload.text
    ids["invoice_id"] = upload.json()["id"]
    detail = await client.get(f"/cards/invoices/{ids['invoice_id']}", headers=headers)
    ids["invoice_item_id"] = detail.json()["items"][0]["id"]

    batch = await client.post(
        "/finance/import",
        files={"file": ("e.csv", b"data,descricao,valor\n2026-01-05,PADARIA,-12.50\n", "text/csv")}, headers=headers,
    )
    assert batch.status_code == 201, batch.text
    ids["batch_id"] = batch.json()["id"]
    ids["row_id"] = batch.json()["rows"][0]["id"]

    sessions = await client.get("/auth/sessions", headers=headers)
    ids["session_id"] = sessions.json()[0]["id"]
    return ids


def _fill(path: str, ids: dict[str, str]) -> str | None:
    """Troca cada {param} pelo id do dono; None se algum parâmetro é desconhecido."""
    values = dict(ids)
    values["item_id"] = ids["invoice_item_id"] if "/invoices/" in path else ids["watch_item_id"]
    values["id"] = ids["portfolio_id"]  # /portfolios/{id}/analyses...
    out = path
    for name in re.findall(r"{(\w+)}", path):
        if name not in values:
            return None
        out = out.replace("{" + name + "}", values[name])
    return out


@pytest.mark.asyncio
async def test_no_route_lets_one_user_touch_another_users_resource(client, monkeypatch):
    monkeypatch.setattr("src.cards.router.get_llm_provider", lambda **kwargs: _FakeLLMProvider())
    from src.main import app

    owner = await register_and_login(client)
    intruder = await register_and_login(client)
    ids = await _seed_owner(client, owner["headers"])

    leaks: list[str] = []
    unknown: list[str] = []
    checked = 0
    for raw_path, operations in sorted(app.openapi()["paths"].items()):
        path = raw_path.removeprefix("/api/v1")
        params = set(re.findall(r"{(\w+)}", path))
        if not params or params <= _PUBLIC_PARAMS:
            continue
        # report_id/notification_id/analysis id: sem recurso do dono semeado
        # aqui (dependem de IA/arquivos) — um uuid inexistente responde 404 de
        # qualquer jeito e não provaria isolamento.
        if params & {"report_id", "notification_id"} or path.startswith("/analyses/"):
            continue
        url = _fill(path, ids)
        if url is None:
            unknown.append(path)
            continue
        for method in operations:
            method = method.upper()
            body = _BODIES.get((method, path))
            kwargs = {"headers": intruder["headers"], "params": _QUERIES.get(path)}
            if method in ("POST", "PUT", "PATCH"):
                kwargs["json"] = body if body is not None else {}
            res = await client.request(method, url, **kwargs)
            checked += 1
            ok_denied = (403, 404) if body is not None or method in ("GET", "DELETE") else (403, 404, 422)
            # Listas filtradas pelo próprio usuário respondem 200 vazio — não
            # é vazamento, desde que venham realmente vazias.
            if res.status_code == 200 and method == "GET" and res.json() in ([], {"raw_texts": []}):
                continue
            if res.status_code not in ok_denied:
                leaks.append(f"{method} {path} -> {res.status_code} {res.text[:120]}")

    assert not unknown, f"rota com parâmetro que o teste não sabe preencher: {unknown}"
    assert not leaks, "acesso entre usuários:\n" + "\n".join(leaks)
    assert checked > 40

    # E o dono continua com tudo no lugar (nenhum DELETE do intruso passou).
    still = await client.get(f"/portfolios/{ids['portfolio_id']}/summary", headers=owner["headers"])
    assert still.status_code == 200
    assert (await client.get(f"/cards/invoices/{ids['invoice_id']}", headers=owner["headers"])).status_code == 200


@pytest.mark.asyncio
async def test_ids_in_the_body_must_also_belong_to_the_caller(client, monkeypatch):
    """O id não vem só no caminho: categoria, conta e carteira chegam no corpo
    e viram chave estrangeira. Nenhum pode apontar para o recurso de outro."""
    monkeypatch.setattr("src.cards.router.get_llm_provider", lambda **kwargs: _FakeLLMProvider())
    owner = await register_and_login(client)
    intruder = await register_and_login(client)
    theirs = await _seed_owner(client, owner["headers"])
    h = intruder["headers"]

    txn = await client.post("/finance/transactions", headers=h, json={
        "transaction_type": "expense", "amount": 5, "description": "x",
        "transaction_date": "2026-01-02T12:00:00Z", "category_id": theirs["category_id"],
    })
    assert txn.status_code == 404, txn.text
    txn = await client.post("/finance/transactions", headers=h, json={
        "transaction_type": "expense", "amount": 5, "description": "x",
        "transaction_date": "2026-01-02T12:00:00Z", "bank_account_id": theirs["account_id"],
    })
    assert txn.status_code == 404, txn.text

    account = await client.post("/finance/accounts", headers=h, json={
        "name": "Minha", "account_type": "investment", "portfolio_id": theirs["portfolio_id"],
    })
    assert account.status_code == 404, account.text

    analysis = await client.post("/analyses", headers=h, json={
        "portfolio_id": theirs["portfolio_id"], "raw_text": "x",
        "sections": {k: "x" for k in ("context", "summary", "composition", "risks", "opportunities", "recommendations")},
    })
    assert analysis.status_code == 404, analysis.text

    buy = await client.post("/portfolios/transactions", headers=h, json={
        "position_id": theirs["position_id"], "transaction_type": "buy", "quantity": 1, "unit_price": 1,
        "fees": 0, "fx_rate": 1, "transaction_date": "2026-01-02T12:00:00Z",
    })
    assert buy.status_code == 404, buy.text

    # Item da própria fatura do intruso apontando para a categoria do dono.
    mine = await _seed_owner(client, h)
    item = await client.patch(
        f"/cards/invoices/{mine['invoice_id']}/items/{mine['invoice_item_id']}",
        headers=h, json={"category_id": theirs["category_id"]},
    )
    assert item.status_code == 404, item.text
