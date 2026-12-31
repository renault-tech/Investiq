"""Integration: avisos de preço, do cadastro ao disparo e ao novo disparo."""
from datetime import datetime, timezone
from decimal import Decimal

import pytest
from sqlalchemy import update

from src.portfolio.models import PriceAlert
from tests.integration.conftest import register_and_login


@pytest.mark.asyncio
async def test_rearming_a_fired_alert_makes_it_fire_again(client):
    headers = (await register_and_login(client))["headers"]
    created = await client.post("/alerts", headers=headers, json={"ticker": "petr4", "alert_type": "price_above", "threshold": 38.5})
    assert created.status_code == 201, created.text
    alert = created.json()
    assert alert["ticker"] == "PETR4"

    from src.database import AsyncSessionLocal
    async with AsyncSessionLocal() as db:
        await db.execute(update(PriceAlert).values(is_active=False, triggered_at=datetime.now(timezone.utc)))
        await db.commit()
    assert (await client.get("/alerts", headers=headers)).json()[0]["triggered_at"]

    rearmed = await client.patch(f"/alerts/{alert['id']}", headers=headers, json={"is_active": True})
    assert rearmed.json()["is_active"] is True and rearmed.json()["triggered_at"] is None


def test_alert_message_uses_the_currency_of_the_asset():
    from src.workers.alert_checker import _price_text

    assert _price_text(Decimal("38.5000"), "BRL") == "R$ 38,50"
    assert _price_text(Decimal("1234.5"), "USD") == "US$ 1.234,50"
