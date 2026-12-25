from sqlalchemy import delete, func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.conversation import Conversation, Message


class ConversationRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_by_user(self, user_id: int, limit: int = 50, offset: int = 0,
                           keyword: str = "") -> list[Conversation]:
        stmt = select(Conversation).where(Conversation.user_id == user_id)
        if keyword.strip():
            term = keyword.strip()
            matching = select(Message.id).where(
                Message.conversation_id == Conversation.id,
                Message.content.icontains(term, autoescape=True),
            ).exists()
            stmt = stmt.where(Conversation.title.icontains(term, autoescape=True) | matching)
        result = await self.db.execute(
            stmt.order_by(Conversation.pinned.desc(), Conversation.updated_at.desc(), Conversation.id.desc())
            .offset(offset).limit(limit)
        )
        return list(result.scalars().all())

    async def get(self, conversation_id: int) -> Conversation | None:
        return await self.db.get(Conversation, conversation_id)

    async def create(self, conversation: Conversation) -> Conversation:
        self.db.add(conversation)
        await self.db.commit()
        await self.db.refresh(conversation)
        return conversation

    async def save(self, conversation: Conversation) -> Conversation:
        await self.db.commit()
        await self.db.refresh(conversation)
        return conversation

    async def delete(self, conversation: Conversation) -> None:
        await self.db.execute(
            delete(Message).where(Message.conversation_id == conversation.id)
        )
        await self.db.delete(conversation)
        await self.db.commit()

    async def touch(self, conversation_id: int) -> None:
        await self.db.execute(
            update(Conversation)
            .where(Conversation.id == conversation_id)
            .values(updated_at=func.now())
        )
        await self.db.commit()

    async def list_messages(self, conversation_id: int, limit: int = 200,
                            before: int | None = None) -> list[Message]:
        stmt = select(Message).where(Message.conversation_id == conversation_id)
        if before is not None:
            stmt = stmt.where(Message.id < before)
        result = await self.db.execute(
            stmt.order_by(Message.id.desc()).limit(limit)
        )
        messages = list(result.scalars().all())
        messages.reverse()
        return messages

    async def add_message(self, message: Message) -> Message:
        self.db.add(message)
        await self.db.commit()
        await self.db.refresh(message)
        return message
