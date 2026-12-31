"""Verificação em duas etapas, grupo de orçamento e classe do ativo por pessoa

`users.totp_*` guarda o segredo do aplicativo autenticador (cifrado) e o último
código aceito, para o mesmo código não valer duas vezes; `recovery_codes` são
só os hashes. `finance_categories.budget_group` diz se a categoria é
necessidade, desejo ou reserva (regra 50/30/20); as categorias padrão já saem
classificadas, e cada pessoa muda como quiser.

`portfolio_positions.asset_class`: a classe (ação, FII…) ficava em `assets`, que
é de todos os usuários; a escolha de um mudava o imposto do outro. Títulos de
renda fixa entravam em dólar e sem preço: voltam a valer R$ 1 por unidade.

Revision ID: 0025
Revises: 0024
Create Date: 2026-12-30
"""
from alembic import op
import sqlalchemy as sa

revision = '0025'
down_revision = '0024'
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column('users', sa.Column('totp_secret', sa.Text(), nullable=True))
    op.add_column('users', sa.Column('totp_enabled_at', sa.TIMESTAMP(timezone=True), nullable=True))
    op.add_column('users', sa.Column('totp_last_step', sa.BigInteger(), nullable=True))
    op.add_column('users', sa.Column('recovery_codes', sa.Text(), nullable=True))

    op.add_column('finance_categories', sa.Column('budget_group', sa.String(10), nullable=True))
    op.execute("""
        UPDATE finance_categories
           SET budget_group = CASE
                 WHEN name IN ('Mercado', 'Moradia', 'Transporte', 'Saúde', 'Educação', 'Impostos e taxas') THEN 'needs'
                 ELSE 'wants' END
         WHERE category_type = 'expense'
           AND name IN ('Mercado', 'Moradia', 'Transporte', 'Saúde', 'Educação', 'Impostos e taxas',
                        'Alimentação', 'Lazer', 'Compras', 'Viagem', 'Assinaturas')
    """)

    op.add_column('portfolio_positions', sa.Column('asset_class', sa.String(30), nullable=True))
    op.execute("""
        UPDATE portfolio_positions p SET asset_class = a.asset_type
          FROM assets a WHERE a.id = p.asset_id
    """)
    fixed_income = """
        SELECT p.id FROM portfolio_positions p JOIN assets a ON a.id = p.asset_id
         WHERE a.asset_type = 'fixed_income_br' AND a.ticker LIKE 'CX-%' AND a.currency <> 'BRL'
    """
    op.execute(f"""
        UPDATE investment_transactions
           SET fx_rate = 1, total_amount = quantity * unit_price + fees
         WHERE position_id IN ({fixed_income})
    """)
    op.execute(f"""
        UPDATE portfolio_positions SET avg_cost = 1, total_invested = quantity WHERE id IN ({fixed_income})
    """)
    op.execute("""
        UPDATE assets SET currency = 'BRL', last_price = 1
         WHERE asset_type = 'fixed_income_br' AND ticker LIKE 'CX-%' AND currency <> 'BRL'
    """)


def downgrade() -> None:
    op.drop_column('portfolio_positions', 'asset_class')
    op.drop_column('finance_categories', 'budget_group')
    op.drop_column('users', 'recovery_codes')
    op.drop_column('users', 'totp_last_step')
    op.drop_column('users', 'totp_enabled_at')
    op.drop_column('users', 'totp_secret')
