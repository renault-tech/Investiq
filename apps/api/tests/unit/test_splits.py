from datetime import datetime
from decimal import Decimal
from types import SimpleNamespace

from src.portfolio.splits import adjusted_trades


def _t(kind, qty, price, day):
    q, p = Decimal(qty), Decimal(price)
    return SimpleNamespace(transaction_type=kind, quantity=q, unit_price=p, fees=Decimal(0), fx_rate=Decimal(1),
                           total_amount=q * p, transaction_date=datetime(2026, 1, day))


def test_split_rescales_only_what_came_before():
    buy, later = adjusted_trades([_t("buy", 10, 40, 1), _t("split", 10, 0, 2), _t("buy", 5, 20, 3)])
    assert (buy.quantity, buy.unit_price, buy.total_amount) == (20, 20, 400)
    assert (later.quantity, later.unit_price) == (5, 20)


def test_split_without_holding_is_ignored():
    assert adjusted_trades([_t("split", 10, 0, 1)]) == []


def test_same_day_sale_comes_after_the_buy():
    assert [t.transaction_type for t in adjusted_trades([_t("sell", 5, 9, 1), _t("buy", 5, 9, 1)])] == ["buy", "sell"]
