from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.agent import Agent
from app.models.conversation import Conversation
from app.models.provider import Model, ModelProvider


class ProviderRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_all(self) -> list[ModelProvider]:
        result = await self.db.execute(
            select(ModelProvider).options(selectinload(ModelProvider.models)).order_by(ModelProvider.id)
        )
        return list(result.scalars().all())

    async def get(self, provider_id: int) -> ModelProvider | None:
        result = await self.db.execute(
            select(ModelProvider)
            .options(selectinload(ModelProvider.models))
            .where(ModelProvider.id == provider_id)
        )
        return result.scalar_one_or_none()

    async def create(self, provider: ModelProvider) -> ModelProvider:
        self.db.add(provider)
        await self.db.commit()
        return await self.get(provider.id)  # type: ignore[return-value]

    async def save(self, provider: ModelProvider) -> ModelProvider:
        await self.db.commit()
        return await self.get(provider.id)  # type: ignore[return-value]

    async def _unbind_models(self, ids: list[int]) -> None:
        if not ids:
            return
        await self.db.execute(update(Agent).where(Agent.model_id.in_(ids)).values(model_id=None))
        await self.db.execute(
            update(Conversation).where(Conversation.model_id.in_(ids))
            .values(model_id=None, updated_at=Conversation.updated_at)
        )

    async def delete_model(self, model: Model) -> None:
        await self._unbind_models([model.id])
        await self.db.delete(model)
        await self.db.commit()

    async def delete(self, provider: ModelProvider) -> None:
        await self._unbind_models([model.id for model in provider.models])
        await self.db.delete(provider)
        await self.db.commit()

    async def list_models(self, provider_id: int | None = None) -> list[Model]:
        stmt = select(Model).order_by(Model.id)
        if provider_id is not None:
            stmt = stmt.where(Model.provider_id == provider_id)
        result = await self.db.execute(stmt)
        return list(result.scalars().all())

    async def get_model(self, model_id: int) -> Model | None:
        """带服务商信息取模型，供对话调用时读取 base_url 与密钥。"""
        result = await self.db.execute(
            select(Model).options(selectinload(Model.provider)).where(Model.id == model_id)
        )
        return result.scalar_one_or_none()
