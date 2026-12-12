from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User


class UserRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def get_by_id(self, user_id: int) -> User | None:
        return await self.db.get(User, user_id)

    async def get_by_username(self, username: str) -> User | None:
        result = await self.db.execute(select(User).where(User.username == username))
        return result.scalar_one_or_none()

    async def get_by_email(self, email: str) -> User | None:
        result = await self.db.execute(select(User).where(User.email == email))
        return result.scalar_one_or_none()

    async def create(self, user: User) -> User:
        self.db.add(user)
        await self.db.commit()
        await self.db.refresh(user)
        return user

    async def save(self, user: User) -> User:
        await self.db.commit()
        await self.db.refresh(user)
        return user

    async def delete(self, user: User) -> None:
        await self.db.delete(user)
        await self.db.commit()

    async def count(self) -> int:
        result = await self.db.execute(select(func.count(User.id)))
        return int(result.scalar_one())

    async def count_admins(self, *, active_only: bool = False) -> int:
        stmt = select(func.count(User.id)).where(User.role == "admin")
        if active_only:
            stmt = stmt.where(User.status == 1)
        result = await self.db.execute(stmt)
        return int(result.scalar_one())

    @staticmethod
    def _filters(
        keyword: str | None, role: str | None, status: int | None
    ) -> list:
        conditions = []
        if keyword:
            like = f"%{keyword.strip()}%"
            conditions.append(or_(User.username.ilike(like), User.email.ilike(like)))
        if role:
            conditions.append(User.role == role)
        if status is not None:
            conditions.append(User.status == status)
        return conditions

    async def list_users(
        self,
        *,
        keyword: str | None = None,
        role: str | None = None,
        status: int | None = None,
        offset: int = 0,
        limit: int = 20,
    ) -> list[User]:
        stmt = select(User).order_by(User.id)
        for condition in self._filters(keyword, role, status):
            stmt = stmt.where(condition)
        result = await self.db.execute(stmt.offset(offset).limit(limit))
        return list(result.scalars().all())

    async def count_users(
        self,
        *,
        keyword: str | None = None,
        role: str | None = None,
        status: int | None = None,
    ) -> int:
        stmt = select(func.count(User.id))
        for condition in self._filters(keyword, role, status):
            stmt = stmt.where(condition)
        result = await self.db.execute(stmt)
        return int(result.scalar_one())
