"""Direitos de quem é dono dos dados: levar uma cópia e apagar tudo.

As tabelas são descobertas pelas chaves estrangeiras. Uma tabela nova entra na
exportação e na exclusão sem ninguém precisar lembrar dela.
"""
import json
import uuid
from datetime import datetime, timezone

from sqlalchemy import Table, delete, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from src.auth.models import User
from src.database import Base

# Credenciais e sessões não são dados para levar embora.
_NOT_EXPORTED = {"users", "refresh_tokens", "password_reset_tokens"}
_HIDDEN_COLUMNS = {"file_content", "user_id"}


def _owned_tables() -> dict[str, list]:
    """Tabela -> condições de dono, dos pais para os filhos."""
    users = Base.metadata.tables["users"]
    owned: dict[str, list] = {}
    for table in Base.metadata.sorted_tables:
        links = [(c, fk.column) for c in table.columns for fk in c.foreign_keys if fk.column.table is not table]
        direct = [c for c, target in links if target.table is users]
        if direct:
            owned[table.name] = [("user", c) for c in direct]
        else:
            parents = [(target, c) for c, target in links if target.table.name in owned and c.nullable is False]
            if parents:
                owned[table.name] = parents
    return owned


def _belongs_to(table: Table, user_id: uuid.UUID, owned: dict[str, list]):
    conditions = []
    for origin, column in owned[table.name]:
        if isinstance(origin, str):
            conditions.append(column == user_id)
        else:
            conditions.append(column.in_(select(origin).where(_belongs_to(origin.table, user_id, owned))))
    return or_(*conditions)


def _is_secret(name: str) -> bool:
    return name in _HIDDEN_COLUMNS or name.endswith("_key") or "token" in name


async def export_user_data(user: User, db: AsyncSession) -> bytes:
    owned = _owned_tables()
    data: dict[str, object] = {
        "gerado_em": datetime.now(timezone.utc).isoformat(),
        "conta": {
            "email": user.email, "nome": user.full_name, "criada_em": user.created_at,
            "email_confirmado": user.is_verified, "duas_etapas": user.totp_enabled_at is not None,
        },
    }
    for name in owned:
        if name in _NOT_EXPORTED:
            continue
        table = Base.metadata.tables[name]
        columns = [c for c in table.columns if not _is_secret(c.name)]
        rows = (await db.execute(select(*columns).where(_belongs_to(table, user.id, owned)))).mappings().all()
        data[name] = [dict(r) for r in rows]
    return json.dumps(data, ensure_ascii=False, indent=2, default=str).encode()


async def delete_user_data(user_id: uuid.UUID, db: AsyncSession) -> None:
    owned = _owned_tables()
    # Dos filhos para os pais: nem toda chave tem exclusão em cascata.
    for name in reversed(list(owned)):
        table = Base.metadata.tables[name]
        await db.execute(delete(table).where(_belongs_to(table, user_id, owned)))
    await db.execute(delete(User).where(User.id == user_id))
    await db.commit()
