from sqlalchemy import or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.memory import MemoryEntry


class MemoryRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_by_user(
        self, user_id: int, keyword: str | None = None, limit: int = 100
    ) -> list[MemoryEntry]:
        stmt = select(MemoryEntry).where(MemoryEntry.user_id == user_id)
        if keyword:
            like = f"%{keyword.strip()}%"
            stmt = stmt.where(
                or_(MemoryEntry.title.ilike(like), MemoryEntry.content.ilike(like))
            )
        result = await self.db.execute(
            stmt.order_by(MemoryEntry.id.desc()).limit(limit)
        )
        return list(result.scalars().all())

    async def get(self, entry_id: int) -> MemoryEntry | None:
        return await self.db.get(MemoryEntry, entry_id)

    async def create(self, entry: MemoryEntry) -> MemoryEntry:
        self.db.add(entry)
        await self.db.commit()
        await self.db.refresh(entry)
        return entry

    async def save(self, entry: MemoryEntry) -> MemoryEntry:
        await self.db.commit()
        await self.db.refresh(entry)
        return entry

    async def delete(self, entry: MemoryEntry) -> None:
        await self.db.delete(entry)
        await self.db.commit()
