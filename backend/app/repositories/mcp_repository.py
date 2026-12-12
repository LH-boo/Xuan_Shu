from sqlalchemy import delete, select
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.orm import selectinload

from app.models.mcp import McpCallLog, McpServer, McpTool


class McpRepository:
    def __init__(self, db: AsyncSession) -> None:
        self.db = db

    async def list_servers(self, user_id: int) -> list[McpServer]:
        result = await self.db.execute(
            select(McpServer)
            .options(selectinload(McpServer.tools))
            .where(McpServer.user_id == user_id)
            .order_by(McpServer.id.desc())
        )
        return list(result.scalars().all())

    async def get(self, server_id: int) -> McpServer | None:
        result = await self.db.execute(
            select(McpServer)
            .options(selectinload(McpServer.tools))
            .where(McpServer.id == server_id)
        )
        return result.scalar_one_or_none()

    async def get_by_name(self, user_id: int, name: str) -> McpServer | None:
        result = await self.db.execute(
            select(McpServer).where(McpServer.user_id == user_id, McpServer.name == name)
        )
        return result.scalar_one_or_none()

    async def get_tool(self, server_id: int, tool_name: str) -> McpTool | None:
        result = await self.db.execute(
            select(McpTool).where(McpTool.server_id == server_id, McpTool.name == tool_name)
        )
        return result.scalar_one_or_none()

    async def save_tool(self, tool: McpTool) -> McpTool:
        await self.db.commit()
        await self.db.refresh(tool)
        return tool

    async def create(self, server: McpServer) -> McpServer:
        self.db.add(server)
        await self.db.commit()
        return await self.get(server.id)  # type: ignore[return-value]

    async def save(self, server: McpServer) -> McpServer:
        await self.db.commit()
        return await self.get(server.id)  # type: ignore[return-value]

    async def replace_tools(
        self, server: McpServer, tools: list[McpTool]
    ) -> McpServer:
        """先删除旧工具再写入新工具，避免同名唯一约束冲突。"""
        server.tools = []
        await self.db.flush()
        for tool in tools:
            tool.server_id = server.id
        server.tools = tools
        await self.db.commit()
        return await self.get(server.id)  # type: ignore[return-value]

    async def delete(self, server: McpServer) -> None:
        await self.db.execute(
            delete(McpCallLog).where(McpCallLog.server_id == server.id)
        )
        await self.db.delete(server)
        await self.db.commit()

    async def add_log(self, log: McpCallLog) -> McpCallLog:
        self.db.add(log)
        await self.db.commit()
        await self.db.refresh(log)
        return log

    async def list_logs(
        self, user_id: int, server_id: int | None = None, limit: int = 50
    ) -> list[McpCallLog]:
        stmt = select(McpCallLog).where(McpCallLog.user_id == user_id)
        if server_id is not None:
            stmt = stmt.where(McpCallLog.server_id == server_id)
        result = await self.db.execute(
            stmt.order_by(McpCallLog.id.desc()).limit(limit)
        )
        return list(result.scalars().all())
