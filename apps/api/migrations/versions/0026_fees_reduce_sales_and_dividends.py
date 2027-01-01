"""Taxa de venda e de provento passa a ser descontada do total

O total gravado somava a taxa em qualquer lançamento. Na compra está certo; na
venda e no provento, o que entra é o valor menos a taxa. O total é refeito a
partir das colunas de origem, então rodar duas vezes dá o mesmo resultado.

Revision ID: 0026
Revises: 0025
Create Date: 2027-01-01
"""
from alembic import op
import sqlalchemy as sa

revision = '0026'
down_revision = '0025'
branch_labels = None
depends_on = None


def _recalculate(sign: str) -> None:
    result = op.get_bind().execute(sa.text(f"""
        UPDATE investment_transactions
           SET total_amount = round((quantity * unit_price {sign} fees) * fx_rate, 2),
               updated_at = now()
         WHERE transaction_type IN ('sell', 'dividend') AND fees <> 0
    """))
    print(f"Lançamentos de venda e provento recalculados: {result.rowcount}")


def upgrade() -> None:
    _recalculate('-')


def downgrade() -> None:
    _recalculate('+')
