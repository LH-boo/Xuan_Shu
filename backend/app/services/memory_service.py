from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.memory import MemoryEntry
from app.models.user import User
from app.repositories.memory_repository import MemoryRepository
from app.schemas.memory import MemoryCreate, MemoryUpdate


class MemoryService:
    """记忆条目的增删改查与关键词检索，按当前用户隔离。"""

    def __init__(self, db: AsyncSession) -> None:
        self.entries = MemoryRepository(db)

    async def list_entries(
        self, user: User, keyword: str | None = None, limit: int = 100
    ) -> list[MemoryEntry]:
        return await self.entries.list_by_user(user.id, keyword=keyword, limit=limit)

    async def get_or_404(self, user: User, entry_id: int) -> MemoryEntry:
        entry = await self.entries.get(entry_id)
        if entry is None or entry.user_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "记忆不存在")
        return entry

    async def create_entry(self, user: User, payload: MemoryCreate) -> MemoryEntry:
        return await self.entries.create(
            MemoryEntry(
                user_id=user.id,
                title=payload.title,
                content=payload.content,
                tags=payload.tags,
            )
        )

    async def update_entry(
        self, user: User, entry_id: int, payload: MemoryUpdate
    ) -> MemoryEntry:
        entry = await self.get_or_404(user, entry_id)
        for field, value in payload.model_dump(exclude_unset=True).items():
            setattr(entry, field, value)
        return await self.entries.save(entry)

    async def delete_entry(self, user: User, entry_id: int) -> None:
        entry = await self.get_or_404(user, entry_id)
        await self.entries.delete(entry)
