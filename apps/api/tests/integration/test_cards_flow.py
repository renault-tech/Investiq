"""Integration: card CRUD, invoice upload (mocked LLM) → review → confirm."""
import pytest

from .conftest import register_and_login


class _FakeLLMProvider:
    """Stub LLMProvider — deterministic JSON, no network calls."""
    name = "fake"
    default_model = "fake-1"

    async def complete(self, **kwargs):
        return (
            '{"items":['
            '{"description":"MERCADO SILVA","amount":152.30,"date":"2026-06-10",'
            '"installment_no":null,"installment_total":null,"suggested_category":"Alimentação"},'
            '{"description":"NETFLIX.COM","amount":39.90,"date":"2026-06-12",'
            '"installment_no":null,"installment_total":null,"suggested_category":"Assinaturas"}'
            '],"total":192.20,"due_date":"2026-07-10"}'
        )

    async def stream(self, **kwargs):  # pragma: no cover
        raise NotImplementedError


@pytest.fixture(autouse=True)
def _mock_llm_provider(monkeypatch):
    monkeypatch.setattr("src.cards.router.get_llm_provider", lambda **kwargs: _FakeLLMProvider())


async def _create_card(client, headers):
    res = await client.post(
        "/cards", json={"name": "Nubank", "brand": "mastercard", "last4": "1234"}, headers=headers
    )
    assert res.status_code == 201, res.text
    return res.json()["id"]


@pytest.mark.asyncio
async def test_invoice_upload_extracts_items_into_review_status(client):
    session = await register_and_login(client)
    headers = session["headers"]
    card_id = await _create_card(client, headers)

    files = {"file": ("fatura.csv", b"data;descricao;valor\n10/06;MERCADO SILVA;152.30\n", "text/csv")}
    res = await client.post(
        f"/cards/{card_id}/invoices",
        data={"reference_month": "2026-06-01"},
        files=files,
        headers=headers,
    )
    assert res.status_code == 201, res.text
    invoice = res.json()
    assert invoice["status"] == "review"
    assert invoice["total_amount"] == "192.20000000"

    detail = await client.get(f"/cards/invoices/{invoice['id']}", headers=headers)
    items = detail.json()["items"]
    assert len(items) == 2
    assert any(i["category_id"] is not None for i in items)  # matched "Alimentação"/"Assinaturas"


@pytest.mark.asyncio
async def test_invoice_upload_extracts_items_from_a_real_pdf(client):
    """Ponta a ponta pelo endpoint HTTP real, contra o mesmo _parse_pdf que
    devolvia "Suporte a PDF não instalado no servidor" em produção (Vercel)
    porque pdfplumber ficava de fora do bundle por peso — pypdf substitui e
    é pequeno o bastante para ir junto. O provider de IA aqui é o fake do
    fixture acima; o que este teste garante é que o PDF chega inteiro até
    ele como texto."""
    from fpdf import FPDF

    pdf = FPDF()
    pdf.add_page()
    pdf.set_font("helvetica", size=12)
    pdf.cell(0, 8, "FATURA ITAU - JUNHO 2026", new_x="LMARGIN", new_y="NEXT")
    pdf.cell(0, 8, "10/06 MERCADO SILVA 152,30", new_x="LMARGIN", new_y="NEXT")
    content = bytes(pdf.output())

    session = await register_and_login(client)
    headers = session["headers"]
    card_id = await _create_card(client, headers)

    files = {"file": ("fatura.pdf", content, "application/pdf")}
    res = await client.post(
        f"/cards/{card_id}/invoices",
        data={"reference_month": "2026-06-01"},
        files=files,
        headers=headers,
    )
    assert res.status_code == 201, res.text
    invoice = res.json()
    assert invoice["status"] == "review"

    detail = await client.get(f"/cards/invoices/{invoice['id']}", headers=headers)
    assert len(detail.json()["items"]) == 2


@pytest.mark.asyncio
async def test_confirm_creates_expense_transactions_and_is_idempotent(client):
    session = await register_and_login(client)
    headers = session["headers"]
    card_id = await _create_card(client, headers)

    files = {"file": ("fatura.csv", b"data;descricao;valor\n10/06;MERCADO SILVA;152.30\n", "text/csv")}
    upload = await client.post(
        f"/cards/{card_id}/invoices",
        data={"reference_month": "2026-06-01"},
        files=files,
        headers=headers,
    )
    invoice_id = upload.json()["id"]

    confirm = await client.post(f"/cards/invoices/{invoice_id}/confirm", headers=headers)
    assert confirm.status_code == 200
    assert confirm.json()["status"] == "confirmed"

    finance_list = await client.get("/finance/transactions", params={"per_page": 50}, headers=headers)
    descriptions = [i["description"] for i in finance_list.json()["items"]]
    assert any("MERCADO SILVA" in d for d in descriptions)

    second_confirm = await client.post(f"/cards/invoices/{invoice_id}/confirm", headers=headers)
    assert second_confirm.status_code == 409


@pytest.mark.asyncio
async def test_ignored_item_does_not_generate_transaction(client):
    session = await register_and_login(client)
    headers = session["headers"]
    card_id = await _create_card(client, headers)

    files = {"file": ("fatura.csv", b"data;descricao;valor\n10/06;X;1\n", "text/csv")}
    upload = await client.post(
        f"/cards/{card_id}/invoices", data={"reference_month": "2026-06-01"}, files=files, headers=headers
    )
    invoice_id = upload.json()["id"]
    detail = await client.get(f"/cards/invoices/{invoice_id}", headers=headers)
    item_id = detail.json()["items"][0]["id"]

    await client.patch(
        f"/cards/invoices/{invoice_id}/items/{item_id}", json={"is_ignored": True}, headers=headers
    )
    await client.post(f"/cards/invoices/{invoice_id}/confirm", headers=headers)

    finance_list = await client.get("/finance/transactions", params={"per_page": 50}, headers=headers)
    assert finance_list.json()["total"] == 1  # only the non-ignored item


@pytest.mark.asyncio
async def test_duplicate_invoice_for_same_card_and_month_is_rejected(client):
    session = await register_and_login(client)
    headers = session["headers"]
    card_id = await _create_card(client, headers)
    files = {"file": ("fatura.csv", b"data;descricao;valor\n10/06;X;1\n", "text/csv")}

    first = await client.post(
        f"/cards/{card_id}/invoices", data={"reference_month": "2026-06-01"}, files=files, headers=headers
    )
    assert first.status_code == 201
    second = await client.post(
        f"/cards/{card_id}/invoices", data={"reference_month": "2026-06-15"}, files=files, headers=headers
    )
    assert second.status_code == 409


@pytest.mark.asyncio
async def test_update_card_changes_name_and_limit(client):
    session = await register_and_login(client)
    headers = session["headers"]
    card_id = await _create_card(client, headers)

    resp = await client.patch(
        f"/cards/{card_id}", json={"name": "Nubank Platinum", "credit_limit": 8000}, headers=headers
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["name"] == "Nubank Platinum"
    assert body["credit_limit"] == "8000.00000000"
    assert body["last4"] == "1234"  # campo não enviado permanece intacto

    listed = await client.get("/cards", headers=headers)
    assert listed.json()[0]["name"] == "Nubank Platinum"


@pytest.mark.asyncio
async def test_cannot_update_card_of_another_user(client):
    a = await register_and_login(client)
    b = await register_and_login(client)
    card_id = await _create_card(client, a["headers"])

    resp = await client.patch(
        f"/cards/{card_id}", json={"name": "Roubado"}, headers=b["headers"]
    )
    assert resp.status_code == 404

    still_named = await client.get("/cards", headers=a["headers"])
    assert still_named.json()[0]["name"] == "Nubank"


async def _upload_invoice(client, headers, card_id, reference_month):
    files = {"file": ("fatura.csv", b"data;descricao;valor\n10/06;MERCADO SILVA;152.30\n", "text/csv")}
    res = await client.post(
        f"/cards/{card_id}/invoices",
        data={"reference_month": reference_month},
        files=files,
        headers=headers,
    )
    assert res.status_code == 201, res.text
    return res.json()["id"]


@pytest.mark.asyncio
async def test_invoice_analytics_returns_breakdown_trend_and_top_items(client):
    session = await register_and_login(client)
    headers = session["headers"]
    card_id = await _create_card(client, headers)
    await _upload_invoice(client, headers, card_id, "2026-05-01")
    invoice_id = await _upload_invoice(client, headers, card_id, "2026-06-01")

    res = await client.get(f"/cards/invoices/{invoice_id}/analytics", headers=headers)
    assert res.status_code == 200, res.text
    body = res.json()

    assert body["invoice_id"] == invoice_id
    # As duas categorias sugeridas pelo LLM falso, maior primeiro.
    assert [s["category"] for s in body["category_breakdown"]] == ["Alimentação", "Assinaturas"]
    # A fatura anterior do mesmo cartão entra na tendência, mais antiga primeiro.
    assert [p["reference_month"] for p in body["trend"]] == ["2026-05-01", "2026-06-01"]
    assert [i["description"] for i in body["top_items"]] == ["MERCADO SILVA", "NETFLIX.COM"]
    # Uma fatura de histórico só não é suficiente para acusar estouro.
    assert [f for f in body["findings"] if f["kind"] == "category_spike"] == []


@pytest.mark.asyncio
async def test_failed_invoice_is_left_out_of_the_trend(client, monkeypatch):
    """Upload que falha fica gravado como 'failed', sem itens e sem total.
    Se entrasse no histórico desenharia uma barra zerada na tendência e
    contaria como fatura anterior para o piso do achado de estouro."""
    session = await register_and_login(client)
    headers = session["headers"]
    card_id = await _create_card(client, headers)

    class _BrokenProvider(_FakeLLMProvider):
        async def complete(self, **kwargs):
            return "isto não é JSON"

    monkeypatch.setattr("src.cards.router.get_llm_provider", lambda **kwargs: _BrokenProvider())
    failed = await client.post(
        f"/cards/{card_id}/invoices",
        data={"reference_month": "2026-04-01"},
        files={"file": ("fatura.csv", b"data;descricao;valor\n10/04;X;1\n", "text/csv")},
        headers=headers,
    )
    assert failed.json()["status"] == "failed", failed.text
    monkeypatch.setattr("src.cards.router.get_llm_provider", lambda **kwargs: _FakeLLMProvider())

    await _upload_invoice(client, headers, card_id, "2026-05-01")
    invoice_id = await _upload_invoice(client, headers, card_id, "2026-06-01")

    body = (await client.get(f"/cards/invoices/{invoice_id}/analytics", headers=headers)).json()
    # abril (falhou) fora; só maio e junho
    assert [p["reference_month"] for p in body["trend"]] == ["2026-05-01", "2026-06-01"]


@pytest.mark.asyncio
async def test_invoice_analytics_of_another_user_is_not_found(client):
    a = await register_and_login(client)
    b = await register_and_login(client)
    card_id = await _create_card(client, a["headers"])
    invoice_id = await _upload_invoice(client, a["headers"], card_id, "2026-06-01")

    res = await client.get(f"/cards/invoices/{invoice_id}/analytics", headers=b["headers"])
    assert res.status_code == 404


async def _confirmed_invoice(client, headers, card_id, month: str):
    files = {"file": ("fatura.csv", b"data;descricao;valor\n10/06;MERCADO SILVA;152.30\n", "text/csv")}
    upload = await client.post(
        f"/cards/{card_id}/invoices", data={"reference_month": month}, files=files, headers=headers
    )
    assert upload.status_code == 201, upload.text
    confirm = await client.post(f"/cards/invoices/{upload.json()['id']}/confirm", headers=headers)
    assert confirm.status_code == 200, confirm.text


@pytest.mark.asyncio
async def test_card_holder_can_be_set_changed_and_cleared(client):
    session = await register_and_login(client)
    headers = session["headers"]
    created = await client.post("/cards", json={"name": "Itaú", "holder": "  Mãe "}, headers=headers)
    assert created.status_code == 201, created.text
    card = created.json()
    assert card["holder"] == "Mãe"  # espaços das pontas não viram titular diferente

    # Editar outro campo não mexe no titular (o PATCH só repassa o que veio).
    renamed = await client.patch(f"/cards/{card['id']}", json={"name": "Itaú Click"}, headers=headers)
    assert renamed.json()["holder"] == "Mãe"

    cleared = await client.patch(f"/cards/{card['id']}", json={"holder": None}, headers=headers)
    assert cleared.status_code == 200
    assert cleared.json()["holder"] is None


@pytest.mark.asyncio
async def test_holder_filter_follows_the_card_owner_not_just_bank_accounts(client):
    """O bug: filtrando por "Mãe", o cartão do outro titular continuava na
    tela e o gasto de fatura (que não tem conta bancária) sumia do filtro de
    qualquer titular. A despesa da fatura segue o titular do CARTÃO."""
    session = await register_and_login(client)
    headers = session["headers"]
    mae = (await client.post("/cards", json={"name": "Itaú Mãe", "holder": "Mãe"}, headers=headers)).json()["id"]
    meu = (await client.post("/cards", json={"name": "Nubank"}, headers=headers)).json()["id"]
    await _confirmed_invoice(client, headers, mae, "2026-06-01")
    await _confirmed_invoice(client, headers, meu, "2026-06-01")

    async def descriptions(**params):
        res = await client.get("/finance/transactions", params={"per_page": 50, **params}, headers=headers)
        assert res.status_code == 200, res.text
        return [i["description"] for i in res.json()["items"]]

    mae_only = await descriptions(holder="Mãe")
    assert mae_only and all(d.startswith("[Itaú Mãe]") for d in mae_only)

    # "Eu" (sentinela): só o cartão sem titular.
    eu_only = await descriptions(holder="__sem_titular__")
    assert eu_only and all(d.startswith("[Nubank]") for d in eu_only)

    # Sem filtro: os dois.
    todos = await descriptions()
    assert any(d.startswith("[Itaú Mãe]") for d in todos) and any(d.startswith("[Nubank]") for d in todos)
