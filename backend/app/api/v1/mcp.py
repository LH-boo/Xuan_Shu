from fastapi import APIRouter, Depends, Query, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.api.deps import get_current_user
from app.db.session import get_db
from app.models.user import User
from app.schemas.mcp import (
    McpCallLogOut,
    McpServerCreate,
    McpServerOut,
    McpServerUpdate,
    McpToolCallRequest,
    McpToolCallResult,
    McpToolOut,
    McpToolUpdate,
)
from app.services.mcp_service import McpService

router = APIRouter(prefix="/mcp", tags=["mcp"])


@router.get("/servers", response_model=list[McpServerOut])
async def list_servers(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[McpServerOut]:
    servers = await McpService(db).list_servers(user)
    return [McpServerOut.model_validate(server) for server in servers]


@router.post(
    "/servers", response_model=McpServerOut, status_code=status.HTTP_201_CREATED
)
async def create_server(
    payload: McpServerCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> McpServerOut:
    server = await McpService(db).create_server(user, payload)
    return McpServerOut.model_validate(server)


@router.patch("/servers/{server_id}", response_model=McpServerOut)
async def update_server(
    server_id: int,
    payload: McpServerUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> McpServerOut:
    server = await McpService(db).update_server(user, server_id, payload)
    return McpServerOut.model_validate(server)


@router.delete("/servers/{server_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_server(
    server_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    await McpService(db).delete_server(user, server_id)


@router.post("/servers/{server_id}/sync", response_model=McpServerOut)
async def sync_tools(
    server_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> McpServerOut:
    """拉取 tools/list，刷新该 Server 的工具清单。"""
    server = await McpService(db).sync_tools(user, server_id)
    return McpServerOut.model_validate(server)


@router.get("/servers/{server_id}/tools", response_model=list[McpToolOut])
async def list_tools(
    server_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[McpToolOut]:
    tools = await McpService(db).list_tools(user, server_id)
    return [McpToolOut.model_validate(tool) for tool in tools]


@router.patch("/servers/{server_id}/tools/{tool_name}", response_model=McpToolOut)
async def update_tool(
    server_id: int,
    tool_name: str,
    payload: McpToolUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> McpToolOut:
    """启用或停用某个 MCP 工具。"""
    tool = await McpService(db).update_tool(user, server_id, tool_name, payload)
    return McpToolOut.model_validate(tool)


@router.post(
    "/servers/{server_id}/tools/{tool_name}/call", response_model=McpToolCallResult
)
async def call_tool(
    server_id: int,
    tool_name: str,
    payload: McpToolCallRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> McpToolCallResult:
    """经后端代理调用 MCP 工具，并记录调用日志。"""
    return await McpService(db).call_tool(user, server_id, tool_name, payload)


@router.get("/logs", response_model=list[McpCallLogOut])
async def list_logs(
    server_id: int | None = Query(default=None),
    limit: int = Query(default=50, ge=1, le=200),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[McpCallLogOut]:
    logs = await McpService(db).list_logs(user, server_id=server_id, limit=limit)
    return [McpCallLogOut.model_validate(log) for log in logs]
