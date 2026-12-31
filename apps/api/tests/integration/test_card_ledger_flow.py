"""Integration: compra no cartão → fatura → pagamento → saldo da conta."""
from datetime import date, timedelta
from decimal import Decimal

import pytest

from src.shared import clock
from src.cards import billing

from .conftest import register_and_login

CLOSING, DUE = 3, 10
CYCLE = billing.cycle_for(CLOSING, DUE)


def _today() -> date:
    return clock.now().date()


def _open_month() -> date:
    return billing.current_invoice_month(_today(), CYCLE)


def _iso(day: date) -> str:
    return f"{day.isoformat()}T12:00:00+00:00"


async def _setup(client, *, limit=5000, **card_extra):
    headers = (await register_and_login(client))["headers"]
    account = (await client.post("/finance/accounts", headers=headers, json={
        "name": "Corrente", "opening_balance": 3000})).json()
    card = (await client.post("/cards", headers=headers, json={
        "name": "Roxinho", "brand": "mastercard", "credit_limit": limit,
        "closing_day": CLOSING, "due_day": DUE, **card_extra})).json()
    return headers, account, card


async def _buy(client, headers, card, amount, *, day=None, **extra):
    res = await client.post("/finance/transactions", headers=headers, json={
        "transaction_type": "expense", "amount": amount, "description": "Compra",
        "credit_card_id": card["id"], "transaction_date": _iso(day or _today()), **extra})
    assert res.status_code == 201, res.text
    return res.json()


async def _overview(client, headers):
    res = await client.get("/cards/overview", headers=headers)
    assert res.status_code == 200, res.text
    return res.json()[0]


async def _balance(client, headers) -> Decimal:
    return Decimal((await client.get("/finance/accounts", headers=headers)).json()[0]["balance"])


@pytest.mark.asyncio
async def test_purchase_lands_in_the_open_invoice_and_does_not_touch_the_account(client):
    headers, _, card = await _setup(client)
    txn = await _buy(client, headers, card, 250)

    assert txn["credit_card_name"] == "Roxinho"
    assert txn["is_paid"] is False
    assert txn["invoice_month"] == _open_month().isoformat()
    assert txn["due_date"][:10] == billing.due_date(_open_month(), CYCLE).isoformat()

    overview = await _overview(client, headers)
    assert overview["open_invoice"]["total"] == "250.00000000"
    assert overview["open_invoice"]["status"] == "open"
    assert Decimal(overview["limit_used"]) == 250
    assert Decimal(overview["limit_available"]) == 4750
    assert await _balance(client, headers) == 3000


@pytest.mark.asyncio
async def test_installments_spread_over_the_next_invoices_and_hold_the_limit(client):
    headers, _, card = await _setup(client)
    await _buy(client, headers, card, 1000, installments=3)

    overview = await _overview(client, headers)
    upcoming = [Decimal(i["total"]) for i in overview["upcoming"][:4]]
    assert sum(upcoming) == 1000 and upcoming[3] == 0
    assert all(abs(v - Decimal("333.33")) <= Decimal("0.01") for v in upcoming[:3])
    # O banco reserva o valor inteiro da compra, não só a parcela do mês.
    assert Decimal(overview["limit_used"]) == 1000

    second = billing.add_months(_open_month(), 1)
    bill = (await client.get(f"/cards/{card['id']}/bills/{second:%Y-%m}", headers=headers)).json()
    entry = bill["entries"][0]
    assert (entry["installment_no"], entry["installment_total"]) == (2, 3)
    assert entry["transaction_date"][:10] == _today().isoformat()  # a compra foi hoje


@pytest.mark.asyncio
async def test_subscription_shows_in_future_invoices_without_holding_the_limit(client):
    headers, _, card = await _setup(client)
    await _buy(client, headers, card, 55, recurrence_rule="FREQ=MONTHLY")

    overview = await _overview(client, headers)
    assert [Decimal(i["total"]) for i in overview["upcoming"][:3]] == [55, 55, 55]
    assert Decimal(overview["limit_used"]) == 55


@pytest.mark.asyncio
async def test_pay_partial_then_full_then_undo(client):
    headers, account, card = await _setup(client)
    await _buy(client, headers, card, 400)
    month = f"{_open_month():%Y-%m}"
    url = f"/cards/{card['id']}/bills/{month}"

    partial = await client.post(f"{url}/pay", headers=headers,
                                json={"account_id": account["id"], "amount": 150})
    assert partial.status_code == 200, partial.text
    assert Decimal(partial.json()["remaining"]) == 250
    assert await _balance(client, headers) == 2850

    too_much = await client.post(f"{url}/pay", headers=headers,
                                 json={"account_id": account["id"], "amount": 999})
    assert too_much.status_code == 422

    full = (await client.post(f"{url}/pay", headers=headers, json={"account_id": account["id"]})).json()
    assert Decimal(full["remaining"]) == 0
    assert all(e["is_paid"] for e in full["entries"])
    assert len(full["payments"]) == 2
    assert await _balance(client, headers) == 2600

    # Pagar a fatura não é uma segunda despesa.
    summary = (await client.get(f"/finance/summary?month={month}", headers=headers)).json()
    assert Decimal(summary["expense"]) == 400

    # A próxima fatura já sugere a mesma conta.
    assert (await client.get("/cards", headers=headers)).json()[0]["payment_account_id"] == account["id"]

    again = await client.post(f"{url}/pay", headers=headers, json={"account_id": account["id"]})
    assert again.status_code == 422

    last = max(full["payments"], key=lambda p: Decimal(p["amount"]))
    undone = (await client.delete(f"/cards/payments/{last['id']}", headers=headers)).json()
    assert Decimal(undone["remaining"]) == 250
    assert not any(e["is_paid"] for e in undone["entries"])
    assert await _balance(client, headers) == 2850


@pytest.mark.asyncio
async def test_paying_an_invoice_with_a_subscription_keeps_it_settled(client):
    """A assinatura é uma projeção até a fatura ser paga; quitar precisa
    transformá-la em linha, senão a fatura reabriria sozinha."""
    headers, account, card = await _setup(client)
    start = _today() - timedelta(days=62)
    await _buy(client, headers, card, 30, day=start, recurrence_rule="FREQ=MONTHLY")
    month = f"{_open_month():%Y-%m}"
    before = (await client.get(f"/cards/{card['id']}/bills/{month}", headers=headers)).json()
    if not before["entries"]:
        pytest.skip("neste dia do mês a ocorrência cai na fatura seguinte")
    paid = (await client.post(f"/cards/{card['id']}/bills/{month}/pay", headers=headers,
                              json={"account_id": account["id"]})).json()
    assert Decimal(paid["remaining"]) == 0
    assert all(e["is_paid"] and not e["is_virtual"] for e in paid["entries"])


@pytest.mark.asyncio
async def test_refund_reduces_the_invoice(client):
    headers, _, card = await _setup(client)
    await _buy(client, headers, card, 300)
    await _buy(client, headers, card, 100, transaction_type="income", description="Estorno")
    assert Decimal((await _overview(client, headers))["open_invoice"]["total"]) == 200


@pytest.mark.asyncio
async def test_moving_a_purchase_between_invoice_card_and_account(client):
    headers, account, card = await _setup(client)
    txn = await _buy(client, headers, card, 80)
    following = billing.add_months(_open_month(), 1)

    moved = (await client.patch(f"/finance/transactions/{txn['id']}", headers=headers,
                                json={"invoice_month": following.isoformat()})).json()
    assert moved["invoice_month"] == following.isoformat()
    assert moved["due_date"][:10] == billing.due_date(following, CYCLE).isoformat()

    to_account = (await client.patch(f"/finance/transactions/{txn['id']}", headers=headers,
                                     json={"bank_account_id": account["id"]})).json()
    assert to_account["credit_card_id"] is None
    assert to_account["invoice_month"] is None
    assert to_account["is_paid"] is True

    back = (await client.patch(f"/finance/transactions/{txn['id']}", headers=headers,
                               json={"credit_card_id": card["id"]})).json()
    assert back["bank_account_id"] is None
    assert back["invoice_month"] == _open_month().isoformat()


@pytest.mark.asyncio
async def test_card_purchase_rejects_account_transfer_and_individual_payment(client):
    headers, account, card = await _setup(client)
    both = await client.post("/finance/transactions", headers=headers, json={
        "transaction_type": "expense", "amount": 10, "credit_card_id": card["id"],
        "bank_account_id": account["id"], "transaction_date": _iso(_today())})
    assert both.status_code == 422
    txn = await _buy(client, headers, card, 10)
    assert (await client.post(f"/finance/transactions/{txn['id']}/pay", headers=headers)).status_code == 422


@pytest.mark.asyncio
async def test_another_user_cannot_reach_the_card(client):
    headers, account, card = await _setup(client)
    await _buy(client, headers, card, 50)
    month = f"{_open_month():%Y-%m}"
    intruder = (await register_and_login(client))["headers"]

    assert (await client.get(f"/cards/{card['id']}/bills/{month}", headers=intruder)).status_code == 404
    assert (await client.post(f"/cards/{card['id']}/bills/{month}/pay", headers=intruder, json={})).status_code == 404
    assert (await client.get(f"/cards/{card['id']}/preview?purchase_date=2027-01-02",
                             headers=intruder)).status_code in (403, 404)
    assert (await client.post("/finance/transactions", headers=intruder, json={
        "transaction_type": "expense", "amount": 1, "credit_card_id": card["id"],
        "transaction_date": _iso(_today())})).status_code == 404
    assert (await client.get("/cards/overview", headers=intruder)).json() == []
    # Nem apontar a própria fatura para a conta de outra pessoa.
    own = (await client.post("/cards", headers=intruder, json={"name": "Meu", "brand": "visa"})).json()
    assert (await client.patch(f"/cards/{own['id']}", headers=intruder,
                               json={"payment_account_id": account["id"]})).status_code == 404
    assert (await client.post(f"/finance/accounts/{account['id']}/adjust", headers=intruder,
                              json={"balance": 1})).status_code == 404
    assert (await client.get(f"/finance/accounts/{account['id']}/statement?month={month}",
                             headers=intruder)).status_code == 404


@pytest.mark.asyncio
async def test_changing_the_closing_day_reschedules_unpaid_purchases(client):
    headers, _, card = await _setup(client)
    txn = await _buy(client, headers, card, 70)
    await client.patch(f"/cards/{card['id']}", headers=headers, json={"due_day": 20})
    item = (await client.get(f"/finance/transactions?credit_card_id={card['id']}", headers=headers)).json()["items"][0]
    assert item["id"] == txn["id"]
    assert item["due_date"][8:10] == "20"


@pytest.mark.asyncio
async def test_action_center_lists_the_bill_not_each_purchase(client):
    """Compras de uma fatura vencida aparecem como UMA pendência."""
    headers = (await register_and_login(client))["headers"]
    today = _today()
    # Ciclo montado para que a fatura do mês vença hoje (dia de hoje, no máx. 28).
    due = min(today.day, 28)
    closing = (due - 8) % 28 + 1
    card = (await client.post("/cards", headers=headers, json={
        "name": "Azul", "brand": "visa", "closing_day": closing, "due_day": due})).json()
    cycle = billing.cycle_for(closing, due)
    month = today.replace(day=1)
    day = billing.closing_date(month, cycle) - timedelta(days=2)
    await _buy(client, headers, card, 60, day=day)
    await _buy(client, headers, card, 40, day=day)

    items = (await client.get("/actions", headers=headers)).json()["items"]
    bills = [i for i in items if i["id"].startswith("bill:")]
    assert len(bills) == 1
    assert Decimal(bills[0]["amount"]) == 100
    assert bills[0]["title"] == "Fatura Azul"
    assert not [i for i in items if i["id"].startswith("tx:")]


# ---------------------------------------------------------------------------
# Contas: saldo, extrato e ajuste
# ---------------------------------------------------------------------------

@pytest.mark.asyncio
async def test_unpaid_bill_does_not_leave_the_account_until_paid(client):
    headers, account, _ = await _setup(client)
    due = _today() + timedelta(days=3)
    txn = (await client.post("/finance/transactions", headers=headers, json={
        "transaction_type": "expense", "amount": 500, "bank_account_id": account["id"],
        "transaction_date": _iso(_today()), "due_date": _iso(due)})).json()
    assert await _balance(client, headers) == 3000
    await client.post(f"/finance/transactions/{txn['id']}/pay", headers=headers)
    assert await _balance(client, headers) == 2500


@pytest.mark.asyncio
async def test_monthly_income_of_closed_months_counts_in_the_balance(client):
    """Salário recorrente lançado há 3 meses: o saldo só enxergava o primeiro."""
    headers, account, _ = await _setup(client)
    first = billing.add_months(_today().replace(day=1), -3).replace(day=5)
    await client.post("/finance/transactions", headers=headers, json={
        "transaction_type": "income", "amount": 1000, "bank_account_id": account["id"],
        "transaction_date": _iso(first), "recurrence_rule": "FREQ=MONTHLY"})
    # 3 meses encerrados; o do mês corrente espera o "Receber".
    assert await _balance(client, headers) == 6000


@pytest.mark.asyncio
async def test_statement_running_balance_and_projection(client):
    headers, account, card = await _setup(client, payment_account_id=None)
    month = f"{_today():%Y-%m}"
    for kind, amount in (("income", 700), ("expense", 200)):
        await client.post("/finance/transactions", headers=headers, json={
            "transaction_type": kind, "amount": amount, "bank_account_id": account["id"],
            "transaction_date": clock.now().isoformat()})

    data = (await client.get(f"/finance/accounts/{account['id']}/statement?month={month}", headers=headers)).json()
    assert Decimal(data["opening_balance"]) == 3000
    assert Decimal(data["closing_balance"]) == 3500
    assert Decimal(data["income"]) == 700 and Decimal(data["expense"]) == 200
    assert {Decimal(e["effect"]) for e in data["entries"]} == {Decimal(700), Decimal(-200)}
    assert Decimal(data["entries"][0]["balance_after"]) == 3500  # mais recente primeiro
    assert Decimal(data["account"]["balance"]) == Decimal(data["closing_balance"])
    assert len(data["history"]) == 6 and Decimal(data["history"][-1]["balance"]) == 3500


@pytest.mark.asyncio
async def test_adjust_balance_is_neither_income_nor_expense(client):
    headers, account, _ = await _setup(client)
    month = f"{_today():%Y-%m}"
    adjusted = await client.post(f"/finance/accounts/{account['id']}/adjust", headers=headers,
                                 json={"balance": 2750.5})
    assert Decimal(adjusted.json()["balance"]) == Decimal("2750.5")
    up = await client.post(f"/finance/accounts/{account['id']}/adjust", headers=headers, json={"balance": 4000})
    assert Decimal(up.json()["balance"]) == 4000
    summary = (await client.get(f"/finance/summary?month={month}", headers=headers)).json()
    assert Decimal(summary["income"]) == 0 and Decimal(summary["expense"]) == 0


# ---------------------------------------------------------------------------
# Séries: encerrar, pular um mês, "este e os próximos"
# ---------------------------------------------------------------------------

async def _rent(client, headers, account, amount=1000):
    first = billing.add_months(_today().replace(day=1), -2).replace(day=8)
    txn = (await client.post("/finance/transactions", headers=headers, json={
        "transaction_type": "expense", "amount": amount, "description": "Aluguel",
        "bank_account_id": account["id"], "transaction_date": _iso(first),
        "recurrence_rule": "FREQ=MONTHLY"})).json()
    return txn, first


async def _months(client, headers, first):
    end = billing.add_months(_today().replace(day=1), 4)
    res = await client.get("/finance/transactions", headers=headers, params={
        "date_from": _iso(first - timedelta(days=5)), "date_to": _iso(end), "per_page": 200})
    return {i["due_date"][:7]: Decimal(i["amount"]) for i in res.json()["items"]}


@pytest.mark.asyncio
async def test_cancelling_a_series_keeps_the_past(client):
    headers, account, _ = await _setup(client)
    txn, first = await _rent(client, headers, account)
    stop = billing.add_months(first.replace(day=1), 3).replace(day=8)
    res = await client.delete(f"/finance/transactions/{txn['id']}:{stop.isoformat()}?scope=future", headers=headers)
    assert res.status_code == 204, res.text
    months = await _months(client, headers, first)
    assert len(months) == 3
    assert f"{stop:%Y-%m}" not in months


@pytest.mark.asyncio
async def test_skipping_one_month_does_not_come_back(client):
    headers, account, _ = await _setup(client)
    txn, first = await _rent(client, headers, account)
    skip = billing.add_months(first.replace(day=1), 1).replace(day=8)
    await client.delete(f"/finance/transactions/{txn['id']}:{skip.isoformat()}", headers=headers)
    months = await _months(client, headers, first)
    assert f"{skip:%Y-%m}" not in months
    assert f"{billing.add_months(skip.replace(day=1), 1):%Y-%m}" in months


@pytest.mark.asyncio
async def test_undo_delete_brings_back_rows_and_skipped_months(client):
    headers, account, _ = await _setup(client)
    txn, first = await _rent(client, headers, account)
    skip = billing.add_months(first.replace(day=1), 1).replace(day=8)
    occurrence = f"{txn['id']}:{skip.isoformat()}"
    before = await _months(client, headers, first)

    for txn_id in (occurrence, txn["id"]):
        assert (await client.delete(f"/finance/transactions/{txn_id}", headers=headers)).status_code == 204
        assert await _months(client, headers, first) != before
        res = await client.post(f"/finance/transactions/{txn_id}/restore", headers=headers)
        assert res.status_code == 204, res.text
        assert await _months(client, headers, first) == before

    # Nada a desfazer: o lançamento existe.
    assert (await client.post(f"/finance/transactions/{txn['id']}/restore", headers=headers)).status_code == 404


@pytest.mark.asyncio
async def test_rent_increase_from_a_month_on(client):
    headers, account, _ = await _setup(client)
    txn, first = await _rent(client, headers, account)
    since = billing.add_months(first.replace(day=1), 3).replace(day=8)
    res = await client.patch(f"/finance/transactions/{txn['id']}:{since.isoformat()}?scope=future",
                             headers=headers, json={"amount": 1200})
    assert res.status_code == 200, res.text
    months = await _months(client, headers, first)
    values = [months[k] for k in sorted(months)]
    assert values[:3] == [1000, 1000, 1000]
    assert values[3:] and all(v == 1200 for v in values[3:])


@pytest.mark.asyncio
async def test_malformed_transaction_id_is_404(client):
    headers, _, _ = await _setup(client)
    for bad in ("abc", "abc:2027-01-01", "00000000-0000-0000-0000-000000000000:xx"):
        assert (await client.delete(f"/finance/transactions/{bad}", headers=headers)).status_code == 404


@pytest.mark.asyncio
async def test_search_matches_value_category_and_literal_wildcards(client):
    headers, account, _ = await _setup(client)
    categories = (await client.get("/finance/categories", headers=headers)).json()
    health = next(c for c in categories if c["name"] == "Saúde")
    now = clock.now().isoformat()
    for description, amount, category in (("Farmácia", 50.9, health["id"]), ("100% algodão", 80, None)):
        await client.post("/finance/transactions", headers=headers, json={
            "transaction_type": "expense", "amount": amount, "description": description,
            "category_id": category, "bank_account_id": account["id"], "transaction_date": now})

    async def search(term):
        res = await client.get("/finance/transactions", headers=headers, params={"search": term})
        return [i["description"] for i in res.json()["items"]]

    assert await search("50,90") == ["Farmácia"]
    assert await search("saúde") == ["Farmácia"]
    assert await search("%") == ["100% algodão"]


@pytest.mark.asyncio
async def test_paid_flag_is_explicit_when_informed(client):
    headers, account, card = await _setup(client)
    today = clock.now()
    base = {"transaction_type": "expense", "amount": 40, "bank_account_id": account["id"]}
    late = (await client.post("/finance/transactions", headers=headers, json={
        **base, "transaction_date": (today - timedelta(days=3)).isoformat(), "is_paid": False})).json()
    early = (await client.post("/finance/transactions", headers=headers, json={
        **base, "transaction_date": (today + timedelta(days=3)).isoformat(), "is_paid": True})).json()
    assert (late["is_paid"], early["is_paid"]) == (False, True)

    res = await client.patch(f"/finance/transactions/{late['id']}", headers=headers, json={"is_paid": True})
    assert res.json()["is_paid"] and res.json()["paid_at"]

    # No cartão quem quita é a fatura: a marcação não vale.
    bought = (await client.post("/finance/transactions", headers=headers, json={
        "transaction_type": "expense", "amount": 40, "credit_card_id": card["id"],
        "transaction_date": today.isoformat(), "is_paid": True})).json()
    assert bought["is_paid"] is False


@pytest.mark.asyncio
async def test_plain_dates_filter_whole_days_and_unpaid_come_in_order(client):
    headers, account, _ = await _setup(client)
    today = _today()
    for offset, paid in ((-1, False), (0, False), (0, True), (2, False)):
        res = await client.post("/finance/transactions", headers=headers, json={
            "transaction_type": "expense", "amount": 10 + offset, "bank_account_id": account["id"],
            "transaction_date": f"{today + timedelta(days=offset)}T21:30:00+00:00", "is_paid": paid})
        assert res.status_code == 201, res.text

    async def listed(**params):
        res = await client.get("/finance/transactions", headers=headers, params=params)
        assert res.status_code == 200, res.text
        return res.json()

    # "Até hoje" inclui o que foi lançado às 21h30 de hoje.
    assert (await listed(date_to=str(today)))["total"] == 3
    unpaid = await listed(paid=False, order="asc", date_from=str(today - timedelta(days=5)), date_to=str(today + timedelta(days=5)))
    dates = [i["due_date"][:10] for i in unpaid["items"]]
    assert len(dates) == 3 and dates == sorted(dates)


@pytest.mark.asyncio
async def test_budget_group_starts_classified_and_can_change(client):
    headers, *_ = await _setup(client)
    categories = {c["name"]: c for c in (await client.get("/finance/categories", headers=headers)).json()}
    assert categories["Moradia"]["budget_group"] == "needs"
    assert categories["Lazer"]["budget_group"] == "wants"

    url = f"/finance/categories/{categories['Lazer']['id']}"
    moved = await client.patch(url, headers=headers, json={"budget_group": "savings"})
    assert moved.status_code == 200, moved.text
    assert moved.json()["budget_group"] == "savings"
    assert (await client.patch(url, headers=headers, json={"budget_group": "outra"})).status_code == 422


@pytest.mark.asyncio
async def test_activity_list_shows_purchases_on_the_day_they_happened(client):
    """A compra de hoje no cartão aparece hoje, não quando a fatura vence; das
    parcelas, só as que já caíram num mês que começou."""
    headers, account, card = await _setup(client)
    today = _today()
    await _buy(client, headers, card, 90, description="Farmácia")
    await _buy(client, headers, card, 600, day=today - timedelta(days=40), installments=6, description="Geladeira")
    await _buy(client, headers, card, 30, day=today - timedelta(days=70), recurrence_rule="FREQ=MONTHLY", description="Streaming")
    await client.post("/finance/transactions", headers=headers, json={
        "transaction_type": "expense", "amount": 12, "description": "Café",
        "bank_account_id": account["id"], "transaction_date": _iso(today - timedelta(days=3))})

    async def listed(**params):
        res = await client.get("/finance/transactions", headers=headers, params={
            "date_to": f"{today.isoformat()}T23:59:59Z", **params})
        assert res.status_code == 200, res.text
        return res.json()

    seen = await listed(by="day")
    names = [i["description"] for i in seen["items"]]
    assert names[0] == "Farmácia"
    assert names.count("Geladeira") == 2   # a da compra e a de um mês depois
    assert names.count("Streaming") == 3
    days = [i["day"][:10] for i in seen["items"]]
    assert days == sorted(days, reverse=True) and days[0] == today.isoformat()
    assert Decimal(seen["expense_total"]) == 90 + 200 + 90 + 12

    # Página a página, a mesma ordem, sem repetir nem pular.
    paged = [i["id"] for n in (1, 2, 3, 4) for i in (await listed(by="day", per_page=2, page=n))["items"]]
    assert paged == [i["id"] for i in seen["items"]]

    # O padrão continua sendo o vencimento, que é como o mês é somado.
    assert "Farmácia" not in [i["description"] for i in (await listed())["items"]]

    csv = await client.get("/finance/transactions/export", headers=headers, params={
        "date_to": f"{today.isoformat()}T23:59:59Z", "by": "day"})
    assert "Farmácia" in csv.text
