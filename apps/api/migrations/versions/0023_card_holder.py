"""Titular em credit_cards: holder

Cartões eram do usuário inteiro: ao filtrar Finanças/Visão Geral pelo titular
(ex.: "Mãe"), o cartão do outro titular continuava aparecendo e as despesas
da fatura dele sumiam do filtro de qualquer titular (a transação da fatura
não tem conta bancária). Mesmo rótulo livre de bank_accounts (0011) e
portfolios (0017); NULL = "sem titular definido", agrupado como "Eu".

Revision ID: 0023
Revises: 0022
Create Date: 2026-10-28
"""
from alembic import op
import sqlalchemy as sa

revision = '0023'
down_revision = '0022'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('credit_cards', sa.Column('holder', sa.String(80), nullable=True))


def downgrade() -> None:
    op.drop_column('credit_cards', 'holder')
