from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.memory import MemoryCreate, MemoryOut, MemoryUpdate
from app.services.memory_service import MemoryService

router = APIRouter(prefix="/memory", tags=["memory"])


@router.get("", response_model=list[MemoryOut])
async def list_memories(
    keyword: str | None = Query(default=None),
    limit: int = Query(default=100, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[MemoryOut]:
    entries = await MemoryService(db).list_entries(user, keyword=keyword, limit=limit)
    return [MemoryOut.model_validate(entry) for entry in entries]


@router.post("", response_model=MemoryOut, status_code=status.HTTP_201_CREATED)
async def create_memory(
    payload: MemoryCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MemoryOut:
    entry = await MemoryService(db).create_entry(user, payload)
    return MemoryOut.model_validate(entry)


@router.get("/{entry_id}", response_model=MemoryOut)
async def get_memory(
    entry_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MemoryOut:
    entry = await MemoryService(db).get_or_404(user, entry_id)
    return MemoryOut.model_validate(entry)


@router.patch("/{entry_id}", response_model=MemoryOut)
async def update_memory(
    entry_id: int,
    payload: MemoryUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MemoryOut:
    entry = await MemoryService(db).update_entry(user, entry_id, payload)
    return MemoryOut.model_validate(entry)


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_memory(
    entry_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await MemoryService(db).delete_entry(user, entry_id)
