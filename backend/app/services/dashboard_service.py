from sqlalchemy.ext.asyncio import AsyncSession

from app.models.user import User
from app.repositories.dashboard_repository import DashboardRepository
from app.schemas.dashboard import DashboardStats


class DashboardService:
    """工作台概览统计，模型维度全局共享，其余按当前用户统计。"""

    def __init__(self, db: AsyncSession) -> None:
        self.repository = DashboardRepository(db)

    async def stats(self, user: User) -> DashboardStats:
        return DashboardStats(**await self.repository.counts(user.id))
