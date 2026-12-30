"""Ciclo de fatura: as regras que decidem em que mês uma compra pesa."""
from datetime import date

import pytest

from src.cards import billing


def _month(purchase: date, closing, due) -> date:
    return billing.invoice_month_for(purchase, billing.cycle_for(closing, due))


@pytest.mark.parametrize("purchase,closing,due,expected", [
    # Fecha 3, vence 10: mesmo mês.
    (date(2027, 1, 2), 3, 10, date(2027, 1, 1)),
    (date(2027, 1, 3), 3, 10, date(2027, 2, 1)),    # no dia do fechamento já é a próxima
    (date(2027, 1, 20), 3, 10, date(2027, 2, 1)),
    # Fecha 25, vence 2: o vencimento é no mês seguinte ao fechamento.
    (date(2027, 1, 24), 25, 2, date(2027, 2, 1)),
    (date(2027, 1, 25), 25, 2, date(2027, 3, 1)),
    # Virada de ano.
    (date(2026, 12, 28), 25, 2, date(2027, 2, 1)),
    (date(2026, 12, 5), 3, 10, date(2027, 1, 1)),
    # Dia 31 em fevereiro vira o último dia do mês.
    (date(2027, 2, 27), 31, 7, date(2027, 3, 1)),
    (date(2027, 2, 28), 31, 7, date(2027, 4, 1)),
])
def test_invoice_month(purchase, closing, due, expected):
    assert _month(purchase, closing, due) == expected


def test_due_and_closing_dates_are_clamped_to_short_months():
    cycle = billing.cycle_for(24, 31)
    assert billing.due_date(date(2027, 2, 1), cycle) == date(2027, 2, 28)
    assert billing.closing_date(date(2027, 2, 1), cycle) == date(2027, 2, 24)
    crossing = billing.cycle_for(25, 2)
    assert billing.closing_date(date(2027, 1, 1), crossing) == date(2026, 12, 25)


@pytest.mark.parametrize("closing,due", [(None, None), (None, 5), (20, None), (28, None), (None, 1)])
def test_missing_days_get_a_seven_day_gap(closing, due):
    cycle = billing.cycle_for(closing, due)
    assert 1 <= cycle.closing_day <= 28
    assert 1 <= cycle.due_day <= 28
    assert cycle.closing_day != cycle.due_day


def test_status_walks_from_future_to_paid():
    cycle = billing.cycle_for(3, 10)
    month = date(2027, 2, 1)

    def status(today, **kw):
        return billing.invoice_status(month, cycle, today, **{
            "remaining": True, "partially_paid": False, "empty": False, **kw})

    assert status(date(2026, 12, 20)) == "future"
    assert status(date(2027, 1, 20)) == "open"
    assert status(date(2027, 2, 5)) == "closed"
    assert status(date(2027, 2, 5), partially_paid=True) == "partial"
    assert status(date(2027, 2, 10)) == "closed"       # no dia ainda não venceu
    assert status(date(2027, 2, 11)) == "overdue"
    assert status(date(2027, 2, 11), remaining=False) == "paid"
    assert status(date(2027, 2, 5), empty=True) == "empty"
