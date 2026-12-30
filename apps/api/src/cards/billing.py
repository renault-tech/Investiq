"""Ciclo de fatura: em qual fatura uma compra cai, quando fecha e quando vence.

Funções puras, sem banco. Convenção usada em todo o app: a fatura é
identificada pelo MÊS DE VENCIMENTO (dia 1), que é o mês em que o dinheiro
sai da conta. "Fatura de janeiro" é a que vence em janeiro, mesmo que tenha
fechado em dezembro.
"""
import calendar
from dataclasses import dataclass
from datetime import date
from typing import Optional

# Intervalo típico entre fechamento e vencimento dos cartões brasileiros, usado
# só quando o cartão foi cadastrado sem um dos dois dias.
_DEFAULT_GAP_DAYS = 7
_DEFAULT_DUE_DAY = 10


@dataclass(frozen=True)
class Cycle:
    closing_day: int
    due_day: int

    @property
    def closes_in_due_month(self) -> bool:
        """Fecha dia 3 e vence dia 10: mesmo mês. Fecha dia 25 e vence dia 2:
        o fechamento é no mês anterior ao vencimento."""
        return self.closing_day < self.due_day


def cycle_for(closing_day: Optional[int], due_day: Optional[int]) -> Cycle:
    due = due_day or (((closing_day + _DEFAULT_GAP_DAYS - 1) % 28) + 1 if closing_day else _DEFAULT_DUE_DAY)
    closing = closing_day or (((due - _DEFAULT_GAP_DAYS - 1) % 28) + 1)
    return Cycle(closing_day=closing, due_day=due)


def add_months(month: date, count: int) -> date:
    index = month.year * 12 + (month.month - 1) + count
    return date(index // 12, index % 12 + 1, 1)


def _clamped(year: int, month: int, day: int) -> date:
    """Dia 31 num mês de 30 (ou fevereiro) vira o último dia do mês."""
    return date(year, month, min(day, calendar.monthrange(year, month)[1]))


def due_date(invoice_month: date, cycle: Cycle) -> date:
    return _clamped(invoice_month.year, invoice_month.month, cycle.due_day)


def closing_date(invoice_month: date, cycle: Cycle) -> date:
    month = invoice_month if cycle.closes_in_due_month else add_months(invoice_month, -1)
    return _clamped(month.year, month.month, cycle.closing_day)


def invoice_month_for(purchase: date, cycle: Cycle) -> date:
    """A compra feita no dia do fechamento já entra na fatura seguinte: é o
    que os bancos chamam de "melhor dia de compra"."""
    month = date(purchase.year, purchase.month, 1)
    if not cycle.closes_in_due_month:
        month = add_months(month, 1)
    if purchase >= closing_date(month, cycle):
        month = add_months(month, 1)
    return month


def current_invoice_month(today: date, cycle: Cycle) -> date:
    """A fatura aberta: onde cai uma compra feita hoje."""
    return invoice_month_for(today, cycle)


def invoice_status(
    invoice_month: date, cycle: Cycle, today: date, *, remaining: bool, partially_paid: bool, empty: bool
) -> str:
    """future | open | closed | partial | overdue | paid | empty.

    `remaining` = ainda há valor a pagar nesta fatura."""
    open_month = current_invoice_month(today, cycle)
    if invoice_month > open_month:
        return "future"
    if invoice_month == open_month:
        return "open"
    if empty:
        return "empty"
    if not remaining:
        return "paid"
    if today > due_date(invoice_month, cycle):
        return "overdue"
    return "partial" if partially_paid else "closed"
