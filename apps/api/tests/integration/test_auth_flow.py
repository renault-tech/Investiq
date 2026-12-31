"""Integration: registration → login → /auth/me → refresh → logout."""
import pytest

from .conftest import unique_email, register_and_login


@pytest.mark.asyncio
async def test_register_login_me(client):
    session = await register_and_login(client)
    me = await client.get("/auth/me", headers=session["headers"])
    assert me.status_code == 200
    assert me.json()["email"] == session["email"]


@pytest.mark.asyncio
async def test_login_wrong_password_rejected(client):
    email = unique_email()
    await client.post("/auth/register", json={"email": email, "password": "senhaSegura123"})
    res = await client.post("/auth/login", json={"email": email, "password": "senhaErrada999"})
    assert res.status_code in (401, 400)


@pytest.mark.asyncio
async def test_invalid_email_error_is_in_portuguese_not_the_raw_validator_text(client):
    """Um e-mail com domínio reservado (.local) batia no validador do
    Pydantic/email-validator, que devolvia o `msg` em inglês direto na
    resposta ("value is not a valid email address: The part after the
    @-sign..."). O handler global em main.py traduz antes de responder."""
    res = await client.post(
        "/auth/register", json={"email": "teste@investiq.local", "password": "senhaSegura123"}
    )
    assert res.status_code == 422
    detail = res.json()["detail"]
    assert detail["code"] == "validation.error"
    assert "valid email address" not in detail["message"]
    assert "e-mail" in detail["message"]


@pytest.mark.asyncio
async def test_missing_field_error_is_in_portuguese(client):
    res = await client.post("/auth/register", json={"password": "senhaSegura123"})
    assert res.status_code == 422
    assert res.json()["detail"]["message"] == "Preencha o campo E-mail."


@pytest.mark.asyncio
async def test_duplicate_email_rejected(client):
    email = unique_email()
    first = await client.post("/auth/register", json={"email": email, "password": "senhaSegura123"})
    assert first.status_code == 201
    second = await client.post("/auth/register", json={"email": email, "password": "outraSenha456"})
    assert second.status_code in (400, 409, 422)


@pytest.mark.asyncio
async def test_me_without_token_is_unauthorized(client):
    """401 exatamente, não 403: o interceptor do frontend só renova a sessão
    em 401, então um 403 aqui fazia todo reload de página (que perde o token
    da memória) falhar sem nunca tentar renovar, derrubando para o login."""
    res = await client.get("/auth/me")
    assert res.status_code == 401


@pytest.mark.asyncio
async def test_protected_route_without_token_is_401_not_403(client):
    for path in ("/portfolios/", "/finance/transactions", "/finance/budgets"):
        res = await client.get(path)
        assert res.status_code == 401, f"{path} devolveu {res.status_code}"


@pytest.mark.asyncio
async def test_refresh_flow_via_cookie(client):
    email = unique_email()
    password = "senhaSegura123"
    await client.post("/auth/register", json={"email": email, "password": password})
    login = await client.post("/auth/login", json={"email": email, "password": password})
    assert login.status_code == 200
    assert "refresh_token" in login.cookies

    refreshed = await client.post("/auth/refresh")
    assert refreshed.status_code == 200
    assert refreshed.json()["access_token"]


@pytest.mark.asyncio
async def test_forgot_password_never_leaks_account_existence(client):
    """Same 200 response whether the email exists or not — no user enumeration."""
    known = await client.post("/auth/forgot-password", json={"email": unique_email()})
    unknown = await client.post("/auth/forgot-password", json={"email": "nobody-" + unique_email()})
    assert known.status_code == unknown.status_code


@pytest.mark.asyncio
async def test_update_profile_changes_full_name(client):
    session = await register_and_login(client, full_name="Nome Antigo")
    res = await client.patch("/auth/me", headers=session["headers"], json={"full_name": "Nome Novo"})
    assert res.status_code == 200
    assert res.json()["full_name"] == "Nome Novo"

    me = await client.get("/auth/me", headers=session["headers"])
    assert me.json()["full_name"] == "Nome Novo"


@pytest.mark.asyncio
async def test_change_password_requires_correct_current_password(client):
    email = unique_email()
    password = "senhaSegura123"
    await client.post("/auth/register", json={"email": email, "password": password})
    login = await client.post("/auth/login", json={"email": email, "password": password})
    headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

    wrong = await client.post(
        "/auth/change-password", headers=headers,
        json={"current_password": "senhaErrada999", "new_password": "outraSenhaSegura456"},
    )
    assert wrong.status_code == 422

    ok = await client.post(
        "/auth/change-password", headers=headers,
        json={"current_password": password, "new_password": "outraSenhaSegura456"},
    )
    assert ok.status_code == 200

    old_login = await client.post("/auth/login", json={"email": email, "password": password})
    assert old_login.status_code in (401, 400)
    new_login = await client.post("/auth/login", json={"email": email, "password": "outraSenhaSegura456"})
    assert new_login.status_code == 200


async def _login(client, email, password):
    res = await client.post("/auth/login", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    return res.json()["access_token"], res.cookies.get("refresh_token")


@pytest.mark.asyncio
async def test_change_password_signs_out_other_devices_but_keeps_this_one(client):
    email, password = unique_email(), "senhaSegura123"
    await client.post("/auth/register", json={"email": email, "password": password})
    _, other_device = await _login(client, email, password)
    access, this_device = await _login(client, email, password)

    client.cookies.set("refresh_token", this_device)
    changed = await client.post(
        "/auth/change-password", headers={"Authorization": f"Bearer {access}"},
        json={"current_password": password, "new_password": "outraSenhaSegura456"},
    )
    assert changed.status_code == 200

    client.cookies.set("refresh_token", other_device)
    assert (await client.post("/auth/refresh")).status_code == 401
    client.cookies.set("refresh_token", this_device)
    assert (await client.post("/auth/refresh")).status_code == 200


@pytest.mark.asyncio
async def test_reusing_a_rotated_refresh_token_revokes_every_session(client, db_session):
    """Cookie roubado: o token antigo reaparece depois de já ter sido girado.
    Todas as sessões caem — inclusive a que estava com o token novo."""
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import update
    from src.auth.models import RefreshToken
    from src.auth.service import hash_token

    email, password = unique_email(), "senhaSegura123"
    await client.post("/auth/register", json={"email": email, "password": password})
    _, stolen = await _login(client, email, password)

    client.cookies.set("refresh_token", stolen)
    rotated = await client.post("/auth/refresh")
    assert rotated.status_code == 200
    fresh = rotated.cookies.get("refresh_token")

    # Reapresentar na hora é recarregar a página ou outra aba: recebe o mesmo sucessor.
    client.cookies.set("refresh_token", stolen)
    again = await client.post("/auth/refresh")
    assert again.status_code == 200
    assert again.cookies.get("refresh_token") == fresh
    client.cookies.set("refresh_token", fresh)
    still_ok = await client.post("/auth/refresh")
    assert still_ok.status_code == 200
    fresh = still_ok.cookies.get("refresh_token")

    # Passado o intervalo de tolerância, é reuso de verdade.
    await db_session.execute(
        update(RefreshToken)
        .where(RefreshToken.token_hash == hash_token(stolen))
        .values(revoked_at=datetime.now(timezone.utc) - timedelta(minutes=5))
    )
    await db_session.commit()
    client.cookies.set("refresh_token", stolen)
    assert (await client.post("/auth/refresh")).status_code == 401
    client.cookies.set("refresh_token", fresh)
    assert (await client.post("/auth/refresh")).status_code == 401


@pytest.mark.asyncio
async def test_register_accepts_a_72_char_password_with_accents(client):
    """72 caracteres acentuados passam de 72 bytes — o bcrypt 5 estourava (500)."""
    email, password = unique_email(), "ção" * 24
    res = await client.post("/auth/register", json={"email": email, "password": password})
    assert res.status_code == 201, res.text
    assert (await client.post("/auth/login", json={"email": email, "password": password})).status_code == 200


@pytest.mark.asyncio
async def test_api_responses_carry_security_headers(client):
    res = await client.get("/auth/me")
    assert res.headers["x-content-type-options"] == "nosniff"
    assert res.headers["x-frame-options"] == "DENY"
    assert res.headers["cache-control"] == "no-store"


@pytest.mark.asyncio
async def test_simultaneous_refreshes_keep_one_session(client):
    import asyncio

    email, password = unique_email(), "senhaSegura123"
    await client.post("/auth/register", json={"email": email, "password": password})
    _, token = await _login(client, email, password)
    client.cookies.set("refresh_token", token)
    both = await asyncio.gather(client.post("/auth/refresh"), client.post("/auth/refresh"))
    assert [r.status_code for r in both] == [200, 200]
    assert len({r.cookies.get("refresh_token") for r in both}) == 1


@pytest.mark.asyncio
async def test_a_closed_session_cannot_be_revived_nor_sign_out_the_others(client, db_session):
    """Um aparelho desconectado que volta a abrir o app recebe 401 e só. Antes
    isso era lido como roubo e derrubava também quem o desconectou."""
    from datetime import datetime, timedelta, timezone
    from sqlalchemy import update
    from src.auth.models import RefreshToken
    from src.auth.service import hash_token

    email, password = unique_email(), "senhaSegura123"
    await client.post("/auth/register", json={"email": email, "password": password})
    _, old_phone = await _login(client, email, password)
    access, laptop = await _login(client, email, password)

    client.cookies.set("refresh_token", old_phone)
    rotated = (await client.post("/auth/refresh")).cookies.get("refresh_token")
    client.cookies.set("refresh_token", laptop)
    res = await client.post("/auth/sessions/revoke-others", headers={"Authorization": f"Bearer {access}"})
    assert res.status_code == 200, res.text

    # Nem o token encerrado, nem o anterior a ele, dentro ou fora da janela.
    for token in (rotated, old_phone):
        client.cookies.set("refresh_token", token)
        assert (await client.post("/auth/refresh")).status_code == 401
    await db_session.execute(update(RefreshToken).where(RefreshToken.token_hash == hash_token(rotated))
                             .values(revoked_at=datetime.now(timezone.utc) - timedelta(hours=1)))
    await db_session.commit()
    client.cookies.set("refresh_token", rotated)
    assert (await client.post("/auth/refresh")).status_code == 401
    client.cookies.set("refresh_token", laptop)
    assert (await client.post("/auth/refresh")).status_code == 200
