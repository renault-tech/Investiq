"""Integration: segunda etapa do login, trava por conta, confirmação de e-mail,
cópia dos dados e exclusão da conta."""
import time
import uuid

import pytest
from sqlalchemy import func, select

from src.auth import two_factor
from tests.integration.conftest import register_and_login, unique_email

PASSWORD = "senhaSegura123"


def _code(secret: str, offset: int = 0) -> str:
    return two_factor.code_at(secret, int(time.time() // 30) + offset)


async def _with_two_factor(client):
    account = await register_and_login(client)
    headers = account["headers"]
    secret = (await client.post("/auth/2fa/setup", headers=headers, json={"password": PASSWORD})).json()["secret"]
    enabled = await client.post("/auth/2fa/enable", headers=headers, json={"code": _code(secret, -1)})
    assert enabled.status_code == 200, enabled.text
    return account, secret, enabled.json()["recovery_codes"]


async def _login(client, email):
    return await client.post("/auth/login", json={"email": email, "password": PASSWORD})


@pytest.mark.asyncio
async def test_login_asks_for_the_code_and_the_ticket_opens_nothing_else(client):
    account, secret, _ = await _with_two_factor(client)
    client.cookies.clear()
    body = (await _login(client, account["email"])).json()
    ticket = body["two_factor_ticket"]
    assert body["access_token"] is None and "refresh_token" not in client.cookies

    assert (await client.get("/auth/me", headers={"Authorization": f"Bearer {ticket}"})).status_code == 401
    assert (await client.post("/auth/login/2fa", json={"ticket": ticket, "code": "000000"})).status_code == 422

    code = _code(secret)
    done = await client.post("/auth/login/2fa", json={"ticket": ticket, "code": code})
    assert done.status_code == 200, done.text
    me = await client.get("/auth/me", headers={"Authorization": f"Bearer {done.json()['access_token']}"})
    assert me.json()["two_factor_enabled"] is True and me.json()["recovery_codes_left"] == 10
    # O mesmo código, visto por cima do ombro, não entra de novo.
    assert (await client.post("/auth/login/2fa", json={"ticket": ticket, "code": code})).status_code == 422


@pytest.mark.asyncio
async def test_recovery_code_enters_once(client):
    account, _, codes = await _with_two_factor(client)
    ticket = (await _login(client, account["email"])).json()["two_factor_ticket"]
    assert (await client.post("/auth/login/2fa", json={"ticket": ticket, "code": codes[0]})).status_code == 200
    assert (await client.post("/auth/login/2fa", json={"ticket": ticket, "code": codes[0]})).status_code == 422


@pytest.mark.asyncio
async def test_two_factor_needs_password_to_start_and_both_to_stop(client):
    account = await register_and_login(client)
    assert (await client.post("/auth/2fa/setup", headers=account["headers"], json={"password": "errada"})).status_code == 422
    account, secret, codes = await _with_two_factor(client)
    disable = lambda **body: client.post("/auth/2fa/disable", headers=account["headers"], json=body)  # noqa: E731
    assert (await disable(password=PASSWORD, code="000000")).status_code == 422
    assert (await disable(password="errada", code=codes[1])).status_code == 422
    assert (await disable(password=PASSWORD, code=codes[1])).status_code == 204
    assert (await _login(client, account["email"])).json()["access_token"]


@pytest.mark.asyncio
async def test_account_locks_after_ten_wrong_passwords(client, monkeypatch):
    from src.config import settings
    account = await register_and_login(client)
    monkeypatch.setattr(settings, "RATE_LIMIT_ENABLED", True)
    for _ in range(10):
        assert (await client.post("/auth/login", json={"email": account["email"], "password": "errada"})).status_code == 401
    assert (await _login(client, account["email"])).status_code == 429
    # Só a conta atacada trava.
    other = await client.post("/auth/login", json={"email": unique_email(), "password": "x"})
    assert other.status_code == 401


@pytest.mark.asyncio
async def test_email_is_not_case_sensitive(client):
    email = unique_email()
    typed = email.capitalize()
    created = await client.post("/auth/register", json={"email": typed, "password": PASSWORD})
    assert created.status_code == 201
    assert (await _login(client, email)).status_code == 200
    assert (await _login(client, email.upper())).status_code == 200
    assert (await client.post("/auth/register", json={"email": email, "password": PASSWORD})).status_code == 422


@pytest.mark.asyncio
async def test_email_verification_link(client):
    from src.auth.jwt import create_access_token
    from src.auth.models import User
    from src.auth.service import email_verification_url
    from src.database import AsyncSessionLocal

    account = await register_and_login(client)
    async with AsyncSessionLocal() as db:
        user = (await db.execute(select(User).where(User.email == account["email"]))).scalar_one()
    session_token = create_access_token(str(user.id), user.email, user.role)
    assert (await client.post("/auth/verify-email", json={"token": session_token})).status_code == 422
    token = email_verification_url(user).split("token=")[1]
    assert (await client.post("/auth/verify-email", json={"token": token})).status_code == 204
    assert (await client.get("/auth/me", headers=account["headers"])).json()["is_verified"] is True


async def _fill(client, headers):
    portfolio = (await client.post("/portfolios/", headers=headers, json={"name": "Longo prazo"})).json()["id"]
    await client.post(f"/portfolios/{portfolio}/positions", headers=headers, json={
        "ticker": "PETR4", "asset_name": "Petrobras", "asset_type": "stock_br", "quantity": 10, "price": 30,
    })
    account = (await client.post("/finance/accounts", headers=headers, json={"name": "Conta secreta", "account_type": "checking"})).json()
    await client.post("/finance/goals", headers=headers, json={"name": "Viagem", "target_amount": 100})
    return portfolio, account


async def _add_analysis(user_id: str, portfolio: str):
    from src.analysis.models import AnalysisMessage, PortfolioAnalysis
    from src.database import AsyncSessionLocal

    async with AsyncSessionLocal() as db:
        analysis = PortfolioAnalysis(id=uuid.uuid4(), portfolio_id=uuid.UUID(portfolio), user_id=uuid.UUID(user_id), raw_text="x", sections={})
        db.add(analysis)
        await db.flush()
        db.add(AnalysisMessage(analysis_id=analysis.id, role="user", content="x"))
        await db.commit()


@pytest.mark.asyncio
async def test_export_has_my_data_without_secrets_or_other_people(client):
    mine, theirs = await register_and_login(client), await register_and_login(client)
    await _fill(client, mine["headers"])
    await client.post("/finance/goals", headers=theirs["headers"], json={"name": "Meta alheia", "target_amount": 5})
    res = await client.get("/auth/me/export", headers=mine["headers"])
    data = res.json()
    assert data["conta"]["email"] == mine["email"]
    assert data["bank_accounts"][0]["name"] == "Conta secreta" and len(data["portfolio_positions"]) == 1
    for leak in ("Meta alheia", theirs["email"], "hashed_password", "token_hash", "totp_secret", "api_key"):
        assert leak not in res.text


@pytest.mark.asyncio
async def test_deleting_the_account_removes_every_row(client):
    from src.account.service import _belongs_to, _owned_tables
    from src.auth.models import User
    from src.database import AsyncSessionLocal, Base

    account, other = await register_and_login(client), await register_and_login(client)
    headers = account["headers"]
    portfolio, _ = await _fill(client, headers)
    await _fill(client, other["headers"])
    user_id = uuid.UUID(account["user_id"])
    await _add_analysis(account["user_id"], portfolio)

    assert (await client.post("/auth/me/delete", headers=headers, json={"password": "errada"})).status_code == 422
    assert (await client.post("/auth/me/delete", headers=headers, json={"password": PASSWORD})).status_code == 204

    owned = _owned_tables()
    async with AsyncSessionLocal() as db:
        assert await db.get(User, user_id) is None
        for name in owned:
            table = Base.metadata.tables[name]
            count = (await db.execute(select(func.count()).select_from(table).where(_belongs_to(table, user_id, owned)))).scalar()
            assert count == 0, name
    assert (await client.get("/auth/me", headers=headers)).status_code == 401
    assert len((await client.get("/finance/goals", headers=other["headers"])).json()) == 1


@pytest.mark.asyncio
async def test_portfolio_with_a_saved_analysis_can_be_deleted(client):
    account = await register_and_login(client)
    portfolio, _ = await _fill(client, account["headers"])
    await _add_analysis(account["user_id"], portfolio)
    assert (await client.delete(f"/portfolios/{portfolio}", headers=account["headers"])).status_code in (200, 204)
