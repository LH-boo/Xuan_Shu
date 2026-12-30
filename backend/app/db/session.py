from collections.abc import AsyncIterator

from sqlalchemy import inspect, text
from sqlalchemy.engine import Connection
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase

from app.core.config import settings


class Base(DeclarativeBase):
    pass


engine = create_async_engine(settings.database_url, echo=False, pool_pre_ping=True)
SessionLocal = async_sessionmaker(engine, expire_on_commit=False, class_=AsyncSession)


async def get_db() -> AsyncIterator[AsyncSession]:
    async with SessionLocal() as session:
        yield session


def _upgrade_sqlite_schema(conn: Connection) -> None:
    """create_all 不会给已有表补列，这里补齐新增的可空列。"""
    inspector = inspect(conn)
    tables = set(inspector.get_table_names())

    if "skills" in tables:
        columns = {column["name"] for column in inspector.get_columns("skills")}
        if "keywords" not in columns:
            conn.execute(text("ALTER TABLE skills ADD COLUMN keywords VARCHAR(500) NOT NULL DEFAULT ''"))

    if "agents" in tables:
        columns = {column["name"] for column in inspector.get_columns("agents")}
        if "skill_limit" not in columns:
            conn.execute(text("ALTER TABLE agents ADD COLUMN skill_limit INTEGER NULL"))

    if "conversations" in tables:
        columns = {column["name"] for column in inspector.get_columns("conversations")}
        if "pinned" not in columns:
            conn.execute(text("ALTER TABLE conversations ADD COLUMN pinned BOOLEAN NOT NULL DEFAULT 0"))
        if "agent_id" not in columns:
            conn.execute(
                text(
                    "ALTER TABLE conversations ADD COLUMN agent_id INTEGER REFERENCES agents(id)"
                )
            )

    if "mcp_servers" in tables:
        columns = {column["name"] for column in inspector.get_columns("mcp_servers")}
        additions = {
            "transport": "ALTER TABLE mcp_servers ADD COLUMN transport VARCHAR(20) DEFAULT 'http'",
            "command": "ALTER TABLE mcp_servers ADD COLUMN command VARCHAR(500) DEFAULT ''",
            "args": "ALTER TABLE mcp_servers ADD COLUMN args JSON DEFAULT '[]'",
        }
        for name, ddl in additions.items():
            if name not in columns:
                conn.execute(text(ddl))


async def init_db() -> None:
    """开发阶段自动建表；后续引入 Alembic 后由迁移脚本接管。"""
    from app import models  # noqa: F401  确保模型已注册到 metadata

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(_upgrade_sqlite_schema)
