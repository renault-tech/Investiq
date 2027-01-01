"""Desdobramento e bonificação.

As ações novas entram sem dinheiro sair. Os preços históricos dos provedores já
vêm ajustados: depois de um desdobramento de 1 para 2, o fechamento de um ano
atrás aparece pela metade. A conta só fecha se as compras anteriores também
forem lidas na quantidade de hoje, então o evento vira um fator aplicado ao que
veio antes, e o resto do sistema só precisa conhecer compra e venda.
"""
from dataclasses import dataclass, replace
from datetime import datetime
from decimal import Decimal
from typing import Iterable

from src.portfolio.calculations import calculate_transaction_total

_ZERO = Decimal("0")


@dataclass(frozen=True)
class Trade:
    transaction_type: str  # buy | sell | cost (custo declarado de uma bonificação)
    quantity: Decimal
    unit_price: Decimal
    fees: Decimal
    fx_rate: Decimal
    total_amount: Decimal
    transaction_date: datetime


def chronological(transactions: Iterable) -> list:
    """No mesmo dia, a compra vem antes da venda."""
    return sorted(transactions, key=lambda t: (t.transaction_date, t.transaction_type == "sell"))


def adjusted_trades(transactions: Iterable) -> list[Trade]:
    trades: list[Trade] = []
    held = _ZERO
    for t in chronological(transactions):
        kind = t.transaction_type
        if kind in ("buy", "sell"):
            held += t.quantity if kind == "buy" else -t.quantity
            total = getattr(t, "total_amount", None)
            if total is None:
                total = calculate_transaction_total(kind, t.quantity, t.unit_price, t.fees, t.fx_rate)
            trades.append(Trade(kind, t.quantity, t.unit_price, t.fees, t.fx_rate, total, t.transaction_date))
        elif kind in ("split", "bonus") and held > _ZERO:
            factor = (held + t.quantity) / held
            trades = [replace(x, quantity=x.quantity * factor, unit_price=x.unit_price / factor) for x in trades]
            held += t.quantity
            if kind == "bonus" and t.unit_price > _ZERO:
                trades.append(Trade("cost", _ZERO, _ZERO, _ZERO, t.fx_rate, t.total_amount, t.transaction_date))
    return trades
