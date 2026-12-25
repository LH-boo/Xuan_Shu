import asyncio
import sys
import time

from fastapi import HTTPException, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.mcp import McpCallLog, McpServer, McpTool
from app.models.user import User
from app.repositories.mcp_repository import McpRepository
from app.schemas.mcp import (
    McpServerCreate,
    McpServerUpdate,
    McpToolCallRequest,
    McpToolCallResult,
    McpToolUpdate,
)
from app.services.mcp_client import build_mcp_client


async def _request(server: McpServer, method: str, params: dict) -> dict:
    """按传输方式建立一次客户端会话并执行 JSON-RPC 请求。"""
    client = build_mcp_client(server.transport, server.url, server.command, server.args)

    async def exchange():
        try:
            return await client.request(method, params)
        finally:
            await client.aclose()

    # Windows 上 uvicorn 的重载模式可能使用不支持子进程的 Selector 循环。
    if (sys.platform == "win32" and server.transport == "stdio"
            and isinstance(asyncio.get_running_loop(), asyncio.SelectorEventLoop)):
        def run_stdio():
            with asyncio.Runner(loop_factory=asyncio.ProactorEventLoop) as runner:
                return runner.run(exchange())

        return await asyncio.to_thread(run_stdio)
    return await exchange()


class McpService:
    """MCP Server 配置、工具发现与调用，按当前用户隔离。"""

    def __init__(self, db: AsyncSession) -> None:
        self.servers = McpRepository(db)

    async def list_servers(self, user: User) -> list[McpServer]:
        return await self.servers.list_servers(user.id)

    async def get_or_404(self, user: User, server_id: int) -> McpServer:
        server = await self.servers.get(server_id)
        if server is None or server.user_id != user.id:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "MCP Server 不存在")
        return server

    @staticmethod
    def _ensure_config(transport: str, url: str, command: str) -> None:
        if transport == "stdio":
            if not command.strip():
                raise HTTPException(
                    status.HTTP_400_BAD_REQUEST, "stdio 传输需要填写启动命令"
                )
            return
        if not url.startswith(("http://", "https://")):
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST, "http 传输需要填写 http(s) 地址"
            )

    async def _ensure_name_available(
        self, user: User, name: str, exclude_id: int | None = None
    ) -> None:
        exists = await self.servers.get_by_name(user.id, name)
        if exists is not None and exists.id != exclude_id:
            raise HTTPException(status.HTTP_409_CONFLICT, "已存在同名 MCP Server")

    async def create_server(self, user: User, payload: McpServerCreate) -> McpServer:
        await self._ensure_name_available(user, payload.name)
        self._ensure_config(payload.transport, payload.url, payload.command)
        return await self.servers.create(
            McpServer(
                user_id=user.id,
                name=payload.name,
                transport=payload.transport,
                url=payload.url.strip(),
                command=payload.command.strip(),
                args=payload.args,
                enabled=payload.enabled,
            )
        )

    async def update_server(
        self, user: User, server_id: int, payload: McpServerUpdate
    ) -> McpServer:
        server = await self.get_or_404(user, server_id)
        data = payload.model_dump(exclude_unset=True)

        if "name" in data and data["name"] != server.name:
            await self._ensure_name_available(user, data["name"], exclude_id=server.id)

        self._ensure_config(
            data.get("transport", server.transport),
            data.get("url", server.url),
            data.get("command", server.command),
        )
        for field, value in data.items():
            setattr(server, field, value)
        return await self.servers.save(server)

    async def delete_server(self, user: User, server_id: int) -> None:
        server = await self.get_or_404(user, server_id)
        await self.servers.delete(server)

    async def sync_tools(self, user: User, server_id: int) -> McpServer:
        server = await self.get_or_404(user, server_id)
        try:
            result = await _request(server, "tools/list", {})
            items = result.get("tools")
            if not isinstance(items, list) or any(
                not isinstance(item, dict) or not isinstance(item.get("name"), str)
                or not item["name"].strip() or len(item["name"]) > 200 for item in items
            ) or len({item["name"] for item in items}) != len(items):
                raise ValueError("服务未返回有效的工具列表，已保留原有绑定")
        except Exception as exc:  # noqa: BLE001  网络与协议错误统一记录
            server.status = "error"
            server.last_error = (str(exc) or type(exc).__name__)[:1000]
            await self.servers.save(server)
            raise HTTPException(
                status.HTTP_502_BAD_GATEWAY, f"连接 MCP Server 失败：{server.last_error}"
            )

        new_tools = [
            McpTool(
                name=item["name"],
                description=str(item.get("description", ""))[:1000],
                input_schema=item.get("inputSchema")
                if isinstance(item.get("inputSchema"), dict)
                else None,
            )
            for item in items
        ]
        server.status = "connected"
        server.last_error = ""
        return await self.servers.replace_tools(server, new_tools)

    async def list_tools(self, user: User, server_id: int) -> list[McpTool]:
        server = await self.get_or_404(user, server_id)
        return server.tools

    async def update_tool(
        self, user: User, server_id: int, tool_name: str, payload: McpToolUpdate
    ) -> McpTool:
        await self.get_or_404(user, server_id)
        tool = await self.servers.get_tool(server_id, tool_name)
        if tool is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "工具不存在")
        tool.enabled = payload.enabled
        return await self.servers.save_tool(tool)

    async def call_tool(
        self,
        user: User,
        server_id: int,
        tool_name: str,
        payload: McpToolCallRequest,
    ) -> McpToolCallResult:
        server = await self.get_or_404(user, server_id)
        if not server.enabled:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "MCP Server 已停用")

        tool = await self.servers.get_tool(server.id, tool_name)
        if tool is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "工具不存在")
        if not tool.enabled:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "工具已停用")

        started = time.monotonic()
        result: dict | None = None
        error = ""
        try:
            result = await _request(
                server,
                "tools/call",
                {"name": tool.name, "arguments": payload.arguments},
            )
            if not result:
                error = "MCP 服务未返回调用结果"
            elif result.get("isError"):
                error = next((str(part["text"])[:1000] for part in result.get("content", [])
                              if isinstance(part, dict) and part.get("text")), "MCP 工具执行失败")
        except Exception as exc:  # noqa: BLE001
            error = (str(exc) or type(exc).__name__)[:1000]

        duration_ms = int((time.monotonic() - started) * 1000)
        await self.servers.add_log(
            McpCallLog(
                server_id=server.id,
                user_id=user.id,
                tool_name=tool.name,
                arguments=payload.arguments,
                status="error" if error else "success",
                error=error,
                duration_ms=duration_ms,
            )
        )
        if error:
            raise HTTPException(status.HTTP_502_BAD_GATEWAY, f"工具调用失败：{error}")
        return McpToolCallResult(ok=True, duration_ms=duration_ms, result=result)

    async def list_logs(
        self, user: User, server_id: int | None = None, limit: int = 50
    ) -> list[McpCallLog]:
        if server_id is not None:
            await self.get_or_404(user, server_id)
        return await self.servers.list_logs(user.id, server_id=server_id, limit=limit)
