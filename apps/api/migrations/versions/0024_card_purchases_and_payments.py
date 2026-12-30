"""Compras no cartão como lançamentos, e conta padrão de pagamento da fatura

Até aqui um cartão só "existia" através do PDF importado: não havia como
registrar uma compra nele, as parcelas não iam para as próximas faturas e
pagar a fatura não debitava conta nenhuma. Agora a compra é um lançamento
normal com `credit_card_id` + `invoice_month` (o mês de vencimento da fatura
em que ela caiu), e o pagamento é uma transferência da conta para o cartão.

O backfill liga as despesas que vieram de faturas já confirmadas ao cartão
delas. Não mexe em valor nem em status de pagamento.

Revision ID: 0024
Revises: 0023
Create Date: 2026-12-30
"""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import UUID

revision = '0024'
down_revision = '0023'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('financial_transactions', sa.Column(
        'credit_card_id', UUID(as_uuid=True),
        sa.ForeignKey('credit_cards.id', ondelete='SET NULL'), nullable=True))
    op.add_column('financial_transactions', sa.Column('invoice_month', sa.Date(), nullable=True))
    # Toda leitura de fatura é "este cartão, este mês, não apagado".
    op.create_index(
        'ix_financial_transactions_card_invoice', 'financial_transactions',
        ['credit_card_id', 'invoice_month'],
        postgresql_where=sa.text('credit_card_id IS NOT NULL AND deleted_at IS NULL'),
    )

    op.add_column('credit_cards', sa.Column(
        'payment_account_id', UUID(as_uuid=True),
        sa.ForeignKey('bank_accounts.id', ondelete='SET NULL'), nullable=True))
    op.add_column('credit_cards', sa.Column('color', sa.String(7), nullable=True))

    op.execute("""
        UPDATE financial_transactions t
           SET credit_card_id = i.card_id,
               invoice_month = date_trunc('month', COALESCE(i.due_date, i.reference_month))::date
          FROM invoice_items it
          JOIN card_invoices i ON i.id = it.invoice_id
         WHERE it.financial_transaction_id = t.id
           AND i.status = 'confirmed'
           AND t.credit_card_id IS NULL
    """)


def downgrade() -> None:
    op.drop_column('credit_cards', 'color')
    op.drop_column('credit_cards', 'payment_account_id')
    op.drop_index('ix_financial_transactions_card_invoice', table_name='financial_transactions')
    op.drop_column('financial_transactions', 'invoice_month')
    op.drop_column('financial_transactions', 'credit_card_id')
