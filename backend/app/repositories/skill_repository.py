from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.skill import Skill, agent_skills


class SkillRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_by_user(self, user_id: int) -> list[Skill]:
        result = await self.db.execute(
            select(Skill).where(Skill.user_id == user_id).order_by(Skill.id.desc())
        )
        return list(result.scalars().all())

    async def get(self, skill_id: int) -> Skill | None:
        return await self.db.get(Skill, skill_id)

    async def get_by_name(self, user_id: int, name: str) -> Skill | None:
        result = await self.db.execute(
            select(Skill).where(Skill.user_id == user_id, Skill.name == name)
        )
        return result.scalar_one_or_none()

    async def get_many(self, user_id: int, skill_ids: list[int]) -> list[Skill]:
        if not skill_ids:
            return []
        result = await self.db.execute(
            select(Skill)
            .where(Skill.user_id == user_id, Skill.id.in_(skill_ids))
            .order_by(Skill.id)
        )
        return list(result.scalars().all())

    async def create(self, skill: Skill) -> Skill:
        self.db.add(skill)
        await self.db.commit()
        await self.db.refresh(skill)
        return skill

    async def save(self, skill: Skill) -> Skill:
        await self.db.commit()
        await self.db.refresh(skill)
        return skill

    async def delete(self, skill: Skill) -> None:
        # SQLite may reuse the ID even when foreign key cascades are off.
        await self.db.execute(delete(agent_skills).where(agent_skills.c.skill_id == skill.id))
        await self.db.delete(skill)
        await self.db.commit()
