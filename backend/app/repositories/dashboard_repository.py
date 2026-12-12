from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.agent import Agent
from app.models.conversation import Conversation, Message
from app.models.mcp import McpServer, McpTool
from app.models.memory import MemoryEntry
from app.models.provider import Model, ModelProvider
from app.models.skill import Skill
from app.models.task import Task


class DashboardRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def _count(self, stmt) -> int:
        result = await self.db.execute(stmt)
        return int(result.scalar_one())

    async def counts(self, user_id: int) -> dict[str, int]:
        providers = await self._count(select(func.count(ModelProvider.id)))
        models = await self._count(select(func.count(Model.id)))
        conversations = await self._count(
            select(func.count(Conversation.id)).where(Conversation.user_id == user_id)
        )
        messages = await self._count(
            select(func.count(Message.id))
            .join(Conversation, Message.conversation_id == Conversation.id)
            .where(Conversation.user_id == user_id)
        )
        agents = await self._count(
            select(func.count(Agent.id)).where(Agent.user_id == user_id)
        )
        skills = await self._count(
            select(func.count(Skill.id)).where(Skill.user_id == user_id)
        )
        memories = await self._count(
            select(func.count(MemoryEntry.id)).where(MemoryEntry.user_id == user_id)
        )
        mcp_servers = await self._count(
            select(func.count(McpServer.id)).where(McpServer.user_id == user_id)
        )
        mcp_tools = await self._count(
            select(func.count(McpTool.id))
            .join(McpServer, McpTool.server_id == McpServer.id)
            .where(McpServer.user_id == user_id)
        )

        result = await self.db.execute(
            select(Task.status, func.count(Task.id))
            .where(Task.user_id == user_id)
            .group_by(Task.status)
        )
        task_counts = {status: int(count) for status, count in result.all()}

        return {
            "providers": providers,
            "models": models,
            "conversations": conversations,
            "messages": messages,
            "agents": agents,
            "skills": skills,
            "memories": memories,
            "mcp_servers": mcp_servers,
            "mcp_tools": mcp_tools,
            "pending_tasks": task_counts.get("pending", 0),
            "running_tasks": task_counts.get("running", 0),
            "completed_tasks": task_counts.get("completed", 0),
            "failed_tasks": task_counts.get("failed", 0),
        }
