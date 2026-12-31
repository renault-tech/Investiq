"""Regras que mudam o número da carteira: desdobramento, renda fixa em reais,
lançamento com data antiga e o que cada pessoa vê dos próprios ativos."""
from decimal import Decimal

import pytest

from .conftest import register_and_login


async def _portfolio(client):
    headers = (await register_and_login(client))["headers"]
    portfolio = (await client.post("/portfolios/", json={"name": "P", "currency": "BRL"}, headers=headers)).json()
    return headers, portfolio["id"]


async def _add(client, headers, portfolio_id, **body):
    res = await client.post(f"/portfolios/{portfolio_id}/positions", json=body, headers=headers)
    assert res.status_code == 201, res.text
    return res.json()


async def _trade(client, headers, position, kind, qty, price, day, **extra):
    return await client.post("/portfolios/transactions", headers=headers, json={
        "position_id": position["id"], "transaction_type": kind, "quantity": qty, "unit_price": price,
        "fees": 0, "transaction_date": day, **extra})


async def _position(client, headers, portfolio_id):
    return (await client.get(f"/portfolios/{portfolio_id}/summary", headers=headers)).json()["positions"][0]


@pytest.mark.asyncio
async def test_split_and_bonus_change_quantity_and_average_cost(client):
    headers, pid = await _portfolio(client)
    stock = await _add(client, headers, pid, ticker="ZZZZ3", asset_type="stock_br")
    await _trade(client, headers, stock, "buy", 100, 30, "2026-01-05")
    assert (await _trade(client, headers, stock, "split", 200, 0, "2026-02-05")).status_code == 201

    position = await _position(client, headers, pid)
    assert Decimal(position["quantity"]) == 300
    assert Decimal(position["avg_cost"]) == 10
    assert Decimal(position["cost_basis_brl"]) == 3000

    # 10% de bonificação a R$ 5 por ação: 30 ações novas, R$ 150 de custo.
    await _trade(client, headers, stock, "bonus", 30, 5, "2026-03-05")
    position = await _position(client, headers, pid)
    assert Decimal(position["quantity"]) == 330
    assert round(Decimal(position["avg_cost"]), 4) == round(Decimal(3150) / 330, 4)

    # Vender tudo depois do evento é possível, e só então a posição zera.
    assert (await _trade(client, headers, stock, "sell", 331, 12, "2026-04-05")).status_code == 422
    assert (await _trade(client, headers, stock, "sell", 330, 12, "2026-04-05")).status_code == 201
    assert Decimal((await _position(client, headers, pid))["quantity"]) == 0


@pytest.mark.asyncio
async def test_price_is_required_when_money_moves(client):
    headers, pid = await _portfolio(client)
    stock = await _add(client, headers, pid, ticker="ZZZZ3")
    assert (await _trade(client, headers, stock, "buy", 1, 0, "2026-01-05")).status_code == 422


@pytest.mark.asyncio
async def test_backdated_buy_enters_the_average_before_a_later_sale(client):
    headers, pid = await _portfolio(client)
    stock = await _add(client, headers, pid, ticker="ZZZZ3")
    await _trade(client, headers, stock, "buy", 10, 10, "2026-01-05")
    await _trade(client, headers, stock, "sell", 5, 40, "2026-03-05")
    await _trade(client, headers, stock, "buy", 10, 20, "2026-02-05")
    position = await _position(client, headers, pid)
    assert Decimal(position["quantity"]) == 15
    assert Decimal(position["avg_cost"]) == 15


@pytest.mark.asyncio
async def test_fixed_income_is_in_reais_and_counts_in_history(client):
    headers, pid = await _portfolio(client)
    bond = await _add(client, headers, pid, ticker="CX-CDB", asset_type="fixed_income_br", name="CDB Banco X (110% do CDI)")
    await _trade(client, headers, bond, "buy", 10000, 1, "2026-01-05")
    position = await _position(client, headers, pid)
    assert position["currency"] == "BRL"
    assert position["asset_name"] == "CDB Banco X (110% do CDI)"
    assert Decimal(position["market_value_brl"]) == 10000
    assert Decimal(position["pnl_absolute"]) == 0

    history = (await client.get(f"/portfolios/{pid}/performance", params={"period": "max"}, headers=headers)).json()
    assert history and all(Decimal(p["total_value"]) == 10000 for p in history)


@pytest.mark.asyncio
async def test_names_and_classes_do_not_cross_users(client):
    ana, ana_pid = await _portfolio(client)
    bia, bia_pid = await _portfolio(client)
    await _add(client, ana, ana_pid, ticker="CX-RESERVA", asset_type="cash", name="Reserva")
    await _add(client, bia, bia_pid, ticker="CX-RESERVA", asset_type="cash", name="Reserva")
    a, b = await _position(client, ana, ana_pid), await _position(client, bia, bia_pid)
    assert a["ticker"] != b["ticker"]

    _, second = ana, (await client.post("/portfolios/", json={"name": "2", "currency": "BRL"}, headers=ana)).json()["id"]
    third = (await client.post("/portfolios/", json={"name": "3", "currency": "BRL"}, headers=bia)).json()["id"]
    mine = await _add(client, ana, second, ticker="ZZZZ11", asset_type="fii")
    await _add(client, bia, third, ticker="ZZZZ11", asset_type="fii")
    res = await client.patch(f"/portfolios/positions/{mine['id']}", json={"asset_type": "etf"}, headers=ana)
    assert res.status_code == 200, res.text
    assert (await _position(client, ana, second))["asset_type"] == "etf"
    assert (await _position(client, bia, third))["asset_type"] == "fii"
