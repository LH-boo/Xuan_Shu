from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.agent import Agent


class AgentRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_by_user(self, user_id: int) -> list[Agent]:
        result = await self.db.execute(
            select(Agent)
            .options(selectinload(Agent.skills))
            .where(Agent.user_id == user_id)
            .order_by(Agent.id.desc())
        )
        return list(result.scalars().all())

    async def get(self, agent_id: int) -> Agent | None:
        result = await self.db.execute(
            select(Agent).options(selectinload(Agent.skills)).where(Agent.id == agent_id)
        )
        return result.scalar_one_or_none()

    async def get_by_name(self, user_id: int, name: str) -> Agent | None:
        result = await self.db.execute(
            select(Agent).where(Agent.user_id == user_id, Agent.name == name)
        )
        return result.scalar_one_or_none()

    async def create(self, agent: Agent) -> Agent:
        self.db.add(agent)
        await self.db.commit()
        return await self.get(agent.id)  # type: ignore[return-value]

    async def save(self, agent: Agent) -> Agent:
        await self.db.commit()
        return await self.get(agent.id)  # type: ignore[return-value]

    async def delete(self, agent: Agent) -> None:
        await self.db.delete(agent)
        await self.db.commit()
