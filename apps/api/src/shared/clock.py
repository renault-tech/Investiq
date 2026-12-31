"""Que dia é hoje para quem usa.

O servidor roda em UTC e os lançamentos guardam o dia escolhido como meio-dia
UTC. Comparar isso com a hora do servidor errava duas vezes: um gasto de hoje
nascia "pendente" até as 9h de Brasília, e depois das 21h já valia o dia
seguinte. Datas de lançamento se comparam com estas funções; carimbo de
auditoria continua sendo `datetime.now(timezone.utc)`.
"""
from datetime import date, datetime, time, timezone
from zoneinfo import ZoneInfo

BRAZIL = ZoneInfo("America/Sao_Paulo")


def today() -> date:
    return datetime.now(BRAZIL).date()


def now() -> datetime:
    """A hora de Brasília com rótulo UTC, a convenção das datas no banco."""
    return datetime.now(BRAZIL).replace(tzinfo=timezone.utc)


def end_of_today() -> datetime:
    return datetime.combine(today(), time.max, tzinfo=timezone.utc)
